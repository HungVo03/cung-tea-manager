import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { metadata } from '../apps/api/src/domain'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

const now = new Date('2026-12-09T03:00:00Z')

function setup() {
  let db = seed(now)
  const raw = db.Ingredients[0]
  raw.itemType = 'RAW_MATERIAL'
  raw.unit = 'g'
  raw.onHandQty = 5000
  raw.availableQty = 5000
  raw.averageUnitCost = 80 // 80 VND / g
  raw.costStatus = 'COMPLETE'

  const prep = db.Ingredients[1]
  prep.itemType = 'PREPARED_PRODUCT'
  prep.unit = 'kg'
  prep.onHandQty = 0
  prep.availableQty = 0
  prep.trackBatch = true
  prep.defaultShelfLifeHours = 48

  db.Recipes.push({
    ...metadata('rec-1', now.toISOString()),
    outputItemId: prep.id,
    recipeVersion: 1,
    active: true,
    standardOutputQty: 0.8,
    outputUnit: 'kg',
    defaultOtherCost: 10000,
    shelfLifeHours: 48,
    instructions: '',
    storageGuide: '',
    ingredients: [{ ingredientId: raw.id, qty: 500, unit: 'g' }],
  })

  const repo = coordinated(
    async () => db,
    async (next) => {
      db = next
    },
  )
  const app = createApi({ repository: repo, mode: 'demo', clock: () => now })
  return { app, getDb: () => db, rawId: raw.id, prepId: prep.id }
}

describe('T76 Production & COGS (PRD-02, CST-01/02/03, T06/T07/T10)', () => {
  it('computes COGS (80,000 + 20,000 = 100,000 / 1.6 = 62,500), creates atomic in/out/batch, and deduplicates retry', async () => {
    const { app, getDb, rawId, prepId } = setup()

    // 2 batches -> 1000g raw (80,000 VND) + 20,000 otherCost = 100,000 / 1.6 kg = 62,500 VND/kg
    const res = await app.request('/api/v1/production-orders', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'prod-1',
      },
      body: JSON.stringify({
        outputItemId: prepId,
        batchCount: 2,
        outputQty: 1.6,
        otherCost: 20_000,
        note: 'Nấu 2 mẻ kem',
      }),
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      data: {
        document: { totalMaterialCost: number; totalCost: number; unitCost: number; costStatus: string }
      }
    }
    expect(body.data.document.totalMaterialCost).toBe(80_000)
    expect(body.data.document.totalCost).toBe(100_000)
    expect(body.data.document.unitCost).toBe(62_500)
    expect(body.data.document.costStatus).toBe('COMPLETE')

    // Retry same key creates zero duplicate movements
    const retry = await app.request('/api/v1/production-orders', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'prod-1',
      },
      body: JSON.stringify({
        outputItemId: prepId,
        batchCount: 2,
        outputQty: 1.6,
        otherCost: 20_000,
        note: 'Nấu 2 mẻ kem',
      }),
    })
    expect(retry.status).toBe(200)

    expect(getDb().Ingredients.find((i) => i.id === rawId)?.onHandQty).toBe(4000)
    expect(getDb().Ingredients.find((i) => i.id === prepId)?.onHandQty).toBe(1.6)
    expect(getDb().Ingredients.find((i) => i.id === prepId)?.averageUnitCost).toBe(62_500)
    expect(getDb().InventoryBatches).toHaveLength(1)
    expect(getDb().InventoryMovements).toHaveLength(2)
  })

  it('blocks insufficient/unknown stock with zero partial writes and marks missing input cost INCOMPLETE', async () => {
    const { app, getDb, rawId, prepId } = setup()

    // Insufficient stock (need 10,000g, only 5,000g)
    const fail = await app.request('/api/v1/production-orders', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        outputItemId: prepId,
        batchCount: 20,
        outputQty: 16,
      }),
    })
    expect(fail.status).toBe(409)
    expect(getDb().Ingredients.find((i) => i.id === rawId)?.onHandQty).toBe(5000)
    expect(getDb().InventoryDocuments).toHaveLength(0)

    // Missing input cost -> INCOMPLETE (never 0)
    const raw = getDb().Ingredients.find((i) => i.id === rawId)
    if (raw) {
      raw.averageUnitCost = null
      raw.costStatus = 'INCOMPLETE'
    }
    const incomplete = await app.request('/api/v1/production-orders', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        outputItemId: prepId,
        batchCount: 1,
        outputQty: 0.8,
        otherCost: 10_000,
      }),
    })
    expect(incomplete.status).toBe(200)
    const incBody = (await incomplete.json()) as {
      data: { document: { totalCost: number | null; unitCost: number | null; costStatus: string } }
    }
    expect(incBody.data.document.costStatus).toBe('INCOMPLETE')
    expect(incBody.data.document.totalCost).toBeNull()
    expect(incBody.data.document.unitCost).toBeNull()
  })
})
