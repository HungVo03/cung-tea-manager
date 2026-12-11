import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

const now = new Date('2026-12-09T03:00:00Z')

function setup() {
  let db = seed(now)
  const raw = db.Ingredients[0]
  raw.itemType = 'RAW_MATERIAL'
  raw.onHandQty = 100
  raw.availableQty = 100

  const prep = db.Ingredients[1]
  prep.itemType = 'PREPARED_PRODUCT'
  prep.staffWasteAllowed = true
  prep.onHandQty = 20
  prep.availableQty = 20

  const prepBlocked = db.Ingredients[2]
  prepBlocked.itemType = 'PREPARED_PRODUCT'
  prepBlocked.staffWasteAllowed = false
  prepBlocked.onHandQty = 10
  prepBlocked.availableQty = 10

  const repo = coordinated(
    async () => db,
    async (next) => {
      db = next
    },
  )
  const app = createApi({ repository: repo, mode: 'demo', clock: () => now })
  return { app, getDb: () => db, rawId: raw.id, prepId: prep.id, prepBlockedId: prepBlocked.id }
}

describe('T77 Waste, Damaged/Disposed Accounting & Staff Permission (PRD-03, SEC-01, T08/T09)', () => {
  it('blocks STAFF when staffWasteEnabled=false, allows only permitted PREPARED_PRODUCT when true, and blocks RAW_MATERIAL', async () => {
    const { app, getDb, rawId, prepId, prepBlockedId } = setup()

    // Default staffWasteEnabled=false -> 403
    const offRes = await app.request('/api/v1/inventory-waste', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-employee-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: prepId, qty: 2, reasonCode: 'DEFECTIVE', note: 'Hỏng' }),
    })
    expect(offRes.status).toBe(403)

    // Enable setting
    getDb().Settings[0].staffWasteEnabled = true

    // RAW_MATERIAL still 403
    const rawRes = await app.request('/api/v1/inventory-waste', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-employee-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: rawId, qty: 2, reasonCode: 'DAMAGED', note: 'Hỏng' }),
    })
    expect(rawRes.status).toBe(403)

    // Disallowed prepared product still 403
    const blockedRes = await app.request('/api/v1/inventory-waste', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-employee-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: prepBlockedId, qty: 2, reasonCode: 'DEFECTIVE', note: 'Hỏng' }),
    })
    expect(blockedRes.status).toBe(403)

    // Permitted prepared product succeeds + idempotent retry
    const okRes = await app.request('/api/v1/inventory-waste', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-employee-1',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'waste-staff-1',
      },
      body: JSON.stringify({ itemId: prepId, qty: 3, reasonCode: 'DEFECTIVE', note: 'Vỡ cốc' }),
    })
    expect(okRes.status).toBe(200)
    const retry = await app.request('/api/v1/inventory-waste', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-employee-1',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'waste-staff-1',
      },
      body: JSON.stringify({ itemId: prepId, qty: 3, reasonCode: 'DEFECTIVE', note: 'Vỡ cốc' }),
    })
    expect(retry.status).toBe(200)
    expect(getDb().Ingredients.find((i) => i.id === prepId)?.onHandQty).toBe(20)
    expect(getDb().InventoryMovements).toHaveLength(0)
    const reports = getDb().InventoryDocuments.filter((doc) => doc.docType === 'WASTE')
    expect(reports).toHaveLength(1)
    expect(reports[0].status).toBe('PENDING_REVIEW')

    const approve = (token: string) =>
      app.request(`/api/v1/inventory-waste/${reports[0].id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'APPROVE', qty: 2, version: reports[0].version }),
      })
    expect((await approve('demo-employee-1')).status).toBe(403)
    expect((await approve('demo-owner')).status).toBe(200)
    expect(getDb().Ingredients.find((i) => i.id === prepId)?.onHandQty).toBe(18)
    expect(getDb().InventoryMovements).toHaveLength(1)
    expect((await approve('demo-owner')).status).toBe(409)
  })

  it('prevents double-deduction across MARK_UNUSABLE -> DISPOSE and rejects qty > stock', async () => {
    const { app, getDb, rawId } = setup()

    // Exceeds stock -> 409
    const over = await app.request('/api/v1/inventory-waste', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: rawId, qty: 150, reasonCode: 'DAMAGED', note: 'Quá tồn' }),
    })
    expect(over.status).toBe(409)

    // Mark 10 unusable -> availableQty = 90, onHandQty = 100
    const mark = await app.request('/api/v1/inventory-waste', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemId: rawId,
        qty: 10,
        mode: 'MARK_UNUSABLE',
        reasonCode: 'EXPIRED',
        note: 'Hết hạn chưa đổ',
      }),
    })
    expect(mark.status).toBe(200)
    expect(getDb().Ingredients.find((i) => i.id === rawId)?.availableQty).toBe(90)
    expect(getDb().Ingredients.find((i) => i.id === rawId)?.onHandQty).toBe(100)

    // Dispose those 10 unusable -> onHandQty = 90, availableQty stays 90 (not 80!)
    const dispose = await app.request('/api/v1/inventory-waste', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemId: rawId,
        qty: 10,
        mode: 'DISPOSE',
        fromUnusable: true,
        reasonCode: 'EXPIRED',
        note: 'Đổ bỏ hàng hết hạn',
      }),
    })
    expect(dispose.status).toBe(200)
    expect(getDb().Ingredients.find((i) => i.id === rawId)?.onHandQty).toBe(90)
    expect(getDb().Ingredients.find((i) => i.id === rawId)?.availableQty).toBe(90)
  })
})
