import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { metadata } from '../apps/api/src/domain'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

const now = new Date('2026-12-09T03:00:00Z')

function setup() {
  let db = seed(now)
  const period = {
    ...metadata('p-t81', now.toISOString()),
    name: 'Tháng 12/2026',
    from: '2026-12-01',
    to: '2026-12-31',
    status: 'ESTIMATED' as const,
  }
  db.PayrollPeriods = [period]
  db.PayrollDetails = []
  db.SalaryRates = [
    {
      ...metadata('rate-t81', now.toISOString()),
      employeeId: 'employee-1',
      effective: '2026-12-01',
      effectiveAt: '2026-12-01T00:00:00+07:00',
      hourly: 25_000,
    },
  ]
  db.Attendance = [
    {
      ...metadata('att-t81', now.toISOString()),
      shiftId: db.Shifts[0].id,
      employeeId: 'employee-1',
      inAt: '2026-12-05T01:00:00.000Z',
      outAt: '2026-12-05T05:00:00.000Z',
      breakMinutes: 0,
      minutes: 240,
      late: 0,
      early: 0,
    },
  ]
  const repo = coordinated(
    async () => db,
    async (next) => {
      db = next
    },
  )
  const app = createApi({ repository: repo, mode: 'demo', clock: () => now })
  return { app, getDb: () => db, periodId: period.id }
}

describe('T81 Payroll Closing, Supplements & Multi-Payments (PAY-03, T13)', () => {
  it('blocks confirm on unapproved attendance, locks snapshot, supports PARTIAL -> PAID, and flags overpayment', async () => {
    const { app, getDb, periodId } = setup()

    // Unapproved attendance blocks confirm (409)
    const unapproved = await app.request(`/api/v1/payroll-confirm/${periodId}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    expect(unapproved.status).toBe(409)

    // Approve attendance (4h * 25,000 = 100,000 VND)
    getDb().Attendance[0].approval = {
      reviewedBy: 'owner',
      reviewedAt: now.toISOString(),
      minutes: 240,
      intervals: [{ start: '2026-12-05T01:00:00.000Z', end: '2026-12-05T05:00:00.000Z' }],
    }

    const confirmed = await app.request(`/api/v1/payroll-confirm/${periodId}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    expect(confirmed.status).toBe(200)
    expect(getDb().PayrollPeriods[0].status).toBe('CONFIRMED')
    expect(getDb().PayrollPeriods[0].paymentStatus).toBe('UNPAID')
    expect(getDb().PayrollDetails[0].total).toBe(100_000)

    // Pay 40,000 with Idempotency-Key -> PARTIAL
    const pay1 = await app.request('/api/v1/payroll-payments', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'pay-1',
      },
      body: JSON.stringify({ periodId, employeeId: 'employee-1', amount: 40_000, reference: 'CK-1' }),
    })
    expect(pay1.status).toBe(200)
    expect(getDb().PayrollPeriods[0].paymentStatus).toBe('PARTIAL')

    // Retry same key -> 1 payment only
    const pay1Retry = await app.request('/api/v1/payroll-payments', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'pay-1',
      },
      body: JSON.stringify({ periodId, employeeId: 'employee-1', amount: 40_000, reference: 'CK-1' }),
    })
    expect(pay1Retry.status).toBe(200)
    expect(getDb().PayrollTransactions.filter((t) => t.txType === 'PAYMENT')).toHaveLength(1)

    // Overpay (> 60,000 remaining) blocked (409)
    const overpay = await app.request('/api/v1/payroll-payments', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ periodId, employeeId: 'employee-1', amount: 70_000 }),
    })
    expect(overpay.status).toBe(409)

    // Pay remaining 60,000 -> PAID
    const pay2 = await app.request('/api/v1/payroll-payments', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ periodId, employeeId: 'employee-1', amount: 60_000, reference: 'CK-2' }),
    })
    expect(pay2.status).toBe(200)
    expect(getDb().PayrollPeriods[0].paymentStatus).toBe('PAID')

    // Negative supplement (-20,000) does NOT mutate snapshot, flags overpaymentException
    const supp = await app.request('/api/v1/payroll-supplements', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        periodId,
        employeeId: 'employee-1',
        amount: -20_000,
        reason: 'Điều chỉnh sau chốt',
      }),
    })
    expect(supp.status).toBe(200)
    const suppBody = (await supp.json()) as { data: { overpaymentException: boolean } }
    expect(suppBody.data.overpaymentException).toBe(true)
    expect(getDb().PayrollDetails[0].total).toBe(100_000) // snapshot immutable
  })
})
