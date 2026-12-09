import { expect, it } from 'vitest'
import { empty } from '../apps/api/src/domain.ts'
import { mutate } from '../apps/api/src/services.ts'
const me = { id: 'm', name: 'M', email: 'm@example.com', role: 'OWNER' }
const clock = new Date('2026-12-01T00:00:00Z')
it('creates a default hourly rate with an instant and rejects equivalent duplicate instants', () => {
  const db = empty()
  const post = (body: unknown) =>
    mutate(db, { method: 'POST', resource: 'salary-rates', body, me, clock, mode: 'demo' })
  post({ effective: '2026-12-01', effectiveAt: '2026-12-01T03:00:00Z', hourly: 30000 })
  expect(db.SalaryRates[0]).toMatchObject({ effectiveAt: '2026-12-01T03:00:00Z', hourly: 30000 })
  expect(() =>
    post({ effective: '2026-12-01', effectiveAt: '2026-12-01T03:00:00Z', hourly: 20000 }),
  ).toThrow()
})
