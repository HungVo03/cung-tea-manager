import { expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api.ts'
import { seed } from '../apps/api/src/seed.ts'
import { coordinated } from '../apps/api/src/repository.ts'
it('preview endpoint scopes employee results and preserves confirmed snapshots', async () => {
  const now = new Date('2026-12-04T03:00:00Z')
  let db = seed(now)
  const period = db.PayrollPeriods[0]
  period.status = 'CONFIRMED'
  const app = createApi({
    repository: coordinated(
      async () => db,
      async (next) => {
        db = next
      },
    ),
    mode: 'demo',
    clock: () => now,
  })
  const response = await app.request(`/api/v1/payroll-preview/${period.id}`, {
    headers: { Authorization: 'Bearer demo-employee-1' },
  })
  expect(response.status).toBe(200)
  const value = ((await response.json()) as { data: { kind: string; rows: { employeeId: string }[] } }).data
  expect(value.kind).toBe('SNAPSHOT')
  expect(value.rows.every((x: { employeeId: string }) => x.employeeId === 'employee-1')).toBe(true)
})

it('preview excludes other staff and reports missing approval for own work', async () => {
  const now = new Date('2026-12-04T03:00:00Z')
  let db = seed(now)
  const period = db.PayrollPeriods[0]
  period.status = 'ESTIMATED'
  const own = db.Attendance.find((x) => x.employeeId === 'employee-1' && x.outAt)!
  own.inAt = `${period.from}T01:00:00Z`
  own.outAt = `${period.from}T02:00:00Z`
  const app = createApi({
    repository: coordinated(
      async () => db,
      async (next) => {
        db = next
      },
    ),
    mode: 'demo',
    clock: () => now,
  })
  const response = await app.request(`/api/v1/payroll-preview/${period.id}`, {
    headers: { Authorization: 'Bearer demo-employee-1' },
  })
  const data = (
    (await response.json()) as { data: { kind: string; rows: { employeeId: string; status: string }[] } }
  ).data
  expect(response.status).toBe(200)
  expect(data.kind).toBe('PREVIEW')
  expect(data.rows).toEqual([{ employeeId: 'employee-1', status: 'UNAPPROVED_ATTENDANCE' }])
})
