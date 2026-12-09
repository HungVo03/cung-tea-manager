import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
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

describe('T72 Purchase Receipts & Weighted Average Cost (INV-04/05, CST-01)', () => {
  it('keeps DRAFT harmless, converts units, computes moving weighted avg, and handles unknown/missing price', async () => {
    const { app, getDb } = setup()
    const itemA = getDb().Ingredients[0]
    const itemB = getDb().Ingredients[1]
    itemA.onHandQty = 0
    itemA.availableQty = 0
    itemA.averageUnitCost = null
    itemB.displayUnit = 'hộp'
    itemB.conversionFactor = 1000
    itemB.onHandQty = 1000
    itemB.availableQty = 1000
    itemB.averageUnitCost = 100 // 100 VND / base unit

    // DRAFT receipt changes nothing
    const draftRes = await app.request('/api/v1/inventory-receipts', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        supplier: 'NCC Trà',
        note: 'Nhập nháp',
        status: 'DRAFT',
        lines: [
          { itemId: itemA.id, qty: 5, unit: itemA.unit, totalPrice: 250_000 },
          { itemId: itemB.id, qty: 1, unit: 'hộp', totalPrice: 200_000 },
        ],
      }),
    })
    expect(draftRes.status).toBe(200)
    expect(getDb().Ingredients[0].onHandQty).toBe(0)
    expect(getDb().Ingredients[1].onHandQty).toBe(1000)
    expect(getDb().InventoryMovements).toHaveLength(0)

    const docId = ((await draftRes.json()) as { data: { document: { id: string } } }).data.document.id

    // Confirm with Idempotency-Key -> atomic commit
    const confirmRes = await app.request(`/api/v1/inventory-receipt-confirm/${docId}`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'rcpt-confirm-1',
      },
      body: JSON.stringify({}),
    })
    expect(confirmRes.status).toBe(200)

    // Retry same key creates zero extra movements
    const confirmRetry = await app.request(`/api/v1/inventory-receipt-confirm/${docId}`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'rcpt-confirm-1',
      },
      body: JSON.stringify({}),
    })
    expect(confirmRetry.status).toBe(200)

    const afterA = getDb().Ingredients[0]
    const afterB = getDb().Ingredients[1]
    expect(afterA.onHandQty).toBe(5)
    expect(afterA.averageUnitCost).toBe(50_000) // prior 0 takes new unit cost 250,000 / 5
    expect(afterA.costStatus).toBe('COMPLETE')

    expect(afterB.onHandQty).toBe(2000) // 1000 + 1 * 1000
    expect(afterB.averageUnitCost).toBe(150) // (1000*100 + 1000*200) / 2000
    expect(afterB.costStatus).toBe('COMPLETE')
    expect(getDb().InventoryMovements).toHaveLength(2)

    // Missing price marks INCOMPLETE/UNKNOWN, never assumes 0
    const noPrice = await app.request('/api/v1/inventory-receipts', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        note: 'Nhập thiếu giá',
        status: 'CONFIRMED',
        lines: [{ itemId: itemA.id, qty: 2, unit: itemA.unit }],
      }),
    })
    expect(noPrice.status).toBe(200)
    expect(getDb().Ingredients[0].onHandQty).toBe(7)
    expect(getDb().Ingredients[0].averageUnitCost).toBeNull()
    expect(getDb().Ingredients[0].costStatus).toBe('INCOMPLETE')
  })

  it('rejects unknown stock without confirmOpeningZero and rolls back entire receipt if one line fails', async () => {
    const { app, getDb } = setup()
    const itemA = getDb().Ingredients[0]
    const itemB = getDb().Ingredients[1]
    itemA.onHandQty = 10
    itemA.availableQty = 10
    itemB.onHandQty = null
    itemB.availableQty = null

    const bad = await app.request('/api/v1/inventory-receipts', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        note: 'Thử lỗi dòng 2',
        status: 'CONFIRMED',
        lines: [
          { itemId: itemA.id, qty: 5, unit: itemA.unit, unitPrice: 1000 },
          { itemId: itemB.id, qty: 5, unit: itemB.unit, unitPrice: 1000 },
        ],
      }),
    })
    expect(bad.status).toBe(409)
    expect(getDb().Ingredients[0].onHandQty).toBe(10)
    expect(getDb().InventoryMovements).toHaveLength(0)
    expect(getDb().InventoryDocuments).toHaveLength(0)
  })
})
