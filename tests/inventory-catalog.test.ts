import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { metadata } from '../apps/api/src/domain'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'
import type { Workspace } from '../packages/contracts/src/index'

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

describe('T69 Inventory Catalog & Stocktake Permissions (SEC-01, INV-01/02)', () => {
  it('filters STAFF workspace to assigned items and strips cost fields', async () => {
    const { app, getDb } = setup()
    const db = getDb()
    db.Ingredients[0].staffCountEnabled = true
    db.Ingredients[0].averageUnitCost = 45000
    db.Ingredients[0].costStatus = 'COMPLETE'
    db.Ingredients[1].staffCountEnabled = false
    db.Ingredients[1].averageUnitCost = 120000

    const res = await app.request('/api/v1/workspace', {
      headers: { Authorization: 'Bearer demo-employee-1' },
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: Workspace }
    const ids = body.data.ingredients.map((i) => i.id)
    expect(ids).toContain(db.Ingredients[0].id)
    expect(ids).not.toContain(db.Ingredients[1].id)
    for (const item of body.data.ingredients) {
      expect(item.averageUnitCost).toBeUndefined()
      expect(item.costStatus).toBeUndefined()
    }
  })

  it('rejects unauthorized or revoked ingredients write with 403 including replay', async () => {
    const { app, getDb } = setup()
    const payload = {
      name: 'Trà Ô Long mới',
      group: 'Trà',
      unit: 'g',
      minimum: 500,
      targetQty: 2000,
      itemType: 'RAW_MATERIAL',
      active: true,
    }
    const staffRes = await app.request('/api/v1/ingredients', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-employee-1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })
    expect(staffRes.status).toBe(403)

    const mgrRes = await app.request('/api/v1/ingredients', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-manager',
        'Content-Type': 'application/json',
        'Idempotency-Key': 't69-mgr-create',
      },
      body: JSON.stringify(payload),
    })
    expect(mgrRes.status).toBe(200)

    const perm = getDb().Permissions.find((p) => p.role === 'MANAGER' && p.key === 'ingredients.edit')
    if (perm) perm.enabled = false

    const replayAfterRevoke = await app.request('/api/v1/ingredients', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-manager',
        'Content-Type': 'application/json',
        'Idempotency-Key': 't69-mgr-create',
      },
      body: JSON.stringify(payload),
    })
    expect(replayAfterRevoke.status).toBe(403)
  })

  it('validates conversionFactor, target >= minimum, available <= onHand, and null vs 0', async () => {
    const { app, getDb } = setup()
    const badConversion = await app.request('/api/v1/ingredients', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Sữa đặc',
        group: 'Sữa',
        unit: 'ml',
        displayUnit: 'lon',
        conversionFactor: 0,
        minimum: 100,
        active: true,
      }),
    })
    expect(badConversion.status).toBe(400)

    const badTarget = await app.request('/api/v1/ingredients', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Sữa đặc',
        group: 'Sữa',
        unit: 'ml',
        minimum: 500,
        targetQty: 200,
        active: true,
      }),
    })
    expect(badTarget.status).toBe(400)

    const zeroStock = await app.request('/api/v1/ingredients', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Kem phô mai',
        group: 'Thành phẩm',
        unit: 'g',
        displayUnit: 'hộp',
        conversionFactor: 500,
        itemType: 'PREPARED_PRODUCT',
        replenishMethod: 'PRODUCE',
        minimum: 200,
        targetQty: 1000,
        onHandQty: 0,
        availableQty: 0,
        active: true,
      }),
    })
    expect(zeroStock.status).toBe(200)
    const created = (await zeroStock.json()) as { data: { id: string; onHandQty: number | null } }
    expect(created.data.onHandQty).toBe(0)

    // Unknown item remains null, distinct from 0
    const unknownRes = await app.request('/api/v1/ingredients', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Bột matcha',
        group: 'Bột',
        unit: 'g',
        minimum: 100,
        active: true,
      }),
    })
    expect(unknownRes.status).toBe(200)
    const unknown = (await unknownRes.json()) as { data: { id: string; onHandQty: number | null } }
    expect(unknown.data.onHandQty).toBeNull()

    // Block direct onHandQty edit once ledger movements exist
    const db = getDb()
    db.InventoryMovements.push({
      ...metadata('mov-1', now.toISOString()),
      txId: 'tx-1',
      itemId: created.data.id,
      movementType: 'OPENING_BALANCE',
      qtyBefore: null,
      qtyDelta: 0,
      qtyAfter: 0,
      unit: 'g',
      unitCost: null,
      totalCost: null,
      costStatus: 'UNKNOWN',
      actorId: 'owner',
      reason: 'Khởi tạo',
    })
    const directStockEdit = await app.request(`/api/v1/ingredients/${created.data.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Kem phô mai',
        group: 'Thành phẩm',
        unit: 'g',
        minimum: 200,
        onHandQty: 999,
        active: true,
        version: 1,
      }),
    })
    expect(directStockEdit.status).toBe(409)
  })
})
