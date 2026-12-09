import { expect, it } from 'vitest'
import { previewPayroll } from '../apps/api/src/payroll-integration.ts'
const meta = { version: 1, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
const event = {
  ...meta,
  id: 'a',
  shiftId: 's',
  employeeId: 'e1',
  inAt: '2026-12-01T00:00:00Z',
  outAt: '2026-12-01T01:00:00Z',
  breakMinutes: 0,
  minutes: 60,
  late: 0,
  early: 0,
}
it('returns employee-scoped missing approval without disclosing other employees', () => {
  const result = previewPayroll(
    [event, { ...event, id: 'b', employeeId: 'e2' }],
    [],
    { from: '2026-12-01', to: '2026-12-31' },
    ['e1'],
  )
  expect(result).toEqual([{ employeeId: 'e1', status: 'UNAPPROVED_ATTENDANCE' }])
})
