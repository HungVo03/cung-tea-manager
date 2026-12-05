import { tableNames, type Tables } from '../../../packages/contracts/src/index.ts'
export const TZ = 'Asia/Ho_Chi_Minh'
export const vietnamDay = (value: Date | string = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value))
export const addDays = (date: string, offset: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10)
export const localInstant = (date: string, time: string) => new Date(`${date}T${time}:00+07:00`).toISOString()
export const shiftBounds = (date: string, start: string, end: string) => ({
  startsAt: localInstant(date, start),
  endsAt: localInstant(end <= start ? addDays(date, 1) : date, end),
})
export const overlap = (a: { startsAt: string; endsAt: string }, b: { startsAt: string; endsAt: string }) =>
  a.startsAt < b.endsAt && b.startsAt < a.endsAt
const minutes = (a: string, b: string) => Math.max(0, Math.floor((Date.parse(b) - Date.parse(a)) / 60000))
export const attendanceTotals = (
  shift: Pick<Tables['Shifts'][number], 'startsAt' | 'endsAt'>,
  inAt: string,
  outAt: string | null,
  rest: number,
  grace: number,
) => ({
  minutes: outAt ? Math.max(0, minutes(inAt, outAt) - rest) : 0,
  late: Math.max(0, Math.ceil((Date.parse(inAt) - Date.parse(shift.startsAt)) / 60000) - grace),
  early: outAt ? minutes(outAt, shift.endsAt) : 0,
})
export const classify = (quantity: number, minimum: number, good: boolean) =>
  !good ? 'BAD' : quantity === 0 ? 'OUT' : quantity <= minimum ? 'LOW' : 'ENOUGH'
export const metadata = (id = crypto.randomUUID() as string, now = new Date().toISOString()) => ({
  id,
  version: 1,
  createdAt: now,
  updatedAt: now,
})
export const empty = () => Object.fromEntries(tableNames.map((k) => [k, []])) as unknown as Tables
export const isCommitMarker = (row: Tables['Operations'][number]) =>
  row.id === 'system_sheet_commit' || (row.employeeId === 'system' && row.action === 'Google Sheets commit')
export const activeRegistrations = (db: Tables, shiftId: string) =>
  db.ShiftRegistrations.filter((r) => r.shiftId === shiftId && r.status === 'CONFIRMED')
export const tasksFor = (db: Tables, shift: Tables['Shifts'][number]) =>
  db.ChecklistItems.filter(
    (item) =>
      item.active &&
      db.ChecklistTemplates.some(
        (t) => t.id === item.checklistId && t.templateId === shift.templateId && t.active,
      ),
  ).sort((a, b) => (a.order ?? 99999) - (b.order ?? 99999))
export const rateFor = (db: Tables, id: string, date: string) =>
  db.SalaryRates.filter((x) => x.employeeId === id && x.effective <= date).sort((a, b) =>
    b.effective.localeCompare(a.effective),
  )[0]?.hourly ?? 0
export const basePay = (minutes: number, hourly: number) => Math.round((minutes * hourly) / 60)
export function calculatePayroll(db: Tables, period: Tables['PayrollPeriods'][number]) {
  return db.Attendance.flatMap((event) => {
    const date = db.Shifts.find((s) => s.id === event.shiftId)?.date
    if (!date || date < period.from || date > period.to || !event.outAt) return []
    const hourly = rateFor(db, event.employeeId, date)
    const base = basePay(event.minutes, hourly)
    const adjustment = db.PayrollDetails.find((x) => x.periodId === period.id && x.attendanceId === event.id)
    const { allowance = 0, bonus = 0, adjustment: extra = 0 } = adjustment ?? {}
    return [
      {
        ...metadata(`${period.id}_${event.id}`),
        periodId: period.id,
        employeeId: event.employeeId,
        attendanceId: event.id,
        date,
        minutes: event.minutes,
        hourly,
        basePay: base,
        allowance,
        bonus,
        adjustment: extra,
        total: base + allowance + bonus + extra,
      },
    ]
  })
}
