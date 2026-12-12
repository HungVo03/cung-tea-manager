import { expect, it } from 'vitest'
import { runJobs } from '../apps/api/src/services.ts'
import { seed } from '../apps/api/src/seed.ts'

it('opens one full calendar month at midnight in Vietnam and preserves historical periods', () => {
  const db = seed(new Date('2028-01-16T08:00:00Z'))
  const history = structuredClone(db.PayrollPeriods)
  runJobs(db, new Date('2028-01-31T16:59:00Z'))
  expect(db.PayrollPeriods.some((p) => p.from === '2028-02-01')).toBe(false)
  runJobs(db, new Date('2028-01-31T17:00:00Z'))
  runJobs(db, new Date('2028-02-01T08:00:00Z'))
  expect(db.PayrollPeriods.filter((p) => p.from === '2028-02-01')).toEqual([
    expect.objectContaining({ to: '2028-02-29', status: 'ESTIMATED' }),
  ])
  expect(db.PayrollPeriods.slice(0, history.length)).toEqual(history)
})

it('avoids creating a second payable period across existing historical coverage', () => {
  const db = seed(new Date('2028-01-16T08:00:00Z'))
  db.PayrollPeriods.push({
    ...db.PayrollPeriods[0],
    id: 'legacy',
    from: '2028-02-10',
    to: '2028-02-14',
    status: 'PAID',
  })
  runJobs(db, new Date('2028-02-01T08:00:00Z'))
  expect(db.PayrollPeriods.filter((p) => p.from.startsWith('2028-02'))).toHaveLength(1)
})
