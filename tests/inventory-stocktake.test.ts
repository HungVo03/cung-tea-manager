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
  it('supports draft -> submit, equal=0 movement, normal drop=1 movement, abnormal/unknown=PENDING_REVIEW', async () => {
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
    const body = (await submit.json()) as {
      data: { details: { id: string; ingredientId: string; reconcileStatus: string }[] }
    }
    const d0 = body.data.details.find((d) => d.ingredientId === items[0].id)
    const d1 = body.data.details.find((d) => d.ingredientId === items[1].id)
    const d2 = body.data.details.find((d) => d.ingredientId === items[2].id)
    expect(d0?.reconcileStatus).toBe('CONFIRMED')
    expect(d1?.reconcileStatus).toBe('AUTO_APPLIED')
    expect(d2?.reconcileStatus).toBe('PENDING_REVIEW')

    // Only item[1] generated 1 STOCKTAKE_ADJUSTMENT movement; item[2] remains null until owner approves
    expect(getDb().InventoryMovements).toHaveLength(1)
    expect(getDb().Ingredients[1].onHandQty).toBe(90)
    expect(getDb().Ingredients[2].onHandQty).toBeNull()

    // Owner approves item[2] -> creates OPENING_BALANCE with 0 (distinct from null)
    const approve = await app.request(`/api/v1/stock-report-reviews/${d2?.id}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'APPROVE' }),
    })
    expect(approve.status).toBe(200)
    expect(getDb().Ingredients[2].onHandQty).toBe(0)

    // Cannot double-apply already approved line
    const doubleApprove = await app.request(`/api/v1/stock-report-reviews/${d2?.id}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'APPROVE' }),
    })
    expect(doubleApprove.status).toBe(409)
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
    const d0 = ((await submit.json()) as { data: { details: { id: string; ingredientId: string }[] } }).data
      .details[0]

    // Interim adjustment occurs at 03:00 (after countedAt 02:30)
    const adj = await app.request('/api/v1/inventory-adjustments', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: items[0].id, qtyDelta: 50, reason: 'Nhập bổ sung giữa giờ' }),
    })
    expect(adj.status).toBe(200)
    expect(getDb().Ingredients[0].onHandQty).toBe(150)

    // Blind approve is rejected 409
    const blindApprove = await app.request(`/api/v1/stock-report-reviews/${d0.id}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'APPROVE' }),
    })
    expect(blindApprove.status).toBe(409)
    expect(getDb().Ingredients[0].onHandQty).toBe(150)

    // Owner requests RECOUNT -> stock stays 150
    const recount = await app.request(`/api/v1/stock-report-reviews/${d0.id}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'RECOUNT', note: 'Đếm lại sau nhập bổ sung' }),
    })
    expect(recount.status).toBe(200)
    expect(getDb().Ingredients[0].onHandQty).toBe(150)
  })
})
