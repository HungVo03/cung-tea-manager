import { expect, it } from 'vitest'
import { decodeV4SheetRow, v25Sheets } from '../apps/api/src/infrastructure/google'

it('đọc công thức có ô hướng dẫn và bảo quản trống', () => {
  const sheet = v25Sheets.find((s) => s.title === 'Recipes')!
  const row: Record<string, unknown> = {
    id: 'recipe-test', version: 1, createdAt: '2026-12-13T17:31:42.401Z', updatedAt: '2026-12-13T17:31:42.401Z',
    outputItemId: 'item-test', recipeVersion: 1, active: true, standardOutputQty: 2.5,
    outputUnit: 'can', defaultOtherCost: 0, shelfLifeHours: '', instructions: '', storageGuide: '',
    ingredients: '[{"ingredientId":"ingredient-test","qty":1,"unit":"gr"}]',
  }
  expect(decodeV4SheetRow('Recipes', sheet.headers.map((header) => row[header] ?? ''), sheet.headers))
    .toMatchObject({ instructions: '', storageGuide: '' })
})
