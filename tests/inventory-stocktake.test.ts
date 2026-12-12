import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

const now = new Date('2026-12-09T03:00:00Z')

function setup() {
  let db = seed(now)
  const shift = db.Shifts[0]
  db.StockReports = db.StockReports.filter((r) => r.shiftId !== shift.id)
  if (
    !db.ShiftRegistrations.some(
      (r) => r.shiftId === shift.id && r.employeeId === 'employee-1' && r.status === 'CONFIRMED',
    )
  ) {
    db.ShiftRegistrations.push({
      id: 'reg-t71',
      version: 1,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      shiftId: shift.id,
      employeeId: 'employee-1',
      status: 'CONFIRMED',
    })
  }
  // Keep 3 assigned items for concise test
  db.Ingredients.forEach((ing, idx) => {
    ing.staffCountEnabled = idx < 3
    ing.onHandQty = idx === 0 ? 100 : idx === 1 ? 100 : null
    ing.availableQty = idx === 0 ? 100 : idx === 1 ? 100 : null
  })
  const repo = coordinated(
    async () => db,
    async (next) => {
      db = next
    },
  )
  const app = createApi({ repository: repo, mode: 'demo', clock: () => now })
  return { app, getDb: () => db, shiftId: shift.id }
}

describe('T71 Shift Start Stocktake & Reconciliation (INV-02/03)', () => {
  it('giữ báo cáo kho sau xóa nhân viên và không gửi thông báo đến tài khoản đã xóa', async () => {
    const { app, getDb, shiftId } = setup()
    const items = getDb().Ingredients.slice(0, 3)
    const submit = await app.request('/api/v1/stock-reports', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-employee-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shiftId,
        reportStatus: 'SUBMITTED',
        items: items.map((item) => ({ ingredientId: item.id, quantity: 20, good: true, note: '' })),
      }),
    })
    expect(submit.status).toBe(200)
    const employee = getDb().Employees.find((row) => row.id === 'employee-1')
    if (!employee) throw new Error('Thiếu nhân viên')
    const deleted = await app.request(`/api/v1/account-delete/${employee.id}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: employee.version }),
    })
    expect(deleted.status).toBe(200)
    const report = getDb().StockReports.find((row) => row.shiftId === shiftId)
    if (!report) throw new Error('Thiếu báo cáo đã giữ lại')
    expect(report.employeeId).toBe('system')
    const review = await app.request(`/api/v1/stock-report-reviews/${report.id}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'RECOUNT', version: report.version, note: 'Đếm lại' }),
    })
    expect(review.status).toBe(200)
    expect(getDb().Notifications.some((row) => row.employeeId === 'system')).toBe(false)
  })
  it('chỉ cập nhật tồn sau khi duyệt toàn bộ, lưu riêng số đếm và số xác nhận', async () => {
    const { app, getDb, shiftId } = setup()
    const items = getDb().Ingredients.slice(0, 3)

    // Draft does not create movements
    const draft = await app.request('/api/v1/stock-reports', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-employee-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shiftId,
        reportStatus: 'DRAFT',
        items: [{ ingredientId: items[0].id, quantity: 100, good: true, note: '' }],
      }),
    })
    expect(draft.status).toBe(200)
    expect(getDb().InventoryMovements).toHaveLength(0)

    // Missing required assigned item on submit -> blocked
    const incomplete = await app.request('/api/v1/stock-reports', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-employee-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shiftId,
        reportStatus: 'SUBMITTED',
        items: [{ ingredientId: items[0].id, quantity: 100, good: true, note: '' }],
      }),
    })
    expect(incomplete.status).toBe(409)

    // Submit all 3: item[0] equal (100), item[1] normal drop (90 -> -10%), item[2] unknown (0)
    const submit = await app.request('/api/v1/stock-reports', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-employee-1',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'sr-t71-1',
      },
      body: JSON.stringify({
        shiftId,
        reportStatus: 'SUBMITTED',
        countedAt: '2026-12-09T02:50:00.000Z',
        items: [
          { ingredientId: items[0].id, quantity: 100, good: true, note: '' },
          { ingredientId: items[1].id, quantity: 90, good: true, note: '' },
          { ingredientId: items[2].id, quantity: 0, good: true, note: 'Hết' },
        ],
      }),
    })
    expect(submit.status).toBe(200)
    const report = getDb().StockReports.find((entry) => entry.shiftId === shiftId)
    if (!report) throw new Error('Thiếu báo cáo kiểm kê đã gửi.')
    const details = getDb().StockReportDetails.filter((line) => line.reportId === report.id)
    expect(details.map((line) => line.reconcileStatus)).toEqual(Array(3).fill('PENDING_REVIEW'))
    expect(getDb().InventoryMovements).toHaveLength(0)
    expect(getDb().Ingredients[1].onHandQty).toBe(100)

    const managerWorkspace = await app.request('/api/v1/workspace', {
      headers: { Authorization: 'Bearer demo-owner' },
    })
    const workspacePayload = (await managerWorkspace.json()) as {
      data: { reports: { id: string }[]; stock: { reportId: string }[] }
    }
    expect(workspacePayload.data.reports.some((entry) => entry.id === report.id)).toBe(true)
    expect(workspacePayload.data.stock.filter((entry) => entry.reportId === report.id)).toHaveLength(3)

    const headers = { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' }
    const lines = details.map((line, index) => ({
      id: line.id,
      quantity: index === 1 ? 95 : line.quantity,
      itemVersion: items[index].version,
    }))
    const request = (reviewId: string, payload: unknown) =>
      app.request(`/api/v1/stock-report-reviews/${reviewId}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      })
    expect((await request(details[1].id, { action: 'APPROVE' })).status).toBe(409)
    expect(
      (await request(report.id, { action: 'APPROVE', version: report.version, lines: lines.slice(0, 2) }))
        .status,
    ).toBe(400)
    expect(getDb().InventoryMovements).toHaveLength(0)

    const approval = { action: 'APPROVE', version: report.version, lines, note: 'Sửa số đếm sau đối soát' }
    expect((await request(report.id, approval)).status).toBe(200)
    expect(getDb().Ingredients[1].onHandQty).toBe(95)
    expect(getDb().Ingredients[2].onHandQty).toBe(0)
    expect(getDb().InventoryMovements).toHaveLength(2)
    const edited = getDb().StockReportDetails.find((line) => line.id === details[1].id)
    expect(edited).toMatchObject({ quantity: 90, confirmedQuantity: 95, reconcileStatus: 'APPROVED' })
    expect((await request(report.id, approval)).status).toBe(409)
  })

  it('blocks blind late approval when interim stock movement occurred after countedAt', async () => {
    const { app, getDb, shiftId } = setup()
    const items = getDb().Ingredients.slice(0, 3)

    // Submit with abnormal drop on item[0] (100 -> 20, -80% > 30%)
    const submit = await app.request('/api/v1/stock-reports', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-employee-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shiftId,
        reportStatus: 'SUBMITTED',
        countedAt: '2026-12-09T02:30:00.000Z',
        items: [
          { ingredientId: items[0].id, quantity: 20, good: true, note: '' },
          { ingredientId: items[1].id, quantity: 100, good: true, note: '' },
          { ingredientId: items[2].id, quantity: 5, good: true, note: '' },
        ],
      }),
    })
    expect(submit.status).toBe(200)
    const report = getDb().StockReports.find((entry) => entry.shiftId === shiftId)
    if (!report) throw new Error('Thiếu báo cáo kiểm kê đã gửi.')

    // Interim adjustment occurs at 03:00 (after countedAt 02:30)
    const adj = await app.request('/api/v1/inventory-adjustments', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: items[0].id, qtyDelta: 50, reason: 'Nhập bổ sung giữa giờ' }),
    })
    expect(adj.status).toBe(200)
    expect(getDb().Ingredients[0].onHandQty).toBe(150)

    // Blind approve is rejected 409
    const blindApprove = await app.request(`/api/v1/stock-report-reviews/${report.id}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'APPROVE',
        version: report.version,
        lines: getDb()
          .StockReportDetails.filter((line) => line.reportId === report.id)
          .map((line) => ({
            id: line.id,
            quantity: line.quantity,
            itemVersion: getDb().Ingredients.find((item) => item.id === line.ingredientId)?.version,
          })),
      }),
    })
    expect(blindApprove.status).toBe(409)
    expect(getDb().Ingredients[0].onHandQty).toBe(150)

    // Owner requests RECOUNT -> stock stays 150
    const recount = await app.request(`/api/v1/stock-report-reviews/${report.id}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'RECOUNT', version: report.version, note: 'Đếm lại sau nhập bổ sung' }),
    })
    expect(recount.status).toBe(200)
    expect(getDb().Ingredients[0].onHandQty).toBe(150)
  })
})
