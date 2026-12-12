import { z } from 'zod'
import type { Actor, Tables } from '../../../packages/contracts/src/index.ts'
import { metadata, vietnamDay } from './domain.ts'
import { recordInventoryMovements } from './inventory-v25.ts'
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

const productionLineInput = z.object({
  itemId: z.string().min(1),
  qty: z.number().positive(),
  unit: z.string().trim().min(1),
})

const productionOrderInput = z.object({
  outputItemId: z.string().min(1),
  recipeId: z.string().min(1).optional(),
  batchCount: z.number().positive().optional(),
  actualIngredients: z.array(productionLineInput).min(1).max(100).optional(),
  outputQty: z.number().positive(),
  otherCost: z.number().nonnegative().optional(),
  batchCode: z.string().trim().min(1).max(80).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  note: z.string().max(1000).default(''),
})

export function handleProductionOrder(
  db: Tables,
  me: Actor,
  body: unknown,
  now: string,
  idempotencyKey?: string,
) {
  requireThat(allowed(db, me, 'ingredients.edit'), 'Bạn không có quyền ghi nhận sản xuất.', 403)
  const req = productionOrderInput.parse(body)
  const outputItem = db.Ingredients.find((i) => i.id === req.outputItemId)
  requireThat(outputItem, 'Không tìm thấy thành phẩm đầu ra.', 404)
  requireThat(outputItem.active, 'Thành phẩm đã ngừng hoạt động.', 409)
  requireThat(outputItem.itemType === 'PREPARED_PRODUCT', 'Chỉ sản xuất được mặt hàng loại Thành phẩm.', 400)

  const recipe = db.Recipes.find(
    (r) => r.outputItemId === outputItem.id && r.active && (!req.recipeId || r.id === req.recipeId),
  )
  requireThat(!req.recipeId || recipe, 'Công thức đã đổi. Tải lại trước khi xác nhận sản xuất.', 409)

  let rawLines: { itemId: string; qty: number; unit: string }[]
  if (req.actualIngredients && req.actualIngredients.length > 0) {
    rawLines = req.actualIngredients
  } else {
    requireThat(recipe, 'Chưa có công thức. Cần nhập thủ công danh sách nguyên liệu thực dùng.', 400)
    const batches = req.batchCount ?? 1
    rawLines = recipe.ingredients.map((i) => ({
      itemId: i.ingredientId,
      qty: i.qty * batches,
      unit: i.unit,
    }))
  }

  refreshExpiredBatches(db, now)

  // Pre-validate all input items and stock/batch availability before any mutation
  const preparedInputs = rawLines.map((line) => {
    const item = db.Ingredients.find((i) => i.id === line.itemId)
    requireThat(item, `Không tìm thấy nguyên liệu (${line.itemId}).`, 404)
    requireThat(item.active, `Nguyên liệu "${item.name}" đã ngừng hoạt động.`, 409)
    let factor = 1
    if (line.unit !== item.unit) {
      if (line.unit === item.displayUnit && item.conversionFactor && item.conversionFactor > 0) {
        factor = item.conversionFactor
      } else {
        throw new Problem(400, 'UNIT_MISMATCH', `Đơn vị "${line.unit}" không hợp lệ cho "${item.name}".`)
      }
    }
    const baseQty = line.qty * factor
    if (item.onHandQty === null || item.onHandQty === undefined) {
      throw new Problem(409, 'UNKNOWN_STOCK', `Nguyên liệu "${item.name}" chưa xác định tồn kho.`)
    }
    const avail = item.availableQty ?? item.onHandQty
    if (avail < baseQty) {
      throw new Problem(
        409,
        'INSUFFICIENT_STOCK',
        `Không đủ tồn khả dụng "${item.name}" (${avail} < ${baseQty}).`,
      )
    }
    if (item.trackBatch) {
      const usableBatchQty = db.InventoryBatches.filter(
        (b) =>
          b.itemId === item.id &&
          b.qualityStatus === 'GOOD' &&
          (b.expiresAt === null || b.expiresAt > now) &&
          b.remainingQty > 0,
      ).reduce((s, b) => s + b.remainingQty, 0)
      if (usableBatchQty < baseQty) {
        throw new Problem(409, 'INSUFFICIENT_BATCH', `Không đủ mẻ còn hạn/đạt chuẩn cho "${item.name}".`)
      }
    }
    return { item, baseQty }
  })

  const txId = crypto.randomUUID()
  const docId = crypto.randomUUID()
  const docDate = vietnamDay(now)
  const movements: Tables['InventoryMovements'][number][] = []
  let totalMaterialCost = 0
  let incompleteCost = false
  const lineSnapshots: Record<string, unknown>[] = []

  for (const { item, baseQty } of preparedInputs) {
    const unitCost =
      item.costStatus === 'COMPLETE' && item.averageUnitCost !== null && item.averageUnitCost !== undefined
        ? item.averageUnitCost
        : null
    if (unitCost === null) incompleteCost = true

    if (item.trackBatch) {
      const allocs = allocateBatchesFEFO(db, item.id, baseQty, now)
      for (const alloc of allocs) {
        const allocCost = alloc.unitCost ?? unitCost
        if (allocCost === null) incompleteCost = true
        const lineCost = allocCost !== null ? Math.round(alloc.qty * allocCost) : null
        if (lineCost !== null) totalMaterialCost += lineCost
        const [mov] = recordInventoryMovements(
          db,
          [
            {
              txId,
              itemId: item.id,
              movementType: 'PRODUCTION_OUT',
              qtyDelta: -alloc.qty,
              unitCost: allocCost,
              totalCost: lineCost !== null ? -lineCost : null,
              costStatus: allocCost !== null ? 'COMPLETE' : 'INCOMPLETE',
              documentId: docId,
              batchId: alloc.batchId,
              actorId: me.id,
              reason: `Sản xuất ${outputItem.name}`,
              idempotencyKey,
            },
          ],
          now,
        )
        movements.push(mov)
        lineSnapshots.push({
          itemId: item.id,
          batchId: alloc.batchId,
          qty: alloc.qty,
          unit: item.unit,
          unitCost: allocCost,
          lineCost,
        })
      }
    } else {
      const lineCost = unitCost !== null ? Math.round(baseQty * unitCost) : null
      if (lineCost !== null) totalMaterialCost += lineCost
      const [mov] = recordInventoryMovements(
        db,
        [
          {
            txId,
            itemId: item.id,
            movementType: 'PRODUCTION_OUT',
            qtyDelta: -baseQty,
            unitCost,
            totalCost: lineCost !== null ? -lineCost : null,
            costStatus: unitCost !== null ? 'COMPLETE' : 'INCOMPLETE',
            documentId: docId,
            actorId: me.id,
            reason: `Sản xuất ${outputItem.name}`,
            idempotencyKey,
          },
        ],
        now,
      )
      movements.push(mov)
      lineSnapshots.push({
        itemId: item.id,
        qty: baseQty,
        unit: item.unit,
        unitCost,
        lineCost,
      })
    }
  }

  const otherCost = Math.round(req.otherCost ?? recipe?.defaultOtherCost ?? 0)
  const totalCost = incompleteCost ? null : Math.round(totalMaterialCost + otherCost)
  const unitCost = totalCost !== null ? totalCost / req.outputQty : null
  const costStatus: Tables['InventoryDocuments'][number]['costStatus'] = incompleteCost
    ? 'INCOMPLETE'
    : 'COMPLETE'

  const priorOutQty = outputItem.onHandQty ?? null
  const priorOutCost = outputItem.averageUnitCost ?? null
  if (priorOutQty === null) {
    const [openMov] = recordInventoryMovements(
      db,
      [
        {
          txId,
          itemId: outputItem.id,
          movementType: 'OPENING_BALANCE',
          qtyDelta: 0,
          documentId: docId,
          actorId: me.id,
          reason: `Khởi tạo tồn 0 khi sản xuất ${outputItem.name}`,
          idempotencyKey,
        },
      ],
      now,
    )
    movements.push(openMov)
  }

  let outputBatch: Tables['InventoryBatches'][number] | undefined
  if (outputItem.trackBatch) {
    const shelfLifeHours = recipe?.shelfLifeHours ?? outputItem.defaultShelfLifeHours ?? null
    const expiresAt =
      req.expiresAt !== undefined
        ? req.expiresAt
        : shelfLifeHours
          ? new Date(Date.parse(now) + shelfLifeHours * 3600 * 1000).toISOString()
          : null
    outputBatch = {
      ...metadata(undefined, now),
      itemId: outputItem.id,
      batchCode: req.batchCode ?? `SX-${docDate.replaceAll('-', '')}-${db.InventoryBatches.length + 1}`,
      sourceType: 'PRODUCTION',
      sourceDocumentId: docId,
      receivedAt: now,
      expiresAt,
      initialQty: req.outputQty,
      remainingQty: req.outputQty,
      qualityStatus: 'GOOD',
      unitCost,
      costStatus,
      allocationConfidence: 'VERIFIED',
      note: req.note,
    }
    db.InventoryBatches.push(outputBatch)
  }

  const [inMov] = recordInventoryMovements(
    db,
    [
      {
        txId,
        itemId: outputItem.id,
        movementType: 'PRODUCTION_IN',
        qtyDelta: req.outputQty,
        unitCost,
        totalCost,
        costStatus,
        documentId: docId,
        batchId: outputBatch?.id,
        actorId: me.id,
        reason: req.note || `Sản xuất ${outputItem.name}`,
        idempotencyKey,
      },
    ],
    now,
  )
  movements.push(inMov)

  const priorKnownOut = priorOutQty ?? 0
  if (unitCost === null) {
    outputItem.averageUnitCost = null
    outputItem.costStatus = 'INCOMPLETE'
  } else if (priorKnownOut === 0) {
    outputItem.averageUnitCost = unitCost
    outputItem.costStatus = 'COMPLETE'
  } else if (priorOutCost !== null && totalCost !== null) {
    outputItem.averageUnitCost = (priorKnownOut * priorOutCost + totalCost) / (priorKnownOut + req.outputQty)
    outputItem.costStatus = 'COMPLETE'
  } else {
    outputItem.averageUnitCost = null
    outputItem.costStatus = 'INCOMPLETE'
  }

  const doc: Tables['InventoryDocuments'][number] = {
    ...metadata(docId, now),
    docType: 'PRODUCTION',
    status: 'CONFIRMED',
    docDate,
    actorId: me.id,
    note: req.note,
    lines: lineSnapshots,
    ...(recipe
      ? {
          recipeId: recipe.id,
          recipeVersion: recipe.recipeVersion,
          recipeSnapshot: recipe as unknown as Record<string, unknown>,
        }
      : {}),
    ...(req.batchCount !== undefined ? { batchCount: req.batchCount } : {}),
    outputItemId: outputItem.id,
    outputQty: req.outputQty,
    otherCost,
    totalMaterialCost: incompleteCost ? null : Math.round(totalMaterialCost),
    totalCost,
    unitCost,
    costStatus,
  }
  db.InventoryDocuments.push(doc)
  return { document: doc, movements, outputBatch }
}

const wasteInput = z.object({
  itemId: z.string().min(1),
  qty: z.number().positive(),
  mode: z.enum(['MARK_UNUSABLE', 'DISPOSE']).default('DISPOSE'),
  batchId: z.string().min(1).optional(),
  reasonCode: z
    .enum(['DAMAGED', 'EXPIRED', 'DEFECTIVE', 'DISCARDED', 'BREW_ERROR', 'INTERNAL_USE', 'OTHER'])
    .default('DEFECTIVE'),
  note: z.string().max(1000).default(''),
  evidenceUrl: z.string().max(2000).optional(),
  fromUnusable: z.boolean().optional(),
})

const wasteReviewInput = z.object({
  action: z.enum(['APPROVE', 'REJECT']),
  version: z.number().int().positive(),
  qty: z.number().positive().optional(),
  batchId: z.string().min(1).optional(),
  note: z.string().trim().max(1000).optional(),
})

export function canReviewWaste(db: Tables, me: Actor) {
  return allowed(db, me, 'ingredients.edit')
}

export function assertWasteAuthorized(db: Tables, me: Actor, body: unknown) {
  if (canReviewWaste(db, me)) return
  requireThat(
    db.Settings[0]?.staffWasteEnabled === true,
    'Chức năng nhân viên trừ thành phẩm lỗi đang tắt.',
    403,
  )
  const parsed = wasteInput.safeParse(body)
  if (!parsed.success) return
  const item = db.Ingredients.find((i) => i.id === parsed.data.itemId)
  requireThat(item, 'Không tìm thấy mặt hàng.', 404)
  requireThat(
    item.active && item.itemType === 'PREPARED_PRODUCT' && item.staffWasteAllowed === true,
    'Bạn chỉ được ghi nhận thành phẩm lỗi thuộc danh sách cho phép.',
    403,
  )
}

export function handleInventoryWaste(
  db: Tables,
  me: Actor,
  body: unknown,
  now: string,
  notifyFn: (
    db: Tables,
    employeeId: string,
    title: string,
    body: string,
    page: Tables['Notifications'][number]['page'],
    now: string,
  ) => void,
  idempotencyKey?: string,
  reviewId?: string,
) {
  let report: Tables['InventoryDocuments'][number] | undefined
  let req: z.infer<typeof wasteInput>
  if (reviewId) {
    requireThat(canReviewWaste(db, me), 'Bạn không có quyền duyệt hao hụt.', 403)
    const review = wasteReviewInput.parse(body)
    report = db.InventoryDocuments.find((entry) => entry.id === reviewId && entry.docType === 'WASTE')
    requireThat(report, 'Không tìm thấy báo cáo hao hụt.', 404)
    requireThat(
      report.status === 'PENDING_REVIEW' && report.version === review.version,
      'Báo cáo hao hụt đã được xử lý hoặc đã thay đổi.',
      409,
    )
    if (review.action === 'REJECT') {
      report.status = 'REJECTED'
      report.updatedAt = now
      report.version += 1
      if (report.actorId !== 'system')
        notifyFn(db, report.actorId, 'Hao hụt bị từ chối', review.note ?? report.note, 'work', now)
      return { document: report }
    }
    const original = wasteInput.parse(report.lines[0])
    req = {
      ...original,
      qty: review.qty ?? original.qty,
      batchId: review.batchId ?? original.batchId,
      note: review.note ?? report.note,
    }
  } else {
    assertWasteAuthorized(db, me, body)
    req = wasteInput.parse(body)
  }
  const item = db.Ingredients.find((i) => i.id === req.itemId)
  requireThat(item, 'Không tìm thấy mặt hàng.', 404)
  requireThat(item.onHandQty !== null && item.onHandQty !== undefined, 'Mặt hàng chưa xác định tồn kho.', 409)

  if (!canReviewWaste(db, me)) {
    requireThat(req.qty <= item.onHandQty, 'Số lượng báo hao hụt vượt tồn vật lý.', 409)
    const document: Tables['InventoryDocuments'][number] = {
      ...metadata(undefined, now),
      docType: 'WASTE',
      status: 'PENDING_REVIEW',
      docDate: vietnamDay(now),
      actorId: me.id,
      note: req.note,
      evidenceUrl: req.evidenceUrl,
      lines: [{ itemId: req.itemId, qty: req.qty, reasonCode: req.reasonCode, batchId: req.batchId }],
    }
    db.InventoryDocuments.push(document)
    for (const person of db.Employees.filter((entry) => entry.active && canReviewWaste(db, entry))) {
      notifyFn(db, person.id, 'Hao hụt chờ duyệt', item.name, 'work', now)
    }
    return { document }
  }

  const docId = report?.id ?? crypto.randomUUID()
  const docDate = vietnamDay(now)
  const txId = crypto.randomUUID()
  let movement: Tables['InventoryMovements'][number] | undefined

  const batch = req.batchId
    ? db.InventoryBatches.find((b) => b.id === req.batchId && b.itemId === item.id)
    : undefined
  requireThat(!req.batchId || batch, 'Không tìm thấy lô/mẻ.', 404)
  requireThat(!item.trackBatch || batch, 'Chọn lô/mẻ khi xử lý hao hụt.', 400)

  if (req.mode === 'MARK_UNUSABLE') {
    const avail = item.availableQty ?? item.onHandQty
    requireThat(req.qty <= avail, `Số lượng đánh dấu hỏng vượt tồn khả dụng (${avail}).`, 409)
    item.availableQty = Math.max(0, avail - req.qty)
    item.version += 1
    item.updatedAt = now
    if (batch) {
      requireThat(
        batch.qualityStatus === 'GOOD' && req.qty === batch.remainingQty,
        'Chỉ đánh dấu hỏng toàn bộ mẻ còn dùng được.',
        409,
      )
      batch.qualityStatus = req.reasonCode === 'EXPIRED' ? 'EXPIRED' : 'DAMAGED'
      batch.version += 1
      batch.updatedAt = now
    }
  } else {
    requireThat(req.qty <= item.onHandQty, `Số lượng đổ bỏ vượt tồn vật lý (${item.onHandQty}).`, 409)
    const fromUnusable = batch
      ? batch.qualityStatus === 'DAMAGED' || batch.qualityStatus === 'EXPIRED'
      : req.fromUnusable === true
    if (fromUnusable && !batch)
      requireThat(
        req.qty <= item.onHandQty - (item.availableQty ?? item.onHandQty),
        'Số lượng vượt tồn đã đánh dấu hỏng.',
        409,
      )
    if (batch) {
      requireThat(req.qty <= batch.remainingQty, 'Số lượng đổ bỏ vượt tồn của mẻ.', 409)
      batch.remainingQty -= req.qty
      if (batch.remainingQty === 0) batch.qualityStatus = 'DISPOSED'
      batch.version += 1
      batch.updatedAt = now
    }
    const unitCost =
      item.costStatus === 'COMPLETE' && item.averageUnitCost !== null && item.averageUnitCost !== undefined
        ? item.averageUnitCost
        : null
    const totalCost = unitCost !== null ? -Math.round(req.qty * unitCost) : null
    ;[movement] = recordInventoryMovements(
      db,
      [
        {
          txId,
          itemId: item.id,
          movementType: 'WASTE_OUT',
          qtyDelta: -req.qty,
          availableDelta: fromUnusable ? 0 : -req.qty,
          allowInactive: true,
          unitCost,
          totalCost,
          costStatus: unitCost !== null ? 'COMPLETE' : 'UNKNOWN',
          documentId: docId,
          batchId: req.batchId,
          actorId: me.id,
          reason: `${req.reasonCode}: ${req.note || 'Hao hụt'}`,
          idempotencyKey,
        },
      ],
      now,
    )
  }

  const doc: Tables['InventoryDocuments'][number] = {
    ...(report ?? metadata(docId, now)),
    ...(report ? { version: report.version + 1, updatedAt: now } : {}),
    docType: 'WASTE',
    status: 'CONFIRMED',
    docDate,
    actorId: report?.actorId ?? me.id,
    note: req.note,
    ...(req.evidenceUrl ? { evidenceUrl: req.evidenceUrl } : {}),
    lines: [
      {
        ...report?.lines[0],
        itemId: item.id,
        qty: req.qty,
        mode: req.mode,
        reasonCode: req.reasonCode,
        batchId: req.batchId,
        ...(report ? { originalQty: report.lines[0].qty, reviewedBy: me.id, reviewedAt: now } : {}),
      },
    ],
  }
  if (report) {
    Object.assign(report, doc)
    if (report.actorId !== 'system')
      notifyFn(db, report.actorId, 'Hao hụt đã được duyệt', item.name, 'work', now)
  } else db.InventoryDocuments.push(doc)

  for (const person of db.Employees.filter((e) => e.active && e.id !== me.id && allowed(db, e, 'work'))) {
    notifyFn(
      db,
      person.id,
      'Ghi nhận hao hụt kho',
      `${me.name} · ${item.name} (${req.qty} ${item.unit}) · ${req.reasonCode}`,
      'work',
      now,
    )
  }
  return { document: doc, movement }
}
