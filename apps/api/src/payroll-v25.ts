import { z } from 'zod'
import type { Actor, Tables } from '../../../packages/contracts/src/index.ts'
import { metadata } from './domain.ts'
import { requireThat } from './services.ts'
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
