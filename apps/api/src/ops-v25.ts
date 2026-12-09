import { z } from 'zod'
import type { Actor, Tables } from '../../../packages/contracts/src/index.ts'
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
