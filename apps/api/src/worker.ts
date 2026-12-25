/// <reference types="@cloudflare/workers-types" />
import { DurableObject } from 'cloudflare:workers'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { createApi } from './api.ts'
import { vietnamDay } from './domain.ts'
import { GoogleClient, SheetsStore, type GoogleConfig } from './infrastructure/google.ts'
import { driveBackup, drivePhotos } from './infrastructure/drive-photos.ts'
import { backupToR2, r2Uploads } from './infrastructure/r2.ts'
import { coordinated, type Repository } from './repository.ts'
import { seed } from './seed.ts'
import { runJobs } from './services.ts'
import { canReceiveNotification } from './views.ts'
import type { Tables } from '../../../packages/contracts/src/index.ts'

type Env = Partial<GoogleConfig> & {
  MODE: 'demo' | 'production'
  FIREBASE_PROJECT_ID?: string
  FIREBASE_API_KEY?: string
  FIREBASE_APP_ID?: string
  FIREBASE_MESSAGING_SENDER_ID?: string
  FIREBASE_VAPID_KEY?: string
  ASSETS: Fetcher
  TEA_STORE: DurableObjectNamespace
  STORAGE?: R2Bucket
  DRIVE_PHOTOS_CLIENT_ID?: string
  DRIVE_PHOTOS_CLIENT_SECRET?: string
  DRIVE_PHOTOS_REFRESH_TOKEN?: string
  DRIVE_PHOTOS_FOLDER_ID?: string
  DRIVE_PHOTOS_WRITE_ENABLED?: string
  DRIVE_MENU_FOLDER_ID?: string
  DRIVE_BACKUP_FOLDER_ID?: string
}
const jwks = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
)
const fail = () =>
  Response.json(
    {
      error: {
        code: 'CONFIG',
        message: 'Môi trường chính thức chưa đủ cấu hình Google Sheets hoặc Firebase.',
      },
    },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  )
export class TeaStore extends DurableObject<Env> {
  private repository?: Repository
  private google?: GoogleClient
  private driveBackup?: ReturnType<typeof driveBackup>
  private handler?: ReturnType<typeof createApi>
  private pushQueue = Promise.resolve()
  constructor(
    private state: DurableObjectState,
    private config: Env,
  ) {
    super(state, config)
    if (config.MODE === 'demo') {
      this.repository = coordinated(
        async () => (await state.storage.get<Tables>('demo')) ?? seed(),
        async (db) => {
          await state.storage.put('demo', db)
        },
      )
      this.handler = createApi({
        repository: this.repository,
        mode: 'demo',
        uploads: {
          save: async (_filename, contentType, bytes) => {
            const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg'
            const fileId = `${crypto.randomUUID()}.${ext}`
            let binary = ''
            for (const b of bytes) binary += String.fromCharCode(b)
            await state.storage.put(`upload:${fileId}`, { data: btoa(binary), contentType })
            return fileId
          },
          load: async (fileId) => {
            const stored = await state.storage.get<{ data: string; contentType: string }>(`upload:${fileId}`)
            if (!stored) return null
            return {
              bytes: Uint8Array.from(atob(stored.data), (ch) => ch.charCodeAt(0)),
              contentType: stored.contentType,
            }
          },
          remove: async (fileId) => {
            await state.storage.delete(`upload:${fileId}`)
          },
        },
      })
    } else if (
      config.MODE === 'production' &&
      config.SHEETS_ID &&
      config.GOOGLE_CLIENT_EMAIL &&
      config.GOOGLE_PRIVATE_KEY &&
      config.FIREBASE_API_KEY &&
      config.FIREBASE_PROJECT_ID
    ) {
      const {
        SHEETS_ID,
        GOOGLE_CLIENT_EMAIL,
        GOOGLE_PRIVATE_KEY,
        DRIVE_FOLDER_ID,
        FIREBASE_PROJECT_ID,
        FIREBASE_API_KEY,
      } = config
      this.google = new GoogleClient({ SHEETS_ID, GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY, DRIVE_FOLDER_ID })
      const photoDrive =
        config.DRIVE_PHOTOS_CLIENT_ID &&
        config.DRIVE_PHOTOS_CLIENT_SECRET &&
        config.DRIVE_PHOTOS_REFRESH_TOKEN &&
        config.DRIVE_PHOTOS_FOLDER_ID
          ? drivePhotos({
              clientId: config.DRIVE_PHOTOS_CLIENT_ID,
              clientSecret: config.DRIVE_PHOTOS_CLIENT_SECRET,
              refreshToken: config.DRIVE_PHOTOS_REFRESH_TOKEN,
              folderId: config.DRIVE_PHOTOS_FOLDER_ID,
            })
          : undefined
      const menuDrive =
        config.DRIVE_PHOTOS_CLIENT_ID && config.DRIVE_PHOTOS_CLIENT_SECRET && config.DRIVE_PHOTOS_REFRESH_TOKEN && config.DRIVE_MENU_FOLDER_ID
          ? drivePhotos({ clientId: config.DRIVE_PHOTOS_CLIENT_ID, clientSecret: config.DRIVE_PHOTOS_CLIENT_SECRET, refreshToken: config.DRIVE_PHOTOS_REFRESH_TOKEN, folderId: config.DRIVE_MENU_FOLDER_ID }, 'menu-drive-')
          : undefined
      this.driveBackup =
        config.DRIVE_PHOTOS_CLIENT_ID &&
        config.DRIVE_PHOTOS_CLIENT_SECRET &&
        config.DRIVE_PHOTOS_REFRESH_TOKEN &&
        config.DRIVE_BACKUP_FOLDER_ID
          ? driveBackup({
              clientId: config.DRIVE_PHOTOS_CLIENT_ID,
              clientSecret: config.DRIVE_PHOTOS_CLIENT_SECRET,
              refreshToken: config.DRIVE_PHOTOS_REFRESH_TOKEN,
              folderId: config.DRIVE_BACKUP_FOLDER_ID,
            })
          : undefined
      const sheets = new SheetsStore(this.google, {
        get: () => state.storage.get('pending'),
        put: (v) => state.storage.put('pending', v),
        clear: async () => {
          await state.storage.delete('pending')
        },
      })
      const repo = coordinated(
        () => sheets.load(),
        (db, before) => sheets.save(db, before),
        (table, opts) => sheets.readTablePage(table, opts),
      )
      this.repository = repo
      this.handler = createApi({
        repository: this.repository,
        mode: 'production',
        pending: {
          inspect: () =>
            repo.serialize(async () => {
              const { pending, committedOnSheets, fenced, guardId, db } = await sheets.inspectPending()
              return { id: pending?.id ?? null, committed: committedOnSheets, fenced, guardId, db }
            }),
          clear: (id) => repo.serialize(() => sheets.clearPending(id)),
          recover: (id) => repo.serialize(() => sheets.recoverFencedPending(id)),
        },
        identity: {
          apiKey: FIREBASE_API_KEY,
          push:
            config.FIREBASE_APP_ID && config.FIREBASE_MESSAGING_SENDER_ID && config.FIREBASE_VAPID_KEY
              ? {
                  apiKey: FIREBASE_API_KEY,
                  projectId: FIREBASE_PROJECT_ID,
                  appId: config.FIREBASE_APP_ID,
                  messagingSenderId: config.FIREBASE_MESSAGING_SENDER_ID,
                  vapidKey: config.FIREBASE_VAPID_KEY,
                }
              : undefined,
        },
        verify: async (token) => {
          const { payload } = await jwtVerify(token, jwks, {
            issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
            audience: FIREBASE_PROJECT_ID,
            algorithms: ['RS256'],
            requiredClaims: ['sub', 'iat', 'exp', 'auth_time'],
          })
          if (
            !payload.sub ||
            payload.sub.length > 128 ||
            typeof payload.auth_time !== 'number' ||
            payload.auth_time > Math.floor(Date.now() / 1000) + 5
          )
            throw new Error('Invalid token')
          return { uid: payload.sub, authTime: payload.auth_time }
        },
        uploads: {
          save: (filename, contentType, bytes, purpose) => {
            if (purpose === 'menu') {
              if (!menuDrive) throw new Error('Google Drive menu storage not configured')
              return menuDrive.save(filename, contentType, bytes)
            }
            if (purpose === 'checklist' && config.DRIVE_PHOTOS_WRITE_ENABLED === 'true') {
              if (!photoDrive) throw new Error('Google Drive photo storage not configured')
              return photoDrive.save(filename, contentType, bytes)
            }
            if (!config.STORAGE) throw new Error('R2 storage not configured')
            return r2Uploads(config.STORAGE).save(filename, contentType, bytes)
          },
          load: (fileId) => {
            if (fileId.startsWith('menu-drive-')) {
              if (!menuDrive) throw new Error('Google Drive menu storage not configured')
              return menuDrive.load(fileId)
            }
            if (fileId.startsWith('drive-')) {
              if (!photoDrive) throw new Error('Google Drive photo storage not configured')
              return photoDrive.load(fileId)
            }
            if (fileId.startsWith('r2-')) {
              if (!config.STORAGE) throw new Error('R2 storage not configured')
              return r2Uploads(config.STORAGE).load(fileId)
            }
            if (!this.google) throw new Error('Google client not initialized')
            return this.google.downloadFile(fileId)
          },
          remove: async (fileId) => {
            if (fileId.startsWith('menu-drive-')) {
              if (!menuDrive) throw new Error('Google Drive menu storage not configured')
              return menuDrive.remove(fileId)
            }
            if (fileId.startsWith('drive-')) {
              if (!photoDrive) throw new Error('Google Drive photo storage not configured')
              return photoDrive.remove(fileId)
            }
            if (fileId.startsWith('r2-')) {
              if (!config.STORAGE) throw new Error('R2 storage not configured')
              return r2Uploads(config.STORAGE).remove(fileId)
            }
            if (!this.google) throw new Error('Google client not initialized')
            return this.google.removeUploadedFile(fileId)
          },
        },
        provisionEmployee: (email, name, password) => {
          if (!this.google) throw new Error('Google client not initialized')
          return this.google.provisionEmployee(FIREBASE_PROJECT_ID, FIREBASE_API_KEY, email, name, password)
        },
        removeEmployeeIdentity: (uid) => {
          if (!this.google) throw new Error('Google client not initialized')
          return this.google.removeEmployeeIdentity(FIREBASE_PROJECT_ID, uid)
        },
        signInEmployee: (email, password) => {
          if (!this.google) throw new Error('Google client not initialized')
          return this.google.signInEmployee(FIREBASE_API_KEY, email, password)
        },
        afterWrite: () => this.queuePush(),
      })
    }
  }
  private queuePush() {
    if (!this.google || !this.repository || !this.config.FIREBASE_PROJECT_ID) return
    const google = this.google,
      repo = this.repository,
      project = this.config.FIREBASE_PROJECT_ID
    this.pushQueue = this.pushQueue
      .then(async () => {
        const jobs = await repo.run(false, (db) =>
          db.Notifications.filter((x) => !x.read && Date.now() - Date.parse(x.createdAt) < 86400000).flatMap(
            (item) => {
              const employee = db.Employees.find((e) => e.id === item.employeeId && e.active)
              if (!employee || !canReceiveNotification(db, employee, item)) return []
              return db.Devices.filter((d) => d.employeeId === employee.id && d.active).map((device) => ({
                item,
                device,
              }))
            },
          ),
        )
        const checked = (await this.state.storage.get<Record<string, number>>('push-markers')) ?? {}
        for (const key of Object.keys(checked)) if (Date.now() - checked[key] > 86400000) delete checked[key]
        const staleDevices = new Set<string>()
        for (const { item, device } of jobs
          .filter((x) => !checked[`${x.item.id}_${x.device.id}`])
          .slice(0, 15)) {
          try {
            const status = await google.push(project, device.token, item)
            if (status === 200 || status === 404 || status === 410)
              checked[`${item.id}_${device.id}`] = Date.now()
            if (status === 404 || status === 410) staleDevices.add(device.id)
          } catch {
            /* Cron retries delivery for recent notifications. */
          }
        }
        await this.state.storage.put('push-markers', checked)
        if (staleDevices.size > 0) {
          const now = new Date().toISOString()
          await repo.run(true, (db) => {
            for (const d of db.Devices) {
              if (staleDevices.has(d.id) && d.active) {
                d.active = false
                d.version++
                d.updatedAt = now
              }
            }
          })
        }
      })
      .catch(() => undefined)
    this.state.waitUntil(this.pushQueue)
  }
  async fetch(request: Request) {
    const url = new URL(request.url)
    if (url.pathname === '/_cron' && request.method === 'POST') {
      if (!this.repository) return fail()
      const repository = this.repository
      const now = new Date()
      await repository.run(true, (db) => runJobs(db, now))
      this.queuePush()
      if (this.config.MODE === 'production') {
        const slot = vietnamDay(now)
        let snapshot: Tables | undefined
        const loadSnapshot = async () =>
          (snapshot ??= await repository.run(false, (db) => structuredClone(db)))
        if (this.config.STORAGE) {
          const previous = await this.state.storage.get<string>('backup-r2-day')
          if (previous !== slot) {
            await backupToR2(this.config.STORAGE, await loadSnapshot(), slot)
            await this.state.storage.put('backup-r2-day', slot)
          }
        }
        if (this.driveBackup) {
          const previous = await this.state.storage.get<string>('backup-drive-day')
          if (previous !== slot) {
            await this.driveBackup.save(await loadSnapshot(), slot)
            await this.state.storage.put('backup-drive-day', slot)
          }
        } else if (!this.config.STORAGE && this.google && this.config.DRIVE_FOLDER_ID) {
          const previous = await this.state.storage.get<string>('backup-day')
          if (previous !== slot) {
            await this.google.backup(await loadSnapshot(), slot)
            await this.state.storage.put('backup-day', slot)
          }
        }
      }
      return new Response(null, { status: 204 })
    }
    return this.handler ? this.handler.fetch(request) : fail()
  }
}
export default {
  fetch(request: Request, env: Env) {
    const path = new URL(request.url).pathname
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(request)
    return env.TEA_STORE.get(env.TEA_STORE.idFromName('cung-tea')).fetch(request)
  },
  scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      env.TEA_STORE.get(env.TEA_STORE.idFromName('cung-tea'))
        .fetch('https://internal/_cron', { method: 'POST' })
        .then((r) => {
          if (!r.ok) throw new Error('Scheduled job did not complete')
        }),
    )
  },
}
