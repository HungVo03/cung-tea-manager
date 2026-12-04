import { z } from 'zod'

export const roles = ['OWNER', 'MANAGER', 'EMPLOYEE'] as const
export const roleSchema = z.enum(roles)
export type Role = z.infer<typeof roleSchema>
const id = z.string().min(1).max(160)
export const name = z.string().trim().min(1).max(150)
export const note = z.string().max(1000)
export const day = z.iso.date()
export const instant = z.iso.datetime()
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const count = z.number().int().nonnegative()
const money = z.number().int().min(-1e9).max(1e9)
const positive = count.min(1)
const base = z.object({ id, version: positive, createdAt: instant, updatedAt: instant })
import { permissions } from './permissions.ts'
export { permissions } from './permissions.ts'
export const stockStatuses = ['ENOUGH', 'LOW', 'OUT', 'BAD'] as const
export const employeeInput = z.object({
  name,
  email: z.email(),
  phone: z.string().max(30),
  role: roleSchema,
  active: z.boolean(),
  uid: z.string().max(128).optional(),
})
export const templateInput = z
  .object({ name, start: clock, end: clock, capacity: positive.max(50), active: z.boolean() })
  .refine((v) => v.start !== v.end, 'Giờ bắt đầu và kết thúc phải khác nhau')
export const ingredientInput = z.object({
  name,
  group: name,
  unit: name,
  minimum: z.number().nonnegative(),
  active: z.boolean(),
})
export const settingsInput = z.object({
  name,
  address: note,
  lateGrace: count.max(120),
  registrationDays: positive.max(60),
  checkoutReminder: z.boolean(),
  autoSchedule: z.boolean(),
  gpsEnabled: z.boolean(),
  networkEnabled: z.boolean(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  radius: positive.max(10000),
  allowedIps: z.array(z.ipv4()).max(100),
})
export const detailInput = z.object({
  ingredientId: id,
  quantity: z.number().nonnegative(),
  good: z.boolean(),
  note,
})
export const entities = {
  Employees: base.extend(employeeInput.shape),
  Roles: base.extend({ code: roleSchema, name }),
  Permissions: base.extend({ role: roleSchema, key: z.enum(permissions), enabled: z.boolean() }),
  Devices: base.extend({ employeeId: id, label: name, token: z.string().max(4096), active: z.boolean() }),
  ShiftTemplates: base.extend({ name, start: clock, end: clock, capacity: positive, active: z.boolean() }),
  Shifts: base.extend({
    templateId: id,
    name,
    date: day,
    startsAt: instant,
    endsAt: instant,
    opensAt: instant,
    closesAt: instant,
    capacity: positive,
  }),
  ShiftRegistrations: base.extend({
    shiftId: id,
    employeeId: id,
    status: z.enum(['CONFIRMED', 'WAITING', 'CANCELLED']),
  }),
  Attendance: base.extend({
    shiftId: id,
    employeeId: id,
    inAt: instant,
    outAt: instant.nullable(),
    breakMinutes: count,
    minutes: count,
    late: count,
    early: count,
  }),
  AttendanceRequests: base.extend({
    attendanceId: id,
    employeeId: id,
    inAt: instant,
    outAt: instant,
    breakMinutes: count,
    reason: name,
    status: z.enum(['PENDING', 'APPROVED', 'REJECTED']),
    reviewedBy: id.optional(),
  }),
  SalaryRates: base.extend({ employeeId: id, effective: day, hourly: money.nonnegative() }),
  PayrollPeriods: base.extend({
    name,
    from: day,
    to: day,
    status: z.enum(['ESTIMATED', 'CONFIRMED', 'PAID']),
  }),
  PayrollDetails: base.extend({
    periodId: id,
    employeeId: id,
    attendanceId: id,
    date: day,
    minutes: count,
    hourly: money.nonnegative(),
    basePay: money.nonnegative(),
    allowance: money.nonnegative(),
    bonus: money.nonnegative(),
    adjustment: money,
    total: money,
  }),
  ChecklistTemplates: base.extend({ templateId: id, name, active: z.boolean() }),
  ChecklistItems: base.extend({ checklistId: id, name, active: z.boolean() }),
  ChecklistResults: base.extend({
    shiftId: id,
    itemId: id,
    employeeId: id,
    status: z.enum(['DONE', 'ISSUE']),
    note,
  }),
  Ingredients: base.extend(ingredientInput.shape),
  StockReports: base.extend({ shiftId: id, employeeId: id, date: day }),
  StockReportDetails: base.extend({ reportId: id, ...detailInput.shape, status: z.enum(stockStatuses) }),
  Notifications: base.extend({
    employeeId: id,
    title: name,
    body: note,
    page: z.enum(['today', 'shifts', 'history', 'work', 'more']),
    read: z.boolean(),
  }),
  Settings: base.extend(settingsInput.shape),
  AuditLogs: base.extend({ employeeId: id, action: name, subject: id, detail: note }),
  Operations: base.extend({ employeeId: id, action: name, request: z.string(), result: z.json() }),
  ScheduledJobs: base.extend({ key: id, slot: id, status: z.enum(['DONE', 'FAILED']) }),
} as const
export type Tables = { -readonly [K in keyof typeof entities]: z.infer<(typeof entities)[K]>[] }
export type Table = keyof Tables
export const tableNames = Object.keys(entities) as Table[]
export const databaseSchema = z.object(
  Object.fromEntries(tableNames.map((key) => [key, z.array(entities[key])])) as {
    [K in Table]: z.ZodArray<(typeof entities)[K]>
  },
)
export type Actor = Pick<Tables['Employees'][number], 'id' | 'name' | 'email' | 'role'>
export type ShiftView = Tables['Shifts'][number] & {
  registered: number
  mine?: Tables['ShiftRegistrations'][number]['status']
  team?: string[]
}
export type Dashboard = {
  working: number
  late: number
  understaffed: number
  hours: number
  payroll: number
  progress: number
  warnings: number
  pending: number
  chart: { date: string; hours: number; late: number }[]
}
export type Workspace = {
  me: Actor
  mode: 'demo' | 'production'
  today: string
  now: string
  shifts: ShiftView[]
  employees: Tables['Employees']
  templates: Tables['ShiftTemplates']
  attendance: Tables['Attendance']
  requests: Tables['AttendanceRequests']
  rates: Tables['SalaryRates']
  periods: Tables['PayrollPeriods']
  payroll: Tables['PayrollDetails']
  checklists: Tables['ChecklistTemplates']
  items: Tables['ChecklistItems']
  results: Tables['ChecklistResults']
  ingredients: Tables['Ingredients']
  reports: Tables['StockReports']
  stock: Tables['StockReportDetails']
  notifications: Tables['Notifications']
  settings?: Tables['Settings'][number]
  dashboard?: Dashboard
  permissions: Tables['Permissions']
  audit: Tables['AuditLogs']
}
export type ApiResult<T> = { data: T } | { error: { code: string; message: string } }
export const inputs = {
  employees: employeeInput,
  'shift-templates': templateInput,
  shifts: z.object({ templateId: id, date: day, capacity: positive.max(50).optional() }),
  'shift-registrations': z.object({ shiftId: id, employeeId: id.optional(), cancel: z.boolean().optional() }),
  'attendance-events': z.object({
    shiftId: id,
    action: z.enum(['in', 'out']),
    breakMinutes: count.max(720).default(0),
    location: z
      .object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) })
      .optional(),
  }),
  'attendance-requests': z.object({
    attendanceId: id,
    inAt: instant,
    outAt: instant,
    breakMinutes: count.max(720),
    reason: name,
  }),
  'salary-rates': z.object({ employeeId: id, effective: day, hourly: money.nonnegative() }),
  'payroll-periods': z
    .object({ name, from: day, to: day })
    .refine((v) => v.from <= v.to, 'Khoảng ngày không hợp lệ'),
  checklists: z.object({ templateId: id, name, items: z.array(name).min(1).max(30) }),
  'checklist-results': z.object({ shiftId: id, itemId: id, status: z.enum(['DONE', 'ISSUE']), note }),
  ingredients: ingredientInput,
  'stock-reports': z.object({ shiftId: id, items: z.array(detailInput).min(1).max(200) }),
  devices: z.object({ label: name, token: z.string().min(1).max(4096), active: z.boolean() }),
  settings: settingsInput,
} as const
export type InputMap = { [K in keyof typeof inputs]: z.input<(typeof inputs)[K]> }
export const apiGroups = [
  'me',
  'employees',
  'roles',
  'shift-templates',
  'shifts',
  'shift-registrations',
  'attendance-events',
  'attendance-requests',
  'salary-rates',
  'payroll-periods',
  'checklists',
  'checklist-results',
  'ingredients',
  'stock-reports',
  'notifications',
  'devices',
  'dashboard',
  'exports',
  'settings',
] as const
