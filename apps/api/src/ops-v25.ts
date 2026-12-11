import { z } from 'zod'
import type { Actor, Tables } from '../../../packages/contracts/src/index.ts'
import { vietnamDay } from './domain.ts'
import { refreshExpiredBatches } from './production-v25.ts'
import { requireThat } from './services.ts'
import { allowed } from './views.ts'

export function buildOpsOverview(db: Tables, now: string) {
  refreshExpiredBatches(db, now)
  const nowMs = Date.parse(now)
  const soonMs = nowMs + 72 * 3600 * 1000

  const needProduce: {
    itemId: string
    name: string
    unit: string
    availableQty: number
    minimum: number
    targetQty: number
    suggestedQty: number
  }[] = []
  const needPurchase: typeof needProduce = []
  const needStockCheck: { itemId: string; name: string; unit: string }[] = []

  for (const item of db.Ingredients) {
    if (!item.active) continue
    if (item.onHandQty === null || item.onHandQty === undefined) {
      needStockCheck.push({ itemId: item.id, name: item.name, unit: item.unit })
      continue
    }
    const avail = item.availableQty ?? item.onHandQty
    if (avail <= item.minimum) {
      const target = item.targetQty ?? item.minimum
      const suggestedQty = Math.max(0, target - avail)
      const entry = {
        itemId: item.id,
        name: item.name,
        unit: item.unit,
        availableQty: avail,
        minimum: item.minimum,
        targetQty: target,
        suggestedQty,
      }
      if (item.replenishMethod === 'PRODUCE' || item.itemType === 'PREPARED_PRODUCT') {
        needProduce.push(entry)
      } else {
        needPurchase.push(entry)
      }
    }
  }

  const expiringBatches = db.InventoryBatches.filter(
    (b) =>
      b.remainingQty > 0 &&
      (b.qualityStatus === 'EXPIRED' ||
        (b.qualityStatus === 'GOOD' && b.expiresAt !== null && Date.parse(b.expiresAt) <= soonMs)),
  ).map((b) => ({
    batchId: b.id,
    itemId: b.itemId,
    itemName: db.Ingredients.find((i) => i.id === b.itemId)?.name ?? b.itemId,
    batchCode: b.batchCode,
    remainingQty: b.remainingQty,
    expiresAt: b.expiresAt,
    qualityStatus: b.qualityStatus,
  }))

  const pendingStockReviews = db.StockReportDetails.filter(
    (d) => d.reconcileStatus === 'PENDING_REVIEW',
  ).length
  const pendingAdvances = db.PayrollTransactions.filter(
    (t) => t.txType === 'ADVANCE' && (t.status === 'PENDING' || t.status === 'APPROVED'),
  ).length
  const openPayrollPeriods = db.PayrollPeriods.filter(
    (p) => p.status === 'ESTIMATED' || p.status === 'PENDING',
  ).length
  const openDisputes = db.PayrollTransactions.filter(
    (t) => t.txType === 'DISPUTE' && t.status === 'OPEN',
  ).length

  return {
    needProduce,
    needPurchase,
    needStockCheck,
    expiringBatches,
    pendingStockReviews,
    pendingAdvances,
    openPayrollPeriods,
    openDisputes,
  }
}

const aggregateInput = z.object({
  selections: z
    .array(
      z.object({
        outputItemId: z.string().min(1),
        batchCount: z.number().positive(),
      }),
    )
    .min(1)
    .max(50),
})

export function aggregateProductionMaterials(db: Tables, me: Actor, body: unknown) {
  requireThat(
    allowed(db, me, 'work') || allowed(db, me, 'ingredients.edit'),
    'Bạn không có quyền tổng hợp nhu cầu nguyên liệu.',
    403,
  )
  const req = aggregateInput.parse(body)
  const neededByItem = new Map<string, number>()

  for (const sel of req.selections) {
    const recipe = db.Recipes.find((r) => r.outputItemId === sel.outputItemId && r.active)
    requireThat(recipe, `Chưa có công thức hiệu lực cho mặt hàng (${sel.outputItemId}).`, 404)
    for (const line of recipe.ingredients) {
      const ing = db.Ingredients.find((i) => i.id === line.ingredientId)
      requireThat(ing, `Không tìm thấy nguyên liệu (${line.ingredientId}).`, 404)
      const factor =
        line.unit === ing.unit
          ? 1
          : line.unit === ing.displayUnit && ing.conversionFactor
            ? ing.conversionFactor
            : 1
      neededByItem.set(ing.id, (neededByItem.get(ing.id) ?? 0) + line.qty * factor * sel.batchCount)
    }
  }

  const materials = Array.from(neededByItem.entries()).map(([itemId, requiredQty]) => {
    const ing = db.Ingredients.find((i) => i.id === itemId)
    const avail = ing?.availableQty ?? ing?.onHandQty ?? null
    const shortageQty = avail === null ? null : Math.max(0, requiredQty - avail)
    return {
      itemId,
      name: ing?.name ?? itemId,
      unit: ing?.unit ?? '',
      requiredQty,
      availableQty: avail,
      shortageQty,
      stockUnknown: avail === null,
    }
  })

  return { materials, hasShortage: materials.some((m) => m.stockUnknown || (m.shortageQty ?? 0) > 0) }
}

export function syncOperationalAlerts(
  db: Tables,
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
  const overview = buildOpsOverview(db, now)
  const managers = db.Employees.filter(
    (e) => e.active && (allowed(db, e, 'work') || allowed(db, e, 'ingredients.edit')),
  )

  const conditions: {
    active: boolean
    title: string
    body: string
    page: Tables['Notifications'][number]['page']
  }[] = [
    {
      active: overview.needProduce.length + overview.needPurchase.length > 0,
      title: 'Đề xuất bổ sung kho V2.5',
      body: `Cần nấu: ${overview.needProduce.length} · Cần mua: ${overview.needPurchase.length}`,
      page: 'work',
    },
    {
      active: overview.expiringBatches.length > 0,
      title: 'Cảnh báo lô/mẻ sắp hoặc đã hết hạn',
      body: `Có ${overview.expiringBatches.length} mẻ cần kiểm tra/xử lý.`,
      page: 'work',
    },
    {
      active: overview.pendingStockReviews > 0,
      title: 'Kiểm kê có dòng chờ đối soát',
      body: `Có ${overview.pendingStockReviews} dòng kiểm kê cần xác nhận.`,
      page: 'work',
    },
    {
      active: overview.pendingAdvances > 0,
      title: 'Yêu cầu tạm ứng chờ xử lý',
      body: `Có ${overview.pendingAdvances} khoản tạm ứng cần duyệt/chi.`,
      page: 'shifts',
    },
  ]

  let created = 0
  let closed = 0
  for (const cond of conditions) {
    const existingUnread = db.Notifications.filter((n) => n.title === cond.title && !n.read)
    if (!cond.active) {
      for (const n of existingUnread) {
        n.read = true
        n.version += 1
        n.updatedAt = now
        closed++
      }
      continue
    }
    for (const mgr of managers) {
      const alreadyOpen = existingUnread.some((n) => n.employeeId === mgr.id)
      if (!alreadyOpen) {
        notifyFn(db, mgr.id, cond.title, cond.body, cond.page, now)
        created++
      }
    }
  }
  return { created, closed, overview }
}

const reportQuerySchema = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  group: z.string().optional(),
  itemType: z.enum(['RAW_MATERIAL', 'PREPARED_PRODUCT']).optional(),
  employeeId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
})

export function buildV25Report(
  db: Tables,
  me: Actor,
  kind: string,
  rawQuery: Record<string, string | undefined>,
  exportAll = false,
) {
  const q = reportQuerySchema.parse(rawQuery)
  const canReports = allowed(db, me, 'reports') || allowed(db, me, 'ingredients.edit')
  const canWork = canReports || allowed(db, me, 'work')
  const canPayroll = allowed(db, me, 'payroll')

  if (kind === 'inventory' || kind === 'cogs') {
    requireThat(canReports, 'Bạn không có quyền xem báo cáo kho/giá vốn.', 403)
  } else if (kind === 'movements') {
    requireThat(canWork, 'Bạn không có quyền xem sổ biến động kho.', 403)
  } else if (kind === 'payroll') {
    if (q.employeeId && q.employeeId !== me.id && !canPayroll) {
      requireThat(false, 'Bạn không có quyền xem lương nhân viên khác.', 403)
    }
  } else {
    requireThat(false, 'Loại báo cáo không hợp lệ.', 404)
  }

  const paginate = <T>(rows: T[]) => ({
    items: exportAll ? rows : rows.slice((q.page - 1) * q.limit, q.page * q.limit),
    total: rows.length,
    page: q.page,
    limit: q.limit,
  })

  if (kind === 'inventory') {
    const filtered = db.Ingredients.filter(
      (i) =>
        (!q.group || i.group === q.group) && (!q.itemType || (i.itemType ?? 'RAW_MATERIAL') === q.itemType),
    ).map((i) => ({
      id: i.id,
      name: i.name,
      group: i.group,
      itemType: i.itemType ?? 'RAW_MATERIAL',
      unit: i.unit,
      onHandQty: i.onHandQty ?? null,
      availableQty: i.availableQty ?? null,
      minimum: i.minimum,
      averageUnitCost: i.averageUnitCost ?? null,
      costStatus: i.costStatus ?? 'UNKNOWN',
      stockValue:
        i.onHandQty !== null &&
        i.onHandQty !== undefined &&
        i.averageUnitCost !== null &&
        i.averageUnitCost !== undefined
          ? Math.round(i.onHandQty * i.averageUnitCost)
          : null,
    }))
    return paginate(filtered)
  }

  if (kind === 'movements') {
    const itemsById = new Map(db.Ingredients.map((i) => [i.id, i]))
    const filtered = db.InventoryMovements.filter((m) => {
      const day = vietnamDay(m.createdAt)
      const item = itemsById.get(m.itemId)
      if (q.from && day < q.from) return false
      if (q.to && day > q.to) return false
      if (q.group && item?.group !== q.group) return false
      return true
    }).map((m) => ({
      ...m,
      itemName: itemsById.get(m.itemId)?.name ?? m.itemId,
      group: itemsById.get(m.itemId)?.group ?? '',
    }))
    return paginate(filtered)
  }

  if (kind === 'cogs') {
    const itemsById = new Map(db.Ingredients.map((i) => [i.id, i]))
    const filtered = db.InventoryDocuments.filter((d) => {
      if (d.docType !== 'PRODUCTION') return false
      if (q.from && d.docDate < q.from) return false
      if (q.to && d.docDate > q.to) return false
      const outItem = d.outputItemId ? itemsById.get(d.outputItemId) : undefined
      if (q.group && outItem?.group !== q.group) return false
      return true
    }).map((d) => ({
      id: d.id,
      docDate: d.docDate,
      outputItemId: d.outputItemId,
      outputItemName: d.outputItemId ? (itemsById.get(d.outputItemId)?.name ?? d.outputItemId) : '',
      outputQty: d.outputQty ?? null,
      totalMaterialCost: d.totalMaterialCost ?? null,
      otherCost: d.otherCost ?? 0,
      totalCost: d.totalCost ?? null,
      unitCost: d.unitCost ?? null,
      costStatus: d.costStatus ?? 'UNKNOWN',
    }))
    return paginate(filtered)
  }

  // kind === 'payroll'
  const targetEmployee = canPayroll ? q.employeeId : me.id
  const filtered = db.PayrollDetails.filter((d) => {
    if (targetEmployee && d.employeeId !== targetEmployee) return false
    if (q.from && d.date < q.from) return false
    if (q.to && d.date > q.to) return false
    return true
  })
  return paginate(filtered)
}

export function buildV25ExcelTabs(
  db: Tables,
  me: Actor,
  kind: 'inventory-v25' | 'movements' | 'cogs',
  rawQuery: Record<string, string | undefined>,
) {
  const reportKind = kind === 'inventory-v25' ? 'inventory' : kind
  const res = buildV25Report(db, me, reportKind, rawQuery, true)
  if (reportKind === 'inventory') {
    const rows = res.items as ReturnType<typeof buildV25Report>['items'] &
      {
        name: string
        group: string
        unit: string
        onHandQty: number | null
        availableQty: number | null
        averageUnitCost: number | null
        stockValue: number | null
      }[]
    return [
      {
        name: 'Tồn kho V2.5',
        rows: [
          ['Mặt hàng', 'Nhóm', 'Đơn vị', 'Tồn vật lý', 'Khả dụng', 'Đơn giá BQ', 'Giá trị tồn'],
          ...rows.map((r) => [
            r.name,
            r.group,
            r.unit,
            r.onHandQty === null ? 'Chưa xác định' : r.onHandQty,
            r.availableQty === null ? 'Chưa xác định' : r.availableQty,
            r.averageUnitCost === null ? 'Chưa xác định' : r.averageUnitCost,
            r.stockValue === null ? 'Chưa xác định' : r.stockValue,
          ]),
        ],
      },
    ]
  }
  if (reportKind === 'movements') {
    const rows = res.items as {
      createdAt: string
      itemName: string
      movementType: string
      qtyBefore: number | null
      qtyDelta: number
      qtyAfter: number
      unit: string
      reason: string
    }[]
    return [
      {
        name: 'Sổ biến động',
        rows: [
          ['Thời gian', 'Mặt hàng', 'Loại', 'Trước', 'Thay đổi', 'Sau', 'Đơn vị', 'Lý do'],
          ...rows.map((r) => [
            r.createdAt,
            r.itemName,
            r.movementType,
            r.qtyBefore === null ? 'Chưa xác định' : r.qtyBefore,
            r.qtyDelta,
            r.qtyAfter,
            r.unit,
            r.reason,
          ]),
        ],
      },
    ]
  }
  const rows = res.items as {
    docDate: string
    outputItemName: string
    outputQty: number | null
    totalMaterialCost: number | null
    otherCost: number
    totalCost: number | null
    unitCost: number | null
    costStatus: string
  }[]
  return [
    {
      name: 'Giá vốn sản xuất',
      rows: [
        [
          'Ngày',
          'Thành phẩm',
          'Sản lượng',
          'Chi phí NL',
          'Chi phí khác (ước tính)',
          'Tổng giá vốn',
          'Giá vốn đơn vị',
          'Trạng thái giá',
        ],
        ...rows.map((r) => [
          r.docDate,
          r.outputItemName,
          r.outputQty ?? 'Chưa xác định',
          r.totalMaterialCost === null ? 'Chưa xác định' : r.totalMaterialCost,
          r.otherCost,
          r.totalCost === null ? 'Chưa xác định' : r.totalCost,
          r.unitCost === null ? 'Chưa xác định' : r.unitCost,
          r.costStatus,
        ]),
      ],
    },
  ]
}
