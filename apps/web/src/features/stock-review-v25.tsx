import { displayStockQty, stockToBaseQty, stockUnit } from './stock-unit'
import { useState } from 'react'
import type { Tables } from '../../../../packages/contracts/src/index'
import { Dialog, Field } from '../components/ui'
import { FormActions, type PageProps, useForm } from './operations'

type Report = Tables['StockReports'][number]

export function StockReviewDialog({
  report,
  data,
  save,
  close,
}: Pick<PageProps, 'data' | 'save'> & {
  report: Report
  close: () => void
}) {
  const { busy, submit } = useForm(save, close)
  const [quantities, setQuantities] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const [verified, setVerified] = useState(false)
  const [action, setAction] = useState<'APPROVE' | 'RECOUNT'>('RECOUNT')
  const items = new Map(data.ingredients.map((item) => [item.id, item]))
  const details = data.stock.filter(
    (line) => line.reportId === report.id && line.reconcileStatus === 'PENDING_REVIEW',
  )
  const changed = details.some(
    (line) =>
      line.referenceVersion !== undefined && items.get(line.ingredientId)?.version !== line.referenceVersion,
  )
  const edited = details.some(
    (line) =>
      quantities[line.id] !== undefined &&
      stockToBaseQty(Number(quantities[line.id]), items.get(line.ingredientId) ?? { unit: '' }) !==
        line.quantity,
  )
  const requiresNote = edited || action === 'RECOUNT'

  return (
    <Dialog title="Duyệt báo cáo kiểm kê" onClose={() => !busy && close()}>
      <form
        className="stack-sm"
        onSubmit={(event) => {
          event.preventDefault()
          if (busy || (requiresNote && !note.trim())) return
          submit(`stock-report-reviews/${report.id}`, {
            action,
            version: report.version,
            note,
            confirmInterimTransactions: verified,
            lines:
              action === 'APPROVE'
                ? details.map((line) => ({
                    id: line.id,
                    quantity:
                      quantities[line.id] === undefined
                        ? line.quantity
                        : stockToBaseQty(
                            Number(quantities[line.id]),
                            items.get(line.ingredientId) ?? { unit: '' },
                          ),
                    itemVersion: items.get(line.ingredientId)?.version,
                  }))
                : [],
          })
        }}
      >
        <strong>
          {data.employees.find((employee) => employee.id === report.employeeId)?.name} · {report.date}
          {report.templateName && ` · ${report.templateName}`}
        </strong>
        <p>
          Kiểm tra và điều chỉnh số lượng từng mặt hàng trước khi duyệt. Số lượng chỉ cập nhật vào kho sau khi
          duyệt báo cáo.
        </p>
        <Field label="Thao tác">
          <select
            value={action}
            onChange={(e) => setAction(e.target.value === 'RECOUNT' ? 'RECOUNT' : 'APPROVE')}
          >
            <option value="APPROVE">Duyệt toàn bộ</option>
            <option value="RECOUNT">Yêu cầu kiểm kê lại</option>
          </select>
        </Field>
        {details.map((line) => {
          const item = items.get(line.ingredientId)
          const unitItem = item ?? { unit: 'đơn vị' }
          const quantity = quantities[line.id] ?? displayStockQty(line.quantity, unitItem)
          return (
            <div className="v25-list-row" key={line.id}>
              <strong>{item?.name ?? line.ingredientId}</strong>
              <small>
                Nhân viên báo {displayStockQty(line.quantity, unitItem)} · Tồn khi đếm{' '}
                {line.referenceQty == null ? 'chưa xác định' : displayStockQty(line.referenceQty, unitItem)} ·
                Tồn hiện tại{' '}
                {item?.onHandQty == null ? 'chưa xác định' : displayStockQty(item.onHandQty, unitItem)}{' '}
                {stockUnit(unitItem)}
              </small>
              {action === 'APPROVE' && (
                <Field
                  label={`Số lượng quản lý xác nhận: ${item?.name ?? line.ingredientId} (${stockUnit(unitItem)})`}
                >
                  <input
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    required
                    value={quantity}
                    onChange={(e) =>
                      setQuantities((previous) => ({ ...previous, [line.id]: e.target.value }))
                    }
                  />
                </Field>
              )}
            </div>
          )
        })}
        {changed && action === 'APPROVE' && (
          <label className="v25-check">
            <input
              type="checkbox"
              required
              checked={verified}
              onChange={(e) => setVerified(e.target.checked)}
            />{' '}
            Tôi đã đối soát giao dịch phát sinh sau khi kiểm kê
          </label>
        )}
        <Field label={requiresNote ? 'Lý do điều chỉnh / yêu cầu kiểm kê lại (bắt buộc)' : 'Lý do / ghi chú'}>
          <textarea
            required={requiresNote}
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        <FormActions
          busy={busy}
          disabled={details.length === 0}
          close={close}
          label={action === 'APPROVE' ? 'Duyệt toàn bộ báo cáo' : 'Gửi yêu cầu kiểm kê lại'}
        />
      </form>
    </Dialog>
  )
}
