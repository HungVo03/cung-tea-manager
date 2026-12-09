import { useState, type FormEvent } from 'react'
import type { Workspace } from '../../../../packages/contracts/src/index'
import { Badge, Button, Field, Panel, SectionTitle } from '../components/ui'
import { can, date, money, staffName } from '../lib/client'

type SaveFn = (path: string, body: unknown, method?: 'POST' | 'PATCH' | 'DELETE') => Promise<unknown>

const statusLabel: Record<string, string> = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  DISBURSED: 'Đã thực chi',
  DEDUCTED: 'Đã đối trừ hết',
  REJECTED: 'Từ chối',
  CANCELLED: 'Đã hủy',
}

export function PayrollAdvancesSection({ data, save }: { data: Workspace; save: SaveFn }) {
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const canManage = can(data, 'payroll.edit') || can(data, 'payroll.confirm')
  const advances = (data.payrollTransactions ?? []).filter((t) => t.txType === 'ADVANCE')

  async function requestAdvance(e: FormEvent) {
    e.preventDefault()
    const parsed = Number(amount)
    if (!Number.isFinite(parsed) || parsed <= 0 || !reason.trim()) return
    await save('payroll-advances', { amount: Math.round(parsed), reason: reason.trim() }, 'POST')
    setAmount('')
    setReason('')
  }

  return (
    <Panel className="stack-sm">
      <SectionTitle title="Tạm ứng lương" sub="Gửi yêu cầu → Duyệt → Xác nhận thực chi → Đối trừ kỳ lương" />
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
        <Button type="submit" size="sm">
          Gửi yêu cầu tạm ứng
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
  )
}
