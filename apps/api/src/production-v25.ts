import { z } from 'zod'
import type { Actor, Tables } from '../../../packages/contracts/src/index.ts'
import { metadata } from './domain.ts'
import { Problem, requireThat } from './services.ts'
import { allowed } from './views.ts'

const recipeIngredientInput = z.object({
  ingredientId: z.string().min(1),
  qty: z.number().positive(),
  unit: z.string().trim().min(1),
})

const recipeInput = z.object({
  outputItemId: z.string().min(1),
  standardOutputQty: z.number().positive(),
  outputUnit: z.string().trim().min(1),
  defaultOtherCost: z.number().nonnegative().default(0),
  shelfLifeHours: z.number().int().positive().nullable().optional(),
  instructions: z.string().max(1000).default(''),
  storageGuide: z.string().max(1000).default(''),
  ingredients: z.array(recipeIngredientInput).min(1).max(100),
  version: z.number().int().positive().optional(),
})

function hasRecipeCycle(
  db: Tables,
  outputItemId: string,
  ingredientIds: string[],
  ignoreRecipeId?: string,
): boolean {
  const activeByOutput = new Map<string, string[]>()
  for (const r of db.Recipes) {
    if (!r.active || r.id === ignoreRecipeId) continue
    activeByOutput.set(
      r.outputItemId,
      r.ingredients.map((i) => i.ingredientId),
    )
  }
  activeByOutput.set(outputItemId, ingredientIds)

  const visiting = new Set<string>()
  const visited = new Set<string>()
  const dfs = (node: string): boolean => {
    if (visiting.has(node)) return true
    if (visited.has(node)) return false
    visiting.add(node)
    for (const dep of activeByOutput.get(node) ?? []) {
      if (dfs(dep)) return true
    }
    visiting.delete(node)
    visited.add(node)
    return false
  }
  return dfs(outputItemId)
}

export function handleRecipe(
  db: Tables,
  me: Actor,
  method: 'POST' | 'PATCH',
  id: string | undefined,
  body: unknown,
  now: string,
) {
  requireThat(allowed(db, me, 'ingredients.edit'), 'Bạn không có quyền quản lý công thức.', 403)
  const req = recipeInput.parse(body)
  const outputItem = db.Ingredients.find((i) => i.id === req.outputItemId)
  requireThat(outputItem, 'Không tìm thấy thành phẩm đầu ra.', 404)
  requireThat(outputItem.active, 'Thành phẩm đã ngừng hoạt động.', 409)
  requireThat(
    outputItem.itemType === 'PREPARED_PRODUCT',
    'Công thức chỉ áp dụng cho mặt hàng loại Thành phẩm.',
    400,
  )

  for (const line of req.ingredients) {
    const ing = db.Ingredients.find((i) => i.id === line.ingredientId)
    requireThat(ing, `Không tìm thấy nguyên liệu (${line.ingredientId}).`, 404)
    requireThat(ing.active, `Nguyên liệu "${ing.name}" đã ngừng hoạt động.`, 409)
    const validUnit =
      line.unit === ing.unit || (line.unit === ing.displayUnit && (ing.conversionFactor ?? 0) > 0)
    requireThat(validUnit, `Đơn vị "${line.unit}" không hợp lệ cho "${ing.name}".`, 400)
  }

  const existing =
    method === 'PATCH'
      ? db.Recipes.find((r) => r.id === id)
      : db.Recipes.find((r) => r.outputItemId === req.outputItemId && r.active)

  if (method === 'PATCH') {
    requireThat(existing, 'Không tìm thấy công thức cần cập nhật.', 404)
    requireThat(existing.active, 'Chỉ cập nhật được phiên bản công thức đang hiệu lực.', 409)
    requireThat(
      req.version !== undefined && existing.version === req.version,
      'Công thức đã thay đổi. Hãy tải lại và thử lại.',
      409,
    )
  } else {
    requireThat(!existing, 'Thành phẩm này đã có công thức hiệu lực. Hãy cập nhật công thức hiện có.', 409)
  }

  if (
    hasRecipeCycle(
      db,
      req.outputItemId,
      req.ingredients.map((i) => i.ingredientId),
      existing?.id,
    )
  ) {
    throw new Problem(409, 'CYCLE_DETECTED', 'Công thức bị tự tham chiếu hoặc tạo vòng lặp phụ thuộc.')
  }

  const nextId = crypto.randomUUID()
  const nextVersion = existing ? existing.recipeVersion + 1 : 1
  if (existing) {
    existing.active = false
    existing.supersededBy = nextId
    existing.version += 1
    existing.updatedAt = now
  }

  const created: Tables['Recipes'][number] = {
    ...metadata(nextId, now),
    outputItemId: req.outputItemId,
    recipeVersion: nextVersion,
    active: true,
    standardOutputQty: req.standardOutputQty,
    outputUnit: req.outputUnit,
    defaultOtherCost: req.defaultOtherCost,
    shelfLifeHours: req.shelfLifeHours ?? null,
    instructions: req.instructions,
    storageGuide: req.storageGuide,
    ingredients: req.ingredients,
  }
  db.Recipes.push(created)
  return created
}
