import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

const now = new Date('2026-12-09T03:00:00Z')

function setup() {
  let db = seed(now)
  db.Ingredients[0].itemType = 'RAW_MATERIAL'
  db.Ingredients[1].itemType = 'PREPARED_PRODUCT'
  db.Ingredients[2].itemType = 'PREPARED_PRODUCT'
  const repo = coordinated(
    async () => db,
    async (next) => {
      db = next
    },
  )
  const app = createApi({ repository: repo, mode: 'demo', clock: () => now })
  return { app, getDb: () => db }
}

describe('T74 Versioned Recipes & Cycle Detection (PRD-01, T06)', () => {
  it('creates immutable versioned recipes, blocks <=0, blocks cycles A->A and A->B->A, enforces version conflict & 403', async () => {
    const { app, getDb } = setup()
    const raw = getDb().Ingredients[0]
    const prepA = getDb().Ingredients[1]
    const prepB = getDb().Ingredients[2]

    // STAFF gets 403
    const staffRes = await app.request('/api/v1/recipes', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-employee-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        outputItemId: prepA.id,
        standardOutputQty: 1000,
        outputUnit: prepA.unit,
        ingredients: [{ ingredientId: raw.id, qty: 200, unit: raw.unit }],
      }),
    })
    expect(staffRes.status).toBe(403)

    // <= 0 qty rejected
    const badQty = await app.request('/api/v1/recipes', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        outputItemId: prepA.id,
        standardOutputQty: 0,
        outputUnit: prepA.unit,
        ingredients: [{ ingredientId: raw.id, qty: 200, unit: raw.unit }],
      }),
    })
    expect(badQty.status).toBe(400)

    // Self-cycle A -> A blocked
    const selfCycle = await app.request('/api/v1/recipes', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        outputItemId: prepA.id,
        standardOutputQty: 1000,
        outputUnit: prepA.unit,
        ingredients: [{ ingredientId: prepA.id, qty: 100, unit: prepA.unit }],
      }),
    })
    expect(selfCycle.status).toBe(409)

    // Create A <- raw (v1)
    const createA = await app.request('/api/v1/recipes', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        outputItemId: prepA.id,
        standardOutputQty: 1000,
        outputUnit: prepA.unit,
        defaultOtherCost: 20000,
        ingredients: [{ ingredientId: raw.id, qty: 200, unit: raw.unit }],
      }),
    })
    expect(createA.status).toBe(200)
    const rA1 = ((await createA.json()) as { data: { id: string; version: number; recipeVersion: number } })
      .data
    expect(rA1.recipeVersion).toBe(1)

    // Create B <- A (v1)
    const createB = await app.request('/api/v1/recipes', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        outputItemId: prepB.id,
        standardOutputQty: 500,
        outputUnit: prepB.unit,
        ingredients: [{ ingredientId: prepA.id, qty: 100, unit: prepA.unit }],
      }),
    })
    expect(createB.status).toBe(200)

    // Update A to use B -> transitive cycle A -> B -> A blocked (409)
    const cycleAB = await app.request(`/api/v1/recipes/${rA1.id}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        outputItemId: prepA.id,
        standardOutputQty: 1000,
        outputUnit: prepA.unit,
        ingredients: [{ ingredientId: prepB.id, qty: 50, unit: prepB.unit }],
        version: rA1.version,
      }),
    })
    expect(cycleAB.status).toBe(409)

    // Valid update A -> creates v2, keeps v1 immutable & inactive
    const updateA = await app.request(`/api/v1/recipes/${rA1.id}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        outputItemId: prepA.id,
        standardOutputQty: 1200,
        outputUnit: prepA.unit,
        defaultOtherCost: 25000,
        ingredients: [{ ingredientId: raw.id, qty: 250, unit: raw.unit }],
        version: rA1.version,
      }),
    })
    expect(updateA.status).toBe(200)
    const rA2 = ((await updateA.json()) as { data: { id: string; recipeVersion: number; active: boolean } })
      .data
    expect(rA2.recipeVersion).toBe(2)
    expect(rA2.active).toBe(true)

    const v1Stored = getDb().Recipes.find((r) => r.id === rA1.id)
    expect(v1Stored?.active).toBe(false)
    expect(v1Stored?.supersededBy).toBe(rA2.id)
    expect(v1Stored?.standardOutputQty).toBe(1000)

    // Concurrent/stale edit on v1 returns 409
    const stale = await app.request(`/api/v1/recipes/${rA1.id}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        outputItemId: prepA.id,
        standardOutputQty: 900,
        outputUnit: prepA.unit,
        ingredients: [{ ingredientId: raw.id, qty: 180, unit: raw.unit }],
        version: rA1.version,
      }),
    })
    expect(stale.status).toBe(409)
  })
})
