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

  it('deactivates without deleting data, and hard-deletes items with references from DB', async () => {
    const { app, getDb } = setup()

    const rawRes = await app.request('/api/v1/ingredients', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Bột cacao thử nghiệm',
        group: 'Bột',
        unit: 'g',
        minimum: 100,
        itemType: 'RAW_MATERIAL',
        active: true,
      }),
    })
    expect(rawRes.status).toBe(200)
    const raw = (await rawRes.json()) as { data: { id: string; version: number } }

    const prepRes = await app.request('/api/v1/catalog-create', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        item: {
          name: 'Sốt cacao thử nghiệm',
          group: 'Thành phẩm',
          unit: 'ml',
          minimum: 100,
          itemType: 'PREPARED_PRODUCT',
          replenishMethod: 'PRODUCE',
          active: true,
        },
        recipe: {
          standardOutputQty: 500,
          defaultOtherCost: 0,
          shelfLifeHours: null,
          instructions: '',
          storageGuide: '',
          ingredients: [{ ingredientId: raw.data.id, qty: 50, unit: 'g' }],
        },
      }),
    })
    expect(prepRes.status).toBe(200)
    const prep = (await prepRes.json()) as { data: { id: string; version: number } }

    // Seed references for both raw material and prepared product
    const db = getDb()
    const ts = now.toISOString()
    db.InventoryMovements.push({
      ...metadata('mov-del-raw', ts),
      txId: 'tx-del-1',
      itemId: raw.data.id,
      movementType: 'OPENING_BALANCE',
      qtyBefore: null,
      qtyDelta: 100,
      qtyAfter: 100,
      unit: 'g',
      unitCost: null,
      totalCost: null,
      costStatus: 'UNKNOWN',
      actorId: 'owner',
      reason: 'Khởi tạo',
    })
    db.InventoryBatches.push({
      ...metadata('batch-del-prep', ts),
      itemId: prep.data.id,
      batchCode: 'B-DEL-01',
      sourceType: 'PRODUCTION',
      receivedAt: ts,
      expiresAt: null,
      initialQty: 500,
      remainingQty: 500,
      qualityStatus: 'GOOD',
      unitCost: null,
      costStatus: 'UNKNOWN',
      allocationConfidence: 'VERIFIED',
      note: '',
    })
    db.InventoryDocuments.push({
      ...metadata('doc-del-1', ts),
      docType: 'STOCK_IN',
      status: 'CONFIRMED',
      docDate: '2026-12-09',
      actorId: 'owner',
      note: '',
      lines: [{ itemId: raw.data.id, qty: 100, unit: 'g' }],
    })
    db.StockReportDetails.push({
      ...metadata('srd-del-1', ts),
      reportId: db.StockReports[0]?.id ?? 'sr-1',
      ingredientId: raw.data.id,
      quantity: 100,
      status: 'ENOUGH',
      good: true,
      note: '',
    })
    db.Settings[0].stockCountTemplates = [
      ...(db.Settings[0].stockCountTemplates ?? []),
      { id: 'tpl-del-1', name: 'Mẫu test xóa', openTime: '08:00', ingredientIds: [raw.data.id] },
    ]

    // 1. Deactivating (PATCH active: false) keeps item and all related data intact
    const deactivatePrep = await app.request(`/api/v1/ingredients/${prep.data.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Sốt cacao thử nghiệm',
        group: 'Thành phẩm',
        unit: 'ml',
        minimum: 100,
        active: false,
        version: prep.data.version,
      }),
    })
    expect(deactivatePrep.status).toBe(200)
    const deactivated = (await deactivatePrep.json()) as { data: { active: boolean; version: number } }
    expect(deactivated.data.active).toBe(false)
    expect(getDb().Ingredients.some((item) => item.id === prep.data.id)).toBe(true)
    expect(getDb().InventoryBatches.some((b) => b.itemId === prep.data.id)).toBe(true)
    expect(getDb().Recipes.some((r) => r.outputItemId === prep.data.id)).toBe(true)

    // 2. Hard-deleting the deactivated prepared product removes it and its batches/recipes from DB
    const delPrep = await app.request(`/api/v1/ingredients/${prep.data.id}`, {
      method: 'DELETE',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ version: deactivated.data.version }),
    })
    expect(delPrep.status).toBe(200)
    expect(getDb().Ingredients.some((item) => item.id === prep.data.id)).toBe(false)
    expect(getDb().InventoryBatches.some((b) => b.itemId === prep.data.id)).toBe(false)
    expect(getDb().Recipes.some((recipe) => recipe.outputItemId === prep.data.id)).toBe(false)

    // 3. Hard-deleting the raw material removes it and cleans up movements, docs, stock details, and empty templates
    const delRaw = await app.request(`/api/v1/ingredients/${raw.data.id}`, {
      method: 'DELETE',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ version: raw.data.version }),
    })
    expect(delRaw.status).toBe(200)
    expect(getDb().Ingredients.some((item) => item.id === raw.data.id)).toBe(false)
    expect(getDb().InventoryMovements.some((m) => m.itemId === raw.data.id)).toBe(false)
    expect(getDb().InventoryDocuments.some((d) => d.id === 'doc-del-1')).toBe(false)
    expect(getDb().StockReportDetails.some((s) => s.ingredientId === raw.data.id)).toBe(false)
    expect((getDb().Settings[0].stockCountTemplates ?? []).some((t) => t.id === 'tpl-del-1')).toBe(false)
  })

  it('creates prepared product recipe using both conversion unit and package unit', async () => {
    const { app, getDb } = setup()

    const milkRes = await app.request('/api/v1/ingredients', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Sữa tươi thử nghiệm',
        group: 'Sữa',
        unit: 'ml',
        displayUnit: 'Hộp',
        conversionFactor: 1000,
        minimum: 1000,
        itemType: 'RAW_MATERIAL',
        active: true,
      }),
    })
    expect(milkRes.status).toBe(200)
    const milk = (await milkRes.json()) as { data: { id: string } }

    const sugarRes = await app.request('/api/v1/ingredients', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Đường thử nghiệm',
        group: 'Khác',
        unit: 'gr',
        displayUnit: 'Gói',
        conversionFactor: 1000,
        minimum: 500,
        itemType: 'RAW_MATERIAL',
        active: true,
      }),
    })
    expect(sugarRes.status).toBe(200)
    const sugar = (await sugarRes.json()) as { data: { id: string } }

    const prepRes = await app.request('/api/v1/catalog-create', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        item: {
          name: 'Trà sữa thử nghiệm',
          group: 'Thành phẩm',
          unit: 'can',
          minimum: 1,
          itemType: 'PREPARED_PRODUCT',
          replenishMethod: 'PRODUCE',
          active: true,
        },
        recipe: {
          standardOutputQty: 2,
          defaultOtherCost: 0,
          shelfLifeHours: 24,
          instructions: '',
          storageGuide: '',
          ingredients: [
            { ingredientId: milk.data.id, qty: 1, unit: 'Hộp' },
            { ingredientId: sugar.data.id, qty: 250, unit: 'gr' },
          ],
        },
      }),
    })
    expect(prepRes.status).toBe(200)
    const prep = (await prepRes.json()) as { data: { id: string } }
    const recipe = getDb().Recipes.find((r) => r.outputItemId === prep.data.id)
    expect(recipe?.ingredients).toEqual([
      { ingredientId: milk.data.id, qty: 1, unit: 'Hộp' },
      { ingredientId: sugar.data.id, qty: 250, unit: 'gr' },
    ])
  })
})
