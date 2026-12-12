import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { metadata } from '../apps/api/src/domain'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

const now = new Date('2026-12-09T03:00:00Z')

function setup() {
  let db = seed(now)
  const period = {
    ...metadata('p-t82', now.toISOString()),
    name: 'Tháng 12/2026',
    from: '2026-12-01',
    to: '2026-12-31',
    status: 'ESTIMATED' as const,
  }
  db.PayrollPeriods = [period]
  db.PayrollDetails = []
  db.SalaryRates = [
    {
      ...metadata('rate-t82', now.toISOString()),
      employeeId: 'employee-1',
      effective: '2026-12-01',
      effectiveAt: '2026-12-01T00:00:00+07:00',
      hourly: 25_000,
    },
  ]
  db.Attendance = [
    {
      ...metadata('att-t82', now.toISOString()),
      shiftId: db.Shifts[0].id,
      employeeId: 'employee-1',
      inAt: '2026-12-05T01:00:00.000Z',
      outAt: '2026-12-05T05:00:00.000Z',
      breakMinutes: 0,
      minutes: 240,
      late: 0,
      early: 0,
      approval: {
        reviewedBy: 'owner',
        reviewedAt: now.toISOString(),
        minutes: 240,
        intervals: [{ start: '2026-12-05T01:00:00.000Z', end: '2026-12-05T05:00:00.000Z' }],
      },
    },
  ]
  db.Shifts[0].date = '2026-12-05'
  const repo = coordinated(
    async () => db,
    async (next) => {
      db = next
    },
  )
  const app = createApi({ repository: repo, mode: 'demo', clock: () => now })
  return { app, getDb: () => db, periodId: period.id }
}

describe('T82 Personal Payslip & P0-C Acceptance (PAY-04, SEC-01, T14)', () => {
  it('blocks STAFF from reading another employee payslip (403), computes snapshot+supplements-payments, and deduplicates dispute', async () => {
    const { app, getDb, periodId } = setup()
    await app.request(`/api/v1/payroll-confirm/${periodId}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    await app.request('/api/v1/payroll-supplements', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ periodId, employeeId: 'employee-1', amount: 50_000, reason: 'Thưởng thêm' }),
    })
    await app.request('/api/v1/payroll-payments', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ periodId, employeeId: 'employee-1', amount: 80_000, reference: 'CK-1' }),
    })

    // STAFF reads own payslip -> 200, 100k + 50k - 80k = 70k remaining
    const own = await app.request(`/api/v1/payslips/${periodId}?employeeId=employee-1`, {
      headers: { Authorization: 'Bearer demo-employee-1' },
    })
    expect(own.status).toBe(200)
    const body = (await own.json()) as {
      data: { snapshotTotal: number; supplementsSum: number; paidAmount: number; remainingPayable: number }
    }
    expect(body.data.snapshotTotal).toBe(100_000)
    expect(body.data.supplementsSum).toBe(50_000)
    expect(body.data.paidAmount).toBe(80_000)
    expect(body.data.remainingPayable).toBe(70_000)

    // STAFF requesting owner payslip -> 403
    const forbidden = await app.request(`/api/v1/payslips/${periodId}?employeeId=owner`, {
      headers: { Authorization: 'Bearer demo-employee-1' },
    })
    expect(forbidden.status).toBe(403)

    // Idempotent dispute submission
    const d1 = await app.request('/api/v1/payslip-disputes', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-employee-1',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'disp-1',
      },
      body: JSON.stringify({ periodId, reason: 'Kiểm tra lại giờ ca sáng' }),
    })
    const d2 = await app.request('/api/v1/payslip-disputes', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-employee-1',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'disp-1',
      },
      body: JSON.stringify({ periodId, reason: 'Kiểm tra lại giờ ca sáng' }),
    })
    expect(d1.status).toBe(200)
    expect(d2.status).toBe(200)
    expect(getDb().PayrollTransactions.filter((t) => t.txType === 'DISPUTE')).toHaveLength(1)
  })
})

describe('T90 bảng lương theo nhân viên', () => {
  it('lưu các khoản riêng theo kỳ và giữ lại khi chốt', async () => {
    const { app, getDb, periodId } = setup()
    const headers = { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' }
    const response = await app.request(`/api/v1/payroll-periods/${periodId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        version: 1,
        employeeId: 'employee-1',
        attendanceBonus: 20000,
        performanceBonus: 30000,
        allowance: 10000,
        deduction: 5000,
      }),
    })
    expect(response.status).toBe(200)
    const forbidden = await app.request(`/api/v1/payroll-periods/${periodId}`, {
      method: 'PATCH',
      headers: { ...headers, Authorization: 'Bearer demo-employee-1' },
      body: JSON.stringify({ version: 2, employeeId: 'employee-1', attendanceBonus: 99999 }),
    })
    expect(forbidden.status).toBe(403)
    const confirm = await app.request(`/api/v1/payroll-confirm/${periodId}`, {
      method: 'POST',
      headers,
      body: '{}',
    })
    expect(confirm.status).toBe(200)
    const slip = await app.request(`/api/v1/payslips/${periodId}?employeeId=employee-1`, { headers })
    const body = (await slip.json()) as { data: Record<string, number> }
    expect(body.data).toMatchObject({
      basePay: 100000,
      attendanceBonus: 20000,
      performanceBonus: 30000,
      allowance: 10000,
      deduction: 5000,
      snapshotTotal: 155000,
    })
    expect(getDb().PayrollDetails[0].total).toBe(155000)
    const locked = await app.request(`/api/v1/payroll-periods/${periodId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ version: 2, employeeId: 'employee-1', deduction: 1 }),
    })
    expect(locked.status).toBeGreaterThanOrEqual(400)
  })
})
