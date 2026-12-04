import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { apiGroups, inputs, type Actor } from '../../../packages/contracts/src/index.ts'
import { addDays, vietnamDay } from './domain.ts'
import { xlsx } from './excel.ts'
import type { Repository } from './repository.ts'
import { mutate, Problem, requireThat, writeRoutes } from './services.ts'
import { allowed, dashboard, workspace } from './views.ts'

type Options = {
  repository: Repository
  mode: 'demo' | 'production'
  clock?: () => Date
  verify?: (token: string) => Promise<string>
  identity?: {
    apiKey: string
    push?: { apiKey: string; projectId: string; appId: string; messagingSenderId: string; vapidKey: string }
  }
  afterWrite?: () => void
  needLocation?: () => boolean
}
const prefix = '/api/v1'
const demoUsers = ['owner', 'manager', 'employee-1']
const resources = {
  employees: 'employees',
  'shift-templates': 'templates',
  shifts: 'shifts',
  'attendance-events': 'attendance',
  'attendance-requests': 'requests',
  'salary-rates': 'rates',
  'payroll-periods': 'periods',
  checklists: 'checklists',
  'checklist-results': 'results',
  ingredients: 'ingredients',
  'stock-reports': 'reports',
  notifications: 'notifications',
  settings: 'settings',
} as const
const errorSchema = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: { code: { type: 'string' }, message: { type: 'string' } },
      required: ['code', 'message'],
    },
  },
  required: ['error'],
}
const responses = {
  '200': {
    description: 'Thành công',
    content: {
      'application/json': { schema: { type: 'object', required: ['data'], properties: { data: {} } } },
    },
  },
  default: { description: 'Lỗi', content: { 'application/json': { schema: errorSchema } } },
}
function openapi() {
  const read = { security: [{ bearer: [] }], responses }
  const paths: Record<string, unknown> = {}
  for (const group of apiGroups) {
    const collection: Record<string, unknown> = { get: read }
    const methods = writeRoutes[group as keyof typeof writeRoutes] ?? []
    const schema = inputs[group as keyof typeof inputs]
    const write = {
      ...read,
      parameters: [{ name: 'Idempotency-Key', in: 'header', schema: { type: 'string', maxLength: 100 } }],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: schema ? z.toJSONSchema(schema, { io: 'input' }) : { type: 'object' },
          },
        },
      },
    }
    if (methods.includes('POST' as never)) collection.post = write
    paths[`${prefix}/${group}`] = collection
    if (methods.includes('PATCH' as never)) {
      paths[`${prefix}/${group}${group === 'settings' ? '' : '/{id}'}`] =
        group === 'settings'
          ? { ...collection, patch: write }
          : {
              get: {
                ...read,
                parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
              },
              patch: {
                ...write,
                parameters: [
                  ...write.parameters,
                  { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
                ],
                requestBody: {
                  required: true,
                  content: { 'application/json': { schema: { type: 'object' } } },
                },
              },
            }
    }
  }
  for (const path of ['workspace', 'config', 'openapi.json'])
    paths[`${prefix}/${path}`] = { get: path === 'workspace' ? read : { responses } }
  for (const path of ['shifts/generate', 'notifications/all', 'jobs', 'demo-reset', 'restore'])
    paths[`${prefix}/${path}`] = { [path === 'notifications/all' ? 'patch' : 'post']: read }
  paths[`${prefix}/exports/{kind}`] = {
    get: {
      ...read,
      parameters: [
        {
          name: 'kind',
          in: 'path',
          required: true,
          schema: { enum: ['backup', 'attendance', 'payroll', 'stock'] },
        },
      ],
    },
  }
  return {
    openapi: '3.1.0',
    info: { title: 'Cưng Tea Manager', version: '2.0.0' },
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
    paths,
  }
}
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
    if (error instanceof z.ZodError)
      return c.json(
        {
          error: {
            code: 'VALIDATION',
            message: `Dữ liệu không hợp lệ${error.issues[0]?.path.length ? ` (${error.issues[0].path.join('.')})` : ''}.`,
          },
        },
        400,
      )
    return c.json(
      { error: { code: 'UNAVAILABLE', message: 'Dịch vụ dữ liệu tạm thời không khả dụng. Hãy thử lại.' } },
      503,
    )
  })
  app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy đường dẫn.' } }, 404))
  app.get('/config', (c) => c.json({ data: { mode, identity: options.identity } }))
  app.get('/openapi.json', (c) => c.json(openapi()))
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
    const ip = mode === 'production' ? c.req.header('CF-Connecting-IP') : 'local'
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
    if (mode === 'demo') {
      uid = token.startsWith('demo-') ? token.slice(5) : ''
      requireThat(demoUsers.includes(uid), 'Phiên demo không hợp lệ.', 401)
    } else {
      requireThat(options.verify && options.identity, 'Firebase chưa được cấu hình.', 503)
      try {
        uid = await options.verify(token)
      } catch {
        throw new Problem(401, 'TOKEN', 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.')
      }
    }
    const method = c.req.method
    const write = method === 'POST' || method === 'PATCH'
    requireThat(write || method === 'GET', 'Phương thức không được hỗ trợ.', 404)
    const body: unknown = write
      ? await c.req.json().catch(() => {
          throw new Problem(400, 'JSON', 'Nội dung JSON không hợp lệ.')
        })
      : null
    const op = c.req.header('Idempotency-Key')
    requireThat(!op || /^[A-Za-z0-9_.-]{1,100}$/.test(op), 'Mã thao tác không hợp lệ.', 400)
    const output = await repository.run(write, async (db) => {
      const row = db.Employees.find((e) => e.active && (mode === 'demo' ? e.id === uid : e.uid === uid))
      requireThat(row, 'Tài khoản chưa được cấp quyền hoặc đã ngừng hoạt động.', 403)
      const me: Actor = { id: row.id, name: row.name, email: row.email, role: row.role }
      if (write) {
        const path = `${method} ${resource}${id ? `/${id}` : ''}`
        const operationId = op ? `${me.id}_${op}` : ''
        const encoded = JSON.stringify(body)
        const hash = Array.from(
          new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(encoded))),
        )
          .map((x) => x.toString(16).padStart(2, '0'))
          .join('')
        const previous = operationId ? db.Operations.find((x) => x.id === operationId) : undefined
        if (previous) {
          requireThat(
            previous.action === path && previous.request === hash,
            'Mã thao tác đã dùng cho yêu cầu khác.',
          )
          return previous.result
        }
        const methods = writeRoutes[resource as keyof typeof writeRoutes] ?? []
        requireThat(
          methods.includes(method as never) ||
            (method === 'POST' && ['demo-reset', 'restore', 'jobs'].includes(resource)),
          'Thao tác không tồn tại.',
          404,
        )
        const result = mutate(db, { method, resource, id, body, me, clock: now, ip, mode })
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
      if (resource === 'me') return { ...me, needsLocation: !!db.Settings[0]?.gpsEnabled }
      if (resource === 'dashboard') {
        requireThat(allowed(db, me, 'reports'), 'Bạn không có quyền xem báo cáo.', 403)
        const filter = z
          .object({
            days: z.coerce.number().int().min(1).max(31).default(7),
            employee: z.string().optional(),
          })
          .parse(c.req.query())
        return dashboard(db, today, filter.days, filter.employee)
      }
      if (resource === 'roles')
        return {
          roles: db.Roles,
          permissions:
            me.role === 'OWNER' ? db.Permissions : db.Permissions.filter((x) => x.role === me.role),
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
          requireThat(me.role === 'OWNER', 'Chỉ chủ quán có thể sao lưu.', 403)
          return new Response(JSON.stringify({ ...db, Devices: [] }), {
            headers: {
              'Content-Type': 'application/json',
              'Content-Disposition': 'attachment; filename="cung-tea-backup.json"',
            },
          })
        }
        requireThat(['attendance', 'payroll', 'stock'].includes(kind), 'Loại báo cáo không hợp lệ.', 404)
        const view = workspace(db, me, now, mode)
        if (kind === 'stock' || kind === 'attendance')
          requireThat(allowed(db, me, 'reports'), 'Bạn không có quyền xuất báo cáo.', 403)
        const allowedRows = (type: string) =>
          type === 'payroll' ? view.payroll : type === 'stock' ? view.stock : view.attendance
        const filter = z
          .object({
            days: z.coerce.number().int().min(1).max(31).optional(),
            employee: z.string().optional(),
          })
          .parse(c.req.query())
        const first = filter.days ? addDays(today, 1 - filter.days) : undefined
        const records = allowedRows(kind).filter((row) => {
          if ('employeeId' in row && filter.employee && row.employeeId !== filter.employee) return false
          const rowDate =
            'date' in row
              ? row.date
              : 'inAt' in row
                ? vietnamDay(row.inAt)
                : db.StockReports.find((r) => r.id === row.reportId)?.date
          return !first || (!!rowDate && rowDate >= first && rowDate <= today)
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
      const view = workspace(db, me, now, mode)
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
      const { page, limit } = z
        .object({
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(30),
        })
        .parse(c.req.query())
      return { items: items.slice((page - 1) * limit, page * limit), total: items.length, page, limit }
    })
    if (write) options.afterWrite?.()
    return output instanceof Response ? output : c.json({ data: output })
  })
  return app
}
