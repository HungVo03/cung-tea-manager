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

export function refreshExpiredBatches(db: Tables, now: string) {
  const affectedItems = new Set<string>()
  for (const batch of db.InventoryBatches) {
    if (batch.qualityStatus === 'GOOD' && batch.expiresAt !== null && batch.expiresAt <= now) {
      batch.qualityStatus = 'EXPIRED'
      batch.version += 1
      batch.updatedAt = now
      affectedItems.add(batch.itemId)
    }
  }
  for (const itemId of affectedItems) {
    recomputeBatchAvailableQty(db, itemId, now)
  }
}

export function recomputeBatchAvailableQty(db: Tables, itemId: string, now: string) {
  const item = db.Ingredients.find((i) => i.id === itemId)
  if (!item?.trackBatch) return
  const usable = db.InventoryBatches.filter(
    (b) =>
      b.itemId === itemId &&
      b.qualityStatus === 'GOOD' &&
      (b.expiresAt === null || b.expiresAt > now) &&
      b.remainingQty > 0,
  ).reduce((sum, b) => sum + b.remainingQty, 0)
  if (item.onHandQty !== null && item.onHandQty !== undefined) {
    item.availableQty = Math.max(0, Math.min(item.onHandQty, usable))
    item.updatedAt = now
  }
}

export function allocateBatchesFEFO(
  db: Tables,
  itemId: string,
  qtyNeeded: number,
  now: string,
): { batchId: string; batchCode: string; qty: number; unitCost: number | null }[] {
  requireThat(qtyNeeded > 0, 'Số lượng phân bổ mẻ phải lớn hơn 0.', 400)
  refreshExpiredBatches(db, now)

  const eligible = db.InventoryBatches.filter(
    (b) =>
      b.itemId === itemId &&
      b.qualityStatus === 'GOOD' &&
      (b.expiresAt === null || b.expiresAt > now) &&
      b.remainingQty > 0,
  ).sort((a, b) => {
    if (a.expiresAt && b.expiresAt) return a.expiresAt.localeCompare(b.expiresAt)
    if (a.expiresAt) return -1
    if (b.expiresAt) return 1
    return a.receivedAt.localeCompare(b.receivedAt)
  })

  const totalEligible = eligible.reduce((sum, b) => sum + b.remainingQty, 0)
  if (totalEligible < qtyNeeded) {
    throw new Problem(
      409,
      'INSUFFICIENT_BATCH',
      `Không đủ mẻ còn hạn/đạt chất lượng để xuất (${totalEligible} < ${qtyNeeded}).`,
    )
  }

  let remaining = qtyNeeded
  const allocations: { batchId: string; batchCode: string; qty: number; unitCost: number | null }[] = []
  for (const batch of eligible) {
    if (remaining <= 0) break
    const take = Math.min(batch.remainingQty, remaining)
    batch.remainingQty -= take
    batch.version += 1
    batch.updatedAt = now
    remaining -= take
    allocations.push({
      batchId: batch.id,
      batchCode: batch.batchCode,
      qty: take,
      unitCost: batch.unitCost,
    })
  }
  return allocations
}

export function reconcileBatches(db: Tables, now: string) {
  refreshExpiredBatches(db, now)
  const alerts: {
    itemId: string
    name: string
    onHandQty: number | null
    batchSum: number
    needsReviewCount: number
    reason: string
  }[] = []
  for (const item of db.Ingredients) {
    if (!item.trackBatch) continue
    const activeBatches = db.InventoryBatches.filter(
      (b) => b.itemId === item.id && b.qualityStatus !== 'DISPOSED',
    )
    const batchSum = activeBatches.reduce((sum, b) => sum + b.remainingQty, 0)
    const needsReviewCount = activeBatches.filter((b) => b.allocationConfidence !== 'VERIFIED').length
    const onHand = item.onHandQty ?? null
    if ((onHand !== null && Math.abs(batchSum - onHand) > 1e-6) || needsReviewCount > 0) {
      alerts.push({
        itemId: item.id,
        name: item.name,
        onHandQty: onHand,
        batchSum,
        needsReviewCount,
        reason:
          onHand !== null && Math.abs(batchSum - onHand) > 1e-6
            ? `Tổng các mẻ (${batchSum}) khác tồn vật lý (${onHand}).`
            : `Có ${needsReviewCount} mẻ ước tính cần xác minh.`,
      })
    }
  }
  return { ok: alerts.length === 0, alerts }
}

const batchCreateInput = z.object({
  itemId: z.string().min(1),
  batchCode: z.string().trim().min(1).max(80),
  sourceType: z.enum(['STOCK_IN', 'PRODUCTION', 'OPENING_BALANCE', 'ADJUSTMENT']).default('OPENING_BALANCE'),
  expiresAt: z.string().datetime().nullable().optional(),
  initialQty: z.number().nonnegative(),
  remainingQty: z.number().nonnegative().optional(),
  qualityStatus: z.enum(['GOOD', 'DAMAGED', 'EXPIRED', 'DISPOSED']).default('GOOD'),
  unitCost: z.number().nonnegative().nullable().optional(),
  note: z.string().max(1000).default(''),
})

const batchPatchInput = z.object({
  version: z.number().int().positive(),
  qualityStatus: z.enum(['GOOD', 'DAMAGED', 'EXPIRED', 'DISPOSED']).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  allocationConfidence: z.enum(['VERIFIED', 'ESTIMATED', 'NEEDS_REVIEW']).optional(),
  note: z.string().max(1000).optional(),
})

export function handleInventoryBatch(
  db: Tables,
  me: Actor,
  method: 'POST' | 'PATCH',
  id: string | undefined,
  body: unknown,
  now: string,
) {
  requireThat(allowed(db, me, 'ingredients.edit'), 'Bạn không có quyền quản lý lô/mẻ.', 403)
  if (method === 'POST') {
    const req = batchCreateInput.parse(body)
    const item = db.Ingredients.find((i) => i.id === req.itemId)
    requireThat(item, 'Không tìm thấy mặt hàng.', 404)
    const batch: Tables['InventoryBatches'][number] = {
      ...metadata(undefined, now),
      itemId: req.itemId,
      batchCode: req.batchCode,
      sourceType: req.sourceType,
      receivedAt: now,
      expiresAt: req.expiresAt ?? null,
      initialQty: req.initialQty,
      remainingQty: req.remainingQty ?? req.initialQty,
      qualityStatus: req.qualityStatus,
      unitCost: req.unitCost ?? null,
      costStatus: req.unitCost !== undefined && req.unitCost !== null ? 'COMPLETE' : 'UNKNOWN',
      allocationConfidence: 'VERIFIED',
      note: req.note,
    }
    db.InventoryBatches.push(batch)
    recomputeBatchAvailableQty(db, item.id, now)
    return batch
  }

  const batch = db.InventoryBatches.find((b) => b.id === id)
  requireThat(batch, 'Không tìm thấy lô/mẻ.', 404)
  const req = batchPatchInput.parse(body)
  requireThat(batch.version === req.version, 'Dữ liệu lô/mẻ đã thay đổi. Hãy tải lại và thử lại.', 409)
  if (req.qualityStatus !== undefined) batch.qualityStatus = req.qualityStatus
  if (req.expiresAt !== undefined) batch.expiresAt = req.expiresAt
  if (req.allocationConfidence !== undefined) batch.allocationConfidence = req.allocationConfidence
  if (req.note !== undefined) batch.note = req.note
  batch.version += 1
  batch.updatedAt = now
  recomputeBatchAvailableQty(db, batch.itemId, now)
  return batch
}
