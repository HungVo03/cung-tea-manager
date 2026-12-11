import { useState, type FormEvent } from 'react'
import type { Workspace } from '../../../../packages/contracts/src/index'
import { Badge, Button, Field, Panel, SectionTitle } from '../components/ui'
import { can, date, money, staffName } from '../lib/client'

import type { Save } from './operations'

const statusLabel: Record<string, string> = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  DISBURSED: 'Đã thực chi',
  DEDUCTED: 'Đã đối trừ hết',
  REJECTED: 'Từ chối',
  CANCELLED: 'Đã hủy',
}

export function PayrollAdvancesSection({ data, save }: { data: Workspace; save: Save }) {
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const canManage = can(data, 'payroll.edit') || can(data, 'payroll.confirm')
  const advances = (data.payrollTransactions ?? []).filter((t) => t.txType === 'ADVANCE')

  async function requestAdvance(e: FormEvent) {
    e.preventDefault()
    const parsed = Number(amount)
    if (submitting || !Number.isFinite(parsed) || parsed <= 0 || !reason.trim()) return
    setSubmitting(true)
    try {
      if (await save('payroll-advances', { amount: Math.round(parsed), reason: reason.trim() }, 'POST')) {
        setAmount('')
        setReason('')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="stack">
      <PayslipV25Panel data={data} save={save} />
      <Panel className="stack-sm">
        <SectionTitle
          title="Tạm ứng lương"
          sub="Gửi yêu cầu → Duyệt → Xác nhận thực chi → Đối trừ kỳ lương"
        />
        <form className="row-wrap" style={{ gap: '8px', alignItems: 'flex-end' }} onSubmit={requestAdvance}>
          <Field label="Số tiền (VND)">
            <input
              type="number"
              min={1000}
              step={1000}
              placeholder="500000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label="Lý do tạm ứng">
            <input
              type="text"
              placeholder="Ứng tiền giữa tháng"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <Button type="submit" size="sm" disabled={submitting}>
            {submitting ? 'Đang gửi…' : 'Gửi yêu cầu tạm ứng'}
          </Button>
        </form>
        {advances.length === 0 ? (
          <p className="muted">Chưa có yêu cầu tạm ứng nào.</p>
        ) : (
          <div className="table-wrap">
            <table className="responsive-table">
              <thead>
                <tr>
                  <th>Nhân viên</th>
                  <th>Ngày</th>
                  <th>Số tiền</th>
                  <th>Đã đối trừ</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {advances.map((adv) => {
                  const disbursed = adv.disbursedAmount ?? 0
                  const deducted = adv.deductedAmount ?? 0
                  return (
                    <tr key={adv.id}>
                      <td data-label="Nhân viên">{staffName(data, adv.employeeId)}</td>
                      <td data-label="Ngày">{date(adv.createdAt)}</td>
                      <td data-label="Số tiền" className="tabular">
                        {money(adv.amount)}
                      </td>
                      <td data-label="Đã đối trừ" className="tabular">
                        {adv.status === 'DISBURSED' || adv.status === 'DEDUCTED'
                          ? `${money(deducted)} / ${money(disbursed)}`
                          : '—'}
                      </td>
                      <td data-label="Trạng thái">
                        <Badge status={adv.status}>{statusLabel[adv.status] ?? adv.status}</Badge>
                      </td>
                      <td className="table-actions-cell">
                        {adv.status === 'PENDING' && adv.employeeId === data.me.id && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              void save(
                                `payroll-advances/${adv.id}`,
                                { version: adv.version, action: 'CANCEL' },
                                'PATCH',
                              )
                            }
                          >
                            Hủy
                          </Button>
                        )}
                        {canManage && adv.status === 'PENDING' && (
                          <>
                            <Button
                              size="sm"
                              onClick={() =>
                                void save(
                                  `payroll-advances/${adv.id}`,
                                  { version: adv.version, action: 'APPROVE' },
                                  'PATCH',
                                )
                              }
                            >
                              Duyệt
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() =>
                                void save(
                                  `payroll-advances/${adv.id}`,
                                  { version: adv.version, action: 'REJECT' },
                                  'PATCH',
                                )
                              }
                            >
                              Từ chối
                            </Button>
                          </>
                        )}
                        {canManage && adv.status === 'APPROVED' && (
                          <Button
                            size="sm"
                            onClick={() =>
                              void save(
                                `payroll-advances/${adv.id}`,
                                { version: adv.version, action: 'DISBURSE' },
                                'PATCH',
                              )
                            }
                          >
                            Xác nhận thực chi
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  )
}

function PayslipV25Panel({ data, save }: { data: Workspace; save: Save }) {
  const [periodId, setPeriodId] = useState(data.periods[0]?.id ?? '')
  const [disputeReason, setDisputeReason] = useState('')
  const period = data.periods.find((p) => p.id === periodId) ?? data.periods[0]
  if (!period) return null

  const details = data.payroll.filter((d) => d.periodId === period.id && d.employeeId === data.me.id)
  const supplements = (data.payrollTransactions ?? []).filter(
    (t) => t.periodId === period.id && t.employeeId === data.me.id && t.txType === 'SUPPLEMENT_ADJUSTMENT',
  )
  const payments = (data.payrollTransactions ?? []).filter(
    (t) => t.periodId === period.id && t.employeeId === data.me.id && t.txType === 'PAYMENT',
  )
  const advancesDeducted = (data.payrollTransactions ?? [])
    .filter((t) => t.periodId === period.id && t.employeeId === data.me.id && t.txType === 'ADVANCE')
    .reduce((s, t) => s + (t.deductedAmount ?? 0), 0)

  const snapshotTotal = details.reduce((s, d) => s + d.total, 0)
  const supplementsSum = supplements.reduce((s, t) => s + t.amount, 0)
  const paidAmount = payments.reduce((s, t) => s + t.amount, 0)
  const remaining = snapshotTotal + supplementsSum - paidAmount

  function exportPayslipPng() {
    const canvas = document.createElement('canvas')
    canvas.width = 800
    canvas.height = 520
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = '#f5f1e8'
    ctx.fillRect(0, 0, 800, 520)
    ctx.fillStyle = '#1d4d3a'
    ctx.fillRect(0, 0, 800, 72)
    ctx.fillStyle = '#ffffff'
    ctx.font = '600 22px "Be Vietnam Pro", sans-serif'
    ctx.fillText(`Cưng Tea · Phiếu lương ${period.name}`, 32, 44)

    ctx.fillStyle = '#182720'
    ctx.font = '500 18px "Be Vietnam Pro", sans-serif'
    const lines = [
      `Nhân viên: ${data.me.name}`,
      `Số ca: ${details.length} · Tổng giờ: ${(details.reduce((s, d) => s + d.minutes, 0) / 60).toFixed(1)} giờ`,
      `Tổng bảng lương chốt: ${money(snapshotTotal)}`,
      `Đã đối trừ tạm ứng: ${money(advancesDeducted)}`,
      `Điều chỉnh bổ sung: ${money(supplementsSum)}`,
      `Đã thanh toán: ${money(paidAmount)}`,
      `Còn phải trả: ${money(remaining)}`,
    ]
    lines.forEach((line, idx) => {
      ctx.fillText(line, 32, 128 + idx * 46)
    })
    const url = canvas.toDataURL('image/png')
    const a = document.createElement('a')
    a.href = url
    a.download = `phieu-luong-${period.from}.png`
    a.click()
  }

  async function submitDispute(e: FormEvent) {
    e.preventDefault()
    if (!disputeReason.trim()) return
    if (await save('payslip-disputes', { periodId: period.id, reason: disputeReason.trim() }, 'POST'))
      setDisputeReason('')
  }

  return (
    <Panel className="stack-sm">
      <SectionTitle
        title="Phiếu lương cá nhân"
        sub={`${period.name} (${period.from} – ${period.to})`}
        action={
          <div className="row-wrap" style={{ gap: '8px' }}>
            <select value={period.id} onChange={(e) => setPeriodId(e.target.value)}>
              {data.periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <Button size="sm" variant="secondary" onClick={exportPayslipPng}>
              Tải PNG
            </Button>
            <Button size="sm" variant="secondary" onClick={() => window.print()}>
              In / PDF
            </Button>
          </div>
        }
      />
      <div className="row-wrap tabular" style={{ gap: '16px' }}>
        <div>
          <small className="muted">Chốt kỳ</small>
          <div>
            <strong>{money(snapshotTotal)}</strong>
          </div>
        </div>
        <div>
          <small className="muted">Bổ sung</small>
          <div>
            <strong>{money(supplementsSum)}</strong>
          </div>
        </div>
        <div>
          <small className="muted">Đã trả</small>
          <div>
            <strong>{money(paidAmount)}</strong>
          </div>
        </div>
        <div>
          <small className="muted">Còn lại</small>
          <div>
            <strong>{money(remaining)}</strong>
          </div>
        </div>
      </div>
      <form className="row-wrap" style={{ gap: '8px', alignItems: 'flex-end' }} onSubmit={submitDispute}>
        <Field label="Yêu cầu đối soát phiếu lương">
          <input
            type="text"
            placeholder="Nhập nội dung cần đối soát..."
            value={disputeReason}
            onChange={(e) => setDisputeReason(e.target.value)}
          />
        </Field>
        <Button type="submit" size="sm" variant="secondary">
          Gửi đối soát
        </Button>
      </form>
    </Panel>
  )
}
