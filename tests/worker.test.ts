import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { readableSheets } from '../apps/api/src/infrastructure/google'
import { seed } from '../apps/api/src/seed'
import type { Tables } from '../packages/contracts/src/index'

const { jwksState } = vi.hoisted(() => ({
  jwksState: { resolver: null as ReturnType<typeof createLocalJWKSet> | null },
}))

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}))

vi.mock('jose', async (importOriginal) => {
  const actual = await importOriginal<typeof import('jose')>()
  return {
    ...actual,
    createRemoteJWKSet: () => {
      return (...args: Parameters<ReturnType<typeof createLocalJWKSet>>) => {
        if (!jwksState.resolver) throw new Error('JWKS not initialized')
        return jwksState.resolver(...args)
      }
    },
  }
})

import worker, { TeaStore } from '../apps/api/src/worker'

function mockDoState() {
  const map = new Map<string, unknown>()
  const waits: Promise<unknown>[] = []
  return {
    map,
    waits,
    state: {
      storage: {
        get: async <T>(key: string) => map.get(key) as T | undefined,
        put: async (key: string, value: unknown) => {
          map.set(key, structuredClone(value))
        },
        delete: async (key: string) => map.delete(key),
      },
      waitUntil: (promise: Promise<unknown>) => {
        waits.push(promise)
      },
    } as unknown as DurableObjectState,
    drain: async () => {
      await Promise.allSettled(waits)
      waits.length = 0
    },
  }
}

function encodeSheetsResponse(db: Tables) {
  const byTitle: Record<string, { type: string; row: Record<string, unknown> }[]> = {
    Access: [
      ...db.Roles.map((row) => ({ type: 'Roles', row })),
      ...db.Permissions.map((row) => ({ type: 'Permissions', row })),
    ],
    ShiftSchedule: [
      ...db.ShiftTemplates.map((row) => ({ type: 'ShiftTemplates', row })),
      ...db.Shifts.map((row) => ({ type: 'Shifts', row })),
    ],
    Timekeeping: [
      ...db.Attendance.map((row) => ({ type: 'Attendance', row })),
      ...db.AttendanceRequests.map((row) => ({ type: 'AttendanceRequests', row })),
    ],
    InventoryReports: [
      ...db.StockReports.map((row) => ({ type: 'StockReports', row })),
      ...db.StockReportDetails.map((row) => ({ type: 'StockReportDetails', row })),
    ],
    Checklists: [
      ...db.ChecklistTemplates.map((row) => ({ type: 'ChecklistTemplates', row })),
      ...db.ChecklistItems.map((row) => ({ type: 'ChecklistItems', row })),
    ],
    System: [
      ...db.Devices.map((row) => ({ type: 'Devices', row })),
      ...db.AuditLogs.map((row) => ({ type: 'AuditLogs', row })),
      ...db.Operations.map((row) => ({ type: 'Operations', row })),
      ...db.ScheduledJobs.map((row) => ({ type: 'ScheduledJobs', row })),
    ],
  }
  return {
    valueRanges: readableSheets.map((sheet) => {
      const entries =
        byTitle[sheet.title] ??
        (db[sheet.tables[0]] as Record<string, unknown>[]).map((row) => ({
          type: sheet.tables[0],
          row,
        }))
      const rows = entries.map(({ type, row }) => {
        if (sheet.format === 'system') {
          const { id, ...rest } = row
          return [type, id, JSON.stringify(rest)]
        }
        return sheet.headers.map((col) => {
          if (col === 'type') return type
          const value = row[col]
          if (col === 'allowedIps' || (col === 'uid' && value === '')) return JSON.stringify(value)
          return value ?? ''
        })
      })
      return { values: [sheet.headers, ...rows] }
    }),
  }
}

describe('Cloudflare Worker and TeaStore Durable Object', () => {
  let privateKey: CryptoKey
  let privatePem: string

  beforeAll(async () => {
    const pair = await generateKeyPair('RS256')
    privateKey = pair.privateKey
    const jwk = await exportJWK(pair.publicKey)
    jwk.kid = 'test-key'
    jwk.alg = 'RS256'
    jwk.use = 'sig'
    jwksState.resolver = createLocalJWKSet({ keys: [jwk] })

    const pkcs8Pair = await generateKeyPair('RS256', { extractable: true })
    const der = await crypto.subtle.exportKey('pkcs8', pkcs8Pair.privateKey)
    const b64 =
      Buffer.from(der)
        .toString('base64')
        .match(/.{1,64}/g)
        ?.join('\n') ?? ''
    privatePem = `-----BEGIN PRIVATE KEY-----\n${b64}\n-----END PRIVATE KEY-----`
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('routes non-API requests to ASSETS and /api/* to TEA_STORE', async () => {
    const assetsFetch = vi.fn(async () => new Response('asset-ok'))
    const doFetch = vi.fn(async () => new Response('do-ok'))
    const idFromName = vi.fn(() => 'id-1' as unknown as DurableObjectId)
    const env = {
      ASSETS: { fetch: assetsFetch },
      TEA_STORE: { idFromName, get: () => ({ fetch: doFetch }) },
    } as unknown as Parameters<typeof worker.fetch>[1]

    const page = await worker.fetch(new Request('https://example.com/index.html'), env)
    expect(await page.text()).toBe('asset-ok')
    expect(assetsFetch).toHaveBeenCalledTimes(1)

    const apiRes = await worker.fetch(new Request('https://example.com/api/v1/config'), env)
    expect(await apiRes.text()).toBe('do-ok')
    expect(idFromName).toHaveBeenCalledWith('cung-tea')
  })

  it('scheduled posts /_cron and rejects when response is not ok', async () => {
    const waitUntil = vi.fn()
    const okEnv = {
      TEA_STORE: {
        idFromName: () => 'id' as unknown as DurableObjectId,
        get: () => ({ fetch: vi.fn(async () => new Response(null, { status: 204 })) }),
      },
    } as unknown as Parameters<typeof worker.scheduled>[1]
    worker.scheduled({} as ScheduledController, okEnv, { waitUntil } as unknown as ExecutionContext)
    await expect(waitUntil.mock.calls[0][0]).resolves.toBeUndefined()

    const failEnv = {
      TEA_STORE: {
        idFromName: () => 'id' as unknown as DurableObjectId,
        get: () => ({ fetch: vi.fn(async () => new Response('err', { status: 503 })) }),
      },
    } as unknown as Parameters<typeof worker.scheduled>[1]
    const waitFail = vi.fn()
    worker.scheduled({} as ScheduledController, failEnv, {
      waitUntil: waitFail,
    } as unknown as ExecutionContext)
    await expect(waitFail.mock.calls[0][0]).rejects.toThrow('Scheduled job did not complete')
  })

  it('TeaStore demo mode persists writes and handles /_cron', async () => {
    const doCtx = mockDoState()
    const store = new TeaStore(doCtx.state, {
      MODE: 'demo',
      ASSETS: {} as Fetcher,
      TEA_STORE: {} as DurableObjectNamespace,
    })

    const created = await store.fetch(
      new Request('https://internal/api/v1/ingredients', {
        method: 'POST',
        headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Trà DO', group: 'Trà', unit: 'kg', minimum: 1, active: true }),
      }),
    )
    expect(created.status).toBe(200)
    expect(doCtx.map.has('demo')).toBe(true)

    const cron = await store.fetch(new Request('https://internal/_cron', { method: 'POST' }))
    expect(cron.status).toBe(204)
  })

  it('TeaStore production mode returns 503 CONFIG when required bindings are missing', async () => {
    const doCtx = mockDoState()
    const store = new TeaStore(doCtx.state, {
      MODE: 'production',
      ASSETS: {} as Fetcher,
      TEA_STORE: {} as DurableObjectNamespace,
    })

    const apiRes = await store.fetch(new Request('https://internal/api/v1/workspace'))
    expect(apiRes.status).toBe(503)
    expect(await apiRes.json()).toMatchObject({ error: { code: 'CONFIG' } })

    const cronRes = await store.fetch(new Request('https://internal/_cron', { method: 'POST' }))
    expect(cronRes.status).toBe(503)
  })

  it('TeaStore production verifies Firebase JWT, runs daily R2 backup once/day, and deactivates stale FCM devices', async () => {
    const db = seed(new Date())
    const owner = db.Employees.find((e) => e.role === 'OWNER')
    if (!owner) throw new Error('Missing owner')
    owner.uid = 'firebase-owner-uid'
    db.Notifications = [
      {
        id: 'notif-recent',
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        employeeId: owner.id,
        title: 'Nhắc việc',
        body: 'Kiểm tra kho',
        page: 'work',
        read: false,
      },
    ]
    db.Devices = [
      {
        id: 'dev-stale',
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        employeeId: owner.id,
        label: 'Old Phone',
        token: 'fcm-token-410',
        active: true,
      },
    ]

    const r2Objects = new Map<string, string>()
    const bucket = {
      put: vi.fn(async (key: string, value: string) => {
        r2Objects.set(key, value)
      }),
    } as unknown as R2Bucket
    let driveUploads = 0
    const batchPayloads: string[] = []
    const fcmCalls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url === 'https://oauth2.googleapis.com/token') {
          return new Response(JSON.stringify({ access_token: 'g-token', expires_in: 3600 }), { status: 200 })
        }
        if (url.includes('sheets.properties')) {
          return new Response(
            JSON.stringify({
              sheets: readableSheets.map((s, sheetId) => ({
                properties: { title: s.title, sheetId, gridProperties: { columnCount: s.headers.length } },
              })),
            }),
            { status: 200 },
          )
        }
        if (url.includes('/values:batchGet')) {
          return new Response(JSON.stringify(encodeSheetsResponse(db)), { status: 200 })
        }
        if (url.includes(':batchUpdate')) {
          const raw = String(init?.body ?? '')
          batchPayloads.push(raw)
          if (raw.includes('dev-stale') && raw.includes('\\"active\\":false')) {
            db.Devices[0].active = false
          }
          return new Response(JSON.stringify({}), { status: 200 })
        }
        if (url.startsWith('https://www.googleapis.com/drive/v3/files')) {
          return new Response(JSON.stringify({ files: [] }), { status: 200 })
        }
        if (url.startsWith('https://www.googleapis.com/upload/drive/v3/files')) {
          driveUploads++
          return new Response(JSON.stringify({ id: 'drive-file-1' }), { status: 200 })
        }
        if (url.includes('fcm.googleapis.com/v1/projects/proj-1/messages:send')) {
          fcmCalls.push(String(init?.body ?? ''))
          return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 410 })
        }
        throw new Error(`Unexpected fetch: ${url}`)
      }),
    )

    const doCtx = mockDoState()
    const store = new TeaStore(doCtx.state, {
      MODE: 'production',
      SHEETS_ID: 'sheet-1',
      GOOGLE_CLIENT_EMAIL: 'svc@example.iam.gserviceaccount.com',
      GOOGLE_PRIVATE_KEY: privatePem,
      DRIVE_FOLDER_ID: 'folder-1',
      STORAGE: bucket,
      FIREBASE_PROJECT_ID: 'proj-1',
      FIREBASE_API_KEY: 'fb-api-key',
      ASSETS: {} as Fetcher,
      TEA_STORE: {} as DurableObjectNamespace,
    })

    const nowSec = Math.floor(Date.now() / 1000)
    const validJwt = await new SignJWT({ auth_time: nowSec - 10 })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setSubject('firebase-owner-uid')
      .setIssuer('https://securetoken.google.com/proj-1')
      .setAudience('proj-1')
      .setIssuedAt(nowSec - 10)
      .setExpirationTime(nowSec + 300)
      .sign(privateKey)

    const futureAuthJwt = await new SignJWT({ auth_time: nowSec + 60 })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setSubject('firebase-owner-uid')
      .setIssuer('https://securetoken.google.com/proj-1')
      .setAudience('proj-1')
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 300)
      .sign(privateKey)

    const badAuthRes = await store.fetch(
      new Request('https://internal/api/v1/me', {
        headers: { Authorization: `Bearer ${futureAuthJwt}` },
      }),
    )
    expect(badAuthRes.status).toBe(401)

    const meRes = await store.fetch(
      new Request('https://internal/api/v1/me', {
        headers: { Authorization: `Bearer ${validJwt}` },
      }),
    )
    expect(meRes.status).toBe(200)
    expect(await meRes.json()).toMatchObject({ data: { id: owner.id, role: 'OWNER' } })

    // First cron: runs jobs, sends FCM (gets 410), deactivates stale device, and uploads daily R2 backup
    const cron1 = await store.fetch(new Request('https://internal/_cron', { method: 'POST' }))
    expect(cron1.status).toBe(204)
    await doCtx.drain()
    expect(driveUploads).toBe(0)
    expect(r2Objects.size).toBe(1)
    expect(JSON.parse([...r2Objects.values()][0]).Devices).toEqual([])
    expect(fcmCalls).toHaveLength(1)
    expect(batchPayloads.some((p) => p.includes('dev-stale') && p.includes('\\"active\\":false'))).toBe(true)

    // Verify stale device was deactivated in repository
    const devRes = await store.fetch(
      new Request('https://internal/api/v1/devices', {
        headers: { Authorization: `Bearer ${validJwt}` },
      }),
    )
    expect(await devRes.json()).toMatchObject({
      data: [{ id: 'dev-stale', active: false }],
    })

    // Second cron same day: does NOT duplicate R2 backup or resend already-marked push
    const cron2 = await store.fetch(new Request('https://internal/_cron', { method: 'POST' }))
    expect(cron2.status).toBe(204)
    await doCtx.drain()
    expect(r2Objects.size).toBe(1)
    expect(bucket.put).toHaveBeenCalledTimes(1)
    expect(fcmCalls).toHaveLength(1)
  })

  it('TeaStore pending recovery allows OWNER to inspect/clear while locked, rejects non-owner 403 and mismatch/committed 409', async () => {
    const db = seed(new Date())
    const owner = db.Employees.find((e) => e.role === 'OWNER')
    const manager = db.Employees.find((e) => e.role === 'MANAGER')
    if (!owner || !manager) throw new Error('Missing seeded owner or manager')
    owner.uid = 'firebase-owner-uid'
    manager.uid = 'firebase-manager-uid'

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url === 'https://oauth2.googleapis.com/token') {
          return new Response(JSON.stringify({ access_token: 'g-token', expires_in: 3600 }), { status: 200 })
        }
        if (url.includes('sheets.properties')) {
          return new Response(
            JSON.stringify({
              sheets: readableSheets.map((s, sheetId) => ({
                properties: { title: s.title, sheetId, gridProperties: { columnCount: s.headers.length } },
              })),
            }),
            { status: 200 },
          )
        }
        if (url.includes('/values:batchGet')) {
          return new Response(JSON.stringify(encodeSheetsResponse(db)), { status: 200 })
        }
        throw new Error(`Unexpected fetch: ${url}`)
      }),
    )

    const doCtx = mockDoState()
    await doCtx.state.storage.put('pending', { id: 'commit_stuck_1' })

    const store = new TeaStore(doCtx.state, {
      MODE: 'production',
      SHEETS_ID: 'sheet-1',
      GOOGLE_CLIENT_EMAIL: 'svc@example.iam.gserviceaccount.com',
      GOOGLE_PRIVATE_KEY: privatePem,
      FIREBASE_PROJECT_ID: 'proj-1',
      FIREBASE_API_KEY: 'fb-api-key',
      ASSETS: {} as Fetcher,
      TEA_STORE: {} as DurableObjectNamespace,
    })

    const nowSec = Math.floor(Date.now() / 1000)
    const signFor = (sub: string) =>
      new SignJWT({ auth_time: nowSec - 10 })
        .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
        .setSubject(sub)
        .setIssuer('https://securetoken.google.com/proj-1')
        .setAudience('proj-1')
        .setIssuedAt(nowSec - 10)
        .setExpirationTime(nowSec + 300)
        .sign(privateKey)

    const ownerJwt = await signFor('firebase-owner-uid')
    const managerJwt = await signFor('firebase-manager-uid')

    // Normal repository routes are locked with 503 while pending is uncommitted
    const lockedWorkspace = await store.fetch(
      new Request('https://internal/api/v1/workspace', {
        headers: { Authorization: `Bearer ${ownerJwt}` },
      }),
    )
    expect(lockedWorkspace.status).toBe(503)

    // Non-owner gets 403 on GET and POST /api/v1/pending
    const mgrGet = await store.fetch(
      new Request('https://internal/api/v1/pending', {
        headers: { Authorization: `Bearer ${managerJwt}` },
      }),
    )
    expect(mgrGet.status).toBe(403)

    const mgrPost = await store.fetch(
      new Request('https://internal/api/v1/pending', {
        method: 'POST',
        headers: { Authorization: `Bearer ${managerJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'commit_stuck_1', confirm: true }),
      }),
    )
    expect(mgrPost.status).toBe(403)

    // OWNER can inspect pending state while locked
    const ownerGet = await store.fetch(
      new Request('https://internal/api/v1/pending', {
        headers: { Authorization: `Bearer ${ownerJwt}` },
      }),
    )
    expect(ownerGet.status).toBe(200)
    expect(await ownerGet.json()).toEqual({
      data: { pendingId: 'commit_stuck_1', committed: false, fenced: false, guardId: null },
    })

    // Mismatched ID returns 409
    const mismatchRes = await store.fetch(
      new Request('https://internal/api/v1/pending', {
        method: 'POST',
        headers: { Authorization: `Bearer ${ownerJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'commit_wrong', confirm: true }),
      }),
    )
    expect(mismatchRes.status).toBe(409)

    // If marker is actually committed on Sheets, POST /api/v1/pending rejects 409
    db.Operations.push({
      id: 'system_sheet_commit',
      version: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      employeeId: 'system',
      action: 'Google Sheets commit',
      request: 'commit_stuck_1',
      result: null,
    })
    const committedRes = await store.fetch(
      new Request('https://internal/api/v1/pending', {
        method: 'POST',
        headers: { Authorization: `Bearer ${ownerJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'commit_stuck_1', confirm: true }),
      }),
    )
    expect(committedRes.status).toBe(409)

    // Remove commit marker to test successful clear of truly uncommitted lock
    db.Operations = db.Operations.filter((op) => op.id !== 'system_sheet_commit')
    const clearRes = await store.fetch(
      new Request('https://internal/api/v1/pending', {
        method: 'POST',
        headers: { Authorization: `Bearer ${ownerJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'commit_stuck_1', confirm: true }),
      }),
    )
    expect(clearRes.status).toBe(200)
    expect(await clearRes.json()).toEqual({ data: { cleared: true, id: 'commit_stuck_1' } })

    // After clearing, normal endpoints recover cleanly
    const unlockedMe = await store.fetch(
      new Request('https://internal/api/v1/me', {
        headers: { Authorization: `Bearer ${ownerJwt}` },
      }),
    )
    expect(unlockedMe.status).toBe(200)
  })

  it('TeaStore production rejects revoked JWT auth_time < sessionRevokedAt', async () => {
    const db = seed(new Date())
    const owner = db.Employees.find((e) => e.role === 'OWNER')
    if (!owner) throw new Error('Missing seeded owner')
    owner.uid = 'firebase-owner-uid'
    const nowSec = Math.floor(Date.now() / 1000)
    owner.sessionRevokedAt = new Date((nowSec - 30) * 1000).toISOString()

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url === 'https://oauth2.googleapis.com/token') {
          return new Response(JSON.stringify({ access_token: 'g-token', expires_in: 3600 }), { status: 200 })
        }
        if (url.includes('sheets.properties')) {
          return new Response(
            JSON.stringify({
              sheets: readableSheets.map((s, sheetId) => ({
                properties: { title: s.title, sheetId, gridProperties: { columnCount: s.headers.length } },
              })),
            }),
            { status: 200 },
          )
        }
        if (url.includes('/values:batchGet')) {
          return new Response(JSON.stringify(encodeSheetsResponse(db)), { status: 200 })
        }
        throw new Error(`Unexpected fetch: ${url}`)
      }),
    )

    const doCtx = mockDoState()
    const store = new TeaStore(doCtx.state, {
      MODE: 'production',
      SHEETS_ID: 'sheet-1',
      GOOGLE_CLIENT_EMAIL: 'svc@example.iam.gserviceaccount.com',
      GOOGLE_PRIVATE_KEY: privatePem,
      FIREBASE_PROJECT_ID: 'proj-1',
      FIREBASE_API_KEY: 'fb-api-key',
      ASSETS: {} as Fetcher,
      TEA_STORE: {} as DurableObjectNamespace,
    })

    const signWithAuthTime = (authTime: number) =>
      new SignJWT({ auth_time: authTime })
        .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
        .setSubject('firebase-owner-uid')
        .setIssuer('https://securetoken.google.com/proj-1')
        .setAudience('proj-1')
        .setIssuedAt(authTime)
        .setExpirationTime(nowSec + 300)
        .sign(privateKey)

    const staleJwt = await signWithAuthTime(nowSec - 60)
    const freshJwt = await signWithAuthTime(nowSec - 10)

    expect(
      (
        await store.fetch(
          new Request('https://internal/api/v1/me', { headers: { Authorization: `Bearer ${staleJwt}` } }),
        )
      ).status,
    ).toBe(401)
    expect(
      (
        await store.fetch(
          new Request('https://internal/api/v1/me', { headers: { Authorization: `Bearer ${freshJwt}` } }),
        )
      ).status,
    ).toBe(200)
  })
})
