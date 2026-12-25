import { z } from 'zod'
import {
  inputs,
  stockTemplateOpensAt,
  type Actor,
  type Tables,
} from '../../../packages/contracts/src/index.ts'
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

    if (entry.movementType === 'STOCKTAKE_ADJUSTMENT' && item.trackBatch && !entry.batchId) {
      for (const b of db.InventoryBatches) {
        if (b.itemId === item.id && b.qualityStatus === 'GOOD' && b.remainingQty > 0) {
          b.allocationConfidence = 'ESTIMATED'
          b.updatedAt = now
        }
      }
    }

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

  const templates = db.Settings[0]?.stockCountTemplates ?? []
  const template = templates.find((entry) => entry.id === req.templateId)
  if (templates.length || req.templateId) {
    requireThat(template, 'Vui lòng chọn mẫu kiểm kê hợp lệ.', 400)
    const opensAt = stockTemplateOpensAt(template, shift)
    requireThat(now >= opensAt, `Mẫu ${template.name} mở lúc ${template.openTime}.`, 409)
  }
  const existing = db.StockReports.find(
    (x) => x.shiftId === shift.id && x.employeeId === me.id && x.templateId === req.templateId,
  )
  if (existing) {
    requireThat(existing.reportStatus === 'DRAFT', 'Ca này đã có báo cáo nguyên liệu.', 409)
    requireThat(
      !db.StockReportDetails.some(
        (line) =>
          line.reportId === existing.id &&
          ['APPROVED', 'CONFIRMED', 'AUTO_APPLIED', 'PENDING_REVIEW'].includes(line.reconcileStatus ?? ''),
      ),
      'Báo cáo cũ có món đã xử lý; liên hệ quản lý để đối soát.',
      409,
    )
  }

  const assigned = existing?.assignedIngredientIds?.length
    ? db.Ingredients.filter((x) => existing.assignedIngredientIds?.includes(x.id))
    : template
      ? db.Ingredients.filter((x) => x.active && template.ingredientIds.includes(x.id)).sort(
          (a, b) => template.ingredientIds.indexOf(a.id) - template.ingredientIds.indexOf(b.id),
        )
      : db.Ingredients.filter((x) => x.active && x.staffCountEnabled !== false).sort(
          (a, b) => (a.order ?? 99999) - (b.order ?? 99999),
        )

  if (template && !existing?.assignedIngredientIds?.length) {
    requireThat(
      assigned.length === template.ingredientIds.length,
      'Mẫu có nguyên liệu không còn hoạt động; liên hệ chủ quán cập nhật.',
      409,
    )
  }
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
      reviewMode: 'REPORT',
      assignedIngredientIds: assigned.map((i) => i.id),
      ...(template ? { templateId: template.id, templateName: template.name } : {}),
      countedAt,
    }
    db.StockReports.push(report)
  } else {
    report.reportStatus = mode
    report.reviewMode = 'REPORT'
    report.countedAt = countedAt
    report.version += 1
    report.updatedAt = now
    db.StockReportDetails = db.StockReportDetails.filter((d) => d.reportId !== report?.id)
  }

  const details: Tables['StockReportDetails'][number][] = []
  for (const x of req.items) {
    const item = db.Ingredients.find((i) => i.id === x.ingredientId)
    requireThat(
      item && assigned.some((entry) => entry.id === item.id),
      'Mặt hàng không thuộc danh sách kiểm kê.',
      400,
    )
    const qtyStatus = classify(x.quantity, item.minimum, true) as 'ENOUGH' | 'LOW' | 'OUT'
    const status = stockStatusFromQuantity(x.good, qtyStatus)
    const refQty = item.onHandQty ?? null
    const refVersion = item.version
    const deltaQty = refQty === null ? null : x.quantity - refQty
    const detail: Tables['StockReportDetails'][number] = {
      ...metadata(undefined, now),
      reportId: report.id,
      ...x,
      status,
      quantityStatus: qtyStatus,
      referenceQty: refQty,
      referenceVersion: refVersion,
      deltaQty,
      ...(mode === 'SUBMITTED' ? { reconcileStatus: 'PENDING_REVIEW' as const } : {}),
    }
    db.StockReportDetails.push(detail)
    details.push(detail)
  }

  const pendingReviews = mode === 'SUBMITTED' ? details.length : 0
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
        alerts ? 'Cảnh báo nguyên liệu' : 'Báo cáo nguyên liệu mới',
        `${me.name} · ${shift.name}${template ? ` · ${template.name}` : ''} · ${summaryParts.join(' · ')}`,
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

  requireThat(report.reviewMode !== 'REPORT', 'Kiểm kê này phải được duyệt toàn bộ báo cáo.', 409)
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

const reportReviewInput = z.object({
  action: z.enum(['APPROVE', 'RECOUNT']),
  version: z.number().int().positive(),
  note: z.string().trim().max(1000).default(''),
  confirmInterimTransactions: z.boolean().optional(),
  lines: z
    .array(
      z.object({
        id: z.string().min(1),
        quantity: z.number().nonnegative(),
        itemVersion: z.number().int().positive(),
      }),
    )
    .default([]),
})

export function reviewWholeStockReport(
  db: Tables,
  me: Actor,
  reportId: string | undefined,
  body: unknown,
  now: string,
) {
  requireThat(
    allowed(db, me, 'ingredients.edit') || allowed(db, me, 'work.review'),
    'Bạn không có quyền đối soát kiểm kê.',
    403,
  )
  const req = reportReviewInput.parse(body)
  const report = db.StockReports.find((entry) => entry.id === reportId)
  requireThat(report, 'Không tìm thấy báo cáo kiểm kê.', 404)
  requireThat(
    report.reportStatus === 'SUBMITTED' && report.version === req.version,
    'Báo cáo đã thay đổi hoặc đã được xử lý.',
    409,
  )
  const details = db.StockReportDetails.filter(
    (line) => line.reportId === report.id && line.reconcileStatus === 'PENDING_REVIEW',
  )
  requireThat(details.length > 0, 'Không còn dòng kiểm kê chờ duyệt.', 409)

  if (req.action === 'RECOUNT') {
    requireThat(req.note, 'Nhập lý do yêu cầu đếm lại.', 400)
    requireThat(
      details.length === db.StockReportDetails.filter((line) => line.reportId === report.id).length,
      'Báo cáo cũ có dòng đã áp dụng. Hãy xử lý các dòng còn lại bằng mục đối soát cũ.',
      409,
    )
    for (const line of details) line.reconcileStatus = 'RECOUNT_REQUIRED'
    report.reportStatus = 'DRAFT'
  } else {
    requireThat(
      req.lines.length === details.length &&
        new Set(req.lines.map((line) => line.id)).size === details.length,
      'Cần xác nhận đủ các dòng chờ duyệt.',
      400,
    )
    const adjustments = details.map((detail) => {
      const line = req.lines.find((entry) => entry.id === detail.id)
      const item = db.Ingredients.find((entry) => entry.id === detail.ingredientId)
      requireThat(line && item, 'Không tìm thấy dòng kiểm kê hoặc mặt hàng.', 404)
      requireThat(item.version === line.itemVersion, 'Tồn kho vừa thay đổi. Mở lại báo cáo để đối soát.', 409)
      const hasInterim =
        (detail.referenceVersion !== undefined && detail.referenceVersion !== item.version) ||
        db.InventoryMovements.some(
          (movement) =>
            movement.itemId === item.id && movement.createdAt > (report.countedAt ?? report.createdAt),
        )
      requireThat(
        !hasInterim || req.confirmInterimTransactions,
        'Có giao dịch phát sinh sau kiểm kê. Hãy đối soát trước khi duyệt.',
        409,
      )
      requireThat(
        line.quantity === detail.quantity || req.note,
        'Nhập lý do khi sửa số lượng nhân viên đã đếm.',
        400,
      )
      return { detail, item, quantity: line.quantity }
    })
    const txId = crypto.randomUUID()
    for (const { detail, item, quantity } of adjustments) {
      if (item.onHandQty == null || item.onHandQty !== quantity) {
        const [movement] = recordInventoryMovements(
          db,
          [
            {
              txId,
              itemId: item.id,
              actorId: me.id,
              documentId: report.id,
              allowInactive: true,
              movementType: item.onHandQty == null ? 'OPENING_BALANCE' : 'STOCKTAKE_ADJUSTMENT',
              qtyDelta: quantity - (item.onHandQty ?? 0),
              reason: req.note || 'Duyệt kiểm kê đầu ca',
            },
          ],
          now,
        )
        detail.movementId = movement.id
      }
      detail.confirmedQuantity = quantity
      detail.reconcileStatus = 'APPROVED'
    }
    report.reportStatus = 'RECONCILED'
  }
  for (const line of details) {
    line.reviewedBy = me.id
    line.reviewedAt = now
    line.version += 1
    line.updatedAt = now
  }
  report.reviewedBy = me.id
  report.reviewedAt = now
  report.version += 1
  report.updatedAt = now
  return { report, details, reason: req.note }
}

const receiptLineInput = z.object({
  itemId: z.string().min(1),
  qty: z.number().positive(),
  unit: z.string().trim().min(1),
  unitPrice: z.number().nonnegative().nullable().optional(),
  totalPrice: z.number().nonnegative().nullable().optional(),
  batchCode: z.string().trim().min(1).max(80).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  confirmOpeningZero: z.boolean().optional(),
})

const receiptInput = z.object({
  supplier: z.string().max(150).optional(),
  note: z.string().max(1000).default(''),
  evidenceUrl: z.string().max(2000).optional(),
  docDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  status: z.enum(['DRAFT', 'CONFIRMED']).default('DRAFT'),
  lines: z.array(receiptLineInput).min(1).max(200),
})

export function handleInventoryReceipt(
  db: Tables,
  me: Actor,
  method: 'POST' | 'PATCH',
  id: string | undefined,
  body: unknown,
  now: string,
  idempotencyKey?: string,
) {
  requireThat(allowed(db, me, 'ingredients.edit'), 'Bạn không có quyền nhập kho.', 403)
  const req = receiptInput.parse(body)
  const docDate = req.docDate ?? vietnamDay(now)

  // Validate all lines up-front so an invalid line never causes partial mutation
  const preparedLines = req.lines.map((line) => {
    const item = db.Ingredients.find((i) => i.id === line.itemId)
    requireThat(item, `Không tìm thấy mặt hàng (${line.itemId}).`, 404)
    requireThat(item.active, `Mặt hàng "${item.name}" đã ngừng hoạt động.`, 409)
    let factor = 1
    if (line.unit !== item.unit) {
      if (line.unit === item.displayUnit && item.conversionFactor && item.conversionFactor > 0) {
        factor = item.conversionFactor
      } else {
        throw new Problem(400, 'UNIT_MISMATCH', `Đơn vị "${line.unit}" không hợp lệ cho "${item.name}".`)
      }
    }
    const baseQty = line.qty * factor
    if (
      req.status === 'CONFIRMED' &&
      (item.onHandQty === null || item.onHandQty === undefined) &&
      !line.confirmOpeningZero
    ) {
      throw new Problem(
        409,
        'UNKNOWN_STOCK',
        `Mặt hàng "${item.name}" chưa xác định tồn đầu kỳ. Cần xác nhận tồn đầu hoặc confirmOpeningZero.`,
      )
    }
    const hasTotal = line.totalPrice !== undefined && line.totalPrice !== null
    const hasUnit = line.unitPrice !== undefined && line.unitPrice !== null
    const lineTotalCost = hasTotal
      ? Math.round(line.totalPrice ?? 0)
      : hasUnit
        ? Math.round(line.qty * (line.unitPrice ?? 0))
        : null
    const baseUnitCost = lineTotalCost !== null ? lineTotalCost / baseQty : null
    return { line, item, baseQty, lineTotalCost, baseUnitCost }
  })

  let doc: Tables['InventoryDocuments'][number]
  if (method === 'PATCH') {
    const existing = db.InventoryDocuments.find((d) => d.id === id && d.docType === 'STOCK_IN')
    requireThat(existing, 'Không tìm thấy phiếu nhập.', 404)
    requireThat(existing.status === 'DRAFT', 'Chỉ sửa được phiếu nhập ở trạng thái nháp.', 409)
    existing.supplier = req.supplier
    existing.note = req.note
    existing.docDate = docDate
    existing.lines = req.lines as unknown as Record<string, unknown>[]
    existing.version += 1
    existing.updatedAt = now
    doc = existing
  } else {
    doc = {
      ...metadata(undefined, now),
      docType: 'STOCK_IN',
      status: 'DRAFT',
      docDate,
      actorId: me.id,
      ...(req.supplier ? { supplier: req.supplier } : {}),
      note: req.note,
      ...(req.evidenceUrl ? { evidenceUrl: req.evidenceUrl } : {}),
      lines: req.lines as unknown as Record<string, unknown>[],
    }
    db.InventoryDocuments.push(doc)
  }

  if (req.status === 'DRAFT') {
    return { document: doc, movements: [], batches: [] }
  }

  return commitReceiptDocument(db, me, doc, preparedLines, now, idempotencyKey)
}

export function confirmInventoryReceipt(
  db: Tables,
  me: Actor,
  id: string | undefined,
  now: string,
  idempotencyKey?: string,
) {
  requireThat(allowed(db, me, 'ingredients.edit'), 'Bạn không có quyền xác nhận phiếu nhập.', 403)
  const doc = db.InventoryDocuments.find((d) => d.id === id && d.docType === 'STOCK_IN')
  requireThat(doc, 'Không tìm thấy phiếu nhập.', 404)
  requireThat(doc.status === 'DRAFT', 'Phiếu nhập đã được xác nhận trước đó.', 409)

  const parsedLines = z.array(receiptLineInput).min(1).parse(doc.lines)
  const preparedLines = parsedLines.map((line) => {
    const item = db.Ingredients.find((i) => i.id === line.itemId)
    requireThat(item, `Không tìm thấy mặt hàng (${line.itemId}).`, 404)
    requireThat(item.active, `Mặt hàng "${item.name}" đã ngừng hoạt động.`, 409)
    let factor = 1
    if (line.unit !== item.unit) {
      if (line.unit === item.displayUnit && item.conversionFactor && item.conversionFactor > 0) {
        factor = item.conversionFactor
      } else {
        throw new Problem(400, 'UNIT_MISMATCH', `Đơn vị "${line.unit}" không hợp lệ cho "${item.name}".`)
      }
    }
    const baseQty = line.qty * factor
    if ((item.onHandQty === null || item.onHandQty === undefined) && !line.confirmOpeningZero) {
      throw new Problem(
        409,
        'UNKNOWN_STOCK',
        `Mặt hàng "${item.name}" chưa xác định tồn đầu kỳ. Cần xác nhận tồn đầu hoặc confirmOpeningZero.`,
      )
    }
    const hasTotal = line.totalPrice !== undefined && line.totalPrice !== null
    const hasUnit = line.unitPrice !== undefined && line.unitPrice !== null
    const lineTotalCost = hasTotal
      ? Math.round(line.totalPrice ?? 0)
      : hasUnit
        ? Math.round(line.qty * (line.unitPrice ?? 0))
        : null
    const baseUnitCost = lineTotalCost !== null ? lineTotalCost / baseQty : null
    return { line, item, baseQty, lineTotalCost, baseUnitCost }
  })

  return commitReceiptDocument(db, me, doc, preparedLines, now, idempotencyKey)
}

function commitReceiptDocument(
  db: Tables,
  me: Actor,
  doc: Tables['InventoryDocuments'][number],
  preparedLines: {
    line: z.infer<typeof receiptLineInput>
    item: Tables['Ingredients'][number]
    baseQty: number
    lineTotalCost: number | null
    baseUnitCost: number | null
  }[],
  now: string,
  idempotencyKey?: string,
) {
  const txId = crypto.randomUUID()
  const movements: Tables['InventoryMovements'][number][] = []
  const batches: Tables['InventoryBatches'][number][] = []
  let docHasIncompleteCost = false
  let docTotalCost = 0

  for (const { line, item, baseQty, lineTotalCost, baseUnitCost } of preparedLines) {
    const priorQty = item.onHandQty ?? null
    const priorKnownQty = priorQty ?? 0
    const priorCost = item.averageUnitCost ?? null

    if (priorQty === null && line.confirmOpeningZero) {
      const [openMov] = recordInventoryMovements(
        db,
        [
          {
            txId,
            itemId: item.id,
            movementType: 'OPENING_BALANCE',
            qtyDelta: 0,
            documentId: doc.id,
            actorId: me.id,
            reason: 'Xác nhận tồn đầu 0 khi nhập kho',
            idempotencyKey,
          },
        ],
        now,
      )
      movements.push(openMov)
    }

    let nextCostStatus: Tables['Ingredients'][number]['costStatus'] = 'INCOMPLETE'
    let nextAvgCost: number | null = item.averageUnitCost ?? null
    if (baseUnitCost === null) {
      docHasIncompleteCost = true
      nextCostStatus = priorKnownQty === 0 && priorCost === null ? 'UNKNOWN' : 'INCOMPLETE'
      nextAvgCost = null
    } else if (priorKnownQty === 0) {
      nextAvgCost = baseUnitCost
      nextCostStatus = 'COMPLETE'
    } else if (priorCost !== null) {
      nextAvgCost = (priorKnownQty * priorCost + baseQty * baseUnitCost) / (priorKnownQty + baseQty)
      nextCostStatus = 'COMPLETE'
    } else {
      docHasIncompleteCost = true
      nextCostStatus = 'INCOMPLETE'
      nextAvgCost = null
    }

    let batchId: string | undefined
    if (item.trackBatch) {
      const expiresAt =
        line.expiresAt !== undefined
          ? line.expiresAt
          : item.defaultShelfLifeHours
            ? new Date(Date.parse(now) + item.defaultShelfLifeHours * 3600 * 1000).toISOString()
            : null
      const batch: Tables['InventoryBatches'][number] = {
        ...metadata(undefined, now),
        itemId: item.id,
        batchCode: line.batchCode ?? `NHAP-${doc.docDate.replaceAll('-', '')}-${batches.length + 1}`,
        sourceType: 'STOCK_IN',
        sourceDocumentId: doc.id,
        receivedAt: now,
        expiresAt,
        initialQty: baseQty,
        remainingQty: baseQty,
        qualityStatus: 'GOOD',
        unitCost: baseUnitCost,
        costStatus: baseUnitCost !== null ? 'COMPLETE' : 'UNKNOWN',
        allocationConfidence: 'VERIFIED',
        note: doc.note,
      }
      db.InventoryBatches.push(batch)
      batches.push(batch)
      batchId = batch.id
    }

    const [mov] = recordInventoryMovements(
      db,
      [
        {
          txId,
          itemId: item.id,
          movementType: 'STOCK_IN',
          qtyDelta: baseQty,
          unitCost: baseUnitCost,
          totalCost: lineTotalCost,
          costStatus: baseUnitCost !== null ? 'COMPLETE' : 'UNKNOWN',
          documentId: doc.id,
          batchId,
          actorId: me.id,
          reason: doc.note || `Nhập kho (${doc.docDate})`,
          idempotencyKey,
        },
      ],
      now,
    )
    movements.push(mov)

    item.averageUnitCost = nextAvgCost
    item.costStatus = nextCostStatus
    if (lineTotalCost !== null) docTotalCost += lineTotalCost
  }

  doc.status = 'CONFIRMED'
  doc.totalCost = docHasIncompleteCost ? null : Math.round(docTotalCost)
  doc.costStatus = docHasIncompleteCost ? 'INCOMPLETE' : 'COMPLETE'
  doc.version += 1
  doc.updatedAt = now
  return { document: doc, movements, batches }
}
