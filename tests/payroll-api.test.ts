import { expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api.ts'
import { seed } from '../apps/api/src/seed.ts'
import { coordinated } from '../apps/api/src/repository.ts'
it('API accepts manager approval and denies replay after permission revocation', async () => {
  const now = new Date('2026-12-04T03:00:00.000Z')
  let db = seed(now)
  db.PayrollPeriods = []
  const manager = db.Employees.find((x) => x.role === 'MANAGER')!
  for (const key of ['attendance', 'attendance.approve']) {
    const p = db.Permissions.find((x) => x.role === manager.role && x.key === key)
    if (p) p.enabled = true
  }
  const event = db.Attendance.find(
    (x) => x.outAt && x.breakMinutes === 0 && Date.parse(x.outAt) - Date.parse(x.inAt) === x.minutes * 60000,
  )!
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
  const body = {
    version: event.version,
    minutes: event.minutes,
    intervals: [{ start: event.inAt, end: event.outAt }],
  }
  const call = () =>
    app.request(`/api/v1/attendance-approvals/${event.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer demo-manager',
        'Content-Type': 'application/json',
        'Idempotency-Key': 't79-approval-test',
      },
      body: JSON.stringify(body),
    })
  expect((await call()).status).toBe(200)
  db.Permissions.find((x) => x.role === manager.role && x.key === 'attendance')!.enabled = false
  expect((await call()).status).toBe(403)
})
