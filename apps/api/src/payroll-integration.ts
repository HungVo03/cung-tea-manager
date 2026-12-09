import type { Tables } from '../../../packages/contracts/src/index.ts'
import { calculateRateSegments } from './payroll-rates.ts'
type Attendance = Tables['Attendance'][number]
type Rate = Tables['SalaryRates'][number]
type Period = { from: string; to: string }
/** Validates explicit management approval before producing any payable segment. */
type ShiftWindow = Pick<Tables['Shifts'][number], 'id' | 'startsAt' | 'endsAt'>
export function buildPayrollForPeriod(
  attendance: Attendance[],
  rates: Rate[],
  period: Period,
  shifts: ShiftWindow[] = [],
) {
  const from = Date.parse(`${period.from}T00:00:00+07:00`)
  const to = Date.parse(`${period.to}T00:00:00+07:00`) + 86400000
  const rows = attendance.flatMap((event) => {
    const inMs = Date.parse(event.inAt)
    const outMs = event.outAt ? Date.parse(event.outAt) : NaN
    if (inMs >= to) return []
    if (!Number.isFinite(outMs)) {
      const shift = shifts.find((row) => row.id === event.shiftId)
      if (shift && Date.parse(shift.endsAt) <= from) return []
      throw new Error('UNAPPROVED_ATTENDANCE')
    }
    if (outMs <= from) return []
    const approval = event.approval
    if (!approval) throw new Error('UNAPPROVED_ATTENDANCE')
    const intervals = approval.intervals
      .map((item) => ({ start: Date.parse(item.start), end: Date.parse(item.end) }))
      .sort((a, b) => a.start - b.start)
    let duration = 0
    for (let i = 0; i < intervals.length; i++) {
      const item = intervals[i]
      if (
        !Number.isFinite(item.start) ||
        !Number.isFinite(item.end) ||
        item.start < inMs ||
        item.end > outMs ||
        item.start >= item.end ||
        (i > 0 && item.start < intervals[i - 1].end)
      )
        throw new Error('INVALID_APPROVAL')
      duration += item.end - item.start
    }
    if (duration !== approval.minutes * 60000 || approval.minutes !== event.minutes)
      throw new Error('INVALID_APPROVAL')
    const clipped = intervals.flatMap(({ start, end }) => {
      start = Math.max(start, from)
      end = Math.min(end, to)
      return start < end ? [{ start: new Date(start).toISOString(), end: new Date(end).toISOString() }] : []
    })
    if (!clipped.length) return []
    const calculated = calculateRateSegments(
      event.employeeId,
      clipped,
      rates.map((r) => ({
        employeeId: r.employeeId ?? null,
        effective: r.effectiveAt ?? `${r.effective}T00:00:00+07:00`,
        hourly: r.hourly,
      })),
    )
    return [
      {
        attendanceId: event.id,
        employeeId: event.employeeId,
        minutes: clipped.reduce((sum, x) => sum + (Date.parse(x.end) - Date.parse(x.start)) / 60000, 0),
        ...calculated,
      },
    ]
  })
  const byEmployee = new Map<string, { start: number; end: number; attendanceId: string }[]>()
  for (const row of rows)
    for (const segment of row.segments) {
      const items = byEmployee.get(row.employeeId) ?? []
      items.push({
        start: Date.parse(segment.start),
        end: Date.parse(segment.end),
        attendanceId: row.attendanceId,
      })
      byEmployee.set(row.employeeId, items)
    }
  for (const items of byEmployee.values()) {
    items.sort((a, b) => a.start - b.start)
    let prior = items[0]
    for (const item of items.slice(1)) {
      if (item.start < prior.end && item.attendanceId !== prior.attendanceId)
        throw new Error('OVERLAPPING_ATTENDANCE')
      if (item.end > prior.end) prior = item
    }
  }
  return rows
}

export function summarizePayrollByEmployee(rows: ReturnType<typeof buildPayrollForPeriod>) {
  const totals = new Map<string, { minutes: number; numerator: number }>()
  for (const row of rows) {
    const total = totals.get(row.employeeId) ?? { minutes: 0, numerator: 0 }
    total.minutes += row.minutes
    for (const segment of row.segments) total.numerator += segment.payNumerator
    if (!Number.isSafeInteger(total.numerator)) throw new Error('AMOUNT_OVERFLOW')
    totals.set(row.employeeId, total)
  }
  return [...totals].map(([employeeId, total]) => ({
    employeeId,
    minutes: total.minutes,
    basePay: Math.round(total.numerator / 3600000),
  }))
}
export function previewPayroll(
  attendance: Attendance[],
  rates: Rate[],
  period: Period,
  visibleEmployeeIds: string[],
  shifts: ShiftWindow[] = [],
) {
  return [...new Set(visibleEmployeeIds)].flatMap((employeeId) => {
    const own = attendance.filter((event) => event.employeeId === employeeId)
    if (!own.length) return []
    try {
      const rows = buildPayrollForPeriod(own, rates, period, shifts)
      if (!rows.length) return []
      const summary = summarizePayrollByEmployee(rows)[0]
      return [{ ...summary, status: 'READY' as const, rows }]
    } catch (error) {
      const code = error instanceof Error ? error.message : ''
      if (
        code === 'UNAPPROVED_ATTENDANCE' ||
        code === 'MISSING_RATE' ||
        code === 'INVALID_APPROVAL' ||
        code === 'OVERLAPPING_ATTENDANCE'
      )
        return [{ employeeId, status: code }]
      throw error
    }
  })
}
