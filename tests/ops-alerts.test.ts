import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { metadata } from '../apps/api/src/domain'
import { syncOperationalAlerts } from '../apps/api/src/ops-v25'
import { coordinated } from '../apps/api/src/repository'
import { notify } from '../apps/api/src/services'
import { seed } from '../apps/api/src/seed'

const now = new Date('2026-12-09T03:00:00Z')

function setup() {
  let db = seed(now)
  const raw = db.Ingredients[0]
  raw.itemType = 'RAW_MATERIAL'
  raw.replenishMethod = 'PURCHASE'
  raw.minimum = 100
  raw.targetQty = 500
  raw.onHandQty = 80
  raw.availableQty = 80

  const prep = db.Ingredients[1]
  prep.itemType = 'PREPARED_PRODUCT'
  prep.replenishMethod = 'PRODUCE'
  prep.minimum = 10
  prep.targetQty = 30
  prep.onHandQty = 5
  prep.availableQty = 5

  const unknown = db.Ingredients[2]
  unknown.onHandQty = null
  unknown.availableQty = null

  db.Recipes.push({
    ...metadata('rec-ops-1', now.toISOString()),
    outputItemId: prep.id,
    recipeVersion: 1,
    active: true,
    standardOutputQty: 10,
    outputUnit: prep.unit,
    defaultOtherCost: 0,
    shelfLifeHours: 24,
    instructions: '',
    storageGuide: '',
    ingredients: [{ ingredientId: raw.id, qty: 50, unit: raw.unit }],
  })

  const repo = coordinated(
    async () => db,
    async (next) => {
      db = next
    },
  )
  const app = createApi({ repository: repo, mode: 'demo', clock: () => now })
  return { app, getDb: () => db, rawId: raw.id, prepId: prep.id, unknownId: unknown.id }
}

describe('T83 Operational Suggestions, Multi-Recipe Aggregator & Dedup Alerts (OPS-01/02, T15)', () => {
  it('computes max(0, target - available), marks unknown for check, and aggregates recipes without mutating stock', async () => {
    const { app, getDb, rawId, prepId, unknownId } = setup()

    const ov = await app.request('/api/v1/ops-overview', {
      headers: { Authorization: 'Bearer demo-owner' },
    })
    expect(ov.status).toBe(200)
    const body = (await ov.json()) as {
      data: {
        needPurchase: { itemId: string; suggestedQty: number }[]
        needProduce: { itemId: string; suggestedQty: number }[]
        needStockCheck: { itemId: string }[]
      }
    }
    expect(body.data.needPurchase.find((x) => x.itemId === rawId)?.suggestedQty).toBe(420) // 500 - 80
    expect(body.data.needProduce.find((x) => x.itemId === prepId)?.suggestedQty).toBe(25) // 30 - 5
    expect(body.data.needStockCheck.some((x) => x.itemId === unknownId)).toBe(true)

    // Aggregate 3 batches of prep -> needs 150 raw, available 80 -> shortage 70, zero mutations
    const agg = await app.request('/api/v1/ops-aggregate', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ selections: [{ outputItemId: prepId, batchCount: 3 }] }),
    })
    expect(agg.status).toBe(200)
    const aggBody = (await agg.json()) as {
      data: {
        materials: { itemId: string; requiredQty: number; shortageQty: number }[]
        hasShortage: boolean
      }
    }
    expect(aggBody.data.hasShortage).toBe(true)
    expect(aggBody.data.materials[0].requiredQty).toBe(150)
    expect(aggBody.data.materials[0].shortageQty).toBe(70)
    expect(getDb().InventoryMovements).toHaveLength(0)

    // STAFF cannot access ops-overview
    const staffOv = await app.request('/api/v1/ops-overview', {
      headers: { Authorization: 'Bearer demo-employee-1' },
    })
    expect(staffOv.status).toBe(403)
  })

  it('deduplicates repeated alert syncs and closes alerts automatically once condition is resolved', () => {
    const { getDb, rawId, prepId } = setup()
    const db = getDb()

    const run1 = syncOperationalAlerts(db, now.toISOString(), notify)
    expect(run1.created).toBeGreaterThan(0)
    const openCount1 = db.Notifications.filter(
      (n) => n.title === 'Đề xuất bổ sung kho V2.5' && !n.read,
    ).length

    // Second run creates 0 duplicate open alerts
    const run2 = syncOperationalAlerts(db, now.toISOString(), notify)
    expect(run2.created).toBe(0)
    const openCount2 = db.Notifications.filter(
      (n) => n.title === 'Đề xuất bổ sung kho V2.5' && !n.read,
    ).length
    expect(openCount2).toBe(openCount1)

    // Resolve all low-stock items -> alerts auto-close
    for (const ing of db.Ingredients) {
      if (ing.id === rawId || ing.id === prepId || (ing.onHandQty ?? 999) <= ing.minimum) {
        ing.onHandQty = ing.minimum + 500
        ing.availableQty = ing.minimum + 500
      }
    }
    const run3 = syncOperationalAlerts(db, now.toISOString(), notify)
    expect(run3.closed).toBeGreaterThan(0)
    expect(db.Notifications.filter((n) => n.title === 'Đề xuất bổ sung kho V2.5' && !n.read)).toHaveLength(0)
  })
})
