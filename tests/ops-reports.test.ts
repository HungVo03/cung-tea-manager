import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { metadata } from '../apps/api/src/domain'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

const now = new Date('2026-12-09T03:00:00Z')

function setup() {
  let db = seed(now)
  db.Ingredients[0].onHandQty = null
  db.Ingredients[0].availableQty = null
  db.Ingredients[0].averageUnitCost = null
  db.Ingredients[1].onHandQty = 50
  db.Ingredients[1].availableQty = 50
  db.Ingredients[1].averageUnitCost = 1000
  db.Ingredients[1].costStatus = 'COMPLETE'

  for (let i = 0; i < 90; i++) {
    db.InventoryMovements.push({
      ...metadata(`mov-90-${i}`, `2026-10-${String((i % 28) + 1).padStart(2, '0')}T03:00:00.000Z`),
      txId: `tx-${i}`,
      itemId: db.Ingredients[1].id,
      movementType: 'ADJUSTMENT',
      qtyBefore: 50,
      qtyDelta: 1,
      qtyAfter: 51,
      unit: db.Ingredients[1].unit,
      unitCost: 1000,
      totalCost: 1000,
      costStatus: 'COMPLETE',
      actorId: 'owner',
      reason: `Mục ${i}`,
    })
  }

  let readPageCalls = 0
  const repo = coordinated(
    async () => db,
    async (next) => {
      db = next
    },
    async (_table, opts) => {
      readPageCalls++
      const start = (opts.page - 1) * opts.limit
      return {
        items: db.InventoryMovements.slice(start, start + opts.limit) as never,
        total: db.InventoryMovements.length,
        page: opts.page,
        limit: opts.limit,
      }
    },
  )
  const app = createApi({ repository: repo, mode: 'demo', clock: () => now })
  return { app, getReadPageCalls: () => readPageCalls }
}

describe('T84 Inventory, COGS & Payroll Reports + Excel (OPS-03, T15)', () => {
  it('preserves null as unknown (not 0), blocks STAFF from COGS & others payroll, and paginates 90-day ledger', async () => {
    const { app, getReadPageCalls } = setup()

    // Inventory report keeps null as null (never 0)
    const inv = await app.request('/api/v1/reports-v25/inventory', {
      headers: { Authorization: 'Bearer demo-owner' },
    })
    expect(inv.status).toBe(200)
    const invBody = (await inv.json()) as {
      data: { items: { onHandQty: number | null; averageUnitCost: number | null }[] }
    }
    expect(invBody.data.items[0].onHandQty).toBeNull()
    expect(invBody.data.items[0].averageUnitCost).toBeNull()

    // Excel export succeeds
    const xlsxRes = await app.request('/api/v1/exports/inventory-v25', {
      headers: { Authorization: 'Bearer demo-owner' },
    })
    expect(xlsxRes.status).toBe(200)
    expect(xlsxRes.headers.get('Content-Type')).toContain('spreadsheetml')

    // STAFF gets 403 on COGS and other employee payroll
    const staffCogs = await app.request('/api/v1/reports-v25/cogs', {
      headers: { Authorization: 'Bearer demo-employee-1' },
    })
    expect(staffCogs.status).toBe(403)

    const staffOtherPay = await app.request('/api/v1/reports-v25/payroll?employeeId=owner', {
      headers: { Authorization: 'Bearer demo-employee-1' },
    })
    expect(staffOtherPay.status).toBe(403)

    // 90-day paginated query uses bounded readPage
    const movPage = await app.request('/api/v1/reports-v25/movements?page=2&limit=10', {
      headers: { Authorization: 'Bearer demo-owner' },
    })
    expect(movPage.status).toBe(200)
    const movBody = (await movPage.json()) as { data: { items: unknown[]; total: number } }
    expect(movBody.data.items).toHaveLength(10)
    expect(movBody.data.total).toBe(90)
    expect(getReadPageCalls()).toBe(1)
  })
})
