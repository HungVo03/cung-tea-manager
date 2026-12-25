import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import {
  accountLogin,
  accountRegistration,
  employeeCredentials as employeeCredentialsInput,
  checklistDue,
  dashboardFilter,
  exportFilter,
  extraInputs,
  historyRange,
  pagination,
  type Actor,
  type Tables,
} from '../../../packages/contracts/src/index.ts'
import {
  activeShifts,
  addDays,
  metadata,
  normalizeIp,
  suggestAllowedIp,
  tasksFor,
  vietnamDay,
} from './domain.ts'
import { xlsx } from './excel.ts'
import { historyResources, openapi, prefix, resources } from './openapi.ts'
import type { Repository } from './repository.ts'
import { assertWriteAuthorized, mutate, notify, Problem, requireThat, writeRoutes } from './services.ts'
import { allowed, dashboard, workspace } from './views.ts'
import { previewPayroll } from './payroll-integration.ts'
import { reconcileInventoryCache } from './inventory-v25.ts'
import { reconcileBatches } from './production-v25.ts'
import { getEmployeePayslip } from './payroll-v25.ts'
import {
  aggregateProductionMaterials,
  buildOpsOverview,
  buildV25ExcelTabs,
  buildV25Report,
} from './ops-v25.ts'
import { queryExecutiveAssistant } from './assistant-v25.ts'

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  return `{${Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(Reflect.get(value, key))}`)
    .join(',')}}`
}

type Options = {
  repository: Repository
  mode: 'demo' | 'production'
  clock?: () => Date
  verify?: (token: string) => Promise<string | { uid: string; authTime?: number }>
  identity?: {
    apiKey: string
    push?: { apiKey: string; projectId: string; appId: string; messagingSenderId: string; vapidKey: string }
  }
  provisionEmployee?: (email: string, name: string, password?: string) => Promise<string>
  removeEmployeeIdentity?: (uid: string) => Promise<void>
  signInEmployee?: (
    email: string,
    password: string,
  ) => Promise<{ idToken: string; refreshToken: string; localId: string } | null>
  afterWrite?: () => void
  needLocation?: () => boolean
  pending?: {
    inspect: () => Promise<{
      id: string | null
      committed: boolean
      fenced?: boolean
      guardId?: string | null
      db: Tables
    }>
    clear: (id: string) => Promise<boolean>
    recover?: (id: string) => Promise<{ recovered: boolean; committed: boolean }>
  }
  uploads?: {
    save: (filename: string, contentType: string, bytes: Uint8Array, purpose?: 'checklist' | 'menu') => Promise<string>
    load: (id: string) => Promise<{ bytes: Uint8Array; contentType: string } | null>
    remove?: (id: string) => Promise<void>
  }
}
const demoUsers = ['owner', 'manager', 'employee-1']
export function createApi(options: Options) {
  const { repository, mode } = options
  const app = new Hono().basePath(prefix)
  const clock = options.clock ?? (() => new Date())
  const limits = new Map<string, { minute: number; count: number }>()
  app.use('*', async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
    c.header('X-Content-Type-Options', 'nosniff')
  })
  app.use(
    '*',
    bodyLimit({
      maxSize: 4 * 1024 * 1024,
      onError: (c) => c.json({ error: { code: 'SIZE', message: 'Dữ liệu gửi lên vượt giới hạn.' } }, 413),
    }),
  )
  app.onError((error, c) => {
    if (error instanceof Problem)
      return c.json({ error: { code: error.code, message: error.message } }, error.status)
    if (error instanceof z.ZodError) {
      const first = error.issues[0]
      const customMsg =
        first?.code === 'custom' && first.message
          ? first.message.endsWith('.')
            ? first.message
            : `${first.message}.`
          : undefined
      return c.json(
        {
          error: {
            code: 'VALIDATION',
            message:
              customMsg ?? `Dữ liệu không hợp lệ${first?.path.length ? ` (${first.path.join('.')})` : ''}.`,
          },
        },
        400,
      )
    }
    return c.json(
      { error: { code: 'UNAVAILABLE', message: 'Dịch vụ dữ liệu tạm thời không khả dụng. Hãy thử lại.' } },
      503,
    )
  })
  app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy đường dẫn.' } }, 404))
  app.get('/config', (c) => c.json({ data: { mode, identity: options.identity } }))
  app.get('/openapi.json', (c) => c.json(openapi()))
  const memoryUploads = new Map<string, { bytes: Uint8Array; contentType: string }>()
  const uploads = options.uploads ?? {
    save: async (_filename, contentType, bytes) => {
      const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg'
      const fileId = `${crypto.randomUUID()}.${ext}`
      memoryUploads.set(fileId, { bytes, contentType })
      return fileId
    },
    load: async (fileId) => memoryUploads.get(fileId) ?? null,
    remove: async (fileId) => {
      memoryUploads.delete(fileId)
    },
  }
  app.get('/uploads/:id', async (c) => {
    const fileId = c.req.param('id')
    requireThat(/^[A-Za-z0-9_.-]{1,120}$/.test(fileId), 'Mã tệp không hợp lệ.', 400)
    const file = await uploads.load(fileId)
    requireThat(file, 'Không tìm thấy tệp.', 404)
    return new Response(Uint8Array.from(file.bytes).buffer, {
      headers: {
        'Content-Type': file.contentType,
        'Cache-Control': 'private, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  })
  const accountLimits = new Map<string, number>()
  let accountLimitMinute = -1
  const limitPublicAccount = (c: Context, action: 'register' | 'login', max: number) => {
    const origin = c.req.header('Origin')
    requireThat(!origin || origin === new URL(c.req.url).origin, 'Nguồn yêu cầu không hợp lệ.', 403)
    requireThat(
      c.req.header('Content-Type')?.split(';')[0] === 'application/json',
      'Yêu cầu cần dữ liệu JSON.',
      400,
    )
    const minute = Math.floor(clock().getTime() / 60000)
    if (accountLimitMinute !== minute) {
      accountLimits.clear()
      accountLimitMinute = minute
    }
    const key = `${action}/${c.req.header('CF-Connecting-IP') ?? 'unknown'}`
    const count = accountLimits.get(key) ?? 0
    requireThat(count < max && (count > 0 || accountLimits.size < 4096), 'Hãy đợi một phút rồi thử lại.', 429)
    accountLimits.set(key, count + 1)
  }
  app.post('/account-registration', async (c) => {
    requireThat(mode === 'production' && options.provisionEmployee, 'Đăng ký chưa khả dụng.', 404)
    const provision = options.provisionEmployee
    limitPublicAccount(c, 'register', 4)
    const { name, email, password } = accountRegistration.parse(await c.req.json().catch(() => null))
    await repository.run(true, async (db) => {
      requireThat(
        !db.Employees.some((row) => row.email.toLowerCase() === email.toLowerCase()),
        'Email đã được sử dụng.',
        409,
      )
      const uid = await provision(email, name, password)
      requireThat(uid && !db.Employees.some((row) => row.uid === uid), 'Tài khoản đã được sử dụng.', 409)
      const now = clock().toISOString()
      db.Employees.push({
        ...metadata(undefined, now),
        name,
        email,
        uid,
        phone: '',
        role: 'EMPLOYEE',
        active: false,
        employmentStatus: 'PENDING',
      })
      for (const reviewer of db.Employees.filter(
        (row) => row.active && allowed(db, row, 'employees.edit') && allowed(db, row, 'employees.lock'),
      )) {
        notify(db, reviewer.id, 'Tài khoản chờ duyệt', `${name} vừa gửi yêu cầu đăng ký.`, 'employees', now)
      }
    })
    options.afterWrite?.()
    return c.json({ data: { pending: true } }, 202)
  })
  app.post('/account-login', async (c) => {
    requireThat(mode === 'production' && options.signInEmployee, 'Đăng nhập chưa khả dụng.', 404)
    limitPublicAccount(c, 'login', 15)
    const { email, password } = accountLogin.parse(await c.req.json().catch(() => null))
    const login = email.toLowerCase()
    const employee = await repository.run(false, (db) =>
      db.Employees.find((row) => row.email.toLowerCase() === login),
    )
    requireThat(employee, 'Email hoặc mật khẩu chưa đúng.', 401)
    const session = await options.signInEmployee(employee.email, password)
    requireThat(session && session.localId === employee.uid, 'Email hoặc mật khẩu chưa đúng.', 401)
    if (employee.employmentStatus === 'PENDING')
      throw new Problem(403, 'ACCOUNT_PENDING', 'Tài khoản đang chờ quản lý duyệt.')
    requireThat(employee.active, 'Tài khoản đã ngừng hoạt động.', 403)
    return c.json({ data: { idToken: session.idToken, refreshToken: session.refreshToken } })
  })
  app.all('/:resource/:id?', async (c) => {
    const resource = c.req.param('resource'),
      id = c.req.param('id')
    const origin = c.req.header('Origin')
    if (origin) {
      const url = new URL(c.req.url)
      const forwardedHost = c.req.header('X-Forwarded-Host')
      requireThat(
        new URL(origin).host === url.host || (mode === 'demo' && new URL(origin).host === forwardedHost),
        'Nguồn yêu cầu không hợp lệ.',
        403,
      )
    }
    const auth = c.req.header('Authorization') ?? ''
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
    requireThat(token, 'Hãy đăng nhập để tiếp tục.', 401)
    const now = clock()
    const window = Math.floor(now.getTime() / 60000)
    const ip =
      mode === 'production'
        ? c.req.header('CF-Connecting-IP')
        : (c.req.header('CF-Connecting-IP') ?? '127.0.0.1')
    const key = ip ?? 'unknown'
    if (limits.size > 1024) for (const [id, limit] of limits) if (limit.minute !== window) limits.delete(id)
    const limit = limits.get(key) ?? { minute: window, count: 0 }
    if (limit.minute !== window) {
      limit.minute = window
      limit.count = 0
    }
    requireThat(++limit.count <= 240, 'Bạn đã gửi quá nhiều yêu cầu.', 429)
    if (limits.size < 2048 || limits.has(key)) limits.set(key, limit)
    let uid = ''
    let authTime: number | undefined
    if (mode === 'demo') {
      uid = token.startsWith('demo-') ? token.slice(5) : ''
      requireThat(demoUsers.includes(uid), 'Phiên demo không hợp lệ.', 401)
    } else {
      requireThat(options.verify && options.identity, 'Firebase chưa được cấu hình.', 503)
      try {
        const verified = await options.verify(token)
        if (typeof verified === 'string') uid = verified
        else {
          uid = verified.uid
          authTime = verified.authTime
        }
      } catch {
        throw new Problem(401, 'TOKEN', 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.')
      }
    }
    const assertSessionValid = (row: Tables['Employees'][number]) => {
      if (
        row.sessionRevokedAt &&
        authTime !== undefined &&
        authTime * 1000 < Date.parse(row.sessionRevokedAt)
      )
        throw new Problem(401, 'SESSION_REVOKED', 'Phiên đăng nhập đã bị thu hồi. Hãy đăng nhập lại.')
    }
    const method = c.req.method
    const write = method === 'POST' || method === 'PATCH' || method === 'DELETE'
    requireThat(write || method === 'GET', 'Phương thức không được hỗ trợ.', 404)
    const body: unknown =
      method === 'DELETE'
        ? await (async () => {
            const raw = await c.req.text()
            if (raw.trim()) {
              try {
                return JSON.parse(raw)
              } catch {
                throw new Problem(400, 'JSON', 'Nội dung JSON không hợp lệ.')
              }
            }
            return c.req.query('version') ? { version: Number(c.req.query('version')) } : {}
          })()
        : write
          ? await c.req.json().catch(() => {
              throw new Problem(400, 'JSON', 'Nội dung JSON không hợp lệ.')
            })
          : null
    const op = c.req.header('Idempotency-Key')
    requireThat(!op || /^[A-Za-z0-9_.-]{1,100}$/.test(op), 'Mã thao tác không hợp lệ.', 400)
    if (resource === 'uploads' && !id) {
      requireThat(method === 'POST', 'Phương thức không được hỗ trợ.', 404)
      const payload = extraInputs.uploads.parse(body)
      await repository.run(false, (db) => {
        const row = db.Employees.find((e) => e.active && (mode === 'demo' ? e.id === uid : e.uid === uid))
        requireThat(row, 'Tài khoản chưa được cấp quyền hoặc đã ngừng hoạt động.', 403)
        assertSessionValid(row)
        if (payload.purpose === 'menu') requireThat(row.role === 'OWNER', 'Chỉ chủ quán có thể tải ảnh món.', 403)
      })
      const raw = Uint8Array.from(atob(payload.data), (ch) => ch.charCodeAt(0))
      requireThat(raw.length > 0 && raw.length <= 2 * 1024 * 1024, 'Tệp ảnh vượt quá 2 MB.', 413)
      const fileId = await uploads.save(payload.filename, payload.contentType, raw, payload.purpose)
      return c.json({ data: { id: fileId, url: `${prefix}/uploads/${fileId}` } })
    }
    if (resource === 'ops-aggregate' && method === 'POST') {
      const res = await repository.run(false, (db) => {
        const row = db.Employees.find((e) => e.active && (mode === 'demo' ? e.id === uid : e.uid === uid))
        requireThat(row, 'Tài khoản chưa được cấp quyền hoặc đã ngừng hoạt động.', 403)
        assertSessionValid(row)
        const me: Actor = { id: row.id, name: row.name, email: row.email, role: row.role }
        return aggregateProductionMaterials(db, me, body)
      })
      return c.json({ data: res })
    }
    if (resource === 'assistant-query' && method === 'POST') {
      let snapshot: { db: Tables; me: Actor } | undefined
      await repository.run(false, (db) => {
        const row = db.Employees.find((e) => e.active && (mode === 'demo' ? e.id === uid : e.uid === uid))
        requireThat(row, 'Tài khoản chưa được cấp quyền hoặc đã ngừng hoạt động.', 403)
        assertSessionValid(row)
        snapshot = {
          db,
          me: { id: row.id, name: row.name, email: row.email, role: row.role },
        }
      })
      requireThat(snapshot, 'Không đọc được dữ liệu vận hành.', 503)
      const res = await queryExecutiveAssistant(snapshot.db, snapshot.me, body, clock().toISOString())
      return c.json({ data: res })
    }
    if (resource === 'pending' && !id) {
      requireThat(method === 'GET' || method === 'POST', 'Phương thức không được hỗ trợ.', 404)
      const state = options.pending
        ? await options.pending.inspect()
        : {
            id: null as string | null,
            committed: false,
            db: await repository.run(false, (db) => db),
          }
      const row = state.db.Employees.find((e) => e.active && (mode === 'demo' ? e.id === uid : e.uid === uid))
      requireThat(row, 'Tài khoản chưa được cấp quyền hoặc đã ngừng hoạt động.', 403)
      assertSessionValid(row)
      requireThat(row.role === 'OWNER', 'Chỉ chủ quán có thể xử lý khóa đối soát.', 403)
      if (method === 'GET')
        return c.json({
          data: {
            pendingId: state.id,
            committed: state.committed,
            fenced: Boolean(state.fenced),
            guardId: state.guardId ?? null,
          },
        })
      const input = z
        .object({ id: z.string().min(1), confirm: z.literal(true), recover: z.boolean().optional() })
        .parse(body)
      if (state.fenced && input.recover && options.pending?.recover && state.id === input.id) {
        const res = await options.pending.recover(input.id)
        if (!res.recovered) throw new Problem(409, 'CONFLICT', 'Không có khóa đối soát phù hợp để phục hồi.')
        return c.json({ data: { cleared: true, recovered: true, committed: res.committed, id: input.id } })
      }
      if (!options.pending || !state.id || state.id !== input.id || state.committed) {
        throw new Problem(
          409,
          'CONFLICT',
          state.committed
            ? 'Giao dịch đã được ghi trên Google Sheets, hãy tải lại dữ liệu.'
            : 'Không có khóa đối soát phù hợp để xóa.',
        )
      }
      const cleared = await options.pending.clear(input.id)
      if (!cleared) throw new Problem(409, 'CONFLICT', 'Không có khóa đối soát phù hợp để xóa.')
      return c.json({ data: { cleared: true, id: input.id } })
    }
    const output = await repository.run(write, async (db) => {
      const row = db.Employees.find((e) => e.active && (mode === 'demo' ? e.id === uid : e.uid === uid))
      requireThat(row, 'Tài khoản chưa được cấp quyền hoặc đã ngừng hoạt động.', 403)
      assertSessionValid(row)
      const me: Actor = { id: row.id, name: row.name, email: row.email, role: row.role }
      if (write) {
        const path = `${method} ${resource}${id ? `/${id}` : ''}`
        const operationId = op
          ? `v2:${Array.from(
              new Uint8Array(
                await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([me.id, op]))),
              ),
            )
              .map((x) => x.toString(16).padStart(2, '0'))
              .join('')}`
          : ''
        const employeeCredentials =
          resource === 'employees' && method === 'POST' ? employeeCredentialsInput.parse(body) : undefined
        const encoded = JSON.stringify(body, (key, value) =>
          employeeCredentials && key === 'password' ? undefined : value,
        )
        const digest = async (text: string) =>
          Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))
            .map((x) => x.toString(16).padStart(2, '0'))
            .join('')
        const hash = `v2:${await digest(canonicalJson(JSON.parse(encoded)))}`
        const legacyHash = await digest(encoded)
        const previous = operationId
          ? (db.Operations.find((x) => x.id === operationId && x.employeeId === me.id) ??
            db.Operations.find((x) => x.id === `${me.id}_${op}` && x.employeeId === me.id))
          : undefined
        if (previous) {
          assertWriteAuthorized(db, me, method as 'POST' | 'PATCH' | 'DELETE', resource, id, body, mode)
          requireThat(
            previous.action === path && (previous.request === hash || previous.request === legacyHash),
            'Mã thao tác đã dùng cho yêu cầu khác.',
          )
          return previous.result
        }
        const methods = writeRoutes[resource as keyof typeof writeRoutes] ?? []
        requireThat(
          methods.includes(method as never) ||
            (method === 'POST' && ['demo-reset', 'restore', 'jobs'].includes(resource)) ||
            (method === 'POST' && resource === 'sessions' && id === 'revoke'),
          'Thao tác không tồn tại.',
          404,
        )
        const deleteEmployee =
          resource === 'account-delete' ? db.Employees.find((employee) => employee.id === id) : undefined
        const employeeUid = deleteEmployee?.uid
        const personalImages =
          resource === 'account-delete'
            ? [
                deleteEmployee?.avatarUrl,
                ...db.ChecklistResults.filter((entry) => entry.employeeId === id).map(
                  (entry) => entry.evidenceUrl,
                ),
              ].filter((url): url is string => Boolean(url))
            : []
        const result = mutate(db, { method, resource, id, body, me, clock: now, ip, mode })
        const imagesToRemove: string[] = []
        if (resource === 'account-delete') {
          const remaining = JSON.stringify(db)
          for (const url of new Set(personalImages)) {
            const match = /^\/api\/v1\/uploads\/([A-Za-z0-9_.-]{1,120})$/.exec(url)
            if (!match || remaining.includes(url)) continue
            requireThat(uploads.remove, 'Chưa cấu hình xóa ảnh nhân viên.', 503)
            imagesToRemove.push(match[1])
          }
        }
        if (mode === 'production' && resource === 'account-delete' && employeeUid) {
          requireThat(options.removeEmployeeIdentity, 'Chưa cấu hình xóa tài khoản Firebase.', 503)
          await options.removeEmployeeIdentity(employeeUid)
        }
        for (const fileId of imagesToRemove) await uploads.remove?.(fileId)
        if (mode === 'production' && resource === 'employees') {
          const employee = result as Tables['Employees'][number]
          if (employeeCredentials?.password)
            requireThat(employee.active, 'Tài khoản cấp trực tiếp phải ở trạng thái hoạt động.')
          if (employee.active && !employee.uid) {
            requireThat(options.provisionEmployee, 'Chưa cấu hình tạo tài khoản Firebase.', 503)
            const employeeUid = await (employeeCredentials?.password
              ? options.provisionEmployee(employee.email, employee.name, employeeCredentials.password)
              : options.provisionEmployee(employee.email, employee.name))
            requireThat(
              employeeUid && !db.Employees.some((other) => other.uid === employeeUid),
              'Tài khoản đăng nhập đã được sử dụng.',
              409,
            )
            employee.uid = employeeUid
          }
        }
        if (operationId && resource !== 'demo-reset' && resource !== 'restore')
          db.Operations.push({
            id: operationId,
            version: 1,
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
            employeeId: me.id,
            action: path,
            request: hash,
            result: JSON.parse(JSON.stringify(result)),
          })
        return result
      }
      const today = vietnamDay(now)
      if (resource === 'me') {
        const settings = db.Settings[0]
        const clientIp = ip ? normalizeIp(ip) : undefined
        return {
          ...me,
          needsLocation: !!settings?.gpsEnabled,
          needsNetwork: !!settings?.networkEnabled,
          ...(allowed(db, me, 'settings') && clientIp
            ? { clientIp, suggestedIp: suggestAllowedIp(clientIp) }
            : {}),
        }
      }
      if (resource === 'payroll-preview') {
        const period = db.PayrollPeriods.find((row) => row.id === id)
        requireThat(period, 'Không tìm thấy kỳ lương.', 404)
        const canViewAll = allowed(db, me, 'payroll')
        if (period.status === 'CONFIRMED' || period.status === 'PAID')
          return {
            kind: 'SNAPSHOT',
            rows: db.PayrollDetails.filter(
              (row) => row.periodId === period.id && (canViewAll || row.employeeId === me.id),
            ),
          }
        const employeeIds = canViewAll ? [...new Set(db.Attendance.map((row) => row.employeeId))] : [me.id]
        return {
          kind: 'PREVIEW',
          rows: previewPayroll(db.Attendance, db.SalaryRates, period, employeeIds, db.Shifts),
        }
      }
      if (resource === 'inventory-reconcile') {
        requireThat(
          allowed(db, me, 'ingredients.edit') || allowed(db, me, 'work'),
          'Bạn không có quyền đối soát kho.',
          403,
        )
        return reconcileInventoryCache(db)
      }
      if (resource === 'batch-reconcile') {
        requireThat(
          allowed(db, me, 'ingredients.edit') || allowed(db, me, 'work'),
          'Bạn không có quyền đối soát lô.',
          403,
        )
        return reconcileBatches(db, now.toISOString())
      }
      if (resource === 'reports-v25') {
        const kind = id ?? 'inventory'
        const q = c.req.query()
        if (kind === 'movements' && repository.readPage && !q.from && !q.to && !q.group) {
          requireThat(
            allowed(db, me, 'reports') || allowed(db, me, 'ingredients.edit') || allowed(db, me, 'work'),
            'Bạn không có quyền xem sổ biến động kho.',
            403,
          )
          const { page, limit } = pagination.parse(q)
          return repository.readPage('InventoryMovements', { page, limit })
        }
        return buildV25Report(db, me, kind, q)
      }
      if (resource === 'ops-overview') {
        requireThat(
          allowed(db, me, 'reports') || allowed(db, me, 'work'),
          'Bạn không có quyền xem tổng quan vận hành.',
          403,
        )
        return buildOpsOverview(db, now.toISOString())
      }
      if (resource === 'payslips') {
        const periodId = id ?? c.req.query('periodId') ?? db.PayrollPeriods[0]?.id ?? ''
        const employeeId = c.req.query('employeeId') ?? me.id
        return getEmployeePayslip(db, me, periodId, employeeId)
      }
      if (resource === 'payroll-advances') {
        const canViewAll = allowed(db, me, 'payroll')
        const employeeId = c.req.query('employeeId')
        if (employeeId && employeeId !== me.id && !canViewAll) {
          throw new Problem(403, 'FORBIDDEN', 'Bạn không có quyền xem tạm ứng của nhân viên khác.')
        }
        return db.PayrollTransactions.filter(
          (t) =>
            t.txType === 'ADVANCE' &&
            (canViewAll ? !employeeId || t.employeeId === employeeId : t.employeeId === me.id),
        )
      }
      if (resource === 'dashboard') {
        requireThat(allowed(db, me, 'reports'), 'Bạn không có quyền xem báo cáo.', 403)
        const filter = dashboardFilter.parse(c.req.query())
        const range = filter.from || filter.to ? historyRange.parse(filter) : undefined
        const end = range?.to ?? today
        const days = range
          ? Math.floor((Date.parse(range.to) - Date.parse(range.from)) / 86400000) + 1
          : filter.days
        return dashboard(db, end, days, filter.employee, now, filter.shiftId, allowed(db, me, 'payroll'))
      }
      if (resource === 'roles')
        return {
          roles: db.Roles,
          permissions:
            me.role === 'OWNER' || allowed(db, me, 'settings.roles')
              ? db.Permissions
              : db.Permissions.filter((x) => x.role === me.role),
        }
      if (resource === 'devices')
        return db.Devices.filter((x) => x.employeeId === me.id).map(({ id, label, active, version }) => ({
          id,
          label,
          active,
          version,
        }))
      if (resource === 'exports') {
        const kind = id ?? 'attendance'
        if (kind === 'backup') {
          requireThat(allowed(db, me, 'settings.backup'), 'Bạn không có quyền sao lưu.', 403)
          return new Response(JSON.stringify({ ...db, Devices: [] }), {
            headers: {
              'Content-Type': 'application/json',
              'Content-Disposition': 'attachment; filename="cung-tea-backup.json"',
            },
          })
        }
        if (kind === 'inventory-v25' || kind === 'movements' || kind === 'cogs') {
          const tabs = buildV25ExcelTabs(db, me, kind, c.req.query())
          const bytes = xlsx(tabs)
          return new Response(Uint8Array.from(bytes).buffer, {
            headers: {
              'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'Content-Disposition': `attachment; filename="cung-tea-${kind}.xlsx"`,
            },
          })
        }
        requireThat(
          ['attendance', 'payroll', 'stock', 'checklist', 'summary'].includes(kind),
          'Loại báo cáo không hợp lệ.',
          404,
        )
        const view = workspace(db, me, now, mode)
        if (kind !== 'payroll')
          requireThat(allowed(db, me, 'reports'), 'Bạn không có quyền xuất báo cáo.', 403)
        const filter = exportFilter.parse(c.req.query())
        const range = filter.from || filter.to ? historyRange.parse(filter) : undefined
        const end = range?.to ?? today
        const first = range?.from ?? (filter.days ? addDays(today, 1 - filter.days) : undefined)
        const rangeDays = first ? Math.floor((Date.parse(end) - Date.parse(first)) / 86400000) + 1 : 7
        if (kind === 'summary') {
          const includePayroll = allowed(db, me, 'payroll')
          const summary = dashboard(db, end, rangeDays, filter.employee, now, filter.shiftId, includePayroll)
          const analytics = summary.analytics
          const tabs = [
            {
              name: 'Tổng quan',
              rows: [
                ['Chỉ số', 'Giá trị'],
                ['Giờ công trong kỳ', summary.hours],
                ...(includePayroll ? [['Lương cơ bản ước tính', summary.payroll]] : []),
                ['Số nhân viên hoạt động', analytics?.employees.active ?? 0],
                ['Số ca trong kỳ', analytics?.shifts.total ?? 0],
                ['Tỷ lệ đủ người (%)', analytics?.shifts.fillRate ?? 0],
                ['Tỷ lệ checklist (%)', analytics?.checklist.rate ?? 0],
                ['Số báo cáo nguyên liệu', analytics?.stock.reports ?? 0],
              ],
            },
            {
              name: 'Nhân viên',
              rows: [
                ['Mã NV', 'Họ và tên', 'Chức vụ', 'Trạng thái'],
                ...db.Employees.map((e) => [
                  e.code ?? '',
                  e.name,
                  e.role,
                  e.active ? 'Đang hoạt động' : e.employmentStatus === 'LEFT' ? 'Đã nghỉ' : 'Tạm khóa',
                ]),
              ],
            },
            ...(includePayroll
              ? [
                  {
                    name: 'Tiền lương',
                    rows: [
                      ['Nhân viên', 'Số ca', 'Giờ công', 'Lương cơ bản ước tính'],
                      ...(analytics?.payroll.byEmployee ?? []).map((row) => [
                        row.name,
                        row.shifts,
                        row.hours,
                        row.pay,
                      ]),
                    ],
                  },
                ]
              : []),
            {
              name: 'Checklist',
              rows: [
                ['Ngày', 'Ca làm', 'Công việc', 'Trạng thái', 'Người thực hiện', 'Ghi chú'],
                ...activeShifts(db)
                  .filter(
                    (s) =>
                      (!first || (s.date >= first && s.date <= end)) &&
                      (!filter.shiftId || s.id === filter.shiftId),
                  )
                  .flatMap((s) =>
                    tasksFor(db, s).map((item) => {
                      const res = db.ChecklistResults.find((r) => r.shiftId === s.id && r.itemId === item.id)
                      const empName = res
                        ? (db.Employees.find((e) => e.id === res.employeeId)?.name ?? res.employeeId)
                        : ''
                      const statusLabel = res
                        ? res.status
                        : s.endsAt <= now.toISOString()
                          ? 'BACKLOG'
                          : item.dueTime && checklistDue(s, item.dueTime) <= now.toISOString()
                            ? 'OVERDUE'
                            : 'PENDING'
                      return [s.date, s.name, item.name, statusLabel, empName, res?.note ?? '']
                    }),
                  ),
              ],
            },
          ]
          const bytes = xlsx(tabs)
          return new Response(Uint8Array.from(bytes).buffer, {
            headers: {
              'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'Content-Disposition': 'attachment; filename="cung-tea-summary.xlsx"',
            },
          })
        }
        if (kind === 'checklist') {
          const rows = activeShifts(db)
            .filter(
              (s) =>
                (!first || (s.date >= first && s.date <= end)) &&
                (!filter.shiftId || s.id === filter.shiftId),
            )
            .flatMap((s) =>
              tasksFor(db, s).map((item) => {
                const res = db.ChecklistResults.find((r) => r.shiftId === s.id && r.itemId === item.id)
                if (filter.employee && res?.employeeId !== filter.employee) return null
                const empName = res
                  ? (db.Employees.find((e) => e.id === res.employeeId)?.name ?? res.employeeId)
                  : ''
                return [
                  s.date,
                  s.name,
                  item.name,
                  res?.status ?? (s.endsAt <= now.toISOString() ? 'BACKLOG' : 'PENDING'),
                  empName,
                  res?.note ?? '',
                  res?.evidenceUrl ?? '',
                ]
              }),
            )
          const bytes = xlsx([
            {
              name: 'Checklist',
              rows: [
                ['Ngày', 'Ca làm', 'Công việc', 'Trạng thái', 'Người thực hiện', 'Ghi chú', 'Minh chứng'],
                ...rows.filter((r): r is string[] => r !== null),
              ],
            },
          ])
          return new Response(Uint8Array.from(bytes).buffer, {
            headers: {
              'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'Content-Disposition': 'attachment; filename="cung-tea-checklist.xlsx"',
            },
          })
        }
        const allowedRows = (type: string) =>
          type === 'payroll' ? view.payroll : type === 'stock' ? view.stock : view.attendance
        const records = allowedRows(kind).filter((row) => {
          const report = 'reportId' in row ? db.StockReports.find((r) => r.id === row.reportId) : undefined
          const attendance =
            'attendanceId' in row ? db.Attendance.find((a) => a.id === row.attendanceId) : undefined
          const rowEmployee = 'employeeId' in row ? row.employeeId : report?.employeeId
          const rowShift = 'shiftId' in row ? row.shiftId : (report?.shiftId ?? attendance?.shiftId)
          if (filter.employee && rowEmployee !== filter.employee) return false
          if (filter.shiftId && rowShift !== filter.shiftId) return false
          const rowDate =
            'date' in row
              ? row.date
              : 'inAt' in row
                ? (db.Shifts.find((s) => s.id === row.shiftId)?.date ?? vietnamDay(row.inAt))
                : db.StockReports.find((r) => r.id === row.reportId)?.date
          return !first || (!!rowDate && rowDate >= first && rowDate <= end)
        })
        const cols = Object.keys(records[0] ?? { id: '' }).filter(
          (k) => !['version', 'updatedAt', 'createdAt'].includes(k),
        )
        const bytes = xlsx([
          { name: 'Cưng Tea', rows: [cols, ...records.map((x) => cols.map((k) => Reflect.get(x, k)))] },
        ])
        return new Response(Uint8Array.from(bytes).buffer, {
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="cung-tea-${kind}.xlsx"`,
          },
        })
      }
      const params = c.req.query()
      const range =
        !id &&
        historyResources.some((entry) => entry === resource) &&
        (params.from !== undefined || params.to !== undefined)
          ? historyRange.parse(params)
          : undefined
      const view = workspace(db, me, now, mode, resource === 'shifts' ? range?.from : undefined)
      if (resource === 'workspace') return view
      if (resource === 'shift-registrations')
        return db.ShiftRegistrations.filter((x) => allowed(db, me, 'shifts') || x.employeeId === me.id)
      const prop = resources[resource as keyof typeof resources]
      requireThat(prop, 'Không tìm thấy dữ liệu.', 404)
      const items = view[prop]
      requireThat(items !== undefined, 'Bạn không có quyền xem dữ liệu.', 403)
      if (id) {
        requireThat(Array.isArray(items), 'Không tìm thấy bản ghi.', 404)
        const row = items.find((x) => x.id === id)
        requireThat(row, 'Không tìm thấy bản ghi.', 404)
        return row
      }
      if (!Array.isArray(items)) return items
      const { page, limit } = pagination.parse(params)
      const dates = range && new Map(db.Shifts.map((shift) => [shift.id, shift.date]))
      const attendanceShifts =
        range && resource === 'attendance-requests'
          ? new Map(db.Attendance.map((event) => [event.id, event.shiftId]))
          : undefined
      const matched =
        range && dates
          ? items.filter((item) => {
              const date =
                'date' in item
                  ? item.date
                  : 'shiftId' in item
                    ? dates.get(
                        item.shiftId ??
                          ('attendanceId' in item ? attendanceShifts?.get(item.attendanceId ?? '') : '') ??
                          '',
                      )
                    : 'attendanceId' in item
                      ? dates.get(attendanceShifts?.get(item.attendanceId ?? '') ?? '')
                      : undefined
              return !!date && date >= range.from && date <= range.to
            })
          : items
      return { items: matched.slice((page - 1) * limit, page * limit), total: matched.length, page, limit }
    })
    if (write) options.afterWrite?.()
    return output instanceof Response ? output : c.json({ data: output })
  })
  return app
}
