export type ApprovedWorkInterval = { start: string; end: string }
export type EffectiveRate = { employeeId: string | null; effective: string; hourly: number }
export type RateSegment = {
  start: string
  end: string
  month: string
  minutes: number
  hourly: number
  rateEffective: string
  rateEmployeeId: string | null
  // Summing these before division and rounding avoids rounding each segment.
  payNumerator: number
}
const hourMs = 3_600_000
const offsetMs = 7 * hourMs
const instant = (s: string) => {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(s))
    throw new Error('INVALID_INSTANT')
  const n = Date.parse(s)
  if (!Number.isFinite(n)) throw new Error('INVALID_INSTANT')
  return n
}
const localMonth = (ms: number) => new Date(ms + offsetMs).toISOString().slice(0, 7)
const nextMonth = (ms: number) => {
  const d = new Date(ms + offsetMs)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - offsetMs
}
/** Intervals must already be approved, non-overlapping actual paid work, excluding precisely located breaks. */
export function calculateRateSegments(
  employeeId: string,
  intervals: ApprovedWorkInterval[],
  rates: EffectiveRate[],
) {
  const seen = new Set<string>()
  const normalized = rates
    .filter((rate) => rate.employeeId === null || rate.employeeId === employeeId)
    .map((rate) => {
      const at = instant(rate.effective)
      if (!Number.isSafeInteger(rate.hourly) || rate.hourly < 0) throw new Error('INVALID_RATE')
      const key = JSON.stringify([rate.employeeId, at])
      if (seen.has(key)) throw new Error('DUPLICATE_RATE')
      seen.add(key)
      return { ...rate, at }
    })
  const relevant = normalized.filter((rate) => rate.employeeId === null || rate.employeeId === employeeId)
  const work = intervals
    .map((entry) => ({ start: instant(entry.start), end: instant(entry.end) }))
    .sort((a, b) => a.start - b.start)
  for (let i = 0; i < work.length; i++) {
    if (work[i].start >= work[i].end) throw new Error('INVALID_INTERVAL')
    if (i && work[i].start < work[i - 1].end) throw new Error('OVERLAPPING_INTERVALS')
  }
  const segments: RateSegment[] = []
  for (const interval of work) {
    let start = interval.start
    while (start < interval.end) {
      const latest = (id: string | null) =>
        relevant.filter((r) => r.employeeId === id && r.at <= start).sort((a, b) => b.at - a.at)[0]
      const rate = latest(employeeId) ?? latest(null)
      if (!rate) throw new Error('MISSING_RATE')
      const nextRate = relevant.filter((r) => r.at > start).reduce((n, r) => Math.min(n, r.at), Infinity)
      const end = Math.min(interval.end, nextMonth(start), nextRate)
      const payNumerator = (end - start) * rate.hourly
      if (!Number.isSafeInteger(payNumerator)) throw new Error('AMOUNT_OVERFLOW')
      segments.push({
        start: new Date(start).toISOString(),
        end: new Date(end).toISOString(),
        month: localMonth(start),
        minutes: (end - start) / 60000,
        hourly: rate.hourly,
        rateEffective: new Date(rate.at).toISOString(),
        rateEmployeeId: rate.employeeId,
        payNumerator,
      })
      start = end
    }
  }
  const numerator = segments.reduce((sum, segment) => sum + segment.payNumerator, 0)
  if (!Number.isSafeInteger(numerator)) throw new Error('AMOUNT_OVERFLOW')
  return { segments, basePay: Math.round(numerator / hourMs) }
}
