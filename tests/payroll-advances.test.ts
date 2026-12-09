import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { deductAdvancesForPeriod } from '../apps/api/src/payroll-v25'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

const now = new Date('2026-12-09T03:00:00Z')

function setup() {
  let db = seed(now)
  const repo = coordinated(
    async () => db,
    async (next) => {
      db = next
    },
  )
  const app = createApi({ repository: repo, mode: 'demo', clock: () => now })
  return { app, getDb: () => db }
}

describe('T80 Payroll Advances & Deduction (PAY-02, T12)', () => {
  it('enforces advance lifecycle, role isolation, idempotency, and partial/non-negative deductions', async () => {
    const { app, getDb } = setup()

    // Staff 1 requests 1,000,000 advance
    const req1 = await app.request('/api/v1/payroll-advances', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-employee-1',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'adv-1',
      },
      body: JSON.stringify({ amount: 1_000_000, reason: 'Ứng giữa tháng' }),
    })
    expect(req1.status).toBe(200)
    // Retry with same key creates 1 advance only
    const req1Retry = await app.request('/api/v1/payroll-advances', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-employee-1',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'adv-1',
      },
      body: JSON.stringify({ amount: 1_000_000, reason: 'Ứng giữa tháng' }),
    })
    expect(req1Retry.status).toBe(200)
    expect(getDb().PayrollTransactions.filter((t) => t.txType === 'ADVANCE')).toHaveLength(1)

    const adv = ((await req1.json()) as { data: { id: string; version: number } }).data

    // Pending advance deducts 0
    const deductPending = deductAdvancesForPeriod(getDb(), 'employee-1', 'p1', 500_000, now.toISOString())
    expect(deductPending.totalDeducted).toBe(0)

    // Staff cannot approve own advance
    const staffApprove = await app.request(`/api/v1/payroll-advances/${adv.id}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer demo-employee-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: adv.version, action: 'APPROVE' }),
    })
    expect(staffApprove.status).toBe(403)

    // Manager approves 800,000
    const approveRes = await app.request(`/api/v1/payroll-advances/${adv.id}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: adv.version, action: 'APPROVE', approvedAmount: 800_000 }),
    })
    expect(approveRes.status).toBe(200)
    const approved = ((await approveRes.json()) as { data: { version: number } }).data

    // Approved but not disbursed deducts 0
    expect(
      deductAdvancesForPeriod(getDb(), 'employee-1', 'p1', 500_000, now.toISOString()).totalDeducted,
    ).toBe(0)

    // Manager disburses 800,000 (concurrent second disburse returns 409)
    const [d1, d2] = await Promise.all([
      app.request(`/api/v1/payroll-advances/${adv.id}`, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: approved.version, action: 'DISBURSE', disbursedAmount: 800_000 }),
      }),
      app.request(`/api/v1/payroll-advances/${adv.id}`, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: approved.version, action: 'DISBURSE', disbursedAmount: 800_000 }),
      }),
    ])
    expect(d1.status).toBe(200)
    expect(d2.status).toBe(409)

    // Partial deduction when salary is only 500,000 -> never negative, 300,000 remains open
    const part1 = deductAdvancesForPeriod(getDb(), 'employee-1', 'p1', 500_000, now.toISOString())
    expect(part1.totalDeducted).toBe(500_000)
    expect(part1.remainingUnsettled).toBe(300_000)
    expect(getDb().PayrollTransactions[0].status).toBe('DISBURSED')

    // Second deduction settles remaining 300,000 -> transitions to DEDUCTED
    const part2 = deductAdvancesForPeriod(getDb(), 'employee-1', 'p2', 1_000_000, now.toISOString())
    expect(part2.totalDeducted).toBe(300_000)
    expect(part2.remainingUnsettled).toBe(0)
    expect(getDb().PayrollTransactions[0].status).toBe('DEDUCTED')

    // Third deduction cannot double-deduct
    const part3 = deductAdvancesForPeriod(getDb(), 'employee-1', 'p3', 1_000_000, now.toISOString())
    expect(part3.totalDeducted).toBe(0)

    // Staff cannot view another employee's advances
    const forbiddenView = await app.request('/api/v1/payroll-advances?employeeId=owner', {
      headers: { Authorization: 'Bearer demo-employee-1' },
    })
    expect(forbiddenView.status).toBe(403)
  })

  it('prevents disbursing rejected or cancelled advances', async () => {
    const { app } = setup()
    const created = await app.request('/api/v1/payroll-advances', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-employee-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 300_000, reason: 'Ứng thử' }),
    })
    const adv = ((await created.json()) as { data: { id: string; version: number } }).data
    const cancelled = await app.request(`/api/v1/payroll-advances/${adv.id}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer demo-employee-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: adv.version, action: 'CANCEL' }),
    })
    expect(cancelled.status).toBe(200)
    const afterCancel = ((await cancelled.json()) as { data: { version: number } }).data
    const tryDisburse = await app.request(`/api/v1/payroll-advances/${adv.id}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: afterCancel.version, action: 'DISBURSE' }),
    })
    expect(tryDisburse.status).toBe(409)
  })
})
