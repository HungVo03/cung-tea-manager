import { describe, expect, it } from 'vitest'
import { calculateRateSegments } from '../apps/api/src/payroll-rates.ts'
const rates = [
  { employeeId: null, effective: '2026-12-01T00:00:00+07:00', hourly: 30000 },
  { employeeId: 'e1', effective: '2026-12-31T23:30:00+07:00', hourly: 40000 },
]
describe('payroll rate segments', () => {
  it('splits at employee rate and Vietnamese month boundary', () => {
    const result = calculateRateSegments(
      'e1',
      [{ start: '2026-12-31T23:00:00+07:00', end: '2027-01-01T01:00:00+07:00' }],
      rates,
    )
    expect(result.segments.map(({ month, minutes, hourly }) => [month, minutes, hourly])).toEqual([
      ['2026-12', 30, 30000],
      ['2026-12', 30, 40000],
      ['2027-01', 60, 40000],
    ])
    expect(result.basePay).toBe(75000)
  })
  it('accepts an explicit zero price', () => {
    const result = calculateRateSegments(
      'e1',
      [{ start: '2026-12-01T00:00:00Z', end: '2026-12-01T01:00:00Z' }],
      [{ employeeId: null, effective: '2026-01-01T00:00:00Z', hourly: 0 }],
    )
    expect(result.basePay).toBe(0)
  })
  it('rejects missing prices and duplicate instants', () => {
    const intervals = [{ start: '2026-11-30T23:00:00+07:00', end: '2026-12-01T01:00:00+07:00' }]
    expect(() => calculateRateSegments('e1', intervals, rates)).toThrow('MISSING_RATE')
    expect(() =>
      calculateRateSegments('e1', [], [...rates, { ...rates[0], effective: '2026-11-30T17:00:00Z' }]),
    ).toThrow('DUPLICATE_RATE')
  })
  it('rounds once after summing segments and rejects overlapping intervals', () => {
    const small = [{ employeeId: null, effective: '2026-01-01T00:00:00Z', hourly: 1 }]
    const intervals = [
      { start: '2026-12-01T00:00:00Z', end: '2026-12-01T00:20:00Z' },
      { start: '2026-12-01T01:00:00Z', end: '2026-12-01T01:20:00Z' },
    ]
    expect(calculateRateSegments('e1', intervals, small).basePay).toBe(1)
    expect(() => calculateRateSegments('e1', [...intervals, intervals[0]], small)).toThrow(
      'OVERLAPPING_INTERVALS',
    )
  })
  it('uses default before personal rate and keeps the personal override after a default change', () => {
    const history = [
      { employeeId: null, effective: '2026-12-01T00:00:00Z', hourly: 10 },
      { employeeId: 'e1', effective: '2026-12-01T01:00:00Z', hourly: 20 },
      { employeeId: null, effective: '2026-12-01T02:00:00Z', hourly: 30 },
    ]
    const result = calculateRateSegments(
      'e1',
      [{ start: '2026-12-01T00:00:00Z', end: '2026-12-01T03:00:00Z' }],
      history,
    )
    expect(result.segments.map((x) => x.hourly)).toEqual([10, 20, 20])
    expect(result.basePay).toBe(50)
  })
  it('ignores duplicate rates belonging only to another employee', () => {
    const others = [
      { employeeId: 'e2', effective: '2026-12-01T00:00:00Z', hourly: 1 },
      { employeeId: 'e2', effective: '2026-12-01T00:00:00Z', hourly: 2 },
    ]
    const result = calculateRateSegments(
      'e1',
      [{ start: '2026-12-01T01:00:00Z', end: '2026-12-01T02:00:00Z' }],
      [...rates, ...others],
    )
    expect(result.basePay).toBe(30000)
  })
})
