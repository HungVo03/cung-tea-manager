import { checklistDue, isStockBatchShiftId } from '../../../packages/contracts/src/index.ts'
import { permissionParent, permissions } from '../../../packages/contracts/src/permissions.ts'
import type { Actor, Dashboard, Role, Tables, Workspace } from '../../../packages/contracts/src/index.ts'
import {
  activeRegistrations,
  activeShifts,
  addDays,
  basePay,
  calculatePayroll,
  rateFor,
  tasksFor,
  vietnamDay,
} from './domain.ts'
export type Right = Tables['Permissions'][number]['key']
export const allowed = (db: Tables, actor: Pick<Actor, 'role'>, key: Right) => {
  if (actor.role === 'OWNER') return true
  if (actor.role === 'EMPLOYEE') return false
  const parent = permissionParent[key as keyof typeof permissionParent]
  const enabled = (name: Right) =>
    db.Permissions.find((x) => x.role === actor.role && x.key === name)?.enabled
  if (parent) return enabled(parent) === true && (enabled(key) ?? true)
  return enabled(key) === true
}
export const rolePermissions = (db: Tables, role: Role): Set<Right> => {
  if (role === 'OWNER') return new Set(permissions)
  if (role === 'EMPLOYEE') return new Set()
  return new Set(permissions.filter((key) => allowed(db, { role }, key)))
}
export function canReceiveNotification(
  db: Tables,
  actor: Pick<Actor, 'id' | 'role'>,
  item: Pick<Tables['Notifications'][number], 'employeeId' | 'title' | 'page'>,
): boolean {
  if (item.employeeId !== actor.id) return false
  if (item.page === 'employees') {
    if (item.title === 'Tài khoản chờ duyệt')
      return allowed(db, actor, 'employees.edit') && allowed(db, actor, 'employees.lock')
    return allowed(db, actor, 'employees')
  }
  if (
    item.title === 'Cảnh báo nguyên liệu' ||
    item.title === 'Báo cáo nguyên liệu mới' ||
    item.title === 'Đã bổ sung mẻ nguyên liệu' ||
    item.title === 'Nguyên liệu cần bổ sung' ||
    item.title === 'Checklist chưa hoàn thành' ||
    item.title === 'Công việc tồn đọng'
  ) {
    return allowed(db, actor, 'work')
  }
  if (item.title === 'Checklist chờ kiểm tra') return allowed(db, actor, 'work.review')
  if (
    item.title === 'Nhân viên đăng ký ca' ||
    item.title === 'Nhân viên vào danh sách chờ' ||
    item.title === 'Ca thiếu nhân viên'
  ) {
    return allowed(db, actor, 'shifts')
  }
  if (item.title === 'Yêu cầu hủy ca sát giờ') return allowed(db, actor, 'shifts.assign')
  if (item.title === 'Yêu cầu điều chỉnh chấm công') return allowed(db, actor, 'attendance.approve')
  if (item.title === 'Chấm công bất thường' || item.title === 'Nhân viên chưa chấm công ra') {
    return allowed(db, actor, 'attendance')
  }
  if (item.title === 'Kỳ lương cần xác nhận') return allowed(db, actor, 'payroll.confirm')
  return true
}
export function dashboard(
  db: Tables,
  today: string,
  days = 7,
  employee?: string,
  now = new Date(),
  shiftId?: string,
  includePayroll = true,
): Dashboard {
  const first = addDays(today, 1 - days)
  const schedule = activeShifts(db).filter(
    (x) => x.date >= first && x.date <= today && (!shiftId || x.id === shiftId),
  )
  const dates = new Map(schedule.map((x) => [x.id, x]))
  const events = db.Attendance.filter((x) => dates.has(x.shiftId) && (!employee || x.employeeId === employee))
  const live = events.filter((x) => dates.get(x.shiftId)?.date === today)
  const current = schedule.filter((x) => x.date === today)
  const results = db.ChecklistResults.filter(
    (x) => current.some((s) => s.id === x.shiftId) && x.status === 'DONE',
  )
  const tasks = current.reduce((n, s) => n + tasksFor(db, s).length, 0)
  const reportIds = new Set(db.StockReports.filter((x) => x.date === today).map((x) => x.id))
  const todayLatestByIngredient = new Map<string, Tables['StockReportDetails'][number]>()
  for (const detail of db.StockReportDetails.filter((x) => reportIds.has(x.reportId)).sort(
    (a, b) => a.updatedAt.localeCompare(b.updatedAt) || a.createdAt.localeCompare(b.createdAt),
  )) {
    todayLatestByIngredient.set(detail.ingredientId, detail)
  }
  const todayDetails = Array.from(todayLatestByIngredient.values())
  const qty = (x: Tables['StockReportDetails'][number]) =>
    x.quantityStatus ?? (x.status === 'BAD' ? undefined : x.status)
  const nowIso = now.toISOString()
  const scheduledToday = new Set(
    current.flatMap((s) => activeRegistrations(db, s.id).map((r) => r.employeeId)),
  ).size
  const attendanceAnomalies =
    live.filter((x) => x.late > 0 || x.early > 0).length +
    current
      .filter((s) => s.endsAt <= nowIso)
      .reduce(
        (sum, s) =>
          sum +
          activeRegistrations(db, s.id).filter((r) => {
            const event = live.find((x) => x.shiftId === s.id && x.employeeId === r.employeeId)
            return !event?.outAt
          }).length,
        0,
      )
  const staffed = schedule.filter((s) => activeRegistrations(db, s.id).length >= s.capacity).length
  const checklistTotal = schedule.reduce((n, s) => n + tasksFor(db, s).length, 0)
  const checklistDone = schedule.reduce(
    (n, s) =>
      n +
      tasksFor(db, s).filter((i) =>
        db.ChecklistResults.some((r) => r.shiftId === s.id && r.itemId === i.id && r.status === 'DONE'),
      ).length,
    0,
  )
  const checklistOverdue = schedule.reduce(
    (n, s) =>
      n +
      tasksFor(db, s).filter(
        (i) =>
          i.dueTime &&
          checklistDue(s, i.dueTime) <= nowIso &&
          !db.ChecklistResults.some((r) => r.shiftId === s.id && r.itemId === i.id && r.status === 'DONE'),
      ).length,
    0,
  )
  const checklistBacklog = schedule
    .filter((s) => s.endsAt <= nowIso)
    .reduce(
      (n, s) =>
        n +
        tasksFor(db, s).filter(
          (i) =>
            !db.ChecklistResults.some(
              (r) =>
                r.shiftId === s.id && r.itemId === i.id && (r.status === 'DONE' || r.status === 'REVIEW'),
            ),
        ).length,
      0,
    )
  const rangeReports = db.StockReports.filter(
    (r) => dates.has(r.shiftId) && (!employee || r.employeeId === employee),
  )
  const rangeReportIds = new Set(rangeReports.map((r) => r.id))
  const rangeDetails = db.StockReportDetails.filter((x) => rangeReportIds.has(x.reportId))
  const byEmployeeMap = new Map<string, { shifts: number; minutes: number; pay: number }>()
  for (const event of events) {
    const entry = byEmployeeMap.get(event.employeeId) ?? { shifts: 0, minutes: 0, pay: 0 }
    entry.shifts += 1
    entry.minutes += event.minutes
    entry.pay += basePay(
      event.minutes,
      rateFor(db, event.employeeId, dates.get(event.shiftId)?.date ?? today),
    )
    byEmployeeMap.set(event.employeeId, entry)
  }
  const byEmployee = Array.from(byEmployeeMap.entries())
    .map(([employeeId, entry]) => ({
      employeeId,
      name: db.Employees.find((e) => e.id === employeeId)?.name ?? employeeId,
      shifts: entry.shifts,
      hours: Math.round(entry.minutes / 6) / 10,
      pay: entry.pay,
    }))
    .sort((a, b) => b.pay - a.pay)
  const payrollTotal = byEmployee.reduce((sum, x) => sum + x.pay, 0)
  return {
    working: new Set(live.filter((x) => !x.outAt).map((x) => x.employeeId)).size,
    scheduledToday,
    late: new Set(live.filter((x) => x.late > 0).map((x) => x.employeeId)).size,
    understaffed: current.filter((x) => activeRegistrations(db, x.id).length < x.capacity).length,
    todayHours: Math.round(live.reduce((n, x) => n + x.minutes, 0) / 6) / 10,
    todayPayroll: includePayroll
      ? live.reduce((n, x) => n + basePay(x.minutes, rateFor(db, x.employeeId, today)), 0)
      : 0,
    tasksDone: results.length,
    tasksTotal: tasks,
    stockReports: new Set(
      db.StockReports.filter((x) => x.date === today && !isStockBatchShiftId(x.shiftId)).map(
        (x) => x.shiftId,
      ),
    ).size,
    shiftCount: current.length,
    missingStockReports: current.filter(
      (s) => s.startsAt <= nowIso && !db.StockReports.some((r) => r.shiftId === s.id),
    ).length,
    pendingRequests: db.AttendanceRequests.filter((r) => r.status === 'PENDING').length,
    pendingCancellations: db.ShiftRegistrations.filter((r) => r.cancelStatus === 'PENDING').length,
    pendingPayroll: db.PayrollPeriods.filter((p) => p.status === 'PENDING').length,
    overdueTasks: current.reduce(
      (sum, shift) =>
        sum +
        tasksFor(db, shift).filter(
          (item) =>
            item.dueTime &&
            checklistDue(shift, item.dueTime) <= nowIso &&
            !db.ChecklistResults.some(
              (r) => r.shiftId === shift.id && r.itemId === item.id && r.status === 'DONE',
            ),
        ).length,
      0,
    ),
    attendanceAnomalies,
    hours: Math.round(events.reduce((n, x) => n + x.minutes, 0) / 6) / 10,
    payroll: includePayroll ? payrollTotal : 0,
    progress: tasks ? Math.round((100 * results.length) / tasks) : 0,
    warnings: todayDetails.filter((x) => x.status !== 'ENOUGH').length,
    pending: Math.max(0, tasks - results.length),
    stockBreakdown: {
      enough: todayDetails.filter((x) => qty(x) === 'ENOUGH').length,
      low: todayDetails.filter((x) => qty(x) === 'LOW').length,
      out: todayDetails.filter((x) => qty(x) === 'OUT').length,
      bad: todayDetails.filter((x) => !x.good).length,
    },
    analytics: {
      employees: {
        total: db.Employees.length,
        active: db.Employees.filter((e) => e.active).length,
        locked: db.Employees.filter(
          (e) => !e.active && e.employmentStatus !== 'LEFT' && e.employmentStatus !== 'PENDING',
        ).length,
        left: db.Employees.filter((e) => e.employmentStatus === 'LEFT').length,
      },
      shifts: {
        total: schedule.length,
        staffed,
        understaffed: schedule.length - staffed,
        fillRate: schedule.length ? Math.round((staffed * 100) / schedule.length) : 0,
      },
      attendance: {
        total: events.length,
        hours: Math.round(events.reduce((n, x) => n + x.minutes, 0) / 6) / 10,
        late: events.filter((x) => x.late > 0).length,
        early: events.filter((x) => x.early > 0).length,
      },
      payroll: {
        total: includePayroll ? payrollTotal : 0,
        byEmployee: includePayroll ? byEmployee : [],
      },
      checklist: {
        total: checklistTotal,
        done: checklistDone,
        overdue: checklistOverdue,
        backlog: checklistBacklog,
        rate: checklistTotal ? Math.round((100 * checklistDone) / checklistTotal) : 0,
      },
      stock: {
        reports: rangeReports.length,
        enough: rangeDetails.filter((x) => qty(x) === 'ENOUGH').length,
        low: rangeDetails.filter((x) => qty(x) === 'LOW').length,
        out: rangeDetails.filter((x) => qty(x) === 'OUT').length,
        bad: rangeDetails.filter((x) => !x.good).length,
      },
    },
    chart: Array.from({ length: days }, (_, i) => {
      const date = addDays(first, i)
      const data = events.filter((x) => dates.get(x.shiftId)?.date === date)
      return {
        date,
        hours: Math.round(data.reduce((n, x) => n + x.minutes, 0) / 6) / 10,
        late: data.filter((x) => x.late > 0).length,
      }
    }),
  }
}
export function workspace(
  db: Tables,
  me: Actor,
  now: Date,
  mode: Workspace['mode'],
  firstShiftDay?: string,
): Workspace {
  const today = vietnamDay(now)
  const firstShift = firstShiftDay ?? addDays(today, -45)
  const employeeAccess = allowed(db, me, 'employees')
  const shiftAccess = allowed(db, me, 'shifts')
  const attendanceAccess = allowed(db, me, 'attendance')
  const payAccess = allowed(db, me, 'payroll')
  const workAccess = allowed(db, me, 'work')
  const reportAccess = allowed(db, me, 'reports')
  const participating = new Set(
    db.ShiftRegistrations.filter((x) => x.employeeId === me.id && x.status === 'CONFIRMED').map(
      (x) => x.shiftId,
    ),
  )
  const reports = db.StockReports.filter((x) => workAccess || x.employeeId === me.id)
  const payroll = db.PayrollPeriods.flatMap((p) =>
    p.status === 'ESTIMATED' || p.status === 'PENDING'
      ? calculatePayroll(db, p)
      : db.PayrollDetails.filter((x) => x.periodId === p.id),
  ).filter((x) => payAccess || x.employeeId === me.id)
  const results = db.ChecklistResults.filter((x) => workAccess || participating.has(x.shiftId))
  const employees = employeeAccess ? db.Employees : db.Employees.filter((x) => x.id === me.id)
  const registrations = db.ShiftRegistrations.filter((r) => shiftAccess || r.employeeId === me.id)
  const attendance = db.Attendance.filter((a) => attendanceAccess || a.employeeId === me.id)
  const requests = db.AttendanceRequests.filter((a) => attendanceAccess || a.employeeId === me.id)
  const referencedIds = new Set<string>([
    ...employees.map((e) => e.id),
    ...registrations.map((r) => r.employeeId),
    ...attendance.map((a) => a.employeeId),
    ...payroll.map((row) => row.employeeId),
    ...requests.flatMap((r) => (r.reviewedBy ? [r.employeeId, r.reviewedBy] : [r.employeeId])),
    ...results.map((r) => r.employeeId),
    ...reports.map((r) => r.employeeId),
  ])
  const staffNames = Object.fromEntries(
    db.Employees.filter((e) => referencedIds.has(e.id)).map((e) => [e.id, e.name]),
  )
  const shiftTeammatesWorking = Object.fromEntries(
    Array.from(participating).map((shiftId) => [
      shiftId,
      db.Attendance.filter((a) => a.shiftId === shiftId && a.employeeId !== me.id && !a.outAt).length,
    ]),
  )
  const canSeeAllIngredients = allowed(db, me, 'work') || allowed(db, me, 'ingredients.edit')
  const staffWasteEnabled = Boolean(db.Settings[0]?.staffWasteEnabled)
  const activeIngredientIds = new Set(db.Ingredients.filter((item) => item.active).map((item) => item.id))
  const stockCountTemplates = (db.Settings[0]?.stockCountTemplates ?? [])
    .map((template) => ({
      ...template,
      ingredientIds: template.ingredientIds.filter((id) => activeIngredientIds.has(id)),
    }))
    .filter((template) => template.ingredientIds.length > 0)
  const templateItems = new Set(stockCountTemplates.flatMap((template) => template.ingredientIds))
  const visibleHistoryReports = reports.filter(
    (report) => report.templateId || report.reportStatus === 'DRAFT',
  )
  const reportIds = new Set(visibleHistoryReports.map((report) => report.id))
  const assignedReportItems = new Set([
    ...visibleHistoryReports.flatMap((report) => report.assignedIngredientIds ?? []),
    ...db.StockReportDetails.filter((detail) => reportIds.has(detail.reportId)).map(
      (detail) => detail.ingredientId,
    ),
  ])
  const sortedIngredients = [...db.Ingredients].sort((a, b) => (a.order ?? 99999) - (b.order ?? 99999))
  const visibleIngredients = canSeeAllIngredients
    ? sortedIngredients
    : sortedIngredients
        .filter(
          (item) =>
            assignedReportItems.has(item.id) ||
            (item.active && templateItems.has(item.id)) ||
            (item.active &&
              (item.staffCountEnabled !== false ||
                (staffWasteEnabled &&
                  item.itemType === 'PREPARED_PRODUCT' &&
                  item.staffWasteAllowed === true))),
        )
        .map(
          ({ averageUnitCost: _cost, costStatus: _costStatus, defaultSupplier: _supplier, ...rest }) => rest,
        )
  return {
    me,
    mode,
    today,
    now: now.toISOString(),
    shifts: activeShifts(db)
      .filter((s) => s.date >= firstShift)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((s) => {
        const activeRegs = activeRegistrations(db, s.id)
        const tpl = db.ShiftTemplates.find((t) => t.id === s.templateId)
        return {
          ...s,
          registered: activeRegs.length,
          mine: db.ShiftRegistrations.find((r) => r.shiftId === s.id && r.employeeId === me.id)?.status,
          mineCancelStatus: db.ShiftRegistrations.find((r) => r.shiftId === s.id && r.employeeId === me.id)
            ?.cancelStatus,
          team: shiftAccess
            ? activeRegs.map((x) => db.Employees.find((e) => e.id === x.employeeId)?.name ?? '')
            : undefined,
          allowedRoles: tpl?.allowedRoles,
        }
      }),
    employees,
    roles: db.Roles,
    registrations,
    templates: db.ShiftTemplates,
    attendance,
    requests,
    rates: db.SalaryRates.filter((x) => payAccess || !x.employeeId || x.employeeId === me.id),
    periods: [...db.PayrollPeriods].sort((a, b) => b.from.localeCompare(a.from)),
    payroll,
    checklists: db.ChecklistTemplates.filter(
      (template) => workAccess || !template.assignedEmployeeId || template.assignedEmployeeId === me.id,
    ),
    items: db.ChecklistItems.filter(
      (item) =>
        workAccess ||
        db.ChecklistTemplates.some(
          (template) =>
            template.id === item.checklistId &&
            (!template.assignedEmployeeId || template.assignedEmployeeId === me.id),
        ),
    ),
    results,
    ingredients: visibleIngredients,
    reports,
    stockCountTemplates,
    stock: db.StockReportDetails.filter((x) => reports.some((r) => r.id === x.reportId)),
    inventoryMovements: canSeeAllIngredients ? db.InventoryMovements : [],
    inventoryDocuments: canSeeAllIngredients
      ? db.InventoryDocuments
      : db.InventoryDocuments.filter((doc) => doc.docType === 'WASTE' && doc.actorId === me.id).map(
          ({ unitCost, totalCost, ...doc }) => doc,
        ),
    inventoryBatches: canSeeAllIngredients ? db.InventoryBatches : [],
    recipes: canSeeAllIngredients ? db.Recipes : [],
    payrollTransactions: db.PayrollTransactions.filter((x) => payAccess || x.employeeId === me.id),
    staffWasteEnabled,
    notifications: db.Notifications.filter((x) => canReceiveNotification(db, me, x)).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    ),
    settings: allowed(db, me, 'settings') ? db.Settings[0] : undefined,
    dashboard: reportAccess ? dashboard(db, today, 7, undefined, now, undefined, payAccess) : undefined,
    permissions:
      me.role === 'OWNER' || allowed(db, me, 'settings.roles')
        ? db.Permissions
        : db.Permissions.filter((x) => x.role === me.role),
    audit: me.role === 'OWNER' ? db.AuditLogs.slice(-100).reverse() : [],
    staffNames,
    shiftTeammatesWorking,
  }
}
