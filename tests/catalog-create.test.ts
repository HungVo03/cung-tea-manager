import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

describe('tạo mặt hàng kèm công thức hoặc tồn đầu', () => {
  it('lưu đồng thời công thức, ghi nhận tồn nhập và không lưu dở khi có lỗi', async () => {
    const now = new Date('2026-12-11T03:00:00Z')
    let db = seed(now)
    const repository = coordinated(
      async () => db,
      async (next) => {
        db = next
      },
    )
    const api = createApi({ repository, mode: 'demo', clock: () => now })
    const call = (body: unknown, actor = 'demo-owner') =>
      api.request('/api/v1/catalog-create', {
        method: 'POST',
        headers: { Authorization: `Bearer ${actor}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    const raw = {
      name: 'Nguyên liệu thử T91',
      group: 'Thử',
      unit: 'g',
      displayUnit: 'hộp',
      conversionFactor: 1500,
      minimum: 0,
      active: true,
      itemType: 'RAW_MATERIAL',
    }
    const receipt = await call({
      item: raw,
      openingReceipt: { qty: 2, unitPrice: 75000, docDate: '2026-12-11' },
    })
    expect(receipt.status).toBe(200)
    const ingredient = db.Ingredients.find((x) => x.name === raw.name)!
    expect(ingredient.onHandQty).toBe(3000)
    expect(ingredient.averageUnitCost).toBe(50)
    const prepared = {
      name: 'Thành phẩm thử T91',
      group: 'Thử',
      unit: 'khay',
      minimum: 0,
      active: true,
      itemType: 'PREPARED_PRODUCT',
    }
    const recipe = {
      standardOutputQty: 1,
      defaultOtherCost: 2500,
      shelfLifeHours: 24,
      instructions: '',
      storageGuide: '',
      ingredients: [{ ingredientId: ingredient.id, qty: 200, unit: 'g' }],
    }
    expect((await call({ item: prepared, recipe })).status).toBe(200)
    const product = db.Ingredients.find((x) => x.name === prepared.name)!
    expect(db.Recipes.find((x) => x.outputItemId === product.id)?.ingredients[0].qty).toBe(200)
    expect(
      (
        await call({
          item: { ...prepared, name: 'Trà sữa thử', unit: 'can' },
          recipe: { ...recipe, standardOutputQty: 5 },
        })
      ).status,
    ).toBe(200)
    const tea = db.Ingredients.find((x) => x.name === 'Trà sữa thử')!
    expect(db.Recipes.find((x) => x.outputItemId === tea.id)?.standardOutputQty).toBe(5)
    const before = db.Ingredients.length
    expect(
      (
        await call({
          item: { ...prepared, name: 'Không lưu' },
          recipe: { ...recipe, ingredients: [{ ingredientId: 'missing', qty: 1, unit: 'g' }] },
        })
      ).status,
    ).toBe(404)
    expect(db.Ingredients).toHaveLength(before)
    expect((await call({ item: raw }, 'demo-employee-1')).status).toBe(403)
  })
})
