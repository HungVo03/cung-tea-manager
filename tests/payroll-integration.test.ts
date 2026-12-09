import { describe, it, expect } from 'vitest'
import { entities } from '../packages/contracts/src/index.ts'
import { buildPayrollForPeriod, summarizePayrollByEmployee } from '../apps/api/src/payroll-integration.ts'
const meta = { id: 'a', version: 1, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
const event = {
  ...meta,
  shiftId: 's',
  employeeId: 'e',
  inAt: '2026-12-31T16:00:00Z',
  outAt: '2026-12-31T18:00:00Z',
  breakMinutes: 0,
  minutes: 120,
  late: 0,
  early: 0,
}
const approval = {
  reviewedBy: 'm',
  reviewedAt: '2027-01-02T00:00:00Z',
  minutes: 120,
  intervals: [{ start: event.inAt, end: event.outAt }],
}
const rate = { ...meta, id: 'r', employeeId: 'e', effective: '2026-12-01', hourly: 30000 }
const period = { from: '2026-12-01', to: '2026-12-31' }
describe('T79 integration boundaries', () => {
  it('keeps legacy rows readable and approval metadata roundtrips', () => {
    expect(entities.Attendance.parse(event).approval).toBeUndefined()
    expect(entities.Attendance.parse({ ...event, approval }).approval).toEqual(approval)
    expect(entities.SalaryRates.parse(rate)).toMatchObject(rate)
    expect(
      entities.SalaryRates.parse({ ...rate, employeeId: undefined, effectiveAt: '2026-12-31T16:30:00Z' })
        .effectiveAt,
    ).toBe('2026-12-31T16:30:00Z')
  })
  it('blocks unapproved relevant work and ignores unrelated attendance', () => {
    expect(() => buildPayrollForPeriod([event], [rate], period)).toThrow('UNAPPROVED_ATTENDANCE')
    expect(() => buildPayrollForPeriod([{ ...event, outAt: null }], [rate], period)).toThrow(
      'UNAPPROVED_ATTENDANCE',
    )
    expect(
      buildPayrollForPeriod(
        [{ ...event, inAt: '2027-02-01T00:00:00Z', outAt: '2027-02-01T01:00:00Z' }],
        [],
        period,
      ),
    ).toEqual([])
  })
  it('clips approved hours to local month and calculates historical price', () => {
    const rows = buildPayrollForPeriod([{ ...event, approval }], [rate], period)
    expect(rows[0].minutes).toBe(60)
    expect(rows[0].basePay).toBe(30000)
    expect(rows[0].segments[0].month).toBe('2026-12')
  })
  it('rejects mismatched minutes, out of bounds and missing rates', () => {
    expect(() =>
      buildPayrollForPeriod([{ ...event, approval: { ...approval, minutes: 119 } }], [rate], period),
    ).toThrow('INVALID_APPROVAL')
    expect(() => buildPayrollForPeriod([{ ...event, approval }], [], period)).toThrow('MISSING_RATE')
  })
  it('rounds once for the employee across attendances within the period', () => {
    const a = { ...event, inAt: '2026-12-01T00:00:00Z', outAt: '2026-12-01T00:20:00Z', minutes: 20 }
    const b = { ...a, id: 'b', inAt: '2026-12-01T01:00:00Z', outAt: '2026-12-01T01:20:00Z' }
    const approved = (x: typeof a) => ({
      ...x,
      approval: {
        reviewedBy: 'm',
        reviewedAt: '2026-12-02T00:00:00Z',
        minutes: 20,
        intervals: [{ start: x.inAt, end: x.outAt }],
      },
    })
    const rows = buildPayrollForPeriod([approved(a), approved(b)], [{ ...rate, hourly: 1 }], period)
    expect(summarizePayrollByEmployee(rows)).toEqual([{ employeeId: 'e', minutes: 40, basePay: 1 }])
  })
  it('limits an open attendance to its known shift when checking a later period', () => {
    const open = { ...event, inAt: '2026-10-01T01:00:00Z', outAt: null }
    const shifts = [{ id: 's', startsAt: '2026-10-01T01:00:00Z', endsAt: '2026-10-01T05:00:00Z' }]
    expect(buildPayrollForPeriod([open], [], period, shifts)).toEqual([])
  })
  it('rejects overlapping approved attendance of the same employee', () => {
    const one = { ...event, approval }
    const two = { ...one, id: 'b' }
    expect(() => buildPayrollForPeriod([one, two], [rate], period)).toThrow('OVERLAPPING_ATTENDANCE')
  })
})
