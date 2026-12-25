import {
  type Actor,
  type AutomationRule,
  type Tables,
  defaultAutomationRules,
  employeeInput,
  attendanceApprovalInput,
  checklistDue,
  isDailyChecklist,
  stockCountConfigInput,
  stockCountTemplatesInput,
  catalogCreateInput,
  inputs,
  permissions,
  roleSchema,
  stockBatchShiftId,
  tableNames,
  databaseSchema,
  patchInputs,
  extraInputs,
  versionInput,
} from '../../../packages/contracts/src/index.ts'
import {
  activeRegistrations,
  activeShifts,
  addDays,
  attendanceTotals,
  calculatePayroll,
  classify,
  ensureMonthlyPayrollPeriod,
  ipAllowed,
  isCommitMarker,
  localInstant,
  metadata,
  normalizeIp,
  overlap,
  shiftBounds,
  stockStatusFromQuantity,
  tasksFor,
  vietnamDay,
} from './domain.ts'
import { seed } from './seed.ts'
import { buildPayrollForPeriod } from './payroll-integration.ts'
import {
  confirmInventoryReceipt,
  handleInventoryAdjustment,
  handleInventoryReceipt,
  handleInventoryReversal,
  handleStockReportReview,
  handleStockReportSubmission,
  reviewWholeStockReport,
} from './inventory-v25.ts'
import {
  confirmPayrollPeriodV25,
  createPayrollSupplement,
  createPayslipDispute,
  handlePayrollAdvance,
  recordPayrollPayment,
} from './payroll-v25.ts'
import {
  assertWasteAuthorized,
  handleInventoryBatch,
  handleInventoryWaste,
  handleProductionOrder,
  handleRecipe,
} from './production-v25.ts'
import { syncOperationalAlerts } from './ops-v25.ts'
import { allowed, canReceiveNotification, rolePermissions, type Right } from './views.ts'

export class Problem extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 503,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
export function requireThat(
  condition: unknown,
  message: string,
  status: Problem['status'] = 409,
): asserts condition {
  if (!condition) throw new Problem(status, 'BUSINESS_RULE', message)
}
export function stockReportShift(db: Tables, me: Actor, shiftId: string) {
  const shift = activeShifts(db).find((row) => row.id === shiftId)
  requireThat(shift, 'Không tìm thấy bản ghi.', 404)
  requireThat(
    activeRegistrations(db, shift.id).some((row) => row.employeeId === me.id),
    'Bạn chưa đăng ký ca này.',
    403,
  )
  return shift
}
const protectedFields = ['version', 'id', 'createdAt', 'updatedAt']
export const writeRoutes = {
  me: ['PATCH'],
  'account-deactivate': ['POST'],
  'account-delete': ['POST'],
  employees: ['POST', 'PATCH'],
  roles: ['POST', 'PATCH'],
  'shift-templates': ['POST', 'PATCH'],
  shifts: ['POST', 'PATCH', 'DELETE'],
  'shift-registrations': ['POST', 'PATCH'],
  'attendance-events': ['POST', 'PATCH'],
  'attendance-approvals': ['PATCH'],
  'attendance-requests': ['POST', 'PATCH'],
  'salary-rates': ['POST'],
  'payroll-periods': ['POST', 'PATCH'],
  'payroll-advances': ['POST', 'PATCH'],
  'payroll-confirm': ['POST'],
  'payroll-supplements': ['POST'],
  'payroll-payments': ['POST'],
  'payslip-disputes': ['POST'],
  checklists: ['POST', 'PATCH', 'DELETE'],
  'checklist-results': ['POST', 'PATCH'],
  ingredients: ['POST', 'PATCH', 'DELETE'],
  'catalog-create': ['POST'],
  'inventory-adjustments': ['POST'],
  'inventory-reversals': ['POST'],
  'inventory-receipts': ['POST', 'PATCH'],
  'inventory-receipt-confirm': ['POST'],
  'inventory-batches': ['POST', 'PATCH'],
  'production-orders': ['POST'],
  'inventory-waste': ['POST', 'PATCH'],
  recipes: ['POST', 'PATCH'],
  'stock-reports': ['POST'],
  'stock-report-reviews': ['POST'],
  'stock-count-config': ['PATCH'],
  'stock-count-templates': ['PATCH'],
  'stock-batches': ['POST'],
  notifications: ['POST', 'PATCH'],
  devices: ['POST', 'PATCH'],
  settings: ['PATCH'],
} as const
type Method = 'POST' | 'PATCH' | 'DELETE'
type Mutation = {
  method: Method
  resource: string
  id?: string
  body: unknown
  me: Actor
  clock: Date
  ip?: string
  mode: 'demo' | 'production'
}
export function notify(
  db: Tables,
  employeeId: string,
  title: string,
  body: string,
  page: Tables['Notifications'][number]['page'],
  now: string,
) {
  db.Notifications.push({ ...metadata(undefined, now), employeeId, title, body, page, read: false })
}
function generate(
  db: Tables,
  from: string,
  days: number,
  now: string,
  templateId?: string,
  autoOnly = false,
) {
  let created = 0
  for (let index = 0; index < days; index++) {
    const date = addDays(from, index)
    for (const t of db.ShiftTemplates.filter(
      (x) => x.active && (!autoOnly || x.autoRepeat !== false) && (!templateId || x.id === templateId),
    )) {
      if (activeShifts(db).some((s) => s.date === date && s.templateId === t.id)) continue
      if (t.weekdays && !t.weekdays.includes(new Date(`${date}T00:00:00Z`).getUTCDay())) continue
      const bounds = shiftBounds(date, t.start, t.end)
      db.Shifts.push({
        ...metadata(undefined, now),
        name: t.name,
        templateId: t.id,
        date,
        capacity: t.capacity,
        ...bounds,
        opensAt: localInstant(
          addDays(date, -(t.registrationDays ?? db.Settings[0]?.registrationDays ?? 7)),
          '00:00',
        ),
        closesAt: new Date(Date.parse(bounds.startsAt) - (t.closeBeforeMinutes ?? 0) * 60000).toISOString(),
      })
      created++
    }
  }
  return { created }
}
function copyPreviousWeek(db: Tables, from: string, now: string) {
  const first = addDays(from, -7)
  const source = activeShifts(db).filter((shift) => shift.date >= first && shift.date < from)
  requireThat(source.length > 0, 'Tuần trước chưa có lịch để sao chép.')
  const nextWeek = (instant: string) => new Date(Date.parse(instant) + 7 * 86400000).toISOString()
  let created = 0
  for (const shift of source) {
    const date = addDays(shift.date, 7)
    if (activeShifts(db).some((row) => row.date === date && row.templateId === shift.templateId)) continue
    db.Shifts.push({
      ...shift,
      ...metadata(undefined, now),
      date,
      startsAt: nextWeek(shift.startsAt),
      endsAt: nextWeek(shift.endsAt),
      opensAt: nextWeek(shift.opensAt),
      closesAt: nextWeek(shift.closesAt),
    })
    created++
  }
  return { created }
}

const vietnamTime = (clock: Date) => new Date(clock.getTime() + 7 * 3600000).toISOString().slice(11, 16)

export function runJobs(db: Tables, clock: Date, manual = false) {
  const now = clock.toISOString(),
    today = vietnamDay(clock),
    currentHHMM = vietnamTime(clock),
    settings = db.Settings[0],
    shiftReminder = settings?.shiftReminderMinutes ?? 30,
    stockReminder = settings?.stockReminderMinutes ?? 15,
    checklistReminder = settings?.checklistReminderMinutes ?? 30
  let count = ensureMonthlyPayrollPeriod(db, clock) ? 1 : 0
  const job = (key: string, slot: string, task: () => void) => {
    if (db.ScheduledJobs.some((x) => x.key === key && x.slot === slot && x.status === 'DONE')) return
    task()
    db.ScheduledJobs.push({ ...metadata(undefined, now), key, slot, status: 'DONE' })
    count++
  }
  if (settings?.autoSchedule) {
    for (let offset = 0; offset < 21; offset++) {
      const targetDay = addDays(today, offset)
      job('auto-day', targetDay, () => {
        generate(db, targetDay, 1, now, undefined, true)
      })
    }
  }
  if (settings?.registrationNotifyEnabled ?? true) {
    for (const s of activeShifts(db).filter(
      (shift) => (manual || now >= shift.opensAt) && now < shift.closesAt,
    )) {
      job('registration', s.id, () => {
        const tpl = db.ShiftTemplates.find((t) => t.id === s.templateId)
        for (const e of db.Employees.filter(
          (x) => x.active && (!tpl?.allowedRoles?.length || tpl.allowedRoles.includes(x.role)),
        ))
          notify(db, e.id, 'Đã mở đăng ký ca', `${s.name} · ${s.date}`, 'shifts', now)
      })
    }
  }
  const enabledRules = (settings?.automationRules ?? defaultAutomationRules(settings)).filter(
    (r) => r.enabled,
  )
  const managerIds = (right: Right) =>
    db.Employees.filter((e) => e.active && allowed(db, e, right)).map((e) => e.id)
  const notifyRule = (
    rule: AutomationRule,
    recipientIds: string[],
    page: 'employees' | 'shifts' | 'work' | 'today' | 'history' | 'more',
    fallbackBody: string,
  ) => {
    const body = rule.body.trim() || fallbackBody
    for (const id of new Set(recipientIds)) notify(db, id, rule.title, body, page, now)
  }
  for (const rule of enabledRules) {
    if (rule.trigger !== 'DAILY_TIME') continue
    if (!rule.timeOfDay || (!manual && currentHHMM < rule.timeOfDay)) continue
    job(`rule:${rule.id}`, today, () => {
      const recipients =
        rule.target === 'MANAGERS'
          ? managerIds('shifts')
          : db.Employees.filter((e) => e.active).map((e) => e.id)
      notifyRule(
        rule,
        recipients,
        rule.target === 'MANAGERS' ? 'shifts' : 'today',
        `${today} · ${rule.timeOfDay}`,
      )
    })
  }
  if (enabledRules.some((r) => r.trigger !== 'DAILY_TIME')) {
    activeShifts(db)
      .filter((s) => s.date >= addDays(today, -1) && s.date <= addDays(today, 1))
      .forEach((s) => {
        const begin = (Date.parse(s.startsAt) - clock.getTime()) / 60000
        const end = (Date.parse(s.endsAt) - clock.getTime()) / 60000
        const regs = activeRegistrations(db, s.id)
        const shiftStaffIds = regs.map((r) => r.employeeId)
        const targetIds = (rule: AutomationRule, managerRight: Right, specificStaffId?: string) => {
          if (rule.target === 'ALL_STAFF') return db.Employees.filter((e) => e.active).map((e) => e.id)
          if (rule.target === 'MANAGERS') return managerIds(managerRight)
          const staffList = specificStaffId ? [specificStaffId] : shiftStaffIds
          return rule.target === 'SHIFT_AND_MANAGERS'
            ? [...staffList, ...managerIds(managerRight)]
            : staffList
        }
        const tasks = tasksFor(db, s)
        for (const item of tasks) {
          if (
            !item.dueTime ||
            db.ChecklistResults.some(
              (result) =>
                result.shiftId === s.id &&
                result.itemId === item.id &&
                ['DONE', 'REVIEW'].includes(result.status),
            )
          )
            continue
          const due = Date.parse(checklistDue(s, item.dueTime))
          const untilDue = due - clock.getTime()
          if (untilDue < 0 || untilDue > 15 * 60000) continue
          const assigned = db.ChecklistTemplates.find(
            (template) => template.id === item.checklistId,
          )?.assignedEmployeeId
          job('checklist-item-soon', `${s.id}_${item.id}`, () => {
            for (const employeeId of shiftStaffIds.filter((id) => !assigned || id === assigned))
              notify(db, employeeId, 'Checklist sắp đến hạn', item.name, 'today', now)
          })
        }
        const hasUnfinished = tasks.some(
          (item) =>
            !db.ChecklistResults.some(
              (x) => x.shiftId === s.id && x.itemId === item.id && x.status === 'DONE',
            ),
        )
        const hasStockReport = db.StockReports.some((x) => x.shiftId === s.id)
        for (const rule of enabledRules) {
          if (rule.trigger === 'SHIFT_UNDERSTAFFED') {
            if (s.startsAt > now && regs.length < s.capacity) {
              job(`rule:${rule.id}`, s.id, () =>
                notifyRule(
                  rule,
                  targetIds(rule, 'shifts'),
                  'shifts',
                  `${s.name} · ${s.date} (${regs.length}/${s.capacity})`,
                ),
              )
            }
          } else if (rule.trigger === 'CHECKLIST_OVERDUE') {
            for (const item of tasks) {
              if (
                !item.dueTime ||
                checklistDue(s, item.dueTime) > now ||
                db.ChecklistResults.some(
                  (x) => x.shiftId === s.id && x.itemId === item.id && x.status === 'DONE',
                )
              )
                continue
              job(`rule:${rule.id}`, `${s.id}_${item.id}`, () =>
                notifyRule(
                  rule,
                  targetIds(
                    rule,
                    'work',
                    db.ChecklistTemplates.find((template) => template.id === item.checklistId)
                      ?.assignedEmployeeId,
                  ),
                  'work',
                  `${s.name} · ${item.name}`,
                ),
              )
            }
          } else if (rule.trigger === 'BEFORE_SHIFT_END_CHECKLIST') {
            const limit = rule.offsetMinutes ?? checklistReminder
            if (end >= 0 && end <= limit && hasUnfinished) {
              if (rule.target === 'MANAGERS') {
                job(`rule:${rule.id}`, s.id, () =>
                  notifyRule(rule, managerIds('work'), 'work', `${s.name} · ${s.date}`),
                )
              } else {
                for (const r of regs) {
                  job(`rule:${rule.id}`, `${s.id}_${r.employeeId}`, () =>
                    notifyRule(rule, targetIds(rule, 'work', r.employeeId), 'today', `${s.name} · ${s.date}`),
                  )
                }
              }
            }
          } else if (rule.trigger === 'AFTER_SHIFT_START_STOCK') {
            const limit = rule.offsetMinutes ?? stockReminder
            if (begin <= -limit && end > 0 && !hasStockReport) {
              if (rule.target === 'MANAGERS') {
                job(`rule:${rule.id}`, s.id, () =>
                  notifyRule(rule, managerIds('work'), 'work', `${s.name} · ${s.date}`),
                )
              } else {
                for (const r of regs) {
                  job(`rule:${rule.id}`, `${s.id}_${r.employeeId}`, () =>
                    notifyRule(rule, targetIds(rule, 'work', r.employeeId), 'today', `${s.name} · ${s.date}`),
                  )
                }
              }
            }
          } else if (rule.trigger === 'BEFORE_SHIFT_START') {
            const limit = rule.offsetMinutes ?? shiftReminder
            if (begin >= 0 && begin <= limit) {
              for (const r of regs) {
                const event = db.Attendance.find((a) => a.shiftId === s.id && a.employeeId === r.employeeId)
                if (!event) {
                  job(`rule:${rule.id}`, `${s.id}_${r.employeeId}`, () =>
                    notifyRule(
                      rule,
                      targetIds(rule, 'attendance', r.employeeId),
                      'today',
                      `${s.name} · ${s.date}`,
                    ),
                  )
                }
              }
            }
          } else if (rule.trigger === 'AFTER_SHIFT_START_MISSED_CHECKIN') {
            const limit = rule.offsetMinutes ?? 5
            if (begin <= -limit && end > 0) {
              for (const r of regs) {
                const event = db.Attendance.find((a) => a.shiftId === s.id && a.employeeId === r.employeeId)
                if (!event) {
                  job(`rule:${rule.id}`, `${s.id}_${r.employeeId}`, () =>
                    notifyRule(
                      rule,
                      targetIds(rule, 'attendance', r.employeeId),
                      'today',
                      `${s.name} · ${s.date}`,
                    ),
                  )
                }
              }
            }
          } else if (rule.trigger === 'AFTER_SHIFT_END_CHECKOUT') {
            const limit = rule.offsetMinutes ?? 0
            if (end <= -limit) {
              for (const r of regs) {
                const event = db.Attendance.find((a) => a.shiftId === s.id && a.employeeId === r.employeeId)
                if (event && !event.outAt) {
                  const empName = db.Employees.find((e) => e.id === r.employeeId)?.name ?? 'Nhân viên'
                  job(`rule:${rule.id}`, `${s.id}_${r.employeeId}`, () =>
                    notifyRule(
                      rule,
                      targetIds(rule, 'attendance', r.employeeId),
                      rule.target === 'MANAGERS' ? 'shifts' : 'today',
                      rule.target === 'MANAGERS' ? `${s.name} · ${empName}` : `${s.name} · ${s.date}`,
                    ),
                  )
                }
              }
            }
          }
        }
      })
  }
  const opsCutoff = new Date(clock.getTime() - 30 * 86400000).toISOString()
  const retainOperation = (operation: Tables['Operations'][number]) =>
    isCommitMarker(operation) ||
    /^(POST|PATCH) (stock-batches|stock-reports|ingredients|salary-rates|payroll-periods|attendance-approvals)(?:\/|$)/.test(
      operation.action,
    ) ||
    operation.updatedAt >= opsCutoff
  if (db.Operations.some((operation) => !retainOperation(operation)))
    db.Operations = db.Operations.filter(retainOperation)
  const jobsCutoff = new Date(clock.getTime() - 90 * 86400000).toISOString()
  if (db.ScheduledJobs.some((x) => x.updatedAt < jobsCutoff))
    db.ScheduledJobs = db.ScheduledJobs.filter((x) => x.updatedAt >= jobsCutoff)
  syncOperationalAlerts(db, now, notify)
  return { count }
}

export function assertWriteAuthorized(
  db: Tables,
  me: Actor,
  method: Method,
  resource: string,
  id: string | undefined,
  body: unknown,
  mode: 'demo' | 'production',
) {
  const right = (key: Right) =>
    requireThat(allowed(db, me, key), 'Bạn không có quyền thực hiện thao tác này.', 403)
  const owner = () => requireThat(me.role === 'OWNER', 'Thao tác dành cho chủ quán.', 403)
  if (resource === 'demo-reset') {
    owner()
    requireThat(mode === 'demo', 'Chức năng chỉ khả dụng trong demo.', 404)
    return
  }
  if (resource === 'restore' || resource === 'account-deactivate' || resource === 'account-delete')
    return owner()
  if (resource === 'stock-count-templates') return owner()
  if (resource === 'jobs' || resource === 'settings') return right('settings')
  if (resource === 'notifications') {
    if (method === 'POST') {
      const req = extraInputs.broadcast.parse(body)
      if ('kind' in req) {
        requireThat(
          allowed(db, me, 'work.review') ||
            (req.kind === 'checklist' ? allowed(db, me, 'work.edit') : allowed(db, me, 'ingredients.edit')),
          'Bạn không có quyền nhắc nhân viên.',
          403,
        )
        return
      }
      return right('settings')
    }
    return
  }
  if (resource === 'roles') return right('settings.roles')
  if (resource === 'employees') return right(method === 'POST' ? 'employees.create' : 'employees.edit')
  if (resource === 'sessions' && id === 'revoke') {
    const req = extraInputs['sessions/revoke'].parse(body)
    if ((req.employeeId ?? me.id) !== me.id) right('employees.lock')
    return
  }
  if (resource === 'shift-templates' || resource === 'shifts') return right('shifts.edit')
  if (resource === 'shift-registrations') {
    if (method === 'POST') {
      const req = inputs['shift-registrations'].parse(body)
      if (req.employeeId && req.employeeId !== me.id) right('shifts.assign')
    } else if (method === 'PATCH' && body && typeof body === 'object' && 'cancelAction' in body) {
      right('shifts.assign')
    }
    return
  }
  if (resource === 'attendance-approvals') return right('attendance.approve')
  if (resource === 'attendance-requests') {
    if (method === 'PATCH') right('attendance.approve')
    return
  }
  if (resource === 'salary-rates') return right('payroll.edit')
  if (resource === 'payroll-advances') {
    if (method === 'POST') {
      const req = body as { employeeId?: string } | null
      if (req?.employeeId && req.employeeId !== me.id) {
        requireThat(
          allowed(db, me, 'payroll.edit') || allowed(db, me, 'payroll.confirm'),
          'Bạn không có quyền tạo tạm ứng cho nhân viên khác.',
          403,
        )
      }
      return
    }
    const action = body && typeof body === 'object' && 'action' in body ? body.action : undefined
    if (action !== 'CANCEL') {
      requireThat(
        allowed(db, me, 'payroll.edit') || allowed(db, me, 'payroll.confirm'),
        'Bạn không có quyền xét duyệt hoặc chi tạm ứng.',
        403,
      )
    }
    return
  }
  if (
    resource === 'payroll-confirm' ||
    resource === 'payroll-supplements' ||
    resource === 'payroll-payments'
  ) {
    return right('payroll.confirm')
  }
  if (resource === 'payroll-periods') {
    const status =
      method === 'PATCH' && body && typeof body === 'object' && 'status' in body ? body.status : undefined
    const canWrite =
      status === 'PENDING'
        ? allowed(db, me, 'payroll.edit') || allowed(db, me, 'payroll.confirm')
        : allowed(db, me, status ? 'payroll.confirm' : 'payroll.edit')
    requireThat(canWrite, 'Bạn không có quyền thực hiện thao tác này.', 403)
    return
  }
  if (resource === 'checklists') return right('work.edit')
  if (resource === 'checklist-results' && method === 'PATCH') return right('work.review')
  if (
    resource === 'ingredients' ||
    resource === 'catalog-create' ||
    resource === 'inventory-adjustments' ||
    resource === 'stock-count-config' ||
    resource === 'inventory-reversals' ||
    resource === 'inventory-receipts' ||
    resource === 'inventory-receipt-confirm' ||
    resource === 'inventory-batches' ||
    resource === 'production-orders' ||
    resource === 'recipes'
  )
    return right('ingredients.edit')
  if (resource === 'inventory-waste') {
    if (method === 'PATCH') right('ingredients.edit')
    else assertWasteAuthorized(db, me, body)
    return
  }
  if (resource === 'stock-reports') {
    stockReportShift(db, me, inputs['stock-reports'].parse(body).shiftId)
    return
  }
  if (resource === 'stock-report-reviews') {
    requireThat(
      allowed(db, me, 'ingredients.edit') || allowed(db, me, 'work.review'),
      'Bạn không có quyền đối soát kiểm kê.',
      403,
    )
    return
  }
  if (resource === 'stock-batches') {
    requireThat(
      allowed(db, me, 'ingredients.edit') || allowed(db, me, 'work.edit'),
      'Bạn không có quyền cập nhật kho nguyên liệu.',
      403,
    )
    return
  }
}

export function mutate(db: Tables, input: Mutation): unknown {
  const { method, resource, id, body, me, clock, mode } = input
  const now = clock.toISOString(),
    _today = vietnamDay(clock)
  const right = (key: Right) =>
    requireThat(allowed(db, me, key), 'Bạn không có quyền thực hiện thao tác này.', 403)
  const owner = () => requireThat(me.role === 'OWNER', 'Thao tác dành cho chủ quán.', 403)
  const byId = <T extends { id: string }>(rows: T[], key: string | undefined) => {
    const row = rows.find((x) => x.id === key)
    requireThat(row, 'Không tìm thấy bản ghi.', 404)
    return row
  }
  const insert = <T>(rows: T[], item: Omit<T, keyof ReturnType<typeof metadata>>, customId?: string) => {
    const row = { ...item, ...metadata(customId, now) } as T
    rows.push(row)
    return row
  }
  const update = <T extends ReturnType<typeof metadata>>(row: T, patch: Partial<T>, verify = true) => {
    if (verify)
      requireThat(
        row.version === versionInput.parse(body).version,
        'Dữ liệu đã thay đổi. Hãy tải lại và thử lại.',
      )
    for (const key of protectedFields) delete (patch as Record<string, unknown>)[key]
    Object.assign(row, patch, { version: row.version + 1, updatedAt: now })
    return row
  }
  const audit = (subject: string, detail: string) =>
    insert(db.AuditLogs, { employeeId: me.id, action: resource, subject, detail })
  const ownShift = (shiftId: string) =>
    requireThat(
      activeRegistrations(db, shiftId).some((r) => r.employeeId === me.id),
      'Bạn chưa đăng ký ca này.',
      403,
    )
  const locked = (date: string) =>
    db.PayrollPeriods.some(
      (p) => (p.status === 'CONFIRMED' || p.status === 'PAID') && p.from <= date && p.to >= date,
    )
  const overlapFor = (employeeId: string, shift: Tables['Shifts'][number]) =>
    db.ShiftRegistrations.some(
      (r) =>
        r.employeeId === employeeId &&
        r.shiftId !== shift.id &&
        r.status === 'CONFIRMED' &&
        activeShifts(db).some((s) => s.id === r.shiftId && overlap(s, shift)),
    )
  const canTakeShift = (employee: Tables['Employees'][number], shift: Tables['Shifts'][number]) => {
    const tpl = db.ShiftTemplates.find((t) => t.id === shift.templateId)
    return !tpl?.allowedRoles?.length || tpl.allowedRoles.includes(employee.role)
  }
  const promoteWaitlist = (shift: Tables['Shifts'][number]) => {
    while (activeRegistrations(db, shift.id).length < shift.capacity) {
      const next = db.ShiftRegistrations.filter((r) => r.shiftId === shift.id && r.status === 'WAITING')
        .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
        .find((r) => {
          const emp = db.Employees.find((e) => e.id === r.employeeId && e.active)
          return !!emp && canTakeShift(emp, shift) && !overlapFor(r.employeeId, shift)
        })
      if (!next) break
      update(next, { status: 'CONFIRMED' }, false)
      notify(db, next.employeeId, 'Đã có suất trống', `${shift.name} · ${shift.date}`, 'shifts', now)
    }
  }
  if (resource === 'demo-reset') {
    owner()
    requireThat(mode === 'demo', 'Chức năng chỉ khả dụng trong demo.', 404)
    Object.assign(db, seed(clock))
    return { reset: true }
  }
  if (resource === 'jobs') {
    right('settings')
    return runJobs(db, clock, true)
  }
  if (resource === 'restore') {
    owner()
    const restored = databaseSchema.parse(body)
    const currentUid = db.Employees.find((e) => e.id === me.id)?.uid
    requireThat(
      restored.Employees.some(
        (e) =>
          e.active &&
          e.role === 'OWNER' &&
          e.id === me.id &&
          (mode === 'demo' || (!!currentUid && e.uid === currentUid)),
      ),
      'Bản sao lưu phải giữ tài khoản chủ quán đang hoạt động.',
    )
    requireThat(
      restored.Employees.every((e) => restored.Roles.some((r) => r.code === e.role)),
      'Bản sao có nhân viên với chức vụ không tồn tại.',
    )
    requireThat(
      restored.Employees.every(
        (e) => e.employmentStatus !== 'PENDING' || (!e.active && e.role === 'EMPLOYEE'),
      ),
      'Bản sao có yêu cầu đăng ký không hợp lệ.',
    )
    const uids = restored.Employees.flatMap((e) => (e.uid ? [e.uid] : []))
    requireThat(new Set(uids).size === uids.length, 'Bản sao lưu có mã tài khoản Firebase bị trùng.')
    for (const key of tableNames)
      requireThat(
        new Set(restored[key].map((x) => x.id)).size === restored[key].length,
        'Bản sao lưu có mã bản ghi bị trùng.',
      )
    const ingMap = new Map(restored.Ingredients.map((i) => [i.id, i]))
    for (const detail of restored.StockReportDetails) {
      if (!detail.quantityStatus) {
        const ing = ingMap.get(detail.ingredientId)
        if (ing) {
          detail.quantityStatus = classify(detail.quantity, ing.minimum, true) as 'ENOUGH' | 'LOW' | 'OUT'
          detail.status = stockStatusFromQuantity(detail.good, detail.quantityStatus)
        }
      }
    }
    Object.assign(db, restored)
    audit(me.id, 'Khôi phục bản sao lưu')
    return { restored: true }
  }
  if (resource === 'me' && method === 'PATCH') {
    const req = patchInputs.me.parse(body)
    const target = byId(db.Employees, me.id)
    const patch: Partial<Tables['Employees'][number]> = {}
    if (req.avatarUrl !== undefined) patch.avatarUrl = req.avatarUrl ?? undefined
    if (req.phone !== undefined) patch.phone = req.phone
    const updated = update(target, patch, false)
    audit(updated.id, 'Cập nhật hồ sơ cá nhân')
    return updated
  }
  if (resource === 'sessions' && id === 'revoke' && method === 'POST') {
    const req = extraInputs['sessions/revoke'].parse(body)
    const targetId = req.employeeId ?? me.id
    if (targetId !== me.id) {
      right('employees.lock')
      const target = byId(db.Employees, targetId)
      if (me.role !== 'OWNER') {
        requireThat(target.role !== 'OWNER', 'Bạn không thể thu hồi phiên của chủ quán.', 403)
        for (const perm of rolePermissions(db, target.role))
          requireThat(
            allowed(db, me, perm),
            'Bạn không thể thu hồi phiên của tài khoản có quyền cao hơn.',
            403,
          )
      }
    }
    const target = byId(db.Employees, targetId)
    update(target, { sessionRevokedAt: now }, false)
    for (const device of db.Devices.filter((d) => d.employeeId === target.id && d.active))
      update(device, { active: false }, false)
    audit(target.id, 'Thu hồi phiên đăng nhập')
    return { revoked: true, employeeId: target.id, revokedAt: now }
  }
  if (resource === 'account-deactivate') {
    owner()
    const target = byId(db.Employees, id)
    requireThat(target.id !== me.id && target.role !== 'OWNER', 'Không thể xóa tài khoản chủ quán.', 400)
    update(target, { active: false, employmentStatus: 'LEFT', sessionRevokedAt: now })
    for (const device of db.Devices.filter((entry) => entry.employeeId === target.id && entry.active))
      update(device, { active: false }, false)
    audit(target.id, 'Ngừng tài khoản, giữ lịch sử')
    return { deactivated: true }
  }
  if (resource === 'account-delete') {
    owner()
    const target = byId(db.Employees, id)
    requireThat(target.id !== me.id && target.role !== 'OWNER', 'Không thể xóa tài khoản chủ quán.', 400)
    requireThat(
      target.version === versionInput.parse(body).version,
      'Dữ liệu đã thay đổi. Hãy tải lại và thử lại.',
    )
    const employeeId = target.id
    const affectedShifts = new Set(
      db.ShiftRegistrations.filter((row) => row.employeeId === employeeId && row.status === 'CONFIRMED').map(
        (row) => row.shiftId,
      ),
    )
    const attendanceIds = new Set(
      db.Attendance.filter((row) => row.employeeId === employeeId).map((row) => row.id),
    )
    const personalIds = new Set([employeeId, ...attendanceIds])
    for (const table of [
      db.Devices,
      db.ShiftRegistrations,
      db.AttendanceRequests,
      db.SalaryRates,
      db.PayrollDetails,
      db.PayrollTransactions,
      db.ChecklistResults,
      db.Notifications,
    ]) {
      for (const row of table) if (row.employeeId === employeeId) personalIds.add(row.id)
    }
    const identityStrings = [target.name, target.email, target.phone, target.uid, target.code].filter(
      (value): value is string => !!value && value.length >= 3,
    )
    const containsPersonalId = (value: unknown): boolean => {
      if (typeof value === 'string') return personalIds.has(value) || identityStrings.includes(value)
      if (Array.isArray(value)) return value.some(containsPersonalId)
      if (value && typeof value === 'object') return Object.values(value).some(containsPersonalId)
      return false
    }
    const redactText = (text: string) =>
      identityStrings.reduce((value, identifier) => value.replaceAll(identifier, '[đã xóa]'), text)
    db.Employees = db.Employees.filter((row) => row.id !== employeeId)
    db.Devices = db.Devices.filter((row) => row.employeeId !== employeeId)
    db.ShiftRegistrations = db.ShiftRegistrations.filter((row) => row.employeeId !== employeeId)
    db.Attendance = db.Attendance.filter((row) => row.employeeId !== employeeId)
    db.AttendanceRequests = db.AttendanceRequests.filter(
      (row) => row.employeeId !== employeeId && (!row.attendanceId || !attendanceIds.has(row.attendanceId)),
    )
    db.SalaryRates = db.SalaryRates.filter((row) => row.employeeId !== employeeId)
    db.PayrollDetails = db.PayrollDetails.filter(
      (row) => row.employeeId !== employeeId && !attendanceIds.has(row.attendanceId),
    )
    db.PayrollTransactions = db.PayrollTransactions.filter((row) => row.employeeId !== employeeId)
    db.ChecklistResults = db.ChecklistResults.filter((row) => row.employeeId !== employeeId)
    db.Notifications = db.Notifications.filter((row) => row.employeeId !== employeeId)
    db.Operations = db.Operations.filter(
      (row) => row.employeeId !== employeeId && !containsPersonalId(row.result),
    )
    db.AuditLogs = db.AuditLogs.filter(
      (row) => row.employeeId !== employeeId && !personalIds.has(row.subject),
    )
    const touched = (row: { version: number; updatedAt: string }) => {
      row.version += 1
      row.updatedAt = now
    }
    for (const row of db.StockReports) {
      if (row.employeeId === employeeId || row.reviewedBy === employeeId) {
        if (row.employeeId === employeeId) row.employeeId = 'system'
        if (row.reviewedBy === employeeId) delete row.reviewedBy
        touched(row)
      }
    }
    for (const row of db.StockReportDetails) {
      const note = redactText(row.note)
      if (row.reviewedBy === employeeId || note !== row.note) {
        if (row.reviewedBy === employeeId) delete row.reviewedBy
        row.note = note
        touched(row)
      }
    }
    for (const row of db.InventoryMovements) {
      const reason = redactText(row.reason)
      if (row.actorId === employeeId || reason !== row.reason) {
        if (row.actorId === employeeId) row.actorId = 'system'
        row.reason = reason
        touched(row)
      }
    }
    for (const row of db.InventoryDocuments) {
      let changed = false
      if (row.actorId === employeeId) {
        row.actorId = 'system'
        changed = true
      }
      const note = redactText(row.note)
      if (row.note !== note) {
        row.note = note
        changed = true
      }
      for (const line of row.lines) {
        for (const key of ['reviewedBy', 'employeeId', 'actorId']) {
          if (line[key] === employeeId) {
            delete line[key]
            changed = true
          }
        }
        for (const [key, value] of Object.entries(line)) {
          if (typeof value !== 'string') continue
          const redacted = redactText(value)
          if (redacted !== value) {
            line[key] = redacted
            changed = true
          }
        }
      }
      if (changed) touched(row)
    }
    for (const row of db.ShiftRegistrations) {
      if (row.cancelReviewedBy === employeeId) {
        delete row.cancelReviewedBy
        touched(row)
      }
    }
    for (const row of db.AttendanceRequests) {
      if (row.reviewedBy === employeeId) {
        delete row.reviewedBy
        touched(row)
      }
    }
    for (const row of db.Attendance) {
      if (row.approval?.reviewedBy === employeeId) {
        row.approval.reviewedBy = 'system'
        touched(row)
      }
    }
    for (const row of db.PayrollPeriods) {
      if (row.confirmedBy === employeeId) {
        delete row.confirmedBy
        touched(row)
      }
    }
    for (const row of db.PayrollTransactions) {
      let changed = false
      if (row.actorId === employeeId) {
        row.actorId = 'system'
        changed = true
      }
      if (row.reviewedBy === employeeId) {
        delete row.reviewedBy
        changed = true
      }
      if (changed) touched(row)
    }
    for (const row of db.ChecklistTemplates) {
      if (row.assignedEmployeeId === employeeId) {
        row.active = false
        delete row.assignedEmployeeId
        touched(row)
      }
    }
    for (const row of db.PayrollDetails) {
      let changed = false
      for (const segment of row.rateSegments ?? []) {
        if (segment.rateEmployeeId === employeeId) {
          segment.rateEmployeeId = null
          changed = true
        }
      }
      if (changed) touched(row)
    }
    for (const row of db.Notifications) {
      const title = redactText(row.title),
        body = redactText(row.body)
      if (title !== row.title || body !== row.body) {
        row.title = title
        row.body = body
        touched(row)
      }
    }
    for (const row of db.AuditLogs) {
      const detail = redactText(row.detail)
      if (detail !== row.detail) {
        row.detail = detail
        touched(row)
      }
    }
    for (const shift of activeShifts(db).filter((row) => affectedShifts.has(row.id) && row.endsAt > now))
      promoteWaitlist(shift)
    audit('system', 'Xóa vĩnh viễn nhân viên và lịch sử cá nhân')
    return { deleted: true }
  }
  if (resource === 'employees') {
    right(method === 'POST' ? 'employees.create' : 'employees.edit')
    const item = employeeInput.parse(body)
    const existing = method === 'PATCH' ? byId(db.Employees, id) : undefined
    if (mode === 'production') {
      requireThat(
        !existing?.uid || item.email.toLowerCase() === existing.email.toLowerCase(),
        'Email của tài khoản đã liên kết không thể sửa trong hồ sơ này.',
        409,
      )
      item.uid = existing?.uid
    }
    requireThat(
      !item.employmentStatus || item.active === (item.employmentStatus === 'ACTIVE'),
      'Trạng thái tài khoản không hợp lệ.',
    )
    if (existing && existing.active !== item.active) right('employees.lock')
    if (existing?.employmentStatus === 'PENDING') {
      right('employees.lock')
      requireThat(
        item.role === 'EMPLOYEE' &&
          (item.employmentStatus === 'ACTIVE' ||
            item.employmentStatus === 'LOCKED' ||
            item.employmentStatus === 'LEFT'),
        'Hồ sơ đang chờ duyệt chỉ có thể được duyệt hoặc từ chối với chức vụ Nhân viên.',
        409,
      )
    } else {
      requireThat(item.employmentStatus !== 'PENDING', 'Trạng thái tài khoản không hợp lệ.', 409)
    }
    requireThat(
      db.Roles.some((r) => r.code === item.role),
      'Chức vụ không tồn tại.',
    )
    if (me.role !== 'OWNER') {
      requireThat(
        item.role !== 'OWNER' && existing?.role !== 'OWNER',
        'Bạn không thể gán hoặc sửa tài khoản chủ quán.',
        403,
      )
      if (item.role !== 'EMPLOYEE' || (existing && existing.role !== 'EMPLOYEE')) {
        right('settings.roles')
        for (const perm of rolePermissions(db, item.role))
          requireThat(
            allowed(db, me, perm),
            'Bạn không thể gán chức vụ có quyền vượt quá quyền hạn của mình.',
            403,
          )
        if (existing)
          for (const perm of rolePermissions(db, existing.role))
            requireThat(
              allowed(db, me, perm),
              'Bạn không thể thay đổi chức vụ có quyền vượt quá quyền hạn của mình.',
              403,
            )
      }
    }
    requireThat(
      !existing || existing.id !== me.id || (item.active && item.role === me.role),
      'Bạn không thể tự khóa hoặc đổi quyền của mình.',
    )
    requireThat(
      !db.Employees.some(
        (x) =>
          x.id !== id &&
          (x.email.toLowerCase() === item.email.toLowerCase() || (!!item.uid && x.uid === item.uid)),
      ),
      'Email hoặc mã tài khoản đã được sử dụng.',
    )
    const nextCode = () => {
      const max = db.Employees.reduce((m, e) => {
        const match = e.code?.match(/^NV(\d+)$/)
        return match ? Math.max(m, Number(match[1])) : m
      }, 0)
      return `NV${String(max + 1).padStart(3, '0')}`
    }
    const payload = {
      ...item,
      ...(item.notes !== undefined ? { notes: item.notes.trim() || undefined } : {}),
      code: item.code || existing?.code || nextCode(),
      ...((existing?.active && !item.active) || (existing?.employmentStatus === 'PENDING' && !item.active)
        ? { sessionRevokedAt: now }
        : {}),
    }
    const result = existing ? update(existing, payload) : insert(db.Employees, payload)
    if (existing?.active && !item.active)
      for (const device of db.Devices.filter((d) => d.employeeId === result.id && d.active))
        update(device, { active: false }, false)
    audit(
      result.id,
      existing?.employmentStatus === 'PENDING'
        ? item.active
          ? 'Duyệt yêu cầu đăng ký'
          : 'Từ chối yêu cầu đăng ký'
        : 'Cập nhật hồ sơ nhân viên',
    )
    return result
  }
  if (resource === 'roles') {
    right('settings.roles')
    const creating = method === 'POST'
    const data = creating ? inputs.roles.parse(body) : patchInputs.roles.parse(body)
    const role = creating ? (data as ReturnType<typeof inputs.roles.parse>).code : roleSchema.parse(id)
    requireThat(
      role !== 'OWNER' && role !== 'EMPLOYEE',
      'Không thể thay đổi quyền mặc định của chủ quán hoặc nhân viên.',
    )
    if (me.role !== 'OWNER') {
      requireThat(role !== me.role, 'Bạn không thể tự sửa quyền của chức vụ mình.', 403)
      for (const perm of data.permissions)
        requireThat(allowed(db, me, perm), 'Bạn không thể cấp quyền vượt quá quyền hạn của mình.', 403)
      if (!creating)
        for (const perm of rolePermissions(db, role))
          requireThat(
            allowed(db, me, perm),
            'Bạn không thể sửa chức vụ có quyền vượt quá quyền hạn của mình.',
            403,
          )
    }
    if (creating) {
      requireThat(!db.Roles.some((r) => r.code === role), 'Chức vụ đã tồn tại.')
      insert(db.Roles, { code: role, name: (data as ReturnType<typeof inputs.roles.parse>).name })
    } else
      requireThat(
        db.Roles.some((r) => r.code === role),
        'Chức vụ không tồn tại.',
        404,
      )
    for (const key of permissions) {
      const row = db.Permissions.find((x) => x.role === role && x.key === key)
      if (row) update(row, { enabled: data.permissions.includes(key) }, false)
      else insert(db.Permissions, { role, key, enabled: data.permissions.includes(key) })
    }
    audit(role, 'Cập nhật chức vụ và quyền')
    return { updated: true }
  }
  if (resource === 'shift-templates') {
    right('shifts.edit')
    const item = inputs['shift-templates'].parse(body)
    const sampleBounds = shiftBounds('2026-01-10', item.start, item.end)
    const sampleOpens = localInstant(
      addDays('2026-01-10', -(item.registrationDays ?? db.Settings[0]?.registrationDays ?? 7)),
      '00:00',
    )
    const sampleCloses = new Date(
      Date.parse(sampleBounds.startsAt) - (item.closeBeforeMinutes ?? 0) * 60000,
    ).toISOString()
    requireThat(sampleOpens < sampleCloses, 'Thời gian mở đăng ký phải trước thời gian đóng đăng ký.')
    const saved =
      method === 'PATCH' ? update(byId(db.ShiftTemplates, id), item) : insert(db.ShiftTemplates, item)
    if (db.Settings[0]?.autoSchedule && saved.active && saved.autoRepeat !== false)
      generate(db, vietnamDay(clock), 14, now, saved.id, true)
    return saved
  }
  if (resource === 'shifts') {
    right('shifts.edit')
    if (id === 'generate') {
      const { from, days, copyPreviousWeek: copy } = extraInputs['shifts/generate'].parse(body)
      if (copy) {
        requireThat(
          method === 'POST' && days === 7 && from >= vietnamDay(clock),
          'Chọn một tuần bắt đầu từ hôm nay trở đi.',
          400,
        )
        return copyPreviousWeek(db, from, now)
      }
      return generate(db, from, days, now)
    }
    if (method === 'DELETE') {
      const row = byId(activeShifts(db), id)
      const hasVersion =
        body !== null &&
        typeof body === 'object' &&
        'version' in body &&
        (body as { version?: unknown }).version !== undefined
      if (hasVersion)
        requireThat(
          row.version === versionInput.parse(body).version,
          'Dữ liệu đã thay đổi. Hãy tải lại và thử lại.',
        )
      requireThat(
        !db.Attendance.some((a) => a.shiftId === row.id),
        'Ca đã có dữ liệu chấm công, không thể xóa.',
      )
      for (const reg of db.ShiftRegistrations.filter(
        (r) => r.shiftId === row.id && r.status !== 'CANCELLED',
      )) {
        update(
          reg,
          {
            status: 'CANCELLED',
            cancelStatus: undefined,
            cancelReviewedBy: undefined,
            cancelReason: undefined,
          },
          false,
        )
        notify(db, reg.employeeId, 'Ca làm đã bị hủy', `${row.name} · ${row.date}`, 'shifts', now)
      }
      update(row, { deletedAt: now }, false)
      if (!db.ScheduledJobs.some((x) => x.key === 'auto-day' && x.slot === row.date && x.status === 'DONE'))
        db.ScheduledJobs.push({
          ...metadata(undefined, now),
          key: 'auto-day',
          slot: row.date,
          status: 'DONE',
        })
      audit(row.id, `Xóa ca làm: ${row.name} · ${row.date}`)
      return row
    }
    const data = method === 'PATCH' ? patchInputs.shifts.parse(body) : inputs.shifts.parse(body),
      t = byId(db.ShiftTemplates, data.templateId)
    const startTime = data.start ?? t.start
    const endTime = data.end ?? t.end
    requireThat(startTime !== endTime, 'Giờ bắt đầu và kết thúc phải khác nhau.')
    const bounds = shiftBounds(data.date, startTime, endTime)
    const payload = {
      templateId: data.templateId,
      date: data.date,
      name: data.name ?? t.name,
      capacity: data.capacity ?? t.capacity,
      note: data.note?.trim() || undefined,
      ...bounds,
      opensAt: localInstant(
        addDays(data.date, -(t.registrationDays ?? db.Settings[0]?.registrationDays ?? 7)),
        '00:00',
      ),
      closesAt: new Date(Date.parse(bounds.startsAt) - (t.closeBeforeMinutes ?? 0) * 60000).toISOString(),
    }
    requireThat(payload.opensAt < payload.closesAt, 'Thời gian mở đăng ký phải trước thời gian đóng đăng ký.')
    requireThat(
      !activeShifts(db).some((s) => s.id !== id && s.date === data.date && s.templateId === t.id),
      'Ca làm đã có trong lịch.',
    )
    if (method === 'POST') return insert(db.Shifts, payload)
    const row = byId(activeShifts(db), id),
      staff = activeRegistrations(db, row.id)
    const attendance = db.Attendance.filter((a) => a.shiftId === row.id)
    if (attendance.length) {
      requireThat(!locked(row.date), 'Kỳ lương của ca này đã khóa.')
      requireThat(
        payload.templateId === row.templateId && payload.date === row.date && payload.name === row.name &&
          payload.startsAt === row.startsAt && payload.capacity === row.capacity && payload.note === row.note,
        'Ca đã có chấm công, chỉ được thay đổi giờ kết thúc.',
      )
    }
    requireThat(
      staff.length <= payload.capacity &&
        !staff.some((r) => overlapFor(r.employeeId, { ...row, ...payload })),
      'Thay đổi làm giảm suất đã đăng ký hoặc gây trùng ca.',
    )
    for (const r of staff)
      notify(db, r.employeeId, 'Lịch làm đã thay đổi', `${payload.name} · ${payload.date}`, 'shifts', now)
    for (const manager of db.Employees.filter(
      (e) =>
        e.active && e.id !== me.id && allowed(db, e, 'shifts') && !staff.some((r) => r.employeeId === e.id),
    ))
      notify(db, manager.id, 'Lịch làm đã thay đổi', `${payload.name} · ${payload.date}`, 'shifts', now)
    audit(row.id, `Cập nhật ca làm: ${payload.name} · ${payload.date}`)
    const saved = update(row, payload)
    for (const event of attendance)
      update(event, attendanceTotals(saved, event.inAt, event.outAt, event.breakMinutes, db.Settings[0]?.lateGrace ?? 0), false)
    promoteWaitlist(saved)
    return saved
  }
  if (resource === 'shift-registrations') {
    const cancel = (
      row: Tables['ShiftRegistrations'][number],
      shift: Tables['Shifts'][number],
      reviewedBy?: string,
    ) => {
      const wasConfirmed = row.status === 'CONFIRMED'
      update(
        row,
        {
          status: 'CANCELLED',
          cancelStatus: reviewedBy ? 'APPROVED' : undefined,
          cancelReviewedBy: reviewedBy,
          ...(reviewedBy ? {} : { cancelReason: undefined }),
        },
        false,
      )
      if (wasConfirmed) promoteWaitlist(shift)
      return row
    }
    if (method === 'PATCH') {
      right('shifts.assign')
      const row = byId(db.ShiftRegistrations, id)
      const shift = byId(activeShifts(db), row.shiftId)
      const decision = patchInputs['shift-registrations'].parse(body)
      requireThat(
        row.cancelStatus === 'PENDING' && row.status === 'CONFIRMED',
        'Yêu cầu hủy ca đã được xử lý.',
      )
      requireThat(
        !db.Attendance.some((a) => a.shiftId === shift.id && a.employeeId === row.employeeId),
        'Ca đã được chấm công.',
      )
      requireThat(row.version === decision.version, 'Dữ liệu đã thay đổi. Hãy tải lại và thử lại.')
      if (decision.status === 'APPROVED') cancel(row, shift, me.id)
      else update(row, { cancelStatus: 'REJECTED', cancelReviewedBy: me.id }, false)
      notify(
        db,
        row.employeeId,
        'Yêu cầu hủy ca đã được xử lý',
        decision.status === 'APPROVED' ? 'Đã phê duyệt' : 'Đã từ chối',
        'shifts',
        now,
      )
      audit(row.id, `Duyệt hủy ca: ${decision.status}`)
      return row
    }
    if (id === 'bulk') {
      const { shiftIds } = extraInputs['shift-registrations/bulk'].parse(body)
      return shiftIds.map((shiftId) => mutate(db, { ...input, id: undefined, body: { shiftId } }))
    }
    const req = inputs[resource].parse(body),
      shift = byId(activeShifts(db), req.shiftId)
    const employeeId = req.employeeId ?? me.id
    if (req.employeeId && req.employeeId !== me.id) right('shifts.assign')
    const targetEmployee = byId(db.Employees, employeeId)
    requireThat(targetEmployee.active, 'Tài khoản đã ngừng hoạt động.')
    if (!req.cancel && employeeId === me.id) {
      requireThat(now >= shift.opensAt && now < shift.closesAt, 'Ca nằm ngoài thời gian đăng ký.')
      requireThat(
        canTakeShift(targetEmployee, shift),
        'Chức vụ của bạn không thuộc điều kiện đăng ký ca này.',
        403,
      )
    }
    let row = db.ShiftRegistrations.find((r) => r.shiftId === shift.id && r.employeeId === employeeId)
    if (req.cancel) {
      requireThat(row && row.status !== 'CANCELLED', 'Bạn chưa đăng ký ca.')
      requireThat(
        !db.Attendance.some((a) => a.shiftId === shift.id && a.employeeId === employeeId),
        'Ca đã được chấm công.',
      )
      if (
        row.status === 'CONFIRMED' &&
        employeeId === me.id &&
        me.role !== 'OWNER' &&
        Date.parse(shift.startsAt) - clock.getTime() <= (db.Settings[0]?.lateCancelHours ?? 2) * 3600000
      ) {
        if (row.cancelStatus === 'PENDING') return row
        const cancelReason = req.reason?.trim() || undefined
        update(row, { cancelStatus: 'PENDING', cancelReviewedBy: undefined, cancelReason }, false)
        for (const person of db.Employees.filter(
          (e) => e.active && e.id !== me.id && allowed(db, e, 'shifts.assign'),
        ))
          notify(
            db,
            person.id,
            'Yêu cầu hủy ca sát giờ',
            cancelReason ? `${shift.name} · ${me.name} · ${cancelReason}` : `${shift.name} · ${me.name}`,
            'shifts',
            now,
          )
        return row
      }
      return cancel(row, shift)
    }
    if (row && row.status === 'CONFIRMED') return row
    if (row && row.status === 'WAITING') {
      if (activeRegistrations(db, shift.id).length >= shift.capacity) return row
      requireThat(!overlapFor(employeeId, shift), 'Ca này trùng với ca đã đăng ký.')
      update(
        row,
        {
          status: 'CONFIRMED',
          cancelStatus: undefined,
          cancelReviewedBy: undefined,
          cancelReason: undefined,
        },
        false,
      )
      notify(db, employeeId, 'Đăng ký ca thành công', `${shift.name} · ${shift.date}`, 'shifts', now)
      return row
    }
    requireThat(!overlapFor(employeeId, shift), 'Ca này trùng với ca đã đăng ký.')
    const status = activeRegistrations(db, shift.id).length >= shift.capacity ? 'WAITING' : 'CONFIRMED'
    row = row
      ? update(
          row,
          { status, cancelStatus: undefined, cancelReviewedBy: undefined, cancelReason: undefined },
          false,
        )
      : insert(db.ShiftRegistrations, { shiftId: shift.id, employeeId, status })
    notify(
      db,
      employeeId,
      status === 'WAITING' ? 'Đã vào danh sách chờ' : 'Đăng ký ca thành công',
      `${shift.name} · ${shift.date}`,
      'shifts',
      now,
    )
    if (employeeId === me.id) {
      for (const manager of db.Employees.filter(
        (e) => e.active && e.id !== me.id && allowed(db, e, 'shifts'),
      ))
        notify(
          db,
          manager.id,
          status === 'WAITING' ? 'Nhân viên vào danh sách chờ' : 'Nhân viên đăng ký ca',
          `${targetEmployee.name} · ${shift.name} · ${shift.date}`,
          'shifts',
          now,
        )
    }
    return row
  }
  if (resource === 'attendance-events') {
    if (method === 'PATCH') {
      owner()
      const event = byId(db.Attendance, id)
      const shift = byId(db.Shifts, event.shiftId)
      const req = patchInputs['attendance-events'].parse(body)
      requireThat(!locked(shift.date), 'Kỳ lương của ca này đã khóa.')
      requireThat(
        req.inAt < req.outAt &&
          req.breakMinutes <= Math.floor((Date.parse(req.outAt) - Date.parse(req.inAt)) / 60000),
        'Giờ công điều chỉnh không hợp lệ.',
      )
      const before = { inAt: event.inAt, outAt: event.outAt, breakMinutes: event.breakMinutes }
      const updated = update(event, {
        inAt: req.inAt,
        outAt: req.outAt,
        breakMinutes: req.breakMinutes,
        ...attendanceTotals(shift, req.inAt, req.outAt, req.breakMinutes, db.Settings[0]?.lateGrace ?? 0),
      })
      audit(
        event.id,
        JSON.stringify({
          before,
          inAt: req.inAt,
          outAt: req.outAt,
          breakMinutes: req.breakMinutes,
          reason: req.reason,
        }),
      )
      return updated
    }
    const req = inputs[resource].parse(body),
      shift = byId(activeShifts(db), req.shiftId)
    ownShift(shift.id)
    requireThat(!locked(shift.date), 'Kỳ lương của ca này đã khóa.')
    const settings = db.Settings[0]
    const earlyWindow = (settings?.checkInEarlyMinutes ?? 60) * 60000
    if (mode === 'production')
      requireThat(
        now >= new Date(Date.parse(shift.startsAt) - earlyWindow).toISOString() &&
          now <= new Date(Date.parse(shift.endsAt) + 43200000).toISOString(),
        'Đã ngoài thời gian chấm công.',
      )
    if (settings?.networkEnabled)
      requireThat(ipAllowed(input.ip, settings.allowedIps), 'Hãy kết nối mạng của cửa hàng.', 403)
    if (settings?.gpsEnabled) {
      requireThat(req.location, 'Cần vị trí hiện tại để chấm công.', 403)
      const maxAccuracy = settings.gpsAccuracy ?? settings.radius
      requireThat(req.location.accuracy !== undefined, 'Độ chính xác GPS chưa đạt yêu cầu. Hãy thử lại.', 403)
      requireThat(
        req.location.accuracy <= maxAccuracy,
        `Độ chính xác GPS chưa đạt yêu cầu (sai số ${Math.round(req.location.accuracy)} m, tối đa ${maxAccuracy} m). Hãy thử lại.`,
        403,
      )
      const rad = Math.PI / 180
      const a =
        Math.sin(((req.location.latitude - settings.latitude) * rad) / 2) ** 2 +
        Math.cos(settings.latitude * rad) *
          Math.cos(req.location.latitude * rad) *
          Math.sin(((req.location.longitude - settings.longitude) * rad) / 2) ** 2
      const distance = 12742000 * Math.asin(Math.sqrt(Math.min(a, 1)))
      requireThat(
        distance <= settings.radius,
        `Bạn đang ở ngoài phạm vi cửa hàng (cách ${Math.round(distance)} m, cho phép ${settings.radius} m).`,
        403,
      )
    }
    const previous = db.Attendance.find((a) => a.employeeId === me.id && a.shiftId === shift.id)
    const grace = settings?.lateGrace ?? 0
    if (req.action === 'in') {
      if (previous) return previous
      requireThat(
        !db.Attendance.some((a) => {
          if (a.employeeId !== me.id || a.outAt) return false
          const oldShift = db.Shifts.find((s) => s.id === a.shiftId)
          return !oldShift || oldShift.date >= shift.date || oldShift.endsAt > shift.startsAt
        }),
        'Bạn còn ca chưa chấm công ra.',
      )
      const created = insert(db.Attendance, {
        shiftId: shift.id,
        employeeId: me.id,
        inAt: now,
        outAt: null,
        breakMinutes: 0,
        ...attendanceTotals(shift, now, null, 0, grace),
      })
      if (created.late > 0) {
        notify(db, me.id, 'Chấm công muộn', `${shift.name} · Đi muộn ${created.late} phút`, 'history', now)
        for (const manager of db.Employees.filter(
          (e) => e.active && e.id !== me.id && allowed(db, e, 'attendance'),
        ))
          notify(
            db,
            manager.id,
            'Chấm công bất thường',
            `${me.name} · ${shift.name} · Đi muộn ${created.late} phút`,
            'shifts',
            now,
          )
      }
      return created
    }
    requireThat(previous, 'Bạn chưa chấm công vào.')
    if (previous.outAt) return previous
    const outstanding = tasksFor(db, shift, me.id).filter(
      (item) =>
        !db.ChecklistResults.some(
          (r) =>
            r.shiftId === shift.id && r.itemId === item.id && (r.status === 'DONE' || r.status === 'REVIEW'),
        ),
    )
    const othersWorking = db.Attendance.some(
      (a) => a.shiftId === shift.id && a.employeeId !== me.id && !a.outAt,
    )
    if (outstanding.length && !othersWorking) {
      requireThat(req.outstandingReason?.trim(), 'Cần ghi lý do công việc tồn đọng trước khi chấm công ra.')
      for (const person of db.Employees.filter((e) => e.active && e.id !== me.id && allowed(db, e, 'work')))
        notify(
          db,
          person.id,
          'Công việc tồn đọng',
          `${shift.name} · ${req.outstandingReason?.trim()}`,
          'work',
          now,
        )
    }
    requireThat(
      req.breakMinutes <= Math.floor((Date.parse(now) - Date.parse(previous.inAt)) / 60000),
      'Thời gian nghỉ vượt quá thời gian có mặt.',
    )
    const updated = update(
      previous,
      {
        outAt: now,
        outstandingReason: outstanding.length && !othersWorking ? req.outstandingReason?.trim() : undefined,
        breakMinutes: req.breakMinutes,
        ...attendanceTotals(shift, previous.inAt, now, req.breakMinutes, grace),
      },
      false,
    )
    if (updated.early > 0) {
      notify(db, me.id, 'Chấm công về sớm', `${shift.name} · Về sớm ${updated.early} phút`, 'history', now)
      for (const manager of db.Employees.filter(
        (e) => e.active && e.id !== me.id && allowed(db, e, 'attendance'),
      ))
        notify(
          db,
          manager.id,
          'Chấm công bất thường',
          `${me.name} · ${shift.name} · Về sớm ${updated.early} phút`,
          'shifts',
          now,
        )
    }
    return updated
  }
  if (resource === 'attendance-approvals') {
    right('attendance.approve')
    const event = byId(db.Attendance, id)
    const req = attendanceApprovalInput.parse(body)
    requireThat(event.outAt, 'Ca chưa chấm công ra.')
    const start = Date.parse(event.inAt),
      end = Date.parse(event.outAt)
    requireThat(
      !db.PayrollPeriods.some(
        (p) =>
          (p.status === 'CONFIRMED' || p.status === 'PAID') &&
          start < Date.parse(`${addDays(p.to, 1)}T00:00:00+07:00`) &&
          end > Date.parse(`${p.from}T00:00:00+07:00`),
      ),
      'Giờ công thuộc kỳ đã khóa.',
    )
    const approval = { reviewedBy: me.id, reviewedAt: now, minutes: req.minutes, intervals: req.intervals }
    try {
      buildPayrollForPeriod(
        [{ ...event, approval }],
        [{ ...metadata('validation', now), effective: '1970-01-01', hourly: 0 }],
        { from: vietnamDay(event.inAt), to: vietnamDay(event.outAt) },
      )
    } catch {
      throw new Problem(
        409,
        'INVALID_APPROVAL',
        'Các khoảng giờ duyệt không khớp số phút hoặc giờ chấm công.',
      )
    }
    const result = update(event, { approval })
    audit(event.id, 'Duyệt khoảng giờ tính lương')
    return result
  }
  if (resource === 'attendance-approvals') return right('attendance.approve')
  if (resource === 'attendance-requests') {
    if (method === 'POST') {
      const req = inputs[resource].parse(body)
      const event = req.attendanceId
        ? byId(db.Attendance, req.attendanceId)
        : db.Attendance.find((a) => a.employeeId === me.id && a.shiftId === req.shiftId)
      requireThat(event || req.shiftId, 'Chọn ca hoặc bản ghi chấm công.')
      if (event) requireThat(event.employeeId === me.id, 'Bạn chỉ có thể điều chỉnh giờ công của mình.', 403)
      const shift = byId(activeShifts(db), event?.shiftId ?? req.shiftId)
      ownShift(shift.id)
      requireThat(!req.shiftId || req.shiftId === shift.id, 'Ca làm không khớp bản ghi chấm công.')
      requireThat(!locked(shift.date), 'Ca thuộc kỳ lương đã khóa.')
      requireThat(
        req.inAt < req.outAt &&
          req.breakMinutes <= Math.floor((Date.parse(req.outAt) - Date.parse(req.inAt)) / 60000),
        'Giờ công điều chỉnh không hợp lệ.',
      )
      requireThat(
        !db.AttendanceRequests.some(
          (x) =>
            x.employeeId === me.id &&
            x.status === 'PENDING' &&
            ((x.attendanceId === event?.id && !!event) || x.shiftId === shift.id),
        ),
        'Đã có yêu cầu đang chờ xét duyệt.',
      )
      for (const person of db.Employees.filter(
        (e) => e.active && e.id !== me.id && allowed(db, e, 'attendance.approve'),
      ))
        notify(db, person.id, 'Yêu cầu điều chỉnh chấm công', `${shift.name} · ${me.name}`, 'shifts', now)
      return insert(db.AttendanceRequests, {
        ...req,
        attendanceId: event?.id,
        shiftId: shift.id,
        employeeId: me.id,
        status: 'PENDING',
      })
    }
    right('attendance.approve')
    const req = byId(db.AttendanceRequests, id)
    let event = req.attendanceId ? byId(db.Attendance, req.attendanceId) : undefined
    const shift = byId(db.Shifts, event?.shiftId ?? req.shiftId)
    const { status } = patchInputs['attendance-requests'].parse(body)
    requireThat(req.status === 'PENDING' && !locked(shift.date), 'Yêu cầu đã xử lý hoặc kỳ lương đã khóa.')
    if (status === 'APPROVED') {
      event ??= db.Attendance.find((a) => a.shiftId === shift.id && a.employeeId === req.employeeId)
      if (!event) {
        requireThat(
          !db.Attendance.some((a) => a.shiftId === shift.id && a.employeeId === req.employeeId),
          'Ca đã có bản ghi chấm công. Hãy tạo yêu cầu mới.',
        )
        event = insert(db.Attendance, {
          shiftId: shift.id,
          employeeId: req.employeeId,
          inAt: req.inAt,
          outAt: req.outAt,
          breakMinutes: req.breakMinutes,
          ...attendanceTotals(shift, req.inAt, req.outAt, req.breakMinutes, db.Settings[0]?.lateGrace ?? 0),
        })
      } else {
        update(
          event,
          {
            approval:
              event.inAt === req.inAt && event.outAt === req.outAt && event.breakMinutes === req.breakMinutes
                ? event.approval
                : undefined,
            inAt: req.inAt,
            outAt: req.outAt,
            breakMinutes: req.breakMinutes,
            ...attendanceTotals(shift, req.inAt, req.outAt, req.breakMinutes, db.Settings[0]?.lateGrace ?? 0),
          },
          false,
        )
      }
    }
    audit(
      event?.id ?? shift.id,
      JSON.stringify({ status, request: req.id, inAt: req.inAt, outAt: req.outAt }),
    )
    notify(
      db,
      req.employeeId,
      'Yêu cầu giờ công đã được xử lý',
      status === 'APPROVED' ? 'Đã phê duyệt' : 'Đã từ chối',
      'history',
      now,
    )
    return update(req, { status, reviewedBy: me.id, attendanceId: event?.id })
  }
  if (resource === 'salary-rates') {
    right('payroll.edit')
    const req = inputs[resource].parse(body)
    if (req.employeeId) byId(db.Employees, req.employeeId)
    const effectiveAt = req.effectiveAt ?? localInstant(req.effective, '00:00')
    requireThat(vietnamDay(effectiveAt) === req.effective, 'Ngày và thời điểm hiệu lực không khớp.')
    requireThat(
      !db.PayrollPeriods.some(
        (p) =>
          (p.status === 'CONFIRMED' || p.status === 'PAID') &&
          Date.parse(effectiveAt) < Date.parse(`${addDays(p.to, 1)}T00:00:00+07:00`),
      ),
      'Chọn thời điểm hiệu lực sau kỳ lương đã khóa.',
    )
    requireThat(
      !db.SalaryRates.some(
        (x) =>
          x.employeeId === req.employeeId &&
          Date.parse(x.effectiveAt ?? localInstant(x.effective, '00:00')) === Date.parse(effectiveAt),
      ),
      'Đã có đơn giá tại thời điểm này.',
    )
    const rate = insert(db.SalaryRates, req)
    if (req.employeeId)
      notify(
        db,
        req.employeeId,
        'Cập nhật mức lương',
        'Mức lương theo giờ của bạn vừa được cập nhật.',
        'shifts',
        now,
      )
    audit(rate.id, 'Thiết lập đơn giá lương')
    return rate
  }
  if (resource === 'payroll-advances') {
    const res = handlePayrollAdvance(db, me, method === 'PATCH' ? 'PATCH' : 'POST', id, body, now)
    audit(res.id, `Tạm ứng (${res.status})`)
    return res
  }
  if (resource === 'payroll-confirm') {
    const res = confirmPayrollPeriodV25(db, me, id, now)
    audit(res.period.id, 'Chốt bảng lương V2.5')
    return res
  }
  if (resource === 'payroll-supplements') {
    const res = createPayrollSupplement(db, me, body, now)
    audit(res.transaction.id, 'Bổ sung sau chốt lương')
    return res
  }
  if (resource === 'payroll-payments') {
    const res = recordPayrollPayment(db, me, body, now)
    audit(res.transaction.id, 'Thanh toán lương')
    return res
  }
  if (resource === 'payslip-disputes') {
    const res = createPayslipDispute(db, me, body, now, notify)
    audit(res.id, 'Yêu cầu đối soát phiếu lương')
    return res
  }
  if (resource === 'payroll-periods') {
    const requestedStatus = method === 'PATCH' ? (body as { status?: string }).status : undefined
    if (requestedStatus === 'PENDING')
      requireThat(
        allowed(db, me, 'payroll.edit') || allowed(db, me, 'payroll.confirm'),
        'Bạn không có quyền thực hiện thao tác này.',
        403,
      )
    else right(requestedStatus ? 'payroll.confirm' : 'payroll.edit')
    if (method === 'POST') {
      const req = inputs[resource].parse(body)
      requireThat(
        !db.PayrollPeriods.some((p) => p.from <= req.to && req.from <= p.to),
        'Kỳ lương bị trùng ngày.',
      )
      return insert(db.PayrollPeriods, { ...req, status: 'ESTIMATED' })
    }
    const period = byId(db.PayrollPeriods, id)
    const patch = patchInputs['payroll-periods'].parse(body)
    if (patch.status === undefined) {
      requireThat(period.status === 'ESTIMATED' || period.status === 'PENDING', 'Kỳ lương đã khóa.')
      const detail = calculatePayroll(db, period).find((x) =>
        'employeeId' in patch ? x.employeeId === patch.employeeId : x.attendanceId === patch.attendanceId,
      )
      requireThat(detail, 'Ngày công không nằm trong kỳ lương.', 404)
      if ('employeeId' in patch) {
        db.PayrollDetails = db.PayrollDetails.map((row) =>
          row.periodId === period.id &&
          row.employeeId === patch.employeeId &&
          row.attendanceId !== detail.attendanceId
            ? { ...row, allowance: 0, attendanceBonus: 0, performanceBonus: 0, deduction: 0 }
            : row,
        )
      }
      const attendanceBonus = patch.attendanceBonus ?? detail.attendanceBonus,
        performanceBonus = patch.performanceBonus ?? detail.performanceBonus,
        deduction = patch.deduction ?? detail.deduction,
        allowance = patch.allowance ?? detail.allowance,
        bonus = patch.bonus ?? detail.bonus,
        adjustment = patch.adjustment ?? detail.adjustment
      db.PayrollDetails = db.PayrollDetails.filter((x) => x.id !== detail.id)
      db.PayrollDetails.push({
        ...detail,
        allowance,
        bonus,
        adjustment,
        attendanceBonus,
        performanceBonus,
        deduction,
        total:
          detail.basePay + allowance + bonus + adjustment + attendanceBonus + performanceBonus - deduction,
      })
      update(period, {})
      audit(period.id, 'Điều chỉnh chi tiết kỳ lương')
      return period
    }
    requireThat(
      patch.status === 'PENDING'
        ? period.status === 'ESTIMATED'
        : patch.status === 'CONFIRMED'
          ? period.status === 'ESTIMATED' || period.status === 'PENDING'
          : period.status === 'CONFIRMED',
      'Trạng thái kỳ lương không hợp lệ.',
    )
    if (patch.status === 'PENDING')
      for (const person of db.Employees.filter(
        (e) => e.active && e.id !== me.id && allowed(db, e, 'payroll.confirm'),
      ))
        notify(db, person.id, 'Kỳ lương cần xác nhận', period.name, 'shifts', now)
    if (patch.status === 'CONFIRMED') {
      const shifts = new Set(
        db.Shifts.filter((s) => s.date >= period.from && s.date <= period.to).map((s) => s.id),
      )
      requireThat(
        !db.AttendanceRequests.some(
          (r) =>
            r.status === 'PENDING' &&
            (shifts.has(r.shiftId ?? '') ||
              db.Attendance.some((a) => a.id === r.attendanceId && shifts.has(a.shiftId))),
        ),
        'Cần xử lý yêu cầu giờ công trước khi chốt kỳ.',
      )
      const details = calculatePayroll(db, period)
      db.PayrollDetails = db.PayrollDetails.filter((x) => x.periodId !== period.id).concat(details)
      for (const employeeId of new Set(details.map((x) => x.employeeId)))
        notify(db, employeeId, 'Kỳ lương đã được xác nhận', period.name, 'shifts', now)
    }
    if (patch.status === 'PAID') {
      const paidEmployees = new Set(
        db.PayrollDetails.filter((x) => x.periodId === period.id).map((x) => x.employeeId),
      )
      for (const employeeId of paidEmployees)
        notify(db, employeeId, 'Kỳ lương đã thanh toán', period.name, 'shifts', now)
    }
    audit(period.id, 'Cập nhật trạng thái kỳ lương')
    return update(period, { status: patch.status })
  }
  if (resource === 'checklists') {
    right('work.edit')
    const scope = (
      input: { applyFrom?: string; applyTo?: string; assignedEmployeeId?: string },
      daily = false,
    ) => {
      if (daily) {
        requireThat(
          Boolean(input.applyFrom && input.applyTo && input.applyFrom === input.applyTo),
          'Việc riêng ngày phải chỉ định đúng một ngày áp dụng.',
          400,
        )
      }
      requireThat(
        !input.applyFrom || !input.applyTo || input.applyFrom <= input.applyTo,
        'Khoảng ngày giao việc không hợp lệ.',
        400,
      )
      if (input.assignedEmployeeId)
        requireThat(byId(db.Employees, input.assignedEmployeeId).active, 'Nhân viên đã ngừng hoạt động.', 400)
      return {
        applyFrom: input.applyFrom,
        applyTo: input.applyTo,
        assignedEmployeeId: input.assignedEmployeeId,
      }
    }
    if (method === 'DELETE') {
      const existing = byId(db.ChecklistTemplates, id)
      const daily = isDailyChecklist(existing)
      const hasVersion =
        body !== null &&
        typeof body === 'object' &&
        'version' in body &&
        (body as { version?: unknown }).version !== undefined
      const deleted = update(existing, { active: false }, hasVersion)
      audit(deleted.id, `${daily ? 'Xóa việc riêng ngày' : 'Xóa mẫu checklist'}: ${deleted.name}`)
      return deleted
    }
    if (method === 'PATCH') {
      const existing = byId(db.ChecklistTemplates, id)
      const daily = isDailyChecklist(existing)
      const req = patchInputs.checklists.parse(body)
      if (!('items' in req)) {
        const updated = update(existing, { active: req.active })
        audit(
          updated.id,
          req.active
            ? `${daily ? 'Khôi phục việc riêng ngày' : 'Khôi phục mẫu checklist'}: ${updated.name}`
            : `${daily ? 'Ẩn việc riêng ngày' : 'Ẩn mẫu checklist'}: ${updated.name}`,
        )
        return updated
      }
      byId(db.ShiftTemplates, req.templateId)
      const checklist = update(existing, {
        name: req.name,
        templateId: req.templateId,
        ...scope(req, daily),
        requiresReview: req.requiresReview ?? false,
        requiresPhoto: req.requiresPhoto ?? false,
        ...(req.active !== undefined ? { active: req.active } : {}),
      })
      const configs = req.itemConfigs
        ? req.itemConfigs
        : req.items.map((itemName) => ({
            name: itemName,
            requiresReview: req.reviewItems?.includes(itemName),
            requiresPhoto: req.photoItems?.includes(itemName),
            dueTime: req.dueItems?.find((entry) => entry.name === itemName)?.dueTime,
            instructions: undefined,
          }))
      const dedupedConfigs = Array.from(new Map(configs.map((c) => [c.name, c])).values())
      const activeNames = new Set(dedupedConfigs.map((c) => c.name))
      const items = db.ChecklistItems.filter((x) => x.checklistId === checklist.id)
      items.forEach((x) => {
        const cfgIdx = dedupedConfigs.findIndex((c) => c.name === x.name)
        const cfg = cfgIdx >= 0 ? dedupedConfigs[cfgIdx] : undefined
        const active = activeNames.has(x.name)
        const order = cfgIdx >= 0 ? cfgIdx + 1 : x.order
        const requiresReview = req.itemConfigs
          ? cfg?.requiresReview
          : req.reviewItems
            ? req.reviewItems.includes(x.name)
            : x.requiresReview
        const requiresPhoto = req.itemConfigs
          ? cfg?.requiresPhoto
          : req.photoItems
            ? req.photoItems.includes(x.name)
            : x.requiresPhoto
        const instructions = req.itemConfigs ? cfg?.instructions : x.instructions
        const dueTime = req.itemConfigs
          ? cfg?.dueTime
          : req.dueItems
            ? req.dueItems.find((entry) => entry.name === x.name)?.dueTime
            : x.dueTime
        if (
          x.active !== active ||
          x.order !== order ||
          x.requiresReview !== requiresReview ||
          x.requiresPhoto !== requiresPhoto ||
          x.dueTime !== dueTime ||
          x.instructions !== instructions
        )
          update(x, { active, order, requiresReview, requiresPhoto, dueTime, instructions }, false)
      })
      dedupedConfigs.forEach((cfg, idx) => {
        if (!items.some((x) => x.name === cfg.name))
          insert(db.ChecklistItems, {
            checklistId: checklist.id,
            name: cfg.name,
            active: true,
            order: idx + 1,
            requiresReview: cfg.requiresReview,
            requiresPhoto: cfg.requiresPhoto,
            dueTime: cfg.dueTime,
            instructions: cfg.instructions,
          })
      })
      audit(
        checklist.id,
        `${daily ? 'Cập nhật việc riêng ngày' : 'Cập nhật mẫu checklist'}: ${checklist.name}`,
      )
      return checklist
    }
    const req = inputs[resource].parse(body)
    const daily = Boolean(req.daily)
    byId(db.ShiftTemplates, req.templateId)
    const checklist = insert(
      db.ChecklistTemplates,
      {
        name: req.name,
        templateId: req.templateId,
        ...scope(req, daily),
        active: true,
        requiresReview: req.requiresReview ?? false,
        requiresPhoto: req.requiresPhoto ?? false,
      },
      daily ? `daily-${crypto.randomUUID()}` : undefined,
    )
    const configs = req.itemConfigs
      ? req.itemConfigs
      : req.items.map((itemName) => ({
          name: itemName,
          requiresReview: req.reviewItems?.includes(itemName),
          requiresPhoto: req.photoItems?.includes(itemName),
          dueTime: req.dueItems?.find((entry) => entry.name === itemName)?.dueTime,
          instructions: undefined,
        }))
    const dedupedConfigs = Array.from(new Map(configs.map((c) => [c.name, c])).values())
    dedupedConfigs.forEach((cfg, idx) => {
      insert(db.ChecklistItems, {
        checklistId: checklist.id,
        name: cfg.name,
        active: true,
        order: idx + 1,
        requiresReview: cfg.requiresReview,
        requiresPhoto: cfg.requiresPhoto,
        dueTime: cfg.dueTime,
        instructions: cfg.instructions,
      })
    })
    audit(checklist.id, `${daily ? 'Tạo việc riêng ngày' : 'Tạo mẫu checklist'}: ${checklist.name}`)
    return checklist
  }
  if (resource === 'checklist-results') {
    if (method === 'PATCH') {
      right('work.review')
      const result = byId(db.ChecklistResults, id)
      const decision = patchInputs['checklist-results'].parse(body)
      requireThat(result.status === 'REVIEW', 'Công việc không chờ kiểm tra.')
      const updated = update(result, {
        status: decision.status,
        ...(decision.note !== undefined ? { note: decision.note } : {}),
      })
      notify(
        db,
        result.employeeId,
        'Checklist đã được kiểm tra',
        decision.status === 'DONE'
          ? 'Đã duyệt'
          : decision.note
            ? `Yêu cầu làm lại: ${decision.note}`
            : 'Yêu cầu làm lại',
        'today',
        now,
      )
      audit(result.id, `Kiểm tra checklist: ${decision.status}`)
      return updated
    }
    const req = inputs[resource].parse(body),
      shift = byId(activeShifts(db), req.shiftId)
    ownShift(shift.id)
    requireThat(me.role !== 'OWNER', 'Chủ quán chỉ kiểm tra checklist.', 403)
    const item = tasksFor(db, shift, me.id).find((x) => x.id === req.itemId)
    requireThat(item, 'Công việc không thuộc ca này.')
    const previous = db.ChecklistResults.find((x) => x.shiftId === shift.id && x.itemId === req.itemId)
    if (previous?.status === 'DONE' || previous?.status === 'REVIEW') return previous
    const template = db.ChecklistTemplates.find((x) => x.id === item.checklistId)
    const needsPhoto = item.requiresPhoto ?? template?.requiresPhoto ?? false
    if (req.status === 'DONE' && needsPhoto)
      requireThat(req.evidenceUrl, 'Công việc này yêu cầu ảnh minh chứng.')
    const review = req.status === 'DONE' && (item.requiresReview ?? template?.requiresReview ?? false)
    const result = previous
      ? update(previous, { ...req, status: review ? 'REVIEW' : req.status, employeeId: me.id }, false)
      : insert(db.ChecklistResults, { ...req, status: review ? 'REVIEW' : req.status, employeeId: me.id })
    if (review)
      for (const person of db.Employees.filter(
        (e) => e.active && e.id !== me.id && allowed(db, e, 'work.review'),
      ))
        notify(db, person.id, 'Checklist chờ kiểm tra', `${shift.name} · ${item.name}`, 'work', now)
    return result
  }
  if (resource === 'catalog-create') {
    right('ingredients.edit')
    const req = catalogCreateInput.parse(body)
    requireThat(
      req.item.itemType === 'PREPARED_PRODUCT' ? !!req.recipe && !req.openingReceipt : !req.recipe,
      'Dữ liệu công thức hoặc tồn đầu không phù hợp.',
      400,
    )
    requireThat(
      req.item.onHandQty == null && req.item.availableQty == null && req.item.averageUnitCost == null,
      'Tồn kho phải được ghi qua chứng từ.',
      400,
    )
    requireThat(
      !req.item.displayUnit ||
        req.item.displayUnit !== req.item.unit ||
        (req.item.conversionFactor ?? 1) === 1,
      'Đơn vị đóng gói trùng đơn vị cơ sở phải có hệ số 1.',
      400,
    )
    requireThat(
      !req.recipe ||
        new Set(req.recipe.ingredients.map((line) => line.ingredientId)).size ===
          req.recipe.ingredients.length,
      'Nguyên liệu trong công thức không được trùng.',
      400,
    )
    const draft = structuredClone(db)
    const item = mutate(draft, {
      ...input,
      resource: 'ingredients',
      body: { ...req.item, costStatus: 'UNKNOWN' },
    }) as Tables['Ingredients'][number]
    if (req.recipe)
      handleRecipe(
        draft,
        me,
        'POST',
        undefined,
        { ...req.recipe, outputItemId: item.id, outputUnit: item.unit },
        now,
      )
    if (req.openingReceipt)
      handleInventoryReceipt(
        draft,
        me,
        'POST',
        undefined,
        {
          docDate: req.openingReceipt.docDate,
          status: 'CONFIRMED',
          supplier: item.defaultSupplier,
          lines: [
            {
              itemId: item.id,
              qty: req.openingReceipt.qty,
              unit: item.displayUnit || item.unit,
              unitPrice: req.openingReceipt.unitPrice,
              confirmOpeningZero: true,
            },
          ],
        },
        now,
      )
    Object.assign(db, draft)
    return item
  }
  if (resource === 'ingredients') {
    right('ingredients.edit')
    if (method === 'DELETE') {
      const existing = byId(db.Ingredients, id)
      const hasVersion =
        body !== null &&
        typeof body === 'object' &&
        'version' in body &&
        (body as { version?: unknown }).version !== undefined
      if (hasVersion)
        requireThat(
          existing.version === versionInput.parse(body).version,
          'Dữ liệu đã thay đổi. Hãy tải lại và thử lại.',
        )
      db.Ingredients = db.Ingredients.filter((item) => item.id !== existing.id)
      db.Recipes = db.Recipes.flatMap((r) => {
        if (r.outputItemId === existing.id) return []
        if (!r.ingredients.some((line) => line.ingredientId === existing.id)) return [r]
        const ingredients = r.ingredients.filter((line) => line.ingredientId !== existing.id)
        if (ingredients.length === 0) return []
        return [{ ...r, ingredients, version: r.version + 1, updatedAt: now }]
      })
      db.InventoryMovements = db.InventoryMovements.filter((m) => m.itemId !== existing.id)
      db.InventoryBatches = db.InventoryBatches.filter((b) => b.itemId !== existing.id)
      db.InventoryDocuments = db.InventoryDocuments.flatMap((doc) => {
        if (doc.outputItemId === existing.id) return []
        const hasLine = doc.lines.some((line) => line.itemId === existing.id || line.ingredientId === existing.id)
        if (!hasLine) return [doc]
        const lines = doc.lines.filter((line) => line.itemId !== existing.id && line.ingredientId !== existing.id)
        if (lines.length === 0) return []
        return [{ ...doc, lines, version: doc.version + 1, updatedAt: now }]
      })
      db.StockReportDetails = db.StockReportDetails.filter((s) => s.ingredientId !== existing.id)
      db.StockReports = db.StockReports.map((report) => {
        if (!report.assignedIngredientIds?.includes(existing.id)) return report
        return {
          ...report,
          assignedIngredientIds: report.assignedIngredientIds.filter((itemId) => itemId !== existing.id),
          version: report.version + 1,
          updatedAt: now,
        }
      })
      db.Settings = db.Settings.map((setting) => {
        if (!setting.stockCountTemplates?.some((t) => t.ingredientIds.includes(existing.id))) return setting
        const stockCountTemplates = setting.stockCountTemplates
          .map((t) =>
            t.ingredientIds.includes(existing.id)
              ? { ...t, ingredientIds: t.ingredientIds.filter((itemId) => itemId !== existing.id) }
              : t,
          )
          .filter((t) => t.ingredientIds.length > 0)
        return { ...setting, stockCountTemplates, version: setting.version + 1, updatedAt: now }
      })
      audit(
        existing.id,
        `Xóa vĩnh viễn ${existing.itemType === 'PREPARED_PRODUCT' ? 'thành phẩm' : 'nguyên liệu'}: ${existing.name}`,
      )
      return existing
    }
    const req = inputs[resource].parse(body)
    if (
      req.onHandQty !== undefined &&
      req.onHandQty !== null &&
      req.availableQty !== undefined &&
      req.availableQty !== null
    ) {
      requireThat(req.availableQty <= req.onHandQty, 'Tồn khả dụng không được vượt quá tồn vật lý.', 400)
    }
    if (method === 'PATCH') {
      const existing = byId(db.Ingredients, id)
      const hasLedger = db.InventoryMovements.some((m) => m.itemId === existing.id)
      if (hasLedger && req.onHandQty !== undefined && req.onHandQty !== existing.onHandQty) {
        throw new Problem(
          409,
          'CONFLICT',
          'Mặt hàng đã có sổ biến động, hãy dùng phiếu điều chỉnh/kiểm kê thay vì sửa trực tiếp.',
        )
      }
      return update(existing, req)
    }
    return insert(db.Ingredients, {
      itemType: 'RAW_MATERIAL',
      replenishMethod: 'PURCHASE',
      staffCountEnabled: true,
      staffWasteAllowed: false,
      trackBatch: false,
      onHandQty: null,
      availableQty: null,
      averageUnitCost: null,
      costStatus: 'UNKNOWN',
      ...req,
    })
  }
  if (resource === 'stock-count-templates') {
    owner()
    const req = stockCountTemplatesInput.parse(body)
    requireThat(
      new Set(req.templates.map((t) => t.id)).size === req.templates.length,
      'Mã mẫu kiểm kê bị trùng.',
      400,
    )
    for (const template of req.templates) {
      requireThat(
        new Set(template.ingredientIds).size === template.ingredientIds.length,
        'Mặt hàng trong mẫu bị trùng.',
        400,
      )
      requireThat(
        template.ingredientIds.every((itemId) =>
          db.Ingredients.some((item) => item.id === itemId && item.active),
        ),
        'Mẫu có mặt hàng không còn hoạt động.',
        400,
      )
    }
    const settings = byId(db.Settings, 'store')
    const existingIds = new Set(req.templates.map((t) => t.id))
    requireThat(
      !db.StockReports.some(
        (r) =>
          (r.reportStatus === 'DRAFT' || r.reportStatus === 'SUBMITTED') &&
          r.templateId &&
          !existingIds.has(r.templateId),
      ),
      'Không thể xóa mẫu khi còn báo cáo nháp hoặc chờ duyệt.',
      409,
    )
    update(settings, { stockCountTemplates: req.templates })
    audit('stock-count-templates', 'Cập nhật mẫu kiểm kê')
    return { templates: settings.stockCountTemplates }
  }
  if (resource === 'stock-count-config') {
    right('ingredients.edit')
    const req = stockCountConfigInput.parse(body)
    requireThat(
      new Set(req.items.map((entry) => entry.id)).size === req.items.length,
      'Danh sách có mặt hàng trùng.',
      400,
    )
    for (const entry of req.items) {
      const item = byId(db.Ingredients, entry.id)
      requireThat(
        item.active && item.version === entry.version,
        'Danh sách mặt hàng vừa thay đổi. Mở lại cấu hình.',
        409,
      )
    }
    for (const entry of req.items)
      update(byId(db.Ingredients, entry.id), { staffCountEnabled: entry.enabled, order: entry.order }, false)
    audit('stock-count-config', 'Cập nhật danh sách kiểm kê đầu ca')
    return { count: req.items.length }
  }
  if (resource === 'inventory-adjustments') {
    right('ingredients.edit')
    const res = handleInventoryAdjustment(db, me, body, now)
    audit(res.movement.id, `Điều chỉnh tồn kho (${res.movement.movementType})`)
    return res
  }
  if (resource === 'inventory-reversals') {
    right('ingredients.edit')
    const res = handleInventoryReversal(db, me, body, now)
    audit(res.movement.id, `Đảo giao dịch kho (${res.movement.referenceMovementId ?? ''})`)
    return res
  }
  if (resource === 'inventory-receipts') {
    const res = handleInventoryReceipt(db, me, method === 'PATCH' ? 'PATCH' : 'POST', id, body, now)
    audit(res.document.id, `Phiếu nhập kho (${res.document.status})`)
    return res
  }
  if (resource === 'inventory-receipt-confirm') {
    const res = confirmInventoryReceipt(db, me, id, now)
    audit(res.document.id, 'Xác nhận phiếu nhập kho')
    return res
  }
  if (resource === 'recipes') {
    const res = handleRecipe(db, me, method === 'PATCH' ? 'PATCH' : 'POST', id, body, now)
    audit(res.id, `Công thức v${res.recipeVersion}`)
    return res
  }
  if (resource === 'inventory-batches') {
    const res = handleInventoryBatch(db, me, method === 'PATCH' ? 'PATCH' : 'POST', id, body, now)
    audit(res.id, `Lô/mẻ (${res.batchCode})`)
    return res
  }
  if (resource === 'production-orders') {
    const res = handleProductionOrder(db, me, body, now)
    audit(res.document.id, `Sản xuất (${res.document.outputItemId ?? ''})`)
    return res
  }
  if (resource === 'inventory-waste') {
    if (method === 'PATCH') requireThat(id, 'Thiếu mã báo cáo hao hụt.', 400)
    const res = handleInventoryWaste(
      db,
      me,
      body,
      now,
      notify,
      undefined,
      method === 'PATCH' ? id : undefined,
    )
    audit(res.document.id, 'Ghi nhận hao hụt')
    return res
  }
  if (resource === 'stock-reports') {
    const res = handleStockReportSubmission(db, me, body, now, notify)
    audit(
      res.report.id,
      res.report.reportStatus === 'DRAFT' ? 'Lưu nháp báo cáo nguyên liệu' : 'Gửi báo cáo nguyên liệu',
    )
    return { ...res.report, details: res.details, alerts: res.alerts }
  }
  if (resource === 'stock-report-reviews') {
    if (db.StockReports.some((report) => report.id === id)) {
      const res = reviewWholeStockReport(db, me, id, body, now)
      const recount = res.report.reportStatus === 'DRAFT'
      const title = recount ? 'Yêu cầu kiểm kê lại' : 'Kiểm kê đã được duyệt'
      if (res.report.employeeId !== 'system')
        notify(db, res.report.employeeId, title, [res.report.templateName, res.report.date, res.reason].filter(Boolean).join(' · '), 'work', now)
      audit(res.report.id, res.reason ? `${title} · ${res.reason}` : title)
      return res
    }
    const res = handleStockReportReview(db, me, id, body, now)
    audit(res.detail.id, `Đối soát kiểm kê (${res.detail.reconcileStatus ?? ''})`)
    return res
  }
  if (resource === 'stock-batches') {
    requireThat(
      allowed(db, me, 'ingredients.edit') || allowed(db, me, 'work.edit'),
      'Bạn không có quyền cập nhật kho nguyên liệu.',
      403,
    )
    const req = inputs['stock-batches'].parse(body)
    const active = db.Ingredients.filter((x) => x.active)
    requireThat(
      new Set(req.items.map((x) => x.ingredientId)).size === req.items.length,
      'Danh sách nguyên liệu nhập mẻ bị trùng.',
    )
    for (const item of req.items) byId(active, item.ingredientId)

    const today = vietnamDay(now)
    const targetDate = req.shiftId ? byId(activeShifts(db), req.shiftId).date : today
    const batchShiftId = stockBatchShiftId(targetDate)
    const latestSnapshotByIngredient = new Map<string, Tables['StockReportDetails'][number]>()
    for (const detail of [...db.StockReportDetails].sort(
      (a, b) => a.updatedAt.localeCompare(b.updatedAt) || a.createdAt.localeCompare(b.createdAt),
    )) {
      latestSnapshotByIngredient.set(detail.ingredientId, detail)
    }

    let targetReport = db.StockReports.find((x) => x.shiftId === batchShiftId)

    if (!targetReport) {
      targetReport = insert(db.StockReports, {
        shiftId: batchShiftId,
        employeeId: me.id,
        date: targetDate,
      })
      for (const ing of active) {
        const snap = latestSnapshotByIngredient.get(ing.id)
        const qty = snap?.quantity ?? 0
        const good = snap?.good ?? true
        insert(db.StockReportDetails, {
          reportId: targetReport.id,
          ingredientId: ing.id,
          quantity: qty,
          good,
          note: snap?.note ?? '',
          status: classify(qty, ing.minimum, good),
          quantityStatus: classify(qty, ing.minimum, true) as 'ENOUGH' | 'LOW' | 'OUT',
        })
      }
    }

    let resolvedCount = 0
    const updatedDetails: Tables['StockReportDetails'][number][] = []
    for (const item of req.items) {
      const ingredient = byId(active, item.ingredientId)
      const latestSnap = latestSnapshotByIngredient.get(item.ingredientId)
      let detail = db.StockReportDetails.find(
        (d) => d.reportId === targetReport.id && d.ingredientId === item.ingredientId,
      )
      if (!detail) {
        const baseQty = latestSnap?.quantity ?? 0
        const baseGood = latestSnap?.good ?? true
        detail = insert(db.StockReportDetails, {
          reportId: targetReport.id,
          ingredientId: item.ingredientId,
          quantity: baseQty,
          good: baseGood,
          note: '',
          status: classify(baseQty, ingredient.minimum, baseGood),
          quantityStatus: classify(baseQty, ingredient.minimum, true) as 'ENOUGH' | 'LOW' | 'OUT',
        })
      }
      const prevStatus = latestSnap?.status ?? detail.status
      const baseQty = latestSnap?.quantity ?? detail.quantity
      const nextQuantity = req.mode === 'add' ? Number((baseQty + item.quantity).toFixed(3)) : item.quantity
      const nextStatus = classify(nextQuantity, ingredient.minimum, true)
      const nextQtyStatus = nextStatus as 'ENOUGH' | 'LOW' | 'OUT'
      if (prevStatus !== 'ENOUGH' && nextStatus === 'ENOUGH') resolvedCount += 1

      const actionLabel =
        req.mode === 'add'
          ? `Mẻ mới +${item.quantity} ${ingredient.unit}`
          : `Cập nhật kho: ${nextQuantity} ${ingredient.unit}`
      const extraNote = [item.note.trim(), req.batchNote.trim()].filter(Boolean).join(' · ')
      const combinedNote = (extraNote ? `${actionLabel} · ${extraNote}` : actionLabel).slice(0, 500)

      Object.assign(detail, {
        quantity: nextQuantity,
        good: true,
        status: nextStatus,
        quantityStatus: nextQtyStatus,
        note: combinedNote,
        version: detail.version + 1,
        updatedAt: now,
      })
      updatedDetails.push(detail)
    }

    Object.assign(targetReport, {
      version: targetReport.version + 1,
      updatedAt: now,
    })

    const dateReportIds = new Set(db.StockReports.filter((r) => r.date === targetDate).map((r) => r.id))
    const latestDateDetails = new Map<string, Tables['StockReportDetails'][number]>()
    for (const d of db.StockReportDetails.filter((x) => dateReportIds.has(x.reportId)).sort(
      (a, b) => a.updatedAt.localeCompare(b.updatedAt) || a.createdAt.localeCompare(b.createdAt),
    )) {
      latestDateDetails.set(d.ingredientId, d)
    }
    const alerts = Array.from(latestDateDetails.values()).filter((d) => d.status !== 'ENOUGH').length
    const notifTitle = alerts > 0 ? 'Cảnh báo nguyên liệu' : 'Đã bổ sung mẻ nguyên liệu'
    const notifBody =
      alerts > 0
        ? `Mẻ mới · Còn ${alerts} mặt hàng cần bổ sung`
        : `Đã cập nhật ${req.items.length} nguyên liệu${resolvedCount ? ` · Khắc phục ${resolvedCount} cảnh báo` : ''} · Kho đủ`

    for (const person of db.Employees.filter((e) => e.active && e.id !== me.id && allowed(db, e, 'work'))) {
      notify(db, person.id, notifTitle, notifBody, 'work', now)
    }
    audit(targetReport.id, `Nhập mẻ nguyên liệu (${req.items.length} mặt hàng)`)
    return { report: targetReport, updated: updatedDetails, alerts, resolvedCount }
  }
  if (resource === 'notifications') {
    if (method === 'POST') {
      const req = extraInputs.broadcast.parse(body)
      if ('kind' in req) {
        requireThat(
          allowed(db, me, 'work.review') ||
            (req.kind === 'checklist' ? allowed(db, me, 'work.edit') : allowed(db, me, 'ingredients.edit')),
          'Bạn không có quyền nhắc nhân viên.',
          403,
        )
        const shift = activeShifts(db).find((item) => item.id === req.shiftId)
        requireThat(shift, 'Không tìm thấy ca làm.', 404)
        const recipients = [
          ...new Set(activeRegistrations(db, shift.id).map((row) => row.employeeId)),
        ].filter((employeeId) =>
          db.Employees.some((employee) => employee.id === employeeId && employee.active),
        )
        requireThat(recipients.length, 'Ca này chưa có nhân viên được xếp.', 409)
        for (const employeeId of recipients)
          notify(
            db,
            employeeId,
            req.kind === 'checklist' ? 'Nhắc hoàn thành checklist' : 'Nhắc kiểm kê đầu ca',
            `${shift.name} · ${shift.date}: ${req.kind === 'checklist' ? 'Vui lòng kiểm tra và hoàn thành công việc checklist.' : 'Vui lòng kiểm kê và gửi báo cáo nguyên liệu.'}`,
            'today',
            now,
          )
        return { sent: true }
      }
      right('settings')
      for (const e of db.Employees.filter((e) => e.active))
        notify(db, e.id, req.title, req.body, 'today', now)
      return { sent: true }
    }
    const own = db.Notifications.filter((n) => canReceiveNotification(db, me, n))
    if (id === 'all') {
      for (const n of own.filter((x) => !x.read)) update(n, { read: true }, false)
      return { read: true }
    }
    return update(byId(own, id), { read: true }, false)
  }
  if (resource === 'devices') {
    const own = db.Devices.filter((d) => d.employeeId === me.id)
    if (method === 'PATCH') {
      const { active } = patchInputs.devices.parse(body)
      const device = update(byId(own, id), { active }, false)
      if (active)
        for (const other of db.Devices.filter(
          (d) => d.id !== device.id && d.token === device.token && d.active,
        ))
          update(other, { active: false }, false)
      return { id: device.id, label: device.label, active: device.active }
    }
    const req = inputs[resource].parse(body)
    for (const device of db.Devices.filter(
      (d) => d.employeeId !== me.id && d.token === req.token && d.active,
    ))
      update(device, { active: false }, false)
    const previous = own.find((x) => x.token === req.token)
    const result = previous ? update(previous, req, false) : insert(db.Devices, { ...req, employeeId: me.id })
    return { id: result.id, label: result.label, active: result.active }
  }
  if (resource === 'settings') {
    right('settings')
    const parsed = inputs.settings.parse(body)
    if (parsed.openTime && parsed.closeTime) {
      requireThat(parsed.openTime !== parsed.closeTime, 'Giờ mở cửa và giờ đóng cửa phải khác nhau.', 400)
    }
    const allowedIps = Array.from(new Set(parsed.allowedIps.map((x) => normalizeIp(x))))
    requireThat(
      !parsed.networkEnabled || allowedIps.length > 0,
      'Cần nhập ít nhất một địa chỉ IP của mạng cửa hàng khi bật giới hạn mạng.',
      400,
    )
    const existing = byId(db.Settings, 'store')
    return update(existing, {
      ...parsed,
      stockCountTemplates: existing.stockCountTemplates,
      ...(parsed.registrationNotifyEnabled === undefined && existing.registrationNotifyEnabled !== undefined
        ? { registrationNotifyEnabled: existing.registrationNotifyEnabled }
        : {}),
      ...(parsed.automationRules === undefined && existing.automationRules !== undefined
        ? { automationRules: existing.automationRules }
        : {}),
      ...(parsed.contactPhone !== undefined ? { contactPhone: parsed.contactPhone.trim() || undefined } : {}),
      allowedIps,
    })
  }
  throw new Problem(404, 'NOT_FOUND', 'Không tìm thấy thao tác.')
}
