import type { Actor, Dashboard, Tables, Workspace } from '../../../packages/contracts/src/index.ts'
import {
  activeRegistrations,
  addDays,
  basePay,
  calculatePayroll,
  rateFor,
  tasksFor,
  vietnamDay,
} from './domain.ts'
export type Right = Tables['Permissions'][number]['key']
export const allowed = (db: Tables, actor: Actor, key: Right) =>
  actor.role === 'OWNER' ||
  (actor.role === 'MANAGER' &&
    db.Permissions.some((x) => x.role === actor.role && x.key === key && x.enabled))
export function dashboard(db: Tables, today: string, days = 7, employee?: string): Dashboard {
  const first = addDays(today, 1 - days)
  const schedule = db.Shifts.filter((x) => x.date >= first && x.date <= today)
  const dates = new Map(schedule.map((x) => [x.id, x]))
  const events = db.Attendance.filter((x) => dates.has(x.shiftId) && (!employee || x.employeeId === employee))
  const live = events.filter((x) => dates.get(x.shiftId)?.date === today)
  const current = schedule.filter((x) => x.date === today)
  const results = db.ChecklistResults.filter(
    (x) => current.some((s) => s.id === x.shiftId) && x.status === 'DONE',
  )
  const tasks = current.reduce((n, s) => n + tasksFor(db, s).length, 0)
  const reportIds = new Set(db.StockReports.filter((x) => x.date === today).map((x) => x.id))
  return {
    working: new Set(live.filter((x) => !x.outAt).map((x) => x.employeeId)).size,
    late: new Set(live.filter((x) => x.late > 0).map((x) => x.employeeId)).size,
    understaffed: current.filter((x) => activeRegistrations(db, x.id).length < x.capacity).length,
    hours: Math.round(events.reduce((n, x) => n + x.minutes, 0) / 6) / 10,
    payroll: events.reduce(
      (n, x) => n + basePay(x.minutes, rateFor(db, x.employeeId, dates.get(x.shiftId)?.date ?? today)),
      0,
    ),
    progress: tasks ? Math.round((100 * results.length) / tasks) : 0,
    warnings: db.StockReportDetails.filter((x) => reportIds.has(x.reportId) && x.status !== 'ENOUGH').length,
    pending: Math.max(0, tasks - results.length),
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
  const reports = db.StockReports.filter((x) => workAccess || participating.has(x.shiftId))
  const payroll = db.PayrollPeriods.flatMap((p) =>
    p.status === 'ESTIMATED' ? calculatePayroll(db, p) : db.PayrollDetails.filter((x) => x.periodId === p.id),
  ).filter((x) => payAccess || x.employeeId === me.id)
  return {
    me,
    mode,
    today,
    now: now.toISOString(),
    shifts: db.Shifts.filter((s) => s.date >= firstShift)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((s) => {
        const registrations = activeRegistrations(db, s.id)
        return {
          ...s,
          registered: registrations.length,
          mine: db.ShiftRegistrations.find((r) => r.shiftId === s.id && r.employeeId === me.id)?.status,
          team: shiftAccess
            ? registrations.map((x) => db.Employees.find((e) => e.id === x.employeeId)?.name ?? '')
            : undefined,
        }
      }),
    employees: employeeAccess ? db.Employees : db.Employees.filter((x) => x.id === me.id),
    templates: db.ShiftTemplates,
    attendance: db.Attendance.filter((a) => attendanceAccess || a.employeeId === me.id),
    requests: db.AttendanceRequests.filter((a) => attendanceAccess || a.employeeId === me.id),
    rates: db.SalaryRates.filter((x) => payAccess || x.employeeId === me.id),
    periods: db.PayrollPeriods,
    payroll,
    checklists: db.ChecklistTemplates,
    items: db.ChecklistItems,
    results: db.ChecklistResults.filter((x) => workAccess || participating.has(x.shiftId)),
    ingredients: db.Ingredients,
    reports,
    stock: db.StockReportDetails.filter((x) => reports.some((r) => r.id === x.reportId)),
    notifications: db.Notifications.filter((x) => x.employeeId === me.id).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    ),
    settings: allowed(db, me, 'settings') ? db.Settings[0] : undefined,
    dashboard: reportAccess ? dashboard(db, today) : undefined,
    permissions: me.role === 'OWNER' ? db.Permissions : db.Permissions.filter((x) => x.role === me.role),
    audit: me.role === 'OWNER' ? db.AuditLogs.slice(-100).reverse() : [],
  }
}
