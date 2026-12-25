import { z } from 'zod'

export const roles = ['OWNER', 'MANAGER', 'EMPLOYEE'] as const
export const roleSchema = z.string().regex(/^[A-Z][A-Z0-9_]{1,39}$/)
export type Role = z.infer<typeof roleSchema>
export const accountPassword = z.string().min(8).max(128)
export const employeeCredentials = z.object({
  password: accountPassword.optional(),
})
export const accountRegistration = z.object({
  name: z.string().trim().min(1).max(150),
  email: z.email().max(254),
  password: accountPassword,
})
export const accountLogin = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(128),
})
const id = z.string().min(1).max(160)
export const name = z.string().trim().min(1).max(150)
export const note = z.string().max(1000)
export const day = z.iso.date()
export const instant = z.iso.datetime()
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
export function checklistDue(shift: { date: string; startsAt: string }, dueTime: string) {
  let due = Date.parse(`${shift.date}T${dueTime}:00+07:00`)
  if (due < Date.parse(shift.startsAt)) due += 86400000
  return new Date(due).toISOString()
}
const checklistScope = {
  applyFrom: day.optional(),
  applyTo: day.optional(),
  assignedEmployeeId: id.optional(),
}

export function checklistApplies(
  template: {
    active: boolean
    templateId: string
    applyFrom?: string
    applyTo?: string
    assignedEmployeeId?: string
  },
  shift: { templateId: string; date: string },
  employeeId?: string,
) {
  return (
    template.active &&
    template.templateId === shift.templateId &&
    (!template.applyFrom || template.applyFrom <= shift.date) &&
    (!template.applyTo || template.applyTo >= shift.date) &&
    (!employeeId || !template.assignedEmployeeId || template.assignedEmployeeId === employeeId)
  )
}
export function isDailyChecklist(template: { id: string }) {
  return template.id.startsWith('daily-')
}
export const stockBatchShiftId = (date: string) => `batch:${date}`
export const isStockBatchShiftId = (shiftId: string) => shiftId.startsWith('batch:')
const count = z.number().int().nonnegative()
const money = z.number().int().min(-1e9).max(1e9)
export const attendanceApprovalInput = z.object({
  version: count.min(1),
  minutes: count,
  intervals: z.array(z.object({ start: instant, end: instant })).max(100),
})
const positive = count.min(1)
const base = z.object({ id, version: positive, createdAt: instant, updatedAt: instant })
import { permissions } from './permissions.ts'
export { permissions } from './permissions.ts'
export const stockStatuses = ['ENOUGH', 'LOW', 'OUT', 'BAD'] as const
const mediaUrl = z
  .string()
  .max(2000)
  .regex(/^(https?:\/\/.+|\/api\/v1\/uploads\/[A-Za-z0-9_.-]+)$/i)
export const employeeInput = z.object({
  name,
  email: z.email(),
  phone: z.string().max(30),
  role: roleSchema,
  active: z.boolean(),
  uid: z.string().max(128).optional(),
  startedOn: day.optional(),
  avatarUrl: mediaUrl.optional(),
  notes: note.optional(),
  employmentStatus: z.enum(['ACTIVE', 'LOCKED', 'LEFT', 'PENDING']).optional(),
  code: z.string().trim().max(40).optional(),
})
export const templateInput = z
  .object({
    name,
    start: clock,
    end: clock,
    capacity: positive.max(50),
    active: z.boolean(),
    weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
    registrationDays: positive.max(60).optional(),
    closeBeforeMinutes: count.max(10080).optional(),
    allowedRoles: z.array(roleSchema).max(20).optional(),
    autoRepeat: z.boolean().optional(),
    note: note.optional(),
  })
  .refine((v) => v.start !== v.end, 'Giờ bắt đầu và kết thúc phải khác nhau')
export const itemTypes = ['RAW_MATERIAL', 'PREPARED_PRODUCT'] as const
export const replenishMethods = ['PURCHASE', 'PRODUCE'] as const
export const costStatuses = ['COMPLETE', 'INCOMPLETE', 'UNKNOWN'] as const

export const ingredientInput = z
  .object({
    name,
    group: name,
    unit: name,
    minimum: z.number().nonnegative(),
    active: z.boolean(),
    order: count.max(99999).optional(),
    code: z.string().trim().max(40).optional(),
    itemType: z.enum(itemTypes).optional(),
    imageUrl: z.string().max(2000).optional(),
    displayUnit: name.optional(),
    conversionFactor: z.number().positive().optional(),
    onHandQty: z.number().nonnegative().nullable().optional(),
    availableQty: z.number().nonnegative().nullable().optional(),
    targetQty: z.number().nonnegative().nullable().optional(),
    replenishMethod: z.enum(replenishMethods).optional(),
    defaultSupplier: z.string().trim().max(150).optional(),
    staffCountEnabled: z.boolean().optional(),
    staffWasteAllowed: z.boolean().optional(),
    trackBatch: z.boolean().optional(),
    defaultShelfLifeHours: z.number().int().positive().nullable().optional(),
    averageUnitCost: z.number().nonnegative().nullable().optional(),
    costStatus: z.enum(costStatuses).optional(),
    storageNote: note.optional(),
    abnormalDropPercent: z.number().min(1).max(100).optional(),
  })
  .refine(
    (v) => v.targetQty === undefined || v.targetQty === null || v.targetQty >= v.minimum,
    'Mức mục tiêu không được thấp hơn mức tối thiểu',
  )
  .refine(
    (v) =>
      !v.displayUnit ||
      v.displayUnit === v.unit ||
      (v.conversionFactor !== undefined && v.conversionFactor > 0),
    'Cần hệ số quy đổi dương khi dùng đơn vị hiển thị khác đơn vị cơ sở',
  )
export const catalogCreateInput = z.object({
  item: ingredientInput,
  recipe: z
    .object({
      standardOutputQty: z.number().positive(),
      defaultOtherCost: z.number().nonnegative(),
      shelfLifeHours: z.number().int().positive().nullable(),
      instructions: z.string().max(1000),
      storageGuide: z.string().max(1000),
      ingredients: z
        .array(
          z.object({ ingredientId: z.string().min(1), qty: z.number().positive(), unit: z.string().min(1) }),
        )
        .min(1)
        .max(100),
    })
    .optional(),
  openingReceipt: z
    .object({ qty: z.number().positive(), unitPrice: z.number().nonnegative(), docDate: z.string().min(1) })
    .optional(),
})
export const allowedIpSchema = z.union([z.ipv4(), z.ipv6(), z.cidrv4(), z.cidrv6()])
export const automationRuleTriggerSchema = z.enum([
  'BEFORE_SHIFT_START',
  'AFTER_SHIFT_START_MISSED_CHECKIN',
  'AFTER_SHIFT_START_STOCK',
  'BEFORE_SHIFT_END_CHECKLIST',
  'CHECKLIST_OVERDUE',
  'AFTER_SHIFT_END_CHECKOUT',
  'SHIFT_UNDERSTAFFED',
  'DAILY_TIME',
])
export const automationRuleTargetSchema = z.enum([
  'SHIFT_STAFF',
  'MANAGERS',
  'SHIFT_AND_MANAGERS',
  'ALL_STAFF',
])
export const automationRuleSchema = z.object({
  id,
  name,
  enabled: z.boolean(),
  trigger: automationRuleTriggerSchema,
  offsetMinutes: count.max(240).optional(),
  timeOfDay: clock.optional(),
  target: automationRuleTargetSchema,
  title: name,
  body: note,
})
export type AutomationRule = z.infer<typeof automationRuleSchema>
export function defaultAutomationRules(settings?: {
  shiftReminderMinutes?: number
  stockReminderMinutes?: number
  checklistReminderMinutes?: number
  checkoutReminder?: boolean
}): AutomationRule[] {
  const checkoutEnabled = settings?.checkoutReminder ?? true
  return [
    {
      id: 'rule-clock-in',
      name: 'Nhắc vào ca',
      enabled: true,
      trigger: 'BEFORE_SHIFT_START',
      offsetMinutes: settings?.shiftReminderMinutes ?? 30,
      target: 'SHIFT_STAFF',
      title: 'Sắp đến giờ vào ca',
      body: '',
    },
    {
      id: 'rule-missed-checkin',
      name: 'Nhắc quên chấm công vào',
      enabled: true,
      trigger: 'AFTER_SHIFT_START_MISSED_CHECKIN',
      offsetMinutes: 5,
      target: 'SHIFT_STAFF',
      title: 'Nhắc chấm công vào',
      body: '',
    },
    {
      id: 'rule-stock',
      name: 'Nhắc báo cáo nguyên liệu',
      enabled: true,
      trigger: 'AFTER_SHIFT_START_STOCK',
      offsetMinutes: settings?.stockReminderMinutes ?? 15,
      target: 'SHIFT_STAFF',
      title: 'Cần báo cáo nguyên liệu',
      body: '',
    },
    {
      id: 'rule-checklist',
      name: 'Nhắc checklist cho nhân viên',
      enabled: true,
      trigger: 'BEFORE_SHIFT_END_CHECKLIST',
      offsetMinutes: settings?.checklistReminderMinutes ?? 30,
      target: 'SHIFT_STAFF',
      title: 'Còn công việc cần hoàn thành',
      body: '',
    },
    {
      id: 'rule-checklist-manager',
      name: 'Báo quản lý khi chưa xong checklist',
      enabled: true,
      trigger: 'BEFORE_SHIFT_END_CHECKLIST',
      offsetMinutes: settings?.checklistReminderMinutes ?? 30,
      target: 'MANAGERS',
      title: 'Checklist chưa hoàn thành',
      body: '',
    },
    {
      id: 'rule-overdue',
      name: 'Báo công việc quá hạn',
      enabled: true,
      trigger: 'CHECKLIST_OVERDUE',
      target: 'SHIFT_AND_MANAGERS',
      title: 'Công việc quá hạn',
      body: '',
    },
    {
      id: 'rule-checkout',
      name: 'Nhắc chấm công ra',
      enabled: checkoutEnabled,
      trigger: 'AFTER_SHIFT_END_CHECKOUT',
      offsetMinutes: 0,
      target: 'SHIFT_STAFF',
      title: 'Đã đến giờ chấm công ra',
      body: '',
    },
    {
      id: 'rule-checkout-manager',
      name: 'Báo quản lý nhân viên chưa chấm công ra',
      enabled: checkoutEnabled,
      trigger: 'AFTER_SHIFT_END_CHECKOUT',
      offsetMinutes: 15,
      target: 'MANAGERS',
      title: 'Nhân viên chưa chấm công ra',
      body: '',
    },
    {
      id: 'rule-understaffed',
      name: 'Báo ca thiếu nhân viên',
      enabled: true,
      trigger: 'SHIFT_UNDERSTAFFED',
      target: 'MANAGERS',
      title: 'Ca thiếu nhân viên',
      body: '',
    },
  ]
}
export const stockCountTemplateSchema = z.object({
  id,
  name,
  openTime: clock,
  ingredientIds: z.array(id).min(1).max(200),
})
export function stockTemplateOpensAt(
  template: { openTime: string },
  shift: { date: string; startsAt: string; endsAt: string },
) {
  const start = new Date(Date.parse(shift.startsAt) + 7 * 3600000).toISOString()
  const end = new Date(Date.parse(shift.endsAt) + 7 * 3600000).toISOString()
  const day =
    end.slice(0, 10) > shift.date &&
    template.openTime < start.slice(11, 16) &&
    template.openTime <= end.slice(11, 16)
      ? end.slice(0, 10)
      : shift.date
  return new Date(`${day}T${template.openTime}:00+07:00`).toISOString()
}
export const stockCountTemplatesInput = z.object({
  version: positive,
  templates: z.array(stockCountTemplateSchema).max(30),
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
  allowedIps: z.array(allowedIpSchema).max(100),
  gpsAccuracy: positive.max(10000).optional(),
  lateCancelHours: positive.max(168).optional(),
  contactPhone: z.string().max(30).optional(),
  logoUrl: mediaUrl.optional(),
  shiftReminderMinutes: count.max(240).optional(),
  stockReminderMinutes: count.max(240).optional(),
  checklistReminderMinutes: count.max(240).optional(),
  checkInEarlyMinutes: count.max(240).optional(),
  openTime: clock.optional(),
  closeTime: clock.optional(),
  registrationNotifyEnabled: z.boolean().optional(),
  automationRules: z.array(automationRuleSchema).max(30).optional(),
  stockCountTemplates: z.array(stockCountTemplateSchema).max(30).optional(),
  staffWasteEnabled: z.boolean().optional(),
  abnormalDropPercent: z.number().min(1).max(100).optional(),
  aiAssistantEnabled: z.boolean().optional(),
  aiMonthlyBudgetVnd: z.number().int().nonnegative().optional(),
  aiDailyLimit: z.number().int().nonnegative().optional(),
  overtimeMultiplier: z.number().min(1).max(5).optional(),
  nightShiftMultiplier: z.number().min(1).max(5).optional(),
  payslipTemplate: z
    .object({
      showBrand: z.boolean(),
      color: z.enum(['green', 'sage', 'gold', 'teal', 'red', 'blue']),
      style: z.enum(['simple', 'modern', 'detailed']),
      showHours: z.boolean(),
      showBonus: z.boolean(),
      showAllowance: z.boolean(),
      showAdvances: z.boolean(),
      footer: z.string().max(500),
    })
    .optional(),
})
export const detailInput = z.object({
  ingredientId: id,
  quantity: z.number().nonnegative(),
  good: z.boolean(),
  note,
})
export const stockBatchItemInput = z.object({
  ingredientId: id,
  quantity: z.number().nonnegative().max(100000),
  note,
})
export const entities = {
  Employees: base.extend(employeeInput.shape).extend({ sessionRevokedAt: instant.optional() }),
  Roles: base.extend({ code: roleSchema, name }),
  Permissions: base.extend({ role: roleSchema, key: z.enum(permissions), enabled: z.boolean() }),
  Devices: base.extend({ employeeId: id, label: name, token: z.string().max(4096), active: z.boolean() }),
  ShiftTemplates: base.extend({
    name,
    start: clock,
    end: clock,
    capacity: positive,
    active: z.boolean(),
    weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
    registrationDays: positive.max(60).optional(),
    closeBeforeMinutes: count.max(10080).optional(),
    allowedRoles: z.array(roleSchema).max(20).optional(),
    autoRepeat: z.boolean().optional(),
    note: note.optional(),
  }),
  Shifts: base.extend({
    templateId: id,
    name,
    date: day,
    startsAt: instant,
    endsAt: instant,
    opensAt: instant,
    closesAt: instant,
    capacity: positive,
    note: note.optional(),
    deletedAt: instant.optional(),
  }),
  ShiftRegistrations: base.extend({
    shiftId: id,
    employeeId: id,
    status: z.enum(['CONFIRMED', 'WAITING', 'CANCELLED']),
    cancelStatus: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
    cancelReviewedBy: id.optional(),
    cancelReason: note.optional(),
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
    outstandingReason: note.optional(),
    approval: z
      .object({
        reviewedBy: id,
        reviewedAt: instant,
        minutes: count,
        intervals: z.array(z.object({ start: instant, end: instant })),
      })
      .optional(),
  }),
  AttendanceRequests: base.extend({
    attendanceId: id.optional(),
    employeeId: id,
    inAt: instant,
    outAt: instant,
    breakMinutes: count,
    reason: name,
    status: z.enum(['PENDING', 'APPROVED', 'REJECTED']),
    reviewedBy: id.optional(),
    shiftId: id.optional(),
  }),
  SalaryRates: base.extend({
    employeeId: id.optional(),
    effective: day,
    effectiveAt: instant.optional(),
    hourly: money.nonnegative(),
  }),
  PayrollPeriods: base.extend({
    name,
    from: day,
    to: day,
    status: z.enum(['ESTIMATED', 'PENDING', 'CONFIRMED', 'PAID']),
    paymentStatus: z.enum(['UNPAID', 'PARTIAL', 'PAID']).optional(),
    confirmedAt: instant.optional(),
    confirmedBy: id.optional(),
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
    attendanceBonus: money.nonnegative().optional(),
    performanceBonus: money.nonnegative().optional(),
    deduction: money.nonnegative().optional(),
    adjustment: money,
    total: money,
    rateSegments: z
      .array(
        z.object({
          start: instant,
          end: instant,
          month: z.string().regex(/^\d{4}-\d{2}$/),
          minutes: z.number().nonnegative(),
          hourly: money.nonnegative(),
          rateEffective: instant,
          rateEmployeeId: id.nullable(),
          payNumerator: z.number().int().nonnegative().safe(),
        }),
      )
      .optional(),
  }),
  ChecklistTemplates: base.extend({
    ...checklistScope,
    templateId: id,
    name,
    active: z.boolean(),
    requiresReview: z.boolean().optional(),
    requiresPhoto: z.boolean().optional(),
  }),
  ChecklistItems: base.extend({
    checklistId: id,
    name,
    active: z.boolean(),
    requiresReview: z.boolean().optional(),
    dueTime: clock.optional(),
    instructions: note.optional(),
    requiresPhoto: z.boolean().optional(),
    order: count.max(99999).optional(),
  }),
  ChecklistResults: base.extend({
    shiftId: id,
    itemId: id,
    employeeId: id,
    status: z.enum(['DONE', 'ISSUE', 'REVIEW', 'REWORK']),
    note,
    evidenceUrl: mediaUrl.optional(),
  }),
  Ingredients: base.extend(ingredientInput.shape),
  StockReports: base.extend({
    shiftId: id,
    employeeId: id,
    date: day,
    reportStatus: z.enum(['DRAFT', 'SUBMITTED', 'RECONCILED']).optional(),
    assignedIngredientIds: z.array(id).optional(),
    templateId: id.optional(),
    templateName: name.optional(),
    reviewMode: z.literal('REPORT').optional(),
    countedAt: instant.optional(),
    reviewedBy: id.optional(),
    reviewedAt: instant.optional(),
  }),
  StockReportDetails: base.extend({
    reportId: id,
    ...detailInput.shape,
    status: z.enum(stockStatuses),
    quantityStatus: z.enum(['ENOUGH', 'LOW', 'OUT']).optional(),
    referenceQty: z.number().nonnegative().nullable().optional(),
    referenceVersion: positive.optional(),
    confirmedQuantity: z.number().nonnegative().optional(),
    deltaQty: z.number().nullable().optional(),
    reconcileStatus: z
      .enum(['CONFIRMED', 'AUTO_APPLIED', 'PENDING_REVIEW', 'APPROVED', 'RECOUNT_REQUIRED', 'REJECTED'])
      .optional(),
    movementId: id.optional(),
    reviewedBy: id.optional(),
    reviewedAt: instant.optional(),
  }),
  InventoryMovements: base.extend({
    txId: id,
    itemId: id,
    movementType: z.enum([
      'OPENING_BALANCE',
      'STOCK_IN',
      'PRODUCTION_IN',
      'PRODUCTION_OUT',
      'WASTE_OUT',
      'STOCKTAKE_ADJUSTMENT',
      'ADJUSTMENT',
      'REVERSAL',
    ]),
    qtyBefore: z.number().nonnegative().nullable(),
    qtyDelta: z.number(),
    qtyAfter: z.number().nonnegative(),
    unit: name,
    unitCost: z.number().nonnegative().nullable(),
    totalCost: z.number().nullable(),
    costStatus: z.enum(costStatuses),
    documentId: id.optional(),
    batchId: id.optional(),
    referenceMovementId: id.optional(),
    actorId: id,
    reason: note,
    idempotencyKey: z.string().max(160).optional(),
  }),
  InventoryDocuments: base.extend({
    docType: z.enum(['STOCK_IN', 'PRODUCTION', 'WASTE', 'ADJUSTMENT', 'REVERSAL', 'OPENING_BALANCE']),
    status: z.enum(['DRAFT', 'CONFIRMED', 'REVERSED', 'PENDING_REVIEW', 'REJECTED']),
    docDate: day,
    actorId: id,
    supplier: z.string().max(150).optional(),
    note,
    evidenceUrl: mediaUrl.optional(),
    lines: z.array(z.record(z.string(), z.unknown())),
    recipeId: id.optional(),
    recipeVersion: positive.optional(),
    recipeSnapshot: z.record(z.string(), z.unknown()).optional(),
    batchCount: z.number().positive().optional(),
    outputItemId: id.optional(),
    outputQty: z.number().positive().optional(),
    otherCost: z.number().nonnegative().optional(),
    totalMaterialCost: z.number().nonnegative().nullable().optional(),
    totalCost: z.number().nonnegative().nullable().optional(),
    unitCost: z.number().nonnegative().nullable().optional(),
    costStatus: z.enum(costStatuses).optional(),
    referenceDocumentId: id.optional(),
  }),
  InventoryBatches: base.extend({
    itemId: id,
    batchCode: z.string().trim().min(1).max(80),
    sourceType: z.enum(['STOCK_IN', 'PRODUCTION', 'OPENING_BALANCE', 'ADJUSTMENT']),
    sourceDocumentId: id.optional(),
    receivedAt: instant,
    expiresAt: instant.nullable(),
    initialQty: z.number().nonnegative(),
    remainingQty: z.number().nonnegative(),
    qualityStatus: z.enum(['GOOD', 'DAMAGED', 'EXPIRED', 'DISPOSED']),
    unitCost: z.number().nonnegative().nullable(),
    costStatus: z.enum(costStatuses),
    allocationConfidence: z.enum(['VERIFIED', 'ESTIMATED', 'NEEDS_REVIEW']),
    note,
  }),
  Recipes: base.extend({
    outputItemId: id,
    recipeVersion: positive,
    active: z.boolean(),
    standardOutputQty: z.number().positive(),
    outputUnit: name,
    defaultOtherCost: z.number().nonnegative(),
    shelfLifeHours: z.number().int().positive().nullable(),
    instructions: note,
    storageGuide: note,
    ingredients: z.array(
      z.object({
        ingredientId: id,
        qty: z.number().positive(),
        unit: name,
      }),
    ),
    supersededBy: id.optional(),
  }),
  PayrollTransactions: base.extend({
    periodId: id.optional(),
    employeeId: id,
    txType: z.enum([
      'ADVANCE',
      'BONUS',
      'ALLOWANCE',
      'DEDUCTION',
      'SUPPLEMENT_ADJUSTMENT',
      'PAYMENT',
      'DISPUTE',
    ]),
    status: z.enum([
      'PENDING',
      'APPROVED',
      'DISBURSED',
      'DEDUCTED',
      'REJECTED',
      'CANCELLED',
      'CONFIRMED',
      'OPEN',
      'RESOLVED',
    ]),
    requestedAmount: money.nonnegative().optional(),
    approvedAmount: money.nonnegative().optional(),
    disbursedAmount: money.nonnegative().optional(),
    deductedAmount: money.nonnegative().optional(),
    amount: money,
    reference: z.string().max(150).optional(),
    reason: note,
    actorId: id,
    reviewedBy: id.optional(),
    reviewedAt: instant.optional(),
    disbursedAt: instant.optional(),
    targetPeriodId: id.optional(),
    relatedTransactionId: id.optional(),
    overpaymentException: z.boolean().optional(),
  }),
  Notifications: base.extend({
    employeeId: id,
    title: name,
    body: note,
    page: z.enum(['today', 'shifts', 'history', 'work', 'more', 'employees']),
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
const v25OptionalTables = new Set<Table>([
  'InventoryMovements',
  'InventoryDocuments',
  'InventoryBatches',
  'Recipes',
  'PayrollTransactions',
])
export const databaseSchema = z.object(
  Object.fromEntries(
    tableNames.map((key) => [
      key,
      v25OptionalTables.has(key) ? z.array(entities[key]).default([]) : z.array(entities[key]),
    ]),
  ) as {
    [K in Table]: z.ZodArray<(typeof entities)[K]>
  },
)
export const actorSchema = entities.Employees.pick({ id: true, name: true, email: true, role: true })
export type Actor = z.infer<typeof actorSchema>
export const shiftViewSchema = entities.Shifts.extend({
  registered: count,
  mineCancelStatus: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
  mine: entities.ShiftRegistrations.shape.status.optional(),
  team: z.array(z.string()).optional(),
  allowedRoles: z.array(roleSchema).optional(),
})
export type ShiftView = z.infer<typeof shiftViewSchema>
export const dashboardSchema = z.object({
  working: count,
  scheduledToday: count.optional(),
  late: count,
  understaffed: count,
  hours: z.number(),
  payroll: z.number(),
  todayHours: z.number(),
  todayPayroll: z.number(),
  tasksDone: count,
  tasksTotal: count,
  stockReports: count,
  shiftCount: count,
  missingStockReports: count,
  pendingRequests: count,
  pendingCancellations: count.optional(),
  pendingPayroll: count,
  overdueTasks: count,
  attendanceAnomalies: count.optional(),
  progress: count,
  warnings: count,
  pending: count,
  stockBreakdown: z
    .object({
      enough: count,
      low: count,
      out: count,
      bad: count,
    })
    .optional(),
  analytics: z
    .object({
      employees: z.object({ total: count, active: count, locked: count, left: count }),
      shifts: z.object({ total: count, staffed: count, understaffed: count, fillRate: count }),
      attendance: z.object({ total: count, hours: z.number(), late: count, early: count }),
      payroll: z.object({
        total: z.number(),
        byEmployee: z.array(
          z.object({
            employeeId: id,
            name: z.string(),
            shifts: count,
            hours: z.number(),
            pay: z.number(),
          }),
        ),
      }),
      checklist: z.object({ total: count, done: count, overdue: count, backlog: count, rate: count }),
      stock: z.object({ reports: count, enough: count, low: count, out: count, bad: count }),
    })
    .optional(),
  chart: z.array(z.object({ date: day, hours: z.number(), late: count })),
})
export type Dashboard = z.infer<typeof dashboardSchema>
export const workspaceSchema = z.object({
  me: actorSchema,
  mode: z.enum(['demo', 'production']),
  today: day,
  now: instant,
  shifts: z.array(shiftViewSchema),
  employees: z.array(entities.Employees),
  roles: z.array(entities.Roles),
  registrations: z.array(entities.ShiftRegistrations),
  templates: z.array(entities.ShiftTemplates),
  attendance: z.array(entities.Attendance),
  requests: z.array(entities.AttendanceRequests),
  rates: z.array(entities.SalaryRates),
  periods: z.array(entities.PayrollPeriods),
  payroll: z.array(entities.PayrollDetails),
  checklists: z.array(entities.ChecklistTemplates),
  items: z.array(entities.ChecklistItems),
  results: z.array(entities.ChecklistResults),
  ingredients: z.array(entities.Ingredients),
  reports: z.array(entities.StockReports),
  stockCountTemplates: z.array(stockCountTemplateSchema).optional(),
  stock: z.array(entities.StockReportDetails),
  notifications: z.array(entities.Notifications),
  settings: entities.Settings.optional(),
  dashboard: dashboardSchema.optional(),
  permissions: z.array(entities.Permissions),
  audit: z.array(entities.AuditLogs),
  staffNames: z.record(z.string(), z.string()).optional(),
  shiftTeammatesWorking: z.record(z.string(), count).optional(),
  inventoryMovements: z.array(entities.InventoryMovements).optional(),
  inventoryDocuments: z.array(entities.InventoryDocuments).optional(),
  inventoryBatches: z.array(entities.InventoryBatches).optional(),
  recipes: z.array(entities.Recipes).optional(),
  payrollTransactions: z.array(entities.PayrollTransactions).optional(),
  staffWasteEnabled: z.boolean().optional(),
})
export type Workspace = z.infer<typeof workspaceSchema>
export const configSchema = z.object({
  mode: workspaceSchema.shape.mode,
  identity: z
    .object({
      apiKey: z.string(),
      push: z
        .object({
          apiKey: z.string(),
          projectId: z.string(),
          appId: z.string(),
          messagingSenderId: z.string(),
          vapidKey: z.string(),
        })
        .optional(),
    })
    .optional(),
})
export const pagination = z.object({
  page: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
})
export const historyRange = z.object({ from: day, to: day }).refine(({ from, to }) => {
  const days = (Date.parse(to) - Date.parse(from)) / 86400000
  return days >= 0 && days < 90
}, 'Khoảng lịch sử tối đa 90 ngày.')
export const exportFilter = z.object({
  days: z.coerce.number().int().min(1).max(31).optional(),
  employee: z.string().optional(),
  shiftId: id.optional(),
  from: day.optional(),
  to: day.optional(),
})
export const dashboardFilter = exportFilter.extend({ days: exportFilter.shape.days.default(7) })
export type ApiResult<T> = { data: T } | { error: { code: string; message: string } }
export const stockCountConfigInput = z.object({
  items: z
    .array(
      z.object({
        id,
        version: positive,
        enabled: z.boolean(),
        order: count.max(99999),
      }),
    )
    .min(1)
    .max(200),
})
export const inputs = {
  employees: employeeInput.extend(employeeCredentials.shape),
  roles: z.object({ code: roleSchema, name, permissions: z.array(z.enum(permissions)) }),
  'shift-templates': templateInput,
  shifts: z
    .object({
      templateId: id,
      date: day,
      name: name.optional(),
      start: clock.optional(),
      end: clock.optional(),
      capacity: positive.max(50).optional(),
      note: note.optional(),
    })
    .refine((v) => !v.start || !v.end || v.start !== v.end, 'Giờ bắt đầu và kết thúc phải khác nhau'),
  'shift-registrations': z.object({
    shiftId: id,
    employeeId: id.optional(),
    cancel: z.boolean().optional(),
    reason: note.optional(),
  }),
  'attendance-events': z.object({
    shiftId: id,
    action: z.enum(['in', 'out']),
    breakMinutes: count.max(720).default(0),
    outstandingReason: note.optional(),
    approval: z
      .object({
        reviewedBy: id,
        reviewedAt: instant,
        minutes: count,
        intervals: z.array(z.object({ start: instant, end: instant })),
      })
      .optional(),
    location: z
      .object({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        accuracy: z.number().nonnegative().optional(),
      })
      .optional(),
  }),
  'attendance-requests': z.object({
    attendanceId: id.optional(),
    shiftId: id.optional(),
    inAt: instant,
    outAt: instant,
    breakMinutes: count.max(720),
    reason: name,
  }),
  'salary-rates': z.object({
    employeeId: id.optional(),
    effective: day,
    effectiveAt: instant.optional(),
    hourly: money.nonnegative(),
  }),
  'payroll-periods': z
    .object({ name, from: day, to: day })
    .refine((v) => v.from <= v.to, 'Khoảng ngày không hợp lệ'),
  checklists: z.object({
    ...checklistScope,
    templateId: id,
    name,
    daily: z.boolean().optional(),
    items: z.array(name).min(1).max(30),
    requiresReview: z.boolean().optional(),
    requiresPhoto: z.boolean().optional(),
    reviewItems: z.array(name).max(30).optional(),
    photoItems: z.array(name).max(30).optional(),
    dueItems: z
      .array(z.object({ name, dueTime: clock.optional() }))
      .max(30)
      .optional(),
    itemConfigs: z
      .array(
        z.object({
          name,
          dueTime: clock.optional(),
          instructions: note.optional(),
          requiresReview: z.boolean().optional(),
          requiresPhoto: z.boolean().optional(),
        }),
      )
      .min(1)
      .max(30)
      .optional(),
  }),
  'checklist-results': z.object({
    shiftId: id,
    itemId: id,
    status: z.enum(['DONE', 'ISSUE']),
    note,
    evidenceUrl: mediaUrl.optional(),
  }),
  ingredients: ingredientInput,
  'stock-reports': z.object({
    shiftId: id,
    templateId: id.optional(),
    reportStatus: z.enum(['DRAFT', 'SUBMITTED']).optional(),
    countedAt: instant.optional(),
    items: z.array(detailInput).max(200),
  }),
  'stock-batches': z
    .object({
      shiftId: id.optional(),
      mode: z.enum(['add', 'set']).default('add'),
      items: z.array(stockBatchItemInput).min(1).max(200),
      batchNote: note,
    })
    .refine(
      (v) => v.mode === 'set' || v.items.every((item) => item.quantity > 0),
      'Số lượng nhập mẻ mới phải lớn hơn 0.',
    ),
  devices: z.object({ label: name, token: z.string().min(1).max(4096), active: z.boolean() }),
  settings: settingsInput,
} as const
const version = z.object({ version: positive })
const status = z.enum(['PENDING', 'CONFIRMED', 'PAID'])
const review = z.enum(['APPROVED', 'REJECTED'])
const payrollAmounts = {
  allowance: money.nonnegative().optional(),
  bonus: money.nonnegative().optional(),
  adjustment: money.optional(),
  attendanceBonus: money.nonnegative().optional(),
  performanceBonus: money.nonnegative().optional(),
  deduction: money.nonnegative().optional(),
}
const payrollPatch = z.union([
  version.extend({ ...payrollAmounts, status, attendanceId: z.string().min(1).optional() }),
  version.extend({ ...payrollAmounts, status: z.never().optional(), attendanceId: z.string().min(1) }),
  version.extend({ ...payrollAmounts, status: z.never().optional(), employeeId: id }),
])
export const patchInputs = {
  me: z.object({
    avatarUrl: mediaUrl.nullable().optional(),
    phone: z.string().max(30).optional(),
  }),
  employees: employeeInput.extend(version.shape),
  roles: z.object({ permissions: z.array(z.enum(permissions)) }),
  'shift-registrations': version.extend({ status: review }),
  'shift-templates': inputs['shift-templates'].safeExtend(version.shape),
  shifts: inputs.shifts.safeExtend(version.shape),
  'attendance-events': version.extend({
    inAt: instant,
    outAt: instant,
    breakMinutes: count.max(720),
    reason: name,
  }),
  'attendance-requests': version.extend({ status: review }),
  'payroll-periods': payrollPatch,
  checklists: z.union([
    inputs.checklists.extend(version.shape).extend({ active: z.boolean().optional() }),
    version.extend({ active: z.boolean() }),
  ]),
  'checklist-results': version.extend({ status: z.enum(['DONE', 'REWORK']), note: note.optional() }),
  ingredients: inputs.ingredients.extend(version.shape),
  notifications: z.object({}),
  devices: z.object({ active: z.boolean() }),
  settings: inputs.settings.extend(version.shape),
} as const
export const extraInputs = {
  'shifts/generate': z.object({
    from: day,
    days: z.number().int().min(1).max(14),
    copyPreviousWeek: z.boolean().optional(),
  }),
  'shift-registrations/bulk': z.object({
    shiftIds: z
      .array(id)
      .min(1)
      .max(30)
      .refine((ids) => new Set(ids).size === ids.length, 'Ca bị trùng'),
  }),
  'notifications/all': z.object({}),
  'demo-reset': z.object({}),
  jobs: z.object({}),
  restore: databaseSchema,
  broadcast: z.union([
    z.object({ title: name, body: note }),
    z.object({ kind: z.enum(['checklist', 'stock-count']), shiftId: id }),
  ]),
  uploads: z.object({
    filename: name,
    purpose: z.enum(['checklist', 'menu']).optional(),
    contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    data: z.string().min(1).max(2_800_000),
  }),
  'sessions/revoke': z.object({ employeeId: id.optional() }),
}
export { version as versionInput }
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
