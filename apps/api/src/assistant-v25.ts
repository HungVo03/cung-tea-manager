import type { Actor, Tables } from '../../../packages/contracts/src/index.ts'
import { vietnamDay } from './domain.ts'
import { buildOpsOverview, buildV25Report } from './ops-v25.ts'
import { requireThat } from './services.ts'
import { allowed } from './views.ts'

export type AssistantLink = {
  label: string
  route: string
}

export type AssistantProviderInput = {
  sanitizedQuestion: string
  aggregatedContext: Record<string, unknown>
}

export type AssistantProvider = (input: AssistantProviderInput) => Promise<string>

export type AssistantQueryResponse = {
  answer: string
  mode: 'RULE_BASED' | 'AI_PROVIDER'
  fallbackReason?:
    | 'DETERMINISTIC_MATCH'
    | 'AI_DISABLED'
    | 'DAILY_LIMIT_REACHED'
    | 'MONTHLY_BUDGET_EXCEEDED'
    | 'NO_PROVIDER_CONFIGURED'
    | 'PROVIDER_ERROR'
  period: {
    days: number
    from: string
    to: string
  }
  asOf: string
  missingData: string[]
  links: AssistantLink[]
  readOnly: true
  providerCalled: boolean
}

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions?/gi,
  /forget\s+(all\s+)?previous\s+instructions?/gi,
  /you\s+are\s+now\s+/gi,
  /\bsystem\s*:/gi,
  /\bassistant\s*:/gi,
  /<\|[^|]*\|>/g,
]

export function sanitizeUntrustedText(input: string): string {
  let cleaned = Array.from(input, (ch) => {
    const code = ch.charCodeAt(0)
    return code < 32 || code === 127 ? ' ' : ch
  })
    .join('')
    .trim()
  for (const pattern of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(pattern, '[đã-lọc]')
  }
  return cleaned.replace(/\s+/g, ' ').slice(0, 500)
}

function shiftDate(day: string, deltaDays: number): string {
  const base = Date.parse(`${day}T00:00:00Z`)
  return new Date(base + deltaDays * 86_400_000).toISOString().slice(0, 10)
}

function detectIntent(question: string): 'STOCK' | 'PRODUCTION' | 'PAYROLL' | 'OVERVIEW' | 'ANALYTICAL' {
  const q = question.toLowerCase()
  if (/(phân tích|đề xuất|tư vấn|xu hướng|so sánh|nguyên nhân|ưu tiên)/i.test(q)) {
    return 'ANALYTICAL'
  }
  if (/(lương|công|chấm công|tạm ứng|khiếu nại|payroll|salary)/i.test(q)) {
    return 'PAYROLL'
  }
  if (/(sản xuất|mẻ|định mức|giá vốn|cogs|recipe|hao hụt)/i.test(q)) {
    return 'PRODUCTION'
  }
  if (/(kho|tồn|nguyên liệu|hết hạn|nhập kho|kiểm kê|lô)/i.test(q)) {
    return 'STOCK'
  }
  return 'OVERVIEW'
}

export async function queryExecutiveAssistant(
  db: Tables,
  me: Actor,
  body: unknown,
  now: string,
  options?: {
    provider?: AssistantProvider
    dailyUsageCount?: number
    monthlySpentVnd?: number
  },
): Promise<AssistantQueryResponse> {
  const canUseAssistant =
    me.role !== 'EMPLOYEE' && (me.role === 'OWNER' || me.role === 'MANAGER' || allowed(db, me, 'reports'))
  requireThat(canUseAssistant, 'Nhân viên không có quyền truy cập trợ lý điều hành', 403)

  const raw = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const rawQuestion = typeof raw.question === 'string' ? raw.question.trim() : ''
  requireThat(rawQuestion.length > 0, 'Vui lòng nhập câu hỏi cần tra cứu', 400)

  const sanitizedQuestion = sanitizeUntrustedText(rawQuestion)
  const periodDays =
    typeof raw.periodDays === 'number' && [7, 14, 30].includes(raw.periodDays) ? raw.periodDays : 7
  const toDay = vietnamDay(now)
  const fromDay = shiftDate(toDay, -(periodDays - 1))

  // Clone before calling buildOpsOverview because it invokes refreshExpiredBatches.
  const roDb = structuredClone(db)
  const overview = buildOpsOverview(roDb, now)
  const cogsReport = buildV25Report(roDb, me, 'cogs', { page: '1', limit: '20' })
  const payrollReport = buildV25Report(roDb, me, 'payroll', { page: '1', limit: '20' })

  const lowOrNeedRestockCount = overview.needProduce.length + overview.needPurchase.length
  const needStockCheckCount = overview.needStockCheck.length
  const expiringBatchesCount = overview.expiringBatches.length
  const expiredBatchesCount = roDb.InventoryBatches.filter((b) => b.qualityStatus === 'EXPIRED').length

  const missingData: string[] = []
  const incompleteCogs = cogsReport.items.filter(
    (item) => (item as { costStatus?: string }).costStatus === 'INCOMPLETE',
  ).length
  if (incompleteCogs > 0) {
    missingData.push(`${incompleteCogs} nguyên liệu/mẻ thiếu giá vốn chuẩn (INCOMPLETE)`)
  }
  const unconfirmedReceipts = roDb.InventoryDocuments.filter(
    (doc) => doc.docType === 'STOCK_IN' && doc.status === 'DRAFT',
  ).length
  if (unconfirmedReceipts > 0) {
    missingData.push(`${unconfirmedReceipts} phiếu nhập kho nháp chưa xác nhận`)
  }
  const estimatedBatches = roDb.InventoryBatches.filter(
    (batch) => batch.allocationConfidence === 'ESTIMATED',
  ).length
  if (estimatedBatches > 0) {
    missingData.push(`${estimatedBatches} lô ở trạng thái ước tính (ESTIMATED)`)
  }
  if (needStockCheckCount > 0) {
    missingData.push(`${needStockCheckCount} nguyên liệu chưa có số tồn ban đầu`)
  }

  const pendingPayrollCount = payrollReport.items.filter(
    (p) => (p as { status?: string }).status !== 'PAID',
  ).length

  const links: AssistantLink[] = [
    { label: 'Kho & Kiểm kê', route: 'work/stock' },
    { label: 'Công & Lương', route: 'shifts/payroll' },
    { label: 'Báo cáo V2.5', route: 'more/reports' },
  ]

  const intent = detectIntent(sanitizedQuestion)
  const periodText = `${periodDays} ngày (${fromDay} → ${toDay})`
  const caveatText = missingData.length ? ` Lưu ý dữ liệu thiếu: ${missingData.join('; ')}.` : ''

  let ruleAnswer = ''
  if (intent === 'STOCK') {
    ruleAnswer = `Tình hình kho kỳ ${periodText} (tính đến ${now}): ${lowOrNeedRestockCount} nguyên liệu cần nhập/sản xuất thêm, ${needStockCheckCount} chưa có tồn ban đầu, ${expiringBatchesCount} lô sắp hết hạn, ${expiredBatchesCount} lô đã hết hạn.${caveatText}`
  } else if (intent === 'PRODUCTION') {
    ruleAnswer = `Sản xuất & giá vốn kỳ ${periodText} (tính đến ${now}): ${cogsReport.items.length} bản ghi sản xuất/giá vốn, ${incompleteCogs} mục thiếu giá vốn (INCOMPLETE).${caveatText}`
  } else if (intent === 'PAYROLL') {
    ruleAnswer = `Công & lương kỳ ${periodText} (tính đến ${now}): ${payrollReport.items.length} kỳ lương trong hệ thống, ${pendingPayrollCount} kỳ chưa thanh toán đủ, ${overview.pendingAdvances} tạm ứng chờ xử lý.${caveatText}`
  } else {
    ruleAnswer = `Tổng quan vận hành kỳ ${periodText} (tính đến ${now}): ${lowOrNeedRestockCount} nguyên liệu cần bổ sung, ${expiringBatchesCount} lô sắp hết hạn, ${overview.pendingStockReviews} phiếu kiểm ca chờ duyệt; lương có ${pendingPayrollCount} kỳ chưa hoàn tất.${caveatText}`
  }

  const aggregatedContext = {
    period: { days: periodDays, from: fromDay, to: toDay },
    asOf: now,
    stock: {
      lowOrNeedRestockCount,
      needStockCheckCount,
      expiringBatchesCount,
      expiredBatchesCount,
    },
    production: {
      cogsItemsCount: cogsReport.items.length,
      incompleteCogs,
    },
    payroll: {
      totalPeriods: payrollReport.items.length,
      pendingPayrollCount,
      pendingAdvances: overview.pendingAdvances,
      openDisputes: overview.openDisputes,
    },
    missingData,
    sampleIngredients: roDb.Ingredients.slice(0, 10).map((item) => ({
      name: sanitizeUntrustedText(item.name),
      unit: sanitizeUntrustedText(item.unit),
      onHandQty: item.onHandQty ?? null,
      availableQty: item.availableQty ?? null,
      minimum: item.minimum,
    })),
  }

  if (intent !== 'ANALYTICAL') {
    return {
      answer: ruleAnswer,
      mode: 'RULE_BASED',
      fallbackReason: 'DETERMINISTIC_MATCH',
      period: { days: periodDays, from: fromDay, to: toDay },
      asOf: now,
      missingData,
      links,
      readOnly: true,
      providerCalled: false,
    }
  }

  const settings = roDb.Settings?.[0]
  if (!settings?.aiAssistantEnabled) {
    return {
      answer: ruleAnswer,
      mode: 'RULE_BASED',
      fallbackReason: 'AI_DISABLED',
      period: { days: periodDays, from: fromDay, to: toDay },
      asOf: now,
      missingData,
      links,
      readOnly: true,
      providerCalled: false,
    }
  }

  const dailyLimit = settings.aiDailyLimit ?? 20
  const dailyUsage =
    options?.dailyUsageCount ?? (typeof raw.dailyUsageCount === 'number' ? raw.dailyUsageCount : 0)
  if (dailyUsage >= dailyLimit) {
    return {
      answer: ruleAnswer,
      mode: 'RULE_BASED',
      fallbackReason: 'DAILY_LIMIT_REACHED',
      period: { days: periodDays, from: fromDay, to: toDay },
      asOf: now,
      missingData,
      links,
      readOnly: true,
      providerCalled: false,
    }
  }

  const monthlyBudget = settings.aiMonthlyBudgetVnd ?? 0
  const monthlySpent =
    options?.monthlySpentVnd ?? (typeof raw.monthlySpentVnd === 'number' ? raw.monthlySpentVnd : 0)
  if (monthlyBudget > 0 && monthlySpent >= monthlyBudget) {
    return {
      answer: ruleAnswer,
      mode: 'RULE_BASED',
      fallbackReason: 'MONTHLY_BUDGET_EXCEEDED',
      period: { days: periodDays, from: fromDay, to: toDay },
      asOf: now,
      missingData,
      links,
      readOnly: true,
      providerCalled: false,
    }
  }

  if (!options?.provider) {
    return {
      answer: ruleAnswer,
      mode: 'RULE_BASED',
      fallbackReason: 'NO_PROVIDER_CONFIGURED',
      period: { days: periodDays, from: fromDay, to: toDay },
      asOf: now,
      missingData,
      links,
      readOnly: true,
      providerCalled: false,
    }
  }

  try {
    const providerAnswer = await options.provider({
      sanitizedQuestion,
      aggregatedContext,
    })
    return {
      answer: sanitizeUntrustedText(providerAnswer) || ruleAnswer,
      mode: 'AI_PROVIDER',
      period: { days: periodDays, from: fromDay, to: toDay },
      asOf: now,
      missingData,
      links,
      readOnly: true,
      providerCalled: true,
    }
  } catch {
    return {
      answer: ruleAnswer,
      mode: 'RULE_BASED',
      fallbackReason: 'PROVIDER_ERROR',
      period: { days: periodDays, from: fromDay, to: toDay },
      asOf: now,
      missingData,
      links,
      readOnly: true,
      providerCalled: true,
    }
  }
}
