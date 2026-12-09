import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { metadata } from '../apps/api/src/domain'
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

describe('T70 Inventory Ledger, Adjustments, Reversals & Reconcile (INV-03/05)', () => {
  it('requires explicit OPENING_BALANCE confirmation before adjustments and blocks negative stock', async () => {
    const { app, getDb } = setup()
    const item = getDb().Ingredients[0]
    item.onHandQty = null
    item.availableQty = null

    const adjBeforeOpening = await app.request('/api/v1/inventory-adjustments', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: item.id, movementType: 'ADJUSTMENT', qtyDelta: 5, reason: 'Thử' }),
    })
    expect(adjBeforeOpening.status).toBe(409)

    const opening = await app.request('/api/v1/inventory-adjustments', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'open-1',
      },
      body: JSON.stringify({
        itemId: item.id,
        movementType: 'OPENING_BALANCE',
        qtyDelta: 10,
        unitCost: 25000,
        reason: 'Chốt tồn đầu kỳ',
      }),
    })
    expect(opening.status).toBe(200)
    expect(getDb().Ingredients[0].onHandQty).toBe(10)
    expect(getDb().Ingredients[0].averageUnitCost).toBe(25000)

    // Retry with same Idempotency-Key creates no duplicate movement
    const retry = await app.request('/api/v1/inventory-adjustments', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'open-1',
      },
      body: JSON.stringify({
        itemId: item.id,
        movementType: 'OPENING_BALANCE',
        qtyDelta: 10,
        unitCost: 25000,
        reason: 'Chốt tồn đầu kỳ',
      }),
    })
    expect(retry.status).toBe(200)
    expect(getDb().InventoryMovements.filter((m) => m.itemId === item.id)).toHaveLength(1)

    // Negative stock blocked
    const neg = await app.request('/api/v1/inventory-adjustments', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: item.id, qtyDelta: -15, reason: 'Trừ quá tồn' }),
    })
    expect(neg.status).toBe(409)
    expect(getDb().Ingredients[0].onHandQty).toBe(10)
  })

  it('rejects stale expectedVersion (409) and handles concurrent adjustments without lost updates', async () => {
    const { app, getDb } = setup()
    const item = getDb().Ingredients[0]
    item.onHandQty = 20
    item.availableQty = 20
    const startVersion = item.version

    const [r1, r2] = await Promise.all([
      app.request('/api/v1/inventory-adjustments', {
        method: 'POST',
        headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemId: item.id,
          qtyDelta: -3,
          expectedVersion: startVersion,
          reason: 'Xuất 1',
        }),
      }),
      app.request('/api/v1/inventory-adjustments', {
        method: 'POST',
        headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemId: item.id,
          qtyDelta: -4,
          expectedVersion: startVersion,
          reason: 'Xuất 2',
        }),
      }),
    ])
    expect(r1.status).toBe(200)
    expect(r2.status).toBe(409)
    expect(getDb().Ingredients[0].onHandQty).toBe(17)
  })

  it('blocks reversal when stock/batch was already consumed and detects cache drift via reconcile', async () => {
    const { app, getDb } = setup()
    const db = getDb()
    const item = db.Ingredients[0]
    item.onHandQty = null
    item.availableQty = null

    const openRes = await app.request('/api/v1/inventory-adjustments', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemId: item.id,
        movementType: 'OPENING_BALANCE',
        qtyDelta: 10,
        reason: 'Tồn đầu',
      }),
    })
    const openData = (await openRes.json()) as { data: { movement: { id: string } } }

    // Consume 6 units
    await app.request('/api/v1/inventory-adjustments', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: item.id, qtyDelta: -6, reason: 'Tiêu thụ' }),
    })

    // Reversal of opening (+10 -> -10) would cause negative stock -> 409 blocked
    const revBlocked = await app.request('/api/v1/inventory-reversals', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ movementId: openData.data.movement.id, reason: 'Thử đảo' }),
    })
    expect(revBlocked.status).toBe(409)

    // Reconcile clean before drift
    const recOk = await app.request('/api/v1/inventory-reconcile', {
      headers: { Authorization: 'Bearer demo-owner' },
    })
    expect(recOk.status).toBe(200)
    expect(((await recOk.json()) as { data: { ok: boolean } }).data.ok).toBe(true)

    // Inject artificial cache drift and verify reconcile catches it
    getDb().Ingredients[0].onHandQty = 999
    getDb().InventoryMovements.push({
      ...metadata('extra-mov', now.toISOString()),
      txId: 'tx-extra',
      itemId: getDb().Ingredients[1].id,
      movementType: 'OPENING_BALANCE',
      qtyBefore: null,
      qtyDelta: 5,
      qtyAfter: 5,
      unit: getDb().Ingredients[1].unit,
      unitCost: null,
      totalCost: null,
      costStatus: 'UNKNOWN',
      actorId: 'owner',
      reason: 'Kiểm tra',
    })
    const recDrift = await app.request('/api/v1/inventory-reconcile', {
      headers: { Authorization: 'Bearer demo-owner' },
    })
    const driftBody = (await recDrift.json()) as {
      data: { ok: boolean; mismatches: { itemId: string }[] }
    }
    expect(driftBody.data.ok).toBe(false)
    expect(driftBody.data.mismatches.some((m) => m.itemId === item.id)).toBe(true)
  })
})
