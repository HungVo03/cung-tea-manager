import { checklistApplies, tableNames, type Tables } from '../../../packages/contracts/src/index.ts'
import { calculateRateSegments } from './payroll-rates.ts'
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
  !good ? 'BAD' : quantity === 0 ? 'OUT' : quantity < minimum ? 'LOW' : 'ENOUGH'
export const stockStatusFromQuantity = (good: boolean, quantityStatus: 'ENOUGH' | 'LOW' | 'OUT') =>
  !good ? 'BAD' : quantityStatus
export const isActiveShift = (shift: Pick<Tables['Shifts'][number], 'deletedAt'>) => !shift.deletedAt
export const activeShifts = (db: Tables) => db.Shifts.filter(isActiveShift)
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
export const tasksFor = (db: Tables, shift: Tables['Shifts'][number], employeeId?: string) =>
  db.ChecklistItems.filter(
    (item) =>
      item.active &&
      db.ChecklistTemplates.some((t) => t.id === item.checklistId && checklistApplies(t, shift, employeeId)),
  ).sort((a, b) => (a.order ?? 99999) - (b.order ?? 99999))
export const rateFor = (db: Tables, id: string, date: string) =>
  ([id, undefined] as (string | undefined)[])
    .map(
      (employeeId) =>
        db.SalaryRates.filter((x) => x.employeeId === employeeId && x.effective <= date).sort((a, b) =>
          (b.effectiveAt ?? localInstant(b.effective, '00:00')).localeCompare(
            a.effectiveAt ?? localInstant(a.effective, '00:00'),
          ),
        )[0],
    )
    .find(Boolean)?.hourly ?? 0
export const basePay = (minutes: number, hourly: number) => Math.round((minutes * hourly) / 60)
export function parseIpv4(ip: string): bigint | null {
  const parts = ip.trim().split('.')
  if (parts.length !== 4) return null
  let value = 0n
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part)) return null
    const n = Number(part)
    if (n < 0 || n > 255) return null
    value = (value << 8n) | BigInt(n)
  }
  return value
}
export function parseIpv6(ip: string): bigint | null {
  const raw = ip.trim().toLowerCase()
  if (!raw) return null
  const zoneIdx = raw.indexOf('%')
  const clean = zoneIdx >= 0 ? raw.slice(0, zoneIdx) : raw
  const dbl = clean.split('::')
  if (dbl.length > 2) return null
  const expandSide = (side: string): number[] | null => {
    if (!side) return []
    const tokens = side.split(':')
    const out: number[] = []
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]
      if (token.includes('.')) {
        if (i !== tokens.length - 1) return null
        const v4 = parseIpv4(token)
        if (v4 === null) return null
        out.push(Number((v4 >> 16n) & 0xffffn), Number(v4 & 0xffffn))
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(token)) return null
        out.push(Number.parseInt(token, 16))
      }
    }
    return out
  }
  const head = expandSide(dbl[0])
  if (!head) return null
  let groups: number[]
  if (dbl.length === 2) {
    const tail = expandSide(dbl[1])
    if (!tail) return null
    const missing = 8 - (head.length + tail.length)
    if (missing < 1) return null
    groups = [...head, ...Array<number>(missing).fill(0), ...tail]
  } else {
    if (head.length !== 8) return null
    groups = head
  }
  let value = 0n
  for (const g of groups) value = (value << 16n) | BigInt(g)
  return value
}
export function normalizeIp(raw: string): string {
  const trimmed = raw.trim().toLowerCase()
  const v4Mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(trimmed)
  if (v4Mapped && parseIpv4(v4Mapped[1]) !== null) return v4Mapped[1]
  return trimmed
}
export function suggestAllowedIp(raw: string): string {
  const normalized = normalizeIp(raw)
  if (parseIpv4(normalized) !== null) return normalized
  const v6 = parseIpv6(normalized)
  if (v6 !== null) {
    if (v6 >> 64n === 0n) return normalized
    const hextets: string[] = []
    for (let shift = 112n; shift >= 64n; shift -= 16n) {
      hextets.push(Number((v6 >> shift) & 0xffffn).toString(16))
    }
    return `${hextets.join(':')}::/64`
  }
  return normalized
}
type ParsedIp = { family: 4; value: bigint } | { family: 6; value: bigint }
const parseIpValue = (raw: string): ParsedIp | null => {
  const norm = normalizeIp(raw)
  const v4 = parseIpv4(norm)
  if (v4 !== null) return { family: 4, value: v4 }
  const v6 = parseIpv6(norm)
  if (v6 !== null) return { family: 6, value: v6 }
  return null
}
export function ipMatchesEntry(clientRaw: string, entryRaw: string): boolean {
  const client = parseIpValue(clientRaw)
  if (!client) return false
  const entry = normalizeIp(entryRaw)
  const slash = entry.indexOf('/')
  if (slash === -1) {
    const target = parseIpValue(entry)
    return !!target && target.family === client.family && target.value === client.value
  }
  const addrPart = entry.slice(0, slash)
  const prefixStr = entry.slice(slash + 1)
  if (!/^(0|[1-9]\d*)$/.test(prefixStr)) return false
  const prefix = Number(prefixStr)
  const network = parseIpValue(addrPart)
  if (!network || network.family !== client.family) return false
  const bits = client.family === 4 ? 32 : 128
  if (prefix < 0 || prefix > bits) return false
  if (prefix === 0) return true
  const shift = BigInt(bits - prefix)
  return client.value >> shift === network.value >> shift
}
export const ipAllowed = (clientRaw: string | undefined, allowedIps: string[]): boolean =>
  Boolean(clientRaw && allowedIps.some((entry) => ipMatchesEntry(clientRaw, entry)))
export function monthlyPayrollBounds(day: string) {
  const from = `${day.slice(0, 7)}-01`
  const lastDay = new Date(`${from}T00:00:00.000Z`)
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0)
  return { from, to: lastDay.toISOString().slice(0, 10) }
}

export function ensureMonthlyPayrollPeriod(db: Tables, clock: Date) {
  const { from, to } = monthlyPayrollBounds(vietnamDay(clock))
  if (db.PayrollPeriods.some((period) => period.from <= to && from <= period.to)) return false

  const [year, month] = from.split('-')
  db.PayrollPeriods.push({
    ...metadata(`pay-month-${year}-${month}`, clock.toISOString()),
    name: `Tháng ${month}/${year}`,
    from,
    to,
    status: 'ESTIMATED',
  })
  return true
}

export function calculatePayroll(db: Tables, period: Tables['PayrollPeriods'][number]) {
  return db.Attendance.flatMap((event) => {
    const date = db.Shifts.find((s) => s.id === event.shiftId)?.date
    if (!date || date < period.from || date > period.to || !event.outAt) return []
    const hourly = rateFor(db, event.employeeId, date)
    let base = basePay(event.minutes, hourly)
    if (event.approval?.intervals.length) {
      try {
        base = calculateRateSegments(
          event.employeeId,
          event.approval.intervals,
          db.SalaryRates.map((r) => ({
            employeeId: r.employeeId ?? null,
            effective: r.effectiveAt ?? localInstant(r.effective, '00:00'),
            hourly: r.hourly,
          })),
        ).basePay
      } catch (error) {
        if (error instanceof Error && error.message === 'MISSING_RATE') base = 0
      }
    }
    const adjustment = db.PayrollDetails.find((x) => x.periodId === period.id && x.attendanceId === event.id)
    const {
      allowance = 0,
      bonus = 0,
      adjustment: extra = 0,
      attendanceBonus = 0,
      performanceBonus = 0,
      deduction = 0,
    } = adjustment ?? {}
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
        attendanceBonus,
        performanceBonus,
        deduction,
        total: base + allowance + bonus + extra + attendanceBonus + performanceBonus - deduction,
      },
    ]
  })
}
