import { z } from 'zod'
import {
  accountLogin,
  accountRegistration,
  actorSchema,
  apiGroups,
  configSchema,
  dashboardFilter,
  dashboardSchema,
  databaseSchema,
  entities,
  exportFilter,
  extraInputs,
  historyRange,
  inputs,
  pagination,
  patchInputs,
  workspaceSchema,
  versionInput,
  stockCountTemplatesInput,
  stockCountTemplateSchema,
} from '../../../packages/contracts/src/index.ts'

export const prefix = '/api/v1'
export const resources = {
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

export const historyResources = [
  'shifts',
  'attendance-events',
  'attendance-requests',
  'checklist-results',
  'stock-reports',
] as const
const apiError = z.object({ error: z.object({ code: z.string(), message: z.string() }) })
const authorization = [{ bearer: [] }]
const errors = {
  default: { description: 'Lỗi', content: { 'application/json': { schema: jsonSchema(apiError) } } },
}
const pathId = { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
const idempotency = { name: 'Idempotency-Key', in: 'header', schema: { type: 'string', maxLength: 100 } }
const queryParams = (fields: Record<string, z.ZodType>) =>
  Object.entries(fields).map(([name, schema]) => ({ name, in: 'query', schema: jsonSchema(schema, 'input') }))
const listParams = queryParams(pagination.shape)
const dateParams = queryParams(historyRange.shape)
const format = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

function jsonSchema(schema: z.ZodType, io: 'input' | 'output' = 'output') {
  const { $schema, ...result } = z.toJSONSchema(schema, { io })
  return result
}
function read(data: z.ZodType, parameters: unknown[] = [], security = authorization) {
  return {
    parameters,
    security,
    responses: {
      ...errors,
      '200': {
        description: 'Thành công',
        content: { 'application/json': { schema: jsonSchema(z.object({ data })) } },
      },
    },
  }
}
function write(input: z.ZodType, output: z.ZodType, parameters: unknown[] = []) {
  return {
    ...read(output, [...parameters, idempotency]),
    requestBody: { required: true, content: { 'application/json': { schema: jsonSchema(input, 'input') } } },
  }
}
const device = entities.Devices.pick({ id: true, label: true, active: true })
const resourceSchemas = {
  me: actorSchema.extend({
    needsLocation: z.boolean(),
    needsNetwork: z.boolean().optional(),
    clientIp: z.string().optional(),
    suggestedIp: z.string().optional(),
  }),
  roles: z.object({ roles: z.array(entities.Roles), permissions: z.array(entities.Permissions) }),
  devices: z.array(device.extend({ version: entities.Devices.shape.version })),
  'shift-registrations': z.array(entities.ShiftRegistrations),
  dashboard: dashboardSchema,
} as const
const writeResults = {
  roles: z.object({ updated: z.literal(true) }),
  shifts: entities.Shifts,
  'shift-registrations': entities.ShiftRegistrations,
  notifications: z.object({ sent: z.literal(true) }),
  devices: device,
} as const
const exportOperation = (withKind: boolean) => ({
  security: authorization,
  parameters: [
    ...(withKind
      ? [
          {
            name: 'kind',
            in: 'path',
            required: true,
            schema: {
              type: 'string',
              enum: ['backup', 'attendance', 'payroll', 'stock', 'checklist', 'summary'],
            },
          },
        ]
      : []),
    ...queryParams(exportFilter.shape),
  ],
  responses: {
    ...errors,
    '200': {
      description: 'Báo cáo Excel hoặc bản sao JSON (backup)',
      content: {
        [format]: { schema: { type: 'string', format: 'binary' } },
        ...(withKind ? { 'application/json': { schema: jsonSchema(databaseSchema) } } : {}),
      },
    },
  },
})

export function openapi() {
  const paths: Record<string, Record<string, unknown>> = {}
  for (const group of apiGroups) {
    const path = `${prefix}/${group}`
    if (group === 'exports') {
      paths[path] = { get: exportOperation(false) }
      paths[`${path}/{kind}`] = { get: exportOperation(true) }
      continue
    }
    const prop = resources[group as keyof typeof resources]
    const schema = prop ? workspaceSchema.shape[prop] : resourceSchemas[group as keyof typeof resourceSchemas]
    const paginated = !!prop && schema instanceof z.ZodArray
    const record =
      schema instanceof z.ZodArray
        ? schema.element
        : schema instanceof z.ZodOptional
          ? schema.unwrap()
          : schema
    const query = paginated
      ? [...listParams, ...(historyResources.some((name) => name === group) ? dateParams : [])]
      : group === 'dashboard'
        ? queryParams(dashboardFilter.shape)
        : []
    const collection = {
      get: read(
        paginated
          ? z.object({
              items: schema,
              total: z.number().int().nonnegative(),
              page: z.number().int().positive(),
              limit: z.number().int().positive(),
            })
          : group === 'settings'
            ? record
            : schema,
        query,
      ),
    } as Record<string, unknown>
    const item = paginated ? ({ get: read(record, [pathId]) } as Record<string, unknown>) : {}
    const patch = patchInputs[group as keyof typeof patchInputs]
    const post =
      group === 'notifications'
        ? extraInputs.broadcast
        : group === 'settings'
          ? undefined
          : inputs[group as keyof typeof inputs]
    const output = writeResults[group as keyof typeof writeResults] ?? record
    if (post) collection.post = write(post, output)
    if (patch) {
      if (group === 'settings') collection.patch = write(patch, record)
      else
        item.patch = write(
          patch,
          group === 'notifications'
            ? entities.Notifications
            : group === 'shift-registrations'
              ? entities.ShiftRegistrations
              : output,
          [pathId],
        )
    }
    if (group === 'checklists' || group === 'shifts' || group === 'ingredients')
      item.delete = read(output, [pathId, idempotency])
    paths[path] = collection
    if (Object.keys(item).length) paths[`${path}/{id}`] = item
  }
  const register = write(accountRegistration, z.object({ pending: z.literal(true) }))
  const login = write(accountLogin, z.object({ idToken: z.string(), refreshToken: z.string() }))
  Object.assign(paths, {
    [`${prefix}/me`]: {
      get: read(resourceSchemas.me),
      patch: write(patchInputs.me, entities.Employees),
    },
    [`${prefix}/workspace`]: { get: read(workspaceSchema) },
    [`${prefix}/stock-count-templates`]: {
      patch: write(stockCountTemplatesInput, z.object({ templates: z.array(stockCountTemplateSchema) })),
    },
    [`${prefix}/config`]: { get: read(configSchema, [], []) },
    [`${prefix}/account-registration`]: {
      post: {
        ...register,
        parameters: [],
        security: [],
        responses: { ...errors, '202': register.responses['200'] },
      },
    },
    [`${prefix}/account-login`]: { post: { ...login, parameters: [], security: [] } },
    [`${prefix}/account-deactivate/{id}`]: {
      post: write(versionInput, z.object({ deactivated: z.literal(true) }), [pathId]),
    },
    [`${prefix}/account-delete/{id}`]: {
      post: write(versionInput, z.object({ deleted: z.literal(true) }), [pathId]),
    },
    [`${prefix}/openapi.json`]: {
      get: {
        security: [],
        responses: {
          '200': {
            description: 'Tài liệu OpenAPI',
            content: {
              'application/json': {
                schema: { type: 'object', required: ['openapi', 'info', 'paths'] },
              },
            },
          },
        },
      },
    },
    [`${prefix}/shift-registrations/bulk`]: {
      post: write(extraInputs['shift-registrations/bulk'], z.array(entities.ShiftRegistrations)),
    },
    [`${prefix}/stock-batches`]: {
      post: write(
        inputs['stock-batches'],
        z.object({
          report: entities.StockReports,
          updated: z.array(entities.StockReportDetails),
          alerts: z.number().int().nonnegative(),
          resolvedCount: z.number().int().nonnegative(),
        }),
      ),
    },
    [`${prefix}/shifts/generate`]: {
      post: write(extraInputs['shifts/generate'], z.object({ created: z.number().int() })),
    },
    [`${prefix}/notifications/all`]: {
      patch: write(extraInputs['notifications/all'], z.object({ read: z.literal(true) })),
    },
    [`${prefix}/jobs`]: { post: write(extraInputs.jobs, z.object({ count: z.number().int() })) },
    [`${prefix}/demo-reset`]: {
      post: write(extraInputs['demo-reset'], z.object({ reset: z.literal(true) })),
    },
    [`${prefix}/restore`]: { post: write(extraInputs.restore, z.object({ restored: z.literal(true) })) },
    [`${prefix}/pending`]: {
      get: read(z.object({ pendingId: z.string().nullable(), committed: z.boolean() })),
      post: write(
        z.object({ id: z.string().min(1), confirm: z.literal(true) }),
        z.object({ cleared: z.literal(true), id: z.string() }),
      ),
    },
    [`${prefix}/uploads`]: {
      post: write(extraInputs.uploads, z.object({ id: z.string(), url: z.string() })),
    },
    [`${prefix}/uploads/{id}`]: {
      get: {
        security: [],
        parameters: [pathId],
        responses: {
          ...errors,
          '200': {
            description: 'Tệp ảnh đã tải lên',
            content: { 'image/*': { schema: { type: 'string', format: 'binary' } } },
          },
        },
      },
    },
    [`${prefix}/sessions/revoke`]: {
      post: write(
        extraInputs['sessions/revoke'],
        z.object({ revoked: z.literal(true), employeeId: z.string(), revokedAt: z.string() }),
      ),
    },
  })
  return {
    openapi: '3.1.0',
    info: { title: 'Cưng Tea Manager', version: '2.0.0' },
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
    paths,
  }
}
