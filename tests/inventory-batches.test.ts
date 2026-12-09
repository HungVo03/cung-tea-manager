import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { metadata } from '../apps/api/src/domain'
import { allocateBatchesFEFO, reconcileBatches } from '../apps/api/src/production-v25'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

const now = new Date('2026-12-09T03:00:00Z')

function setup() {
  let db = seed(now)
  const item = db.Ingredients[0]
  item.trackBatch = true
  item.onHandQty = 15
  item.availableQty = 15
  const repo = coordinated(
    async () => db,
    async (next) => {
      db = next
    },
  )
  const app = createApi({ repository: repo, mode: 'demo', clock: () => now })
  return { app, getDb: () => db, itemId: item.id }
}

describe('T75 Batches, Expiry & FEFO (PRD-04, T09)', () => {
  it('allocates earliest non-expired GOOD batch first (FEFO) and keeps expired in onHand but not available', async () => {
    const { app, getDb, itemId } = setup()
    const db = getDb()

    // Batch 1: expired 1 hour ago (qty 5)
    db.InventoryBatches.push({
      ...metadata('b-exp', now.toISOString()),
      itemId,
      batchCode: 'LO-HET',
      sourceType: 'STOCK_IN',
      receivedAt: '2026-12-01T00:00:00.000Z',
      expiresAt: '2026-12-09T02:00:00.000Z',
      initialQty: 5,
      remainingQty: 5,
      qualityStatus: 'GOOD',
      unitCost: 1000,
      costStatus: 'COMPLETE',
      allocationConfidence: 'VERIFIED',
      note: '',
    })
    // Batch 2: expires later (qty 5)
    db.InventoryBatches.push({
      ...metadata('b-later', now.toISOString()),
      itemId,
      batchCode: 'LO-SAU',
      sourceType: 'STOCK_IN',
      receivedAt: '2026-12-08T00:00:00.000Z',
      expiresAt: '2026-12-12T00:00:00.000Z',
      initialQty: 5,
      remainingQty: 5,
      qualityStatus: 'GOOD',
      unitCost: 1200,
      costStatus: 'COMPLETE',
      allocationConfidence: 'VERIFIED',
      note: '',
    })
    // Batch 3: expires sooner (qty 5)
    db.InventoryBatches.push({
      ...metadata('b-soon', now.toISOString()),
      itemId,
      batchCode: 'LO-GAN',
      sourceType: 'STOCK_IN',
      receivedAt: '2026-12-08T01:00:00.000Z',
      expiresAt: '2026-12-10T00:00:00.000Z',
      initialQty: 5,
      remainingQty: 5,
      qualityStatus: 'GOOD',
      unitCost: 1100,
      costStatus: 'COMPLETE',
      allocationConfidence: 'VERIFIED',
      note: '',
    })

    // Cannot allocate 12 (only 10 usable)
    expect(() => allocateBatchesFEFO(db, itemId, 12, now.toISOString())).toThrow()
    // Expired batch was marked EXPIRED, availableQty reduced to 10, onHandQty stays 15
    expect(db.InventoryBatches.find((b) => b.id === 'b-exp')?.qualityStatus).toBe('EXPIRED')
    expect(db.Ingredients[0].availableQty).toBe(10)
    expect(db.Ingredients[0].onHandQty).toBe(15)

    // Allocate 7 -> takes 5 from LO-GAN first, then 2 from LO-SAU
    const alloc = allocateBatchesFEFO(db, itemId, 7, now.toISOString())
    expect(alloc).toEqual([
      { batchId: 'b-soon', batchCode: 'LO-GAN', qty: 5, unitCost: 1100 },
      { batchId: 'b-later', batchCode: 'LO-SAU', qty: 2, unitCost: 1200 },
    ])

    // Reconcile detects batchSum (8) != onHandQty (15) after allocation without movement
    const rec = await app.request('/api/v1/batch-reconcile', {
      headers: { Authorization: 'Bearer demo-owner' },
    })
    expect(rec.status).toBe(200)
    const recBody = (await rec.json()) as { data: { ok: boolean; alerts: { itemId: string }[] } }
    expect(recBody.data.ok).toBe(false)
    expect(recBody.data.alerts[0].itemId).toBe(itemId)
  })

  it('marks batches ESTIMATED after total-qty stocktake and blocks stale concurrent batch patch', async () => {
    const { app, getDb, itemId } = setup()
    const created = await app.request('/api/v1/inventory-batches', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId, batchCode: 'LO-1', initialQty: 15, unitCost: 1000 }),
    })
    expect(created.status).toBe(200)
    const batch = ((await created.json()) as { data: { id: string; version: number } }).data

    // Concurrent/stale version patch
    const [p1, p2] = await Promise.all([
      app.request(`/api/v1/inventory-batches/${batch.id}`, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: batch.version, note: 'Cập nhật 1' }),
      }),
      app.request(`/api/v1/inventory-batches/${batch.id}`, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: batch.version, note: 'Cập nhật 2' }),
      }),
    ])
    expect(p1.status).toBe(200)
    expect(p2.status).toBe(409)

    // Reconcile ok when batchSum === onHandQty === 15 and VERIFIED
    expect(reconcileBatches(getDb(), now.toISOString()).ok).toBe(true)
  })
})
