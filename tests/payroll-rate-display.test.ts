import { expect, it } from 'vitest'
import { calculatePayroll, empty } from '../apps/api/src/domain.ts'

it('updates estimated pay using the default rate and its effective time', () => {
  const db = empty()
  const meta = { id: 'x', version: 1, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
  db.Shifts.push({ ...meta, id: 's', date: '2026-12-01' } as never)
  db.Attendance.push({
    ...meta,
    shiftId: 's',
    employeeId: 'e',
    inAt: '2026-12-01T00:00:00Z',
    outAt: '2026-12-01T02:00:00Z',
    minutes: 120,
    approval: {
      reviewedBy: 'm',
      reviewedAt: meta.createdAt,
      minutes: 120,
      intervals: [{ start: '2026-12-01T00:00:00Z', end: '2026-12-01T02:00:00Z' }],
    },
  } as never)
  db.SalaryRates.push({
    ...meta,
    effective: '2026-12-01',
    effectiveAt: '2026-11-30T17:00:00Z',
    hourly: 20000,
  } as never)
  db.SalaryRates.push({
    ...meta,
    id: 'new',
    effective: '2026-12-01',
    effectiveAt: '2026-12-01T01:00:00Z',
    hourly: 30000,
  } as never)
  expect(calculatePayroll(db, { ...meta, from: '2026-12-01', to: '2026-12-31' } as never)[0].basePay).toBe(
    50000,
  )
})

it('applies a default hourly rate to unapproved attendance in an estimated period', () => {
  const db = empty()
  const meta = { id: 'x', version: 1, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' }
  db.Shifts.push({ ...meta, id: 's', date: '2026-12-10' } as never)
  db.Attendance.push({ ...meta, shiftId: 's', employeeId: 'e', inAt: '2026-12-10T08:56:00Z', outAt: '2026-12-10T15:00:00Z', minutes: 364 } as never)
  db.SalaryRates.push({ ...meta, effective: '2026-12-01', hourly: 15000 } as never)
  const [row] = calculatePayroll(db, { ...meta, from: '2026-12-09', to: '2026-12-31' } as never)
  expect(row.hourly).toBe(15000)
  expect(row.basePay).toBe(91000)
})
