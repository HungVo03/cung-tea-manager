import { z } from 'zod'
import type { Actor, Tables } from '../../../packages/contracts/src/index.ts'
import { metadata, vietnamDay } from './domain.ts'
import { Problem, requireThat } from './services.ts'

export type MovementEntry = {
  txId: string
  itemId: string
  movementType: Tables['InventoryMovements'][number]['movementType']
  qtyDelta: number
  availableDelta?: number
  expectedVersion?: number
  allowInactive?: boolean
  unitCost?: number | null
  totalCost?: number | null
  costStatus?: Tables['InventoryMovements'][number]['costStatus']
  documentId?: string
  batchId?: string
  referenceMovementId?: string
  actorId: string
  reason: string
  idempotencyKey?: string
}

export function recordInventoryMovements(
  db: Tables,
  entries: MovementEntry[],
  now: string,
): Tables['InventoryMovements'][number][] {
  const created: Tables['InventoryMovements'][number][] = []
  for (const entry of entries) {
    const item = db.Ingredients.find((i) => i.id === entry.itemId)
    requireThat(item, `Không tìm thấy mặt hàng (${entry.itemId}).`, 404)
    if (!entry.allowInactive) {
      requireThat(item.active, `Mặt hàng "${item.name}" đã ngừng hoạt động.`, 409)
    }
    if (entry.expectedVersion !== undefined) {
      requireThat(
        item.version === entry.expectedVersion,
        `Dữ liệu mặt hàng "${item.name}" đã thay đổi. Hãy tải lại và thử lại.`,
        409,
      )
    }
    const qtyBefore = item.onHandQty ?? null
    if (entry.movementType === 'OPENING_BALANCE') {
      requireThat(qtyBefore === null, `Mặt hàng "${item.name}" đã khởi tạo tồn đầu kỳ.`, 409)
      requireThat(entry.qtyDelta >= 0, 'Số lượng tồn đầu kỳ không được âm.', 400)
    } else if (qtyBefore === null) {
      throw new Problem(
        409,
        'UNKNOWN_STOCK',
        `Mặt hàng "${item.name}" chưa xác định tồn đầu kỳ. Hãy xác nhận tồn đầu kỳ trước.`,
      )
    }
    const qtyAfter = (qtyBefore ?? 0) + entry.qtyDelta
    requireThat(qtyAfter >= 0, `Không đủ tồn kho "${item.name}" (tồn không được âm).`, 409)

    const availBefore = item.availableQty ?? qtyBefore ?? 0
    const availDelta = entry.availableDelta ?? entry.qtyDelta
    const availAfter = Math.max(0, Math.min(qtyAfter, availBefore + availDelta))

    item.onHandQty = qtyAfter
    item.availableQty = availAfter
    item.version += 1
    item.updatedAt = now

    const movement: Tables['InventoryMovements'][number] = {
      ...metadata(undefined, now),
      txId: entry.txId,
      itemId: item.id,
      movementType: entry.movementType,
      qtyBefore,
      qtyDelta: entry.qtyDelta,
      qtyAfter,
      unit: item.unit,
      unitCost: entry.unitCost ?? null,
      totalCost: entry.totalCost ?? null,
      costStatus:
        entry.costStatus ??
        (entry.unitCost !== undefined && entry.unitCost !== null ? 'COMPLETE' : 'UNKNOWN'),
      ...(entry.documentId ? { documentId: entry.documentId } : {}),
      ...(entry.batchId ? { batchId: entry.batchId } : {}),
      ...(entry.referenceMovementId ? { referenceMovementId: entry.referenceMovementId } : {}),
      actorId: entry.actorId,
      reason: entry.reason,
      ...(entry.idempotencyKey ? { idempotencyKey: entry.idempotencyKey } : {}),
    }
    db.InventoryMovements.push(movement)
    created.push(movement)
  }
  return created
}

export const adjustmentInput = z.object({
  itemId: z.string().min(1),
  movementType: z.enum(['OPENING_BALANCE', 'ADJUSTMENT']).default('ADJUSTMENT'),
  qtyDelta: z.number().finite(),
  expectedVersion: z.number().int().positive().optional(),
  unitCost: z.number().nonnegative().nullable().optional(),
  reason: z.string().trim().min(1).max(1000),
})

export const reversalInput = z.object({
  movementId: z.string().min(1),
  expectedVersion: z.number().int().positive().optional(),
  reason: z.string().trim().min(1).max(1000),
})

export function handleInventoryAdjustment(
  db: Tables,
  me: Actor,
  body: unknown,
  now: string,
  idempotencyKey?: string,
) {
  const req = adjustmentInput.parse(body)
  const txId = crypto.randomUUID()
  const docId = crypto.randomUUID()
  const doc: Tables['InventoryDocuments'][number] = {
    ...metadata(docId, now),
    docType: req.movementType === 'OPENING_BALANCE' ? 'OPENING_BALANCE' : 'ADJUSTMENT',
    status: 'CONFIRMED',
    docDate: vietnamDay(now),
    actorId: me.id,
    note: req.reason,
    lines: [{ itemId: req.itemId, qtyDelta: req.qtyDelta, unitCost: req.unitCost ?? null }],
  }
  const [movement] = recordInventoryMovements(
    db,
    [
      {
        txId,
        itemId: req.itemId,
        movementType: req.movementType,
        qtyDelta: req.qtyDelta,
        expectedVersion: req.expectedVersion,
        allowInactive: req.movementType === 'ADJUSTMENT',
        unitCost: req.unitCost ?? null,
        totalCost:
          req.unitCost !== undefined && req.unitCost !== null
            ? Math.round(req.qtyDelta * req.unitCost)
            : null,
        costStatus: req.unitCost !== undefined && req.unitCost !== null ? 'COMPLETE' : 'UNKNOWN',
        documentId: docId,
        actorId: me.id,
        reason: req.reason,
        idempotencyKey,
      },
    ],
    now,
  )
  if (req.movementType === 'OPENING_BALANCE' && req.unitCost !== undefined && req.unitCost !== null) {
    const item = db.Ingredients.find((i) => i.id === req.itemId)
    if (item) {
      item.averageUnitCost = req.unitCost
      item.costStatus = 'COMPLETE'
    }
  }
  db.InventoryDocuments.push(doc)
  return { document: doc, movement }
}

export function handleInventoryReversal(
  db: Tables,
  me: Actor,
  body: unknown,
  now: string,
  idempotencyKey?: string,
) {
  const req = reversalInput.parse(body)
  const target = db.InventoryMovements.find((m) => m.id === req.movementId)
  requireThat(target, 'Không tìm thấy bút toán gốc cần đảo.', 404)
  requireThat(target.movementType !== 'REVERSAL', 'Không thể đảo một bút toán đã là đảo.', 409)
  requireThat(
    !db.InventoryMovements.some((m) => m.referenceMovementId === target.id && m.movementType === 'REVERSAL'),
    'Bút toán này đã được đảo trước đó.',
    409,
  )
  if (target.documentId) {
    const linkedBatches = db.InventoryBatches.filter((b) => b.sourceDocumentId === target.documentId)
    if (linkedBatches.some((b) => b.remainingQty < b.initialQty)) {
      throw new Problem(
        409,
        'CONSUMED_DEPENDENCY',
        'Không thể đảo giao dịch vì lô/mẻ đã được tiêu thụ. Hãy dùng phiếu điều chỉnh có kiểm soát.',
      )
    }
  }
  const item = db.Ingredients.find((i) => i.id === target.itemId)
  requireThat(item, 'Không tìm thấy mặt hàng.', 404)
  const delta = -target.qtyDelta
  if ((item.onHandQty ?? 0) + delta < 0) {
    throw new Problem(
      409,
      'CONSUMED_DEPENDENCY',
      'Không thể đảo giao dịch vì hàng đã được tiêu thụ (tồn sẽ bị âm). Hãy dùng phiếu điều chỉnh có kiểm soát.',
    )
  }
  const txId = crypto.randomUUID()
  const docId = crypto.randomUUID()
  const doc: Tables['InventoryDocuments'][number] = {
    ...metadata(docId, now),
    docType: 'REVERSAL',
    status: 'CONFIRMED',
    docDate: vietnamDay(now),
    actorId: me.id,
    note: req.reason,
    lines: [{ referenceMovementId: target.id, itemId: target.itemId, qtyDelta: delta }],
    ...(target.documentId ? { referenceDocumentId: target.documentId } : {}),
  }
  const [movement] = recordInventoryMovements(
    db,
    [
      {
        txId,
        itemId: target.itemId,
        movementType: 'REVERSAL',
        qtyDelta: delta,
        expectedVersion: req.expectedVersion,
        allowInactive: true,
        unitCost: target.unitCost,
        totalCost: target.totalCost !== null ? -target.totalCost : null,
        costStatus: target.costStatus,
        documentId: docId,
        referenceMovementId: target.id,
        actorId: me.id,
        reason: req.reason,
        idempotencyKey,
      },
    ],
    now,
  )
  if (target.documentId) {
    const origDoc = db.InventoryDocuments.find((d) => d.id === target.documentId)
    if (origDoc) {
      origDoc.status = 'REVERSED'
      origDoc.version += 1
      origDoc.updatedAt = now
    }
  }
  db.InventoryDocuments.push(doc)
  return { document: doc, movement }
}

export function reconcileInventoryCache(db: Tables) {
  const ledgerSum = new Map<string, number>()
  const hasMovements = new Set<string>()
  for (const m of db.InventoryMovements) {
    hasMovements.add(m.itemId)
    ledgerSum.set(m.itemId, (ledgerSum.get(m.itemId) ?? 0) + m.qtyDelta)
  }
  const mismatches: {
    itemId: string
    name: string
    cachedOnHand: number | null
    ledgerOnHand: number | null
    delta: number
  }[] = []
  for (const item of db.Ingredients) {
    const cached = item.onHandQty ?? null
    const ledger = hasMovements.has(item.id) ? (ledgerSum.get(item.id) ?? 0) : null
    if (cached !== ledger) {
      mismatches.push({
        itemId: item.id,
        name: item.name,
        cachedOnHand: cached,
        ledgerOnHand: ledger,
        delta: (cached ?? 0) - (ledger ?? 0),
      })
    }
  }
  return { ok: mismatches.length === 0, checked: db.Ingredients.length, mismatches }
}
