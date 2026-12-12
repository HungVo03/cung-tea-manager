import { z } from 'zod'
import type { Actor, Tables } from '../../../packages/contracts/src/index.ts'
import { addDays, metadata, vietnamDay } from './domain.ts'
import { buildPayrollForPeriod, summarizePayrollByEmployee } from './payroll-integration.ts'
import { Problem, requireThat } from './services.ts'
import { allowed } from './views.ts'

export const advanceCreateInput = z.object({
  employeeId: z.string().min(1).optional(),
  amount: z.number().int().positive().max(100_000_000),
  reason: z.string().trim().min(1).max(1000),
  targetPeriodId: z.string().min(1).optional(),
})

export const advancePatchInput = z.object({
  version: z.number().int().positive(),
  action: z.enum(['APPROVE', 'DISBURSE', 'REJECT', 'CANCEL']),
  approvedAmount: z.number().int().positive().max(100_000_000).optional(),
  disbursedAmount: z.number().int().positive().max(100_000_000).optional(),
  reference: z.string().max(150).optional(),
  reason: z.string().max(1000).optional(),
})

export function handlePayrollAdvance(
  db: Tables,
  me: Actor,
  method: 'POST' | 'PATCH',
  id: string | undefined,
  body: unknown,
  now: string,
) {
  const canManage = allowed(db, me, 'payroll.edit') || allowed(db, me, 'payroll.confirm')
  if (method === 'POST') {
    const req = advanceCreateInput.parse(body)
    const employeeId = req.employeeId ?? me.id
    if (employeeId !== me.id) {
      requireThat(canManage, 'Bạn không có quyền tạo tạm ứng cho nhân viên khác.', 403)
    }
    const emp = db.Employees.find((e) => e.id === employeeId && e.active)
    requireThat(emp, 'Không tìm thấy nhân viên đang hoạt động.', 404)
    const tx: Tables['PayrollTransactions'][number] = {
      ...metadata(undefined, now),
      ...(req.targetPeriodId ? { periodId: req.targetPeriodId, targetPeriodId: req.targetPeriodId } : {}),
      employeeId,
      txType: 'ADVANCE',
      status: 'PENDING',
      requestedAmount: req.amount,
      amount: req.amount,
      reason: req.reason,
      actorId: me.id,
    }
    db.PayrollTransactions.push(tx)
    return tx
  }

  const tx = db.PayrollTransactions.find((t) => t.id === id && t.txType === 'ADVANCE')
  requireThat(tx, 'Không tìm thấy yêu cầu tạm ứng.', 404)
  const req = advancePatchInput.parse(body)
  requireThat(tx.version === req.version, 'Dữ liệu tạm ứng đã thay đổi. Hãy tải lại và thử lại.', 409)

  if (req.action === 'CANCEL') {
    if (tx.employeeId !== me.id) {
      requireThat(canManage, 'Bạn không có quyền hủy tạm ứng của người khác.', 403)
    }
    requireThat(
      tx.status === 'PENDING' || (canManage && tx.status === 'APPROVED'),
      'Không thể hủy yêu cầu tạm ứng ở trạng thái hiện tại.',
      409,
    )
    tx.status = 'CANCELLED'
    if (req.reason) tx.reason = req.reason
  } else {
    requireThat(canManage, 'Bạn không có quyền xét duyệt hoặc chi tạm ứng.', 403)
    if (req.action === 'REJECT') {
      requireThat(
        tx.status === 'PENDING' || tx.status === 'APPROVED',
        'Chỉ từ chối được yêu cầu chưa chi.',
        409,
      )
      tx.status = 'REJECTED'
      tx.reviewedBy = me.id
      tx.reviewedAt = now
      if (req.reason) tx.reason = req.reason
    } else if (req.action === 'APPROVE') {
      requireThat(tx.status === 'PENDING', 'Chỉ duyệt được yêu cầu đang chờ.', 409)
      const approvedAmount = req.approvedAmount ?? tx.requestedAmount ?? tx.amount
      tx.status = 'APPROVED'
      tx.approvedAmount = approvedAmount
      tx.amount = approvedAmount
      tx.reviewedBy = me.id
      tx.reviewedAt = now
    } else if (req.action === 'DISBURSE') {
      requireThat(tx.status === 'APPROVED', 'Chỉ xác nhận thực chi cho yêu cầu đã duyệt.', 409)
      const disbursedAmount = req.disbursedAmount ?? tx.approvedAmount ?? tx.amount
      requireThat(
        disbursedAmount <= (tx.approvedAmount ?? tx.amount),
        'Số thực chi không được vượt quá số đã duyệt.',
        400,
      )
      tx.status = 'DISBURSED'
      tx.disbursedAmount = disbursedAmount
      tx.deductedAmount = 0
      tx.amount = disbursedAmount
      tx.disbursedAt = now
      if (req.reference) tx.reference = req.reference
    }
  }
  tx.version += 1
  tx.updatedAt = now
  return tx
}

export function deductAdvancesForPeriod(
  db: Tables,
  employeeId: string,
  periodId: string,
  availableNetPay: number,
  now: string,
): {
  totalDeducted: number
  remainingUnsettled: number
  deductedIds: string[]
} {
  let budget = Math.max(0, Math.round(availableNetPay))
  let totalDeducted = 0
  const deductedIds: string[] = []
  const eligible = db.PayrollTransactions.filter(
    (t) =>
      t.txType === 'ADVANCE' &&
      t.employeeId === employeeId &&
      t.status === 'DISBURSED' &&
      (!t.targetPeriodId || t.targetPeriodId === periodId),
  ).sort((a, b) => a.createdAt.localeCompare(b.createdAt))

  for (const adv of eligible) {
    const disbursed = adv.disbursedAmount ?? adv.amount
    const alreadyDeducted = adv.deductedAmount ?? 0
    const remaining = Math.max(0, disbursed - alreadyDeducted)
    if (remaining === 0) continue
    if (budget <= 0) continue

    const deduct = Math.min(remaining, budget)
    adv.deductedAmount = alreadyDeducted + deduct
    if (adv.deductedAmount >= disbursed) {
      adv.status = 'DEDUCTED'
    }
    adv.periodId = periodId
    adv.version += 1
    adv.updatedAt = now
    budget -= deduct
    totalDeducted += deduct
    deductedIds.push(adv.id)
  }

  const remainingUnsettled = db.PayrollTransactions.filter(
    (t) => t.txType === 'ADVANCE' && t.employeeId === employeeId && t.status === 'DISBURSED',
  ).reduce(
    (sum, adv) => sum + Math.max(0, (adv.disbursedAmount ?? adv.amount) - (adv.deductedAmount ?? 0)),
    0,
  )

  return { totalDeducted, remainingUnsettled, deductedIds }
}

export function employeeObligationInPeriod(db: Tables, periodId: string, employeeId: string) {
  const snapshotTotal = db.PayrollDetails.filter(
    (d) => d.periodId === periodId && d.employeeId === employeeId,
  ).reduce((sum, d) => sum + d.total, 0)
  const supplementsSum = db.PayrollTransactions.filter(
    (t) => t.periodId === periodId && t.employeeId === employeeId && t.txType === 'SUPPLEMENT_ADJUSTMENT',
  ).reduce((sum, t) => sum + t.amount, 0)
  const paidSum = db.PayrollTransactions.filter(
    (t) => t.periodId === periodId && t.employeeId === employeeId && t.txType === 'PAYMENT',
  ).reduce((sum, t) => sum + t.amount, 0)
  const obligation = snapshotTotal + supplementsSum
  return { snapshotTotal, supplementsSum, paidSum, obligation, remaining: obligation - paidSum }
}

export function confirmPayrollPeriodV25(db: Tables, me: Actor, periodId: string | undefined, now: string) {
  requireThat(allowed(db, me, 'payroll.confirm'), 'Bạn không có quyền chốt kỳ lương.', 403)
  const period = db.PayrollPeriods.find((p) => p.id === periodId)
  requireThat(period, 'Không tìm thấy kỳ lương.', 404)
  requireThat(
    period.status !== 'CONFIRMED' && period.status !== 'PAID',
    'Kỳ lương đã được chốt trước đó.',
    409,
  )

  const pendingAdvances = db.PayrollTransactions.filter(
    (t) =>
      t.txType === 'ADVANCE' &&
      (t.targetPeriodId === period.id || t.periodId === period.id) &&
      (t.status === 'PENDING' || t.status === 'APPROVED'),
  )
  requireThat(pendingAdvances.length === 0, 'Còn yêu cầu tạm ứng chưa hoàn tất chi/hủy trong kỳ.', 409)

  let rows: ReturnType<typeof buildPayrollForPeriod>
  try {
    rows = buildPayrollForPeriod(db.Attendance, db.SalaryRates, period, db.Shifts)
  } catch (error) {
    const code = error instanceof Error ? error.message : 'PAYROLL_ERROR'
    throw new Problem(
      409,
      code,
      code === 'MISSING_RATE'
        ? 'Thiếu đơn giá lương cho nhân viên trong kỳ.'
        : 'Còn chấm công chưa duyệt, đang mở hoặc chồng lấn trong kỳ.',
    )
  }

  const summaries = summarizePayrollByEmployee(rows)
  const previousDetails = db.PayrollDetails.filter((d) => d.periodId === period.id)
  db.PayrollDetails = db.PayrollDetails.filter((d) => d.periodId !== period.id)

  const lockedRows: Tables['PayrollDetails'][number][] = []
  for (const summary of summaries) {
    const empRows = rows.filter((r) => r.employeeId === summary.employeeId)
    const bonusSum = db.PayrollTransactions.filter(
      (t) => t.periodId === period.id && t.employeeId === summary.employeeId && t.txType === 'BONUS',
    ).reduce((s, t) => s + t.amount, 0)
    const allowanceSum = db.PayrollTransactions.filter(
      (t) => t.periodId === period.id && t.employeeId === summary.employeeId && t.txType === 'ALLOWANCE',
    ).reduce((s, t) => s + t.amount, 0)
    const deductionSum = db.PayrollTransactions.filter(
      (t) => t.periodId === period.id && t.employeeId === summary.employeeId && t.txType === 'DEDUCTION',
    ).reduce((s, t) => s + t.amount, 0)

    const previous = previousDetails.filter((d) => d.employeeId === summary.employeeId)
    const attendanceBonus = previous.reduce((s, d) => s + (d.attendanceBonus ?? 0), 0)
    const performanceBonus = previous.reduce((s, d) => s + (d.performanceBonus ?? 0), 0)
    const manualAllowance = previous.reduce((s, d) => s + d.allowance, 0)
    const manualBonus = previous.reduce((s, d) => s + d.bonus, 0)
    const manualDeduction = previous.reduce((s, d) => s + (d.deduction ?? 0), 0)
    const manualAdjustment = previous.reduce((s, d) => s + d.adjustment, 0)
    const gross =
      summary.basePay +
      allowanceSum +
      manualAllowance +
      bonusSum +
      manualBonus +
      attendanceBonus +
      performanceBonus +
      manualAdjustment -
      deductionSum -
      manualDeduction
    const { totalDeducted } = deductAdvancesForPeriod(db, summary.employeeId, period.id, gross, now)

    for (const [idx, r] of empRows.entries()) {
      const att = db.Attendance.find((a) => a.id === r.attendanceId)
      const rowDate = att ? vietnamDay(att.inAt) : period.from
      const isFirst = idx === 0
      const allowance = isFirst ? allowanceSum + manualAllowance : 0
      const bonus = isFirst ? bonusSum + manualBonus : 0
      const adjustment = isFirst ? manualAdjustment - totalDeducted : 0
      const rowBase = isFirst ? summary.basePay : 0
      const total = isFirst ? Math.max(0, gross - totalDeducted) : 0
      const detail: Tables['PayrollDetails'][number] = {
        ...metadata(undefined, now),
        periodId: period.id,
        employeeId: summary.employeeId,
        attendanceId: r.attendanceId,
        date: rowDate,
        minutes: r.minutes,
        hourly: r.segments[0]?.hourly ?? 0,
        basePay: rowBase,
        allowance,
        bonus,
        attendanceBonus: isFirst ? attendanceBonus : 0,
        performanceBonus: isFirst ? performanceBonus : 0,
        deduction: isFirst ? deductionSum + manualDeduction : 0,
        adjustment,
        total,
        rateSegments: r.segments,
      }
      db.PayrollDetails.push(detail)
      lockedRows.push(detail)
    }
  }

  period.status = 'CONFIRMED'
  period.paymentStatus = 'UNPAID'
  period.confirmedAt = now
  period.confirmedBy = me.id
  period.version += 1
  period.updatedAt = now
  void addDays
  return { period, details: lockedRows }
}

const supplementInput = z.object({
  periodId: z.string().min(1),
  employeeId: z.string().min(1),
  amount: z
    .number()
    .int()
    .refine((n) => n !== 0, 'Số tiền bổ sung phải khác 0.'),
  reason: z.string().trim().min(1).max(1000),
})

export function createPayrollSupplement(db: Tables, me: Actor, body: unknown, now: string) {
  requireThat(allowed(db, me, 'payroll.confirm'), 'Bạn không có quyền điều chỉnh sau chốt lương.', 403)
  const req = supplementInput.parse(body)
  const period = db.PayrollPeriods.find((p) => p.id === req.periodId)
  requireThat(period, 'Không tìm thấy kỳ lương.', 404)
  requireThat(
    period.status === 'CONFIRMED' || period.status === 'PAID',
    'Chỉ tạo điều chỉnh bổ sung sau khi đã chốt kỳ lương.',
    409,
  )
  const before = employeeObligationInPeriod(db, period.id, req.employeeId)
  const newObligation = before.obligation + req.amount
  const overpaymentException = before.paidSum > newObligation
  const tx: Tables['PayrollTransactions'][number] = {
    ...metadata(undefined, now),
    periodId: period.id,
    employeeId: req.employeeId,
    txType: 'SUPPLEMENT_ADJUSTMENT',
    status: 'CONFIRMED',
    amount: req.amount,
    reason: req.reason,
    actorId: me.id,
    reviewedBy: me.id,
    reviewedAt: now,
    ...(overpaymentException ? { overpaymentException: true } : {}),
  }
  db.PayrollTransactions.push(tx)
  return { transaction: tx, overpaymentException, remaining: newObligation - before.paidSum }
}

const paymentInput = z.object({
  periodId: z.string().min(1),
  employeeId: z.string().min(1),
  amount: z.number().int().positive(),
  reference: z.string().max(150).optional(),
  reason: z.string().max(1000).default('Thanh toán lương'),
})

export function recordPayrollPayment(db: Tables, me: Actor, body: unknown, now: string) {
  requireThat(allowed(db, me, 'payroll.confirm'), 'Bạn không có quyền ghi nhận thanh toán lương.', 403)
  const req = paymentInput.parse(body)
  const period = db.PayrollPeriods.find((p) => p.id === req.periodId)
  requireThat(period, 'Không tìm thấy kỳ lương.', 404)
  requireThat(
    period.status === 'CONFIRMED' || period.status === 'PAID',
    'Chỉ thanh toán sau khi kỳ lương đã được chốt.',
    409,
  )
  const statusBefore = employeeObligationInPeriod(db, period.id, req.employeeId)
  requireThat(
    statusBefore.paidSum + req.amount <= statusBefore.obligation,
    'Số tiền thanh toán vượt quá nghĩa vụ còn phải trả.',
    409,
  )
  const tx: Tables['PayrollTransactions'][number] = {
    ...metadata(undefined, now),
    periodId: period.id,
    employeeId: req.employeeId,
    txType: 'PAYMENT',
    status: 'CONFIRMED',
    amount: req.amount,
    ...(req.reference ? { reference: req.reference } : {}),
    reason: req.reason,
    actorId: me.id,
    disbursedAt: now,
  }
  db.PayrollTransactions.push(tx)

  const employeeIds = [
    ...new Set(db.PayrollDetails.filter((d) => d.periodId === period.id).map((d) => d.employeeId)),
  ]
  const allSettled = employeeIds.every(
    (empId) => employeeObligationInPeriod(db, period.id, empId).remaining <= 0,
  )
  period.paymentStatus = allSettled ? 'PAID' : 'PARTIAL'
  period.version += 1
  period.updatedAt = now
  return { transaction: tx, period, remaining: statusBefore.remaining - req.amount }
}

export function getEmployeePayslip(db: Tables, me: Actor, periodId: string, employeeId: string) {
  const canViewAll = allowed(db, me, 'payroll')
  if (employeeId !== me.id && !canViewAll) {
    throw new Problem(403, 'FORBIDDEN', 'Bạn không có quyền xem phiếu lương của nhân viên khác.')
  }
  const period = db.PayrollPeriods.find((p) => p.id === periodId)
  requireThat(period, 'Không tìm thấy kỳ lương.', 404)
  const employee = db.Employees.find((e) => e.id === employeeId)
  requireThat(employee, 'Không tìm thấy nhân viên.', 404)

  const details = db.PayrollDetails.filter((d) => d.periodId === periodId && d.employeeId === employeeId)
  const minutes = details.reduce((s, d) => s + d.minutes, 0)
  const basePay = details.reduce((s, d) => s + d.basePay, 0)
  const allowance = details.reduce((s, d) => s + d.allowance, 0)
  const bonus = details.reduce((s, d) => s + d.bonus, 0)
  const adjustment = details.reduce((s, d) => s + d.adjustment, 0)
  const attendanceBonus = details.reduce((s, d) => s + (d.attendanceBonus ?? 0), 0)
  const performanceBonus = details.reduce((s, d) => s + (d.performanceBonus ?? 0), 0)
  const deduction = details.reduce((s, d) => s + (d.deduction ?? 0), 0)
  const snapshotTotal = details.reduce((s, d) => s + d.total, 0)
  const rateSegments = details.flatMap((d) => d.rateSegments ?? [])

  const supplements = db.PayrollTransactions.filter(
    (t) => t.periodId === periodId && t.employeeId === employeeId && t.txType === 'SUPPLEMENT_ADJUSTMENT',
  )
  const payments = db.PayrollTransactions.filter(
    (t) => t.periodId === periodId && t.employeeId === employeeId && t.txType === 'PAYMENT',
  )
  const advances = db.PayrollTransactions.filter(
    (t) => t.periodId === periodId && t.employeeId === employeeId && t.txType === 'ADVANCE',
  )
  const disputes = db.PayrollTransactions.filter(
    (t) => t.periodId === periodId && t.employeeId === employeeId && t.txType === 'DISPUTE',
  )

  const supplementsSum = supplements.reduce((s, t) => s + t.amount, 0)
  const paidAmount = payments.reduce((s, t) => s + t.amount, 0)
  const advancesDeducted = advances.reduce((s, t) => s + (t.deductedAmount ?? 0), 0)
  const obligation = snapshotTotal + supplementsSum
  const remainingPayable = obligation - paidAmount

  return {
    period: {
      id: period.id,
      name: period.name,
      from: period.from,
      to: period.to,
      status: period.status,
      paymentStatus: period.paymentStatus ?? (period.status === 'PAID' ? 'PAID' : 'UNPAID'),
    },
    employee: { id: employee.id, name: employee.name, code: employee.code ?? '', role: employee.role },
    shiftsCount: details.length,
    minutes,
    basePay,
    allowance,
    bonus,
    attendanceBonus,
    performanceBonus,
    deduction,
    adjustment,
    advancesDeducted,
    snapshotTotal,
    supplements,
    supplementsSum,
    payments,
    paidAmount,
    obligation,
    remainingPayable,
    overpaymentException: remainingPayable < 0,
    rateSegments,
    disputes,
  }
}

const disputeInput = z.object({
  periodId: z.string().min(1),
  reason: z.string().trim().min(1).max(1000),
})

export function createPayslipDispute(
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
  const req = disputeInput.parse(body)
  const period = db.PayrollPeriods.find((p) => p.id === req.periodId)
  requireThat(period, 'Không tìm thấy kỳ lương.', 404)
  const tx: Tables['PayrollTransactions'][number] = {
    ...metadata(undefined, now),
    periodId: period.id,
    employeeId: me.id,
    txType: 'DISPUTE',
    status: 'OPEN',
    amount: 0,
    reason: req.reason,
    actorId: me.id,
  }
  db.PayrollTransactions.push(tx)
  for (const person of db.Employees.filter(
    (e) =>
      e.active && e.id !== me.id && (allowed(db, e, 'payroll.confirm') || allowed(db, e, 'payroll.edit')),
  )) {
    notifyFn(db, person.id, 'Yêu cầu đối soát phiếu lương', `${me.name} · ${period.name}`, 'shifts', now)
  }
  return tx
}
