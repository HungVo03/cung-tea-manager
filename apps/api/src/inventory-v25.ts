import { z } from 'zod'
import { inputs, type Actor, type Tables } from '../../../packages/contracts/src/index.ts'
import { classify, metadata, stockStatusFromQuantity, vietnamDay } from './domain.ts'
import { Problem, requireThat, stockReportShift } from './services.ts'
import { allowed } from './views.ts'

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

export function handleStockReportSubmission(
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
) {
  const req = inputs['stock-reports'].parse(body)
  const shift = stockReportShift(db, me, req.shiftId)
  const mode = req.reportStatus ?? 'SUBMITTED'
  const countedAt = req.countedAt ?? now

  const existing = db.StockReports.find((x) => x.shiftId === shift.id)
  if (existing) {
    requireThat(existing.reportStatus === 'DRAFT', 'Ca này đã có báo cáo nguyên liệu.', 409)
  }

  const assigned = existing?.assignedIngredientIds?.length
    ? db.Ingredients.filter((x) => existing.assignedIngredientIds?.includes(x.id))
    : db.Ingredients.filter((x) => x.active && x.staffCountEnabled !== false)

  if (mode === 'SUBMITTED') {
    requireThat(req.items.length > 0, 'Vui lòng nhập số lượng kiểm kê trước khi gửi.', 400)
    requireThat(
      req.items.length === assigned.length &&
        new Set(req.items.map((x) => x.ingredientId)).size === assigned.length &&
        req.items.every((x) => assigned.some((i) => i.id === x.ingredientId)),
      'Vui lòng báo cáo đủ các nguyên liệu đang hoạt động.',
    )
  }

  let report = existing
  if (!report) {
    report = {
      ...metadata(undefined, now),
      shiftId: shift.id,
      employeeId: me.id,
      date: shift.date,
      reportStatus: mode,
      assignedIngredientIds: assigned.map((i) => i.id),
      countedAt,
    }
    db.StockReports.push(report)
  } else {
    report.reportStatus = mode
    report.countedAt = countedAt
    report.version += 1
    report.updatedAt = now
    db.StockReportDetails = db.StockReportDetails.filter((d) => d.reportId !== report?.id)
  }

  const thresholdDefault = db.Settings[0]?.abnormalDropPercent ?? 30
  let pendingReviews = 0
  const details: Tables['StockReportDetails'][number][] = []

  for (const x of req.items) {
    const item = db.Ingredients.find((i) => i.id === x.ingredientId)
    requireThat(item, 'Không tìm thấy nguyên liệu.', 404)
    const qtyStatus = classify(x.quantity, item.minimum, true) as 'ENOUGH' | 'LOW' | 'OUT'
    const status = stockStatusFromQuantity(x.good, qtyStatus)

    let reconcileStatus: Tables['StockReportDetails'][number]['reconcileStatus']
    let movementId: string | undefined
    const refQty = item.onHandQty ?? null
    const refVersion = item.version
    const deltaQty = refQty === null ? null : x.quantity - refQty

    if (mode === 'SUBMITTED') {
      if (refQty === null) {
        reconcileStatus = 'PENDING_REVIEW'
        pendingReviews++
      } else if (x.quantity === refQty) {
        reconcileStatus = 'CONFIRMED'
      } else if (x.quantity < refQty) {
        const dropPct = ((refQty - x.quantity) / Math.max(refQty, 1)) * 100
        const threshold = item.abnormalDropPercent ?? thresholdDefault
        if (dropPct <= threshold) {
          const [mov] = recordInventoryMovements(
            db,
            [
              {
                txId: crypto.randomUUID(),
                itemId: item.id,
                movementType: 'STOCKTAKE_ADJUSTMENT',
                qtyDelta: x.quantity - refQty,
                documentId: report.id,
                actorId: me.id,
                reason: `Kiểm kê đầu ca ${shift.name} (${shift.date})`,
              },
            ],
            now,
          )
          movementId = mov.id
          reconcileStatus = 'AUTO_APPLIED'
        } else {
          reconcileStatus = 'PENDING_REVIEW'
          pendingReviews++
        }
      } else {
        reconcileStatus = 'PENDING_REVIEW'
        pendingReviews++
      }
    }

    const detail: Tables['StockReportDetails'][number] = {
      ...metadata(undefined, now),
      reportId: report.id,
      ...x,
      status,
      quantityStatus: qtyStatus,
      referenceQty: refQty,
      referenceVersion: refVersion,
      deltaQty,
      ...(reconcileStatus ? { reconcileStatus } : {}),
      ...(movementId ? { movementId } : {}),
    }
    db.StockReportDetails.push(detail)
    details.push(detail)
  }

  if (mode === 'SUBMITTED') {
    report.reportStatus = pendingReviews > 0 ? 'SUBMITTED' : 'RECONCILED'
    const alerts = details.filter((x) => x.status !== 'ENOUGH').length
    const summaryParts = [
      alerts ? `${alerts} mặt hàng cần chú ý` : 'Kho đủ',
      ...(pendingReviews ? [`${pendingReviews} dòng chờ xác nhận`] : []),
    ]
    for (const person of db.Employees.filter((e) => e.active && e.id !== me.id && allowed(db, e, 'work'))) {
      notifyFn(
        db,
        person.id,
        alerts || pendingReviews ? 'Cảnh báo nguyên liệu' : 'Báo cáo nguyên liệu mới',
        `${shift.name} · ${summaryParts.join(' · ')}`,
        'work',
        now,
      )
    }
  }

  return { report, details, alerts: details.filter((x) => x.status !== 'ENOUGH').length, pendingReviews }
}

const reviewInput = z.object({
  action: z.enum(['APPROVE', 'RECOUNT', 'REJECT']),
  confirmInterimTransactions: z.boolean().optional(),
  note: z.string().max(1000).optional(),
})

export function handleStockReportReview(
  db: Tables,
  me: Actor,
  detailId: string | undefined,
  body: unknown,
  now: string,
) {
  requireThat(
    allowed(db, me, 'ingredients.edit') || allowed(db, me, 'work.review'),
    'Bạn không có quyền đối soát kiểm kê.',
    403,
  )
  const detail = db.StockReportDetails.find((d) => d.id === detailId)
  requireThat(detail, 'Không tìm thấy dòng kiểm kê.', 404)
  requireThat(
    !detail.movementId &&
      detail.reconcileStatus !== 'AUTO_APPLIED' &&
      detail.reconcileStatus !== 'APPROVED' &&
      detail.reconcileStatus !== 'CONFIRMED',
    'Dòng kiểm kê này đã được xử lý, không thể áp dụng lại.',
    409,
  )
  const report = db.StockReports.find((r) => r.id === detail.reportId)
  requireThat(report, 'Không tìm thấy báo cáo kiểm kê.', 404)
  const item = db.Ingredients.find((i) => i.id === detail.ingredientId)
  requireThat(item, 'Không tìm thấy nguyên liệu.', 404)

  const req = reviewInput.parse(body)
  if (req.action === 'APPROVE') {
    const countedAt = report.countedAt ?? report.createdAt
    const hasInterim =
      db.InventoryMovements.some((m) => m.itemId === item.id && m.createdAt > countedAt) ||
      (detail.referenceVersion !== undefined && item.version !== detail.referenceVersion)
    if (hasInterim && !req.confirmInterimTransactions) {
      throw new Problem(
        409,
        'INTERIM_TRANSACTIONS',
        `Đã có giao dịch phát sinh trên "${item.name}" sau thời điểm đếm. Hãy xác nhận đã tính gộp giao dịch mới hoặc yêu cầu đếm lại.`,
      )
    }
    const currentOnHand = item.onHandQty ?? null
    const movementType = currentOnHand === null ? 'OPENING_BALANCE' : 'STOCKTAKE_ADJUSTMENT'
    const qtyDelta = currentOnHand === null ? detail.quantity : detail.quantity - currentOnHand
    if (qtyDelta !== 0 || currentOnHand === null) {
      const [mov] = recordInventoryMovements(
        db,
        [
          {
            txId: crypto.randomUUID(),
            itemId: item.id,
            movementType,
            qtyDelta,
            documentId: report.id,
            actorId: me.id,
            reason: req.note ?? `Duyệt kiểm kê (${report.date})`,
          },
        ],
        now,
      )
      detail.movementId = mov.id
    }
    detail.reconcileStatus = 'APPROVED'
  } else {
    detail.reconcileStatus = req.action === 'RECOUNT' ? 'RECOUNT_REQUIRED' : 'REJECTED'
    if (req.note) detail.note = req.note
  }

  detail.reviewedBy = me.id
  detail.reviewedAt = now
  detail.version += 1
  detail.updatedAt = now

  const remainingPending = db.StockReportDetails.some(
    (d) => d.reportId === report.id && d.reconcileStatus === 'PENDING_REVIEW',
  )
  if (!remainingPending) {
    report.reportStatus = 'RECONCILED'
    report.reviewedBy = me.id
    report.reviewedAt = now
    report.version += 1
    report.updatedAt = now
  }

  return { detail, report }
}
