import { useState, type FormEvent } from 'react'
import type { Tables } from '../../../../packages/contracts/src/index'
import { Button, Dialog, Field } from '../components/ui'
import { money } from '../lib/client'
import type { Save } from './operations'

type Item = Tables['Ingredients'][number]
type Line = {
  id: string
  itemId: string
  qty: string
  unit: string
  unitPrice: string
  batchCode: string
  expiry: string
  openingZero: boolean
}

function newLine(item: Item): Line {
  return {
    id: crypto.randomUUID(),
    itemId: item.id,
    qty: '1',
    unit: item.displayUnit ?? item.unit,
    unitPrice: '',
    batchCode: '',
    expiry: '',
    openingZero: false,
  }
}

export function ReceiptDialog({
  items,
  today,
  save,
  onClose,
}: {
  items: Item[]
  today: string
  save: Save
  onClose: () => void
}) {
  const [lines, setLines] = useState(() => [newLine(items[0])])
  const [date, setDate] = useState(today)
  const [manualSupplier, setManualSupplier] = useState<string>()
  const defaults = new Set(
    lines.map((line) => items.find((item) => item.id === line.itemId)?.defaultSupplier),
  )
  const supplier = manualSupplier ?? (defaults.size === 1 ? (defaults.values().next().value ?? '') : '')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const update = (id: string, patch: Partial<Line>) =>
    setLines((prev) => prev.map((line) => (line.id === id ? { ...line, ...patch } : line)))

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const ok = await save('inventory-receipts', {
        docDate: date,
        supplier: supplier.trim() || undefined,
        note: note.trim(),
        status: 'CONFIRMED',
        lines: lines.map((line) => ({
          itemId: line.itemId,
          qty: Number(line.qty),
          unit: line.unit,
          unitPrice: line.unitPrice === '' ? null : Number(line.unitPrice),
          batchCode: line.batchCode.trim() || undefined,
          expiresAt: line.expiry ? new Date(`${line.expiry}T23:59:59+07:00`).toISOString() : undefined,
          confirmOpeningZero: line.openingZero,
        })),
      })
      if (ok) onClose()
      else setError('Chưa lưu được phiếu nhập. Dữ liệu nhập vẫn được giữ để kiểm tra và thử lại.')
    } finally {
      setBusy(false)
    }
  }

  const hasAllPrices = lines.every((line) => line.unitPrice !== '')
  const total = lines.reduce((sum, line) => sum + Math.round(Number(line.qty) * Number(line.unitPrice)), 0)
  return (
    <Dialog title="Phiếu nhập kho" onClose={() => !busy && onClose()}>
      <form className="stack-sm" onSubmit={submit}>
        <fieldset className="v25-form-fields" disabled={busy}>
          <div className="v25-field-grid v25-receipt-details">
            <Field label="Ngày nhập">
              <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Nhà cung cấp">
              <input value={supplier} maxLength={150} onChange={(e) => setManualSupplier(e.target.value)} />
            </Field>
          </div>
          {lines.map((line, index) => {
            const item = items.find((entry) => entry.id === line.itemId)
            const factor =
              item && line.unit === item.displayUnit && line.unit !== item.unit
                ? (item.conversionFactor ?? 1)
                : 1
            const baseQty = Number(line.qty) * factor
            const lineTotal =
              line.unitPrice === '' ? null : Math.round(Number(line.qty) * Number(line.unitPrice))
            return (
              <fieldset className="v25-receipt-line" key={line.id}>
                <legend>Dòng {index + 1}</legend>
                <Field label="Mặt hàng">
                  <select
                    value={line.itemId}
                    onChange={(e) => {
                      const next = items.find((entry) => entry.id === e.target.value)
                      if (next)
                        update(line.id, {
                          itemId: next.id,
                          unit: next.displayUnit ?? next.unit,
                          openingZero: false,
                        })
                    }}
                  >
                    {items.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="v25-field-grid">
                  <Field label="Số lượng">
                    <input
                      type="number"
                      min="0.000001"
                      step="any"
                      inputMode="decimal"
                      required
                      value={line.qty}
                      onChange={(e) => update(line.id, { qty: e.target.value })}
                    />
                  </Field>
                  <Field label="Đơn vị">
                    <select value={line.unit} onChange={(e) => update(line.id, { unit: e.target.value })}>
                      <option>{item?.unit}</option>
                      {item?.displayUnit && item.displayUnit !== item.unit && item.conversionFactor && (
                        <option>{item.displayUnit}</option>
                      )}
                    </select>
                  </Field>
                  <Field label="Đơn giá">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={line.unitPrice}
                      onChange={(e) => update(line.id, { unitPrice: e.target.value })}
                    />
                  </Field>
                  {item?.trackBatch && (
                    <>
                      <Field label="Mã lô">
                        <input
                          maxLength={80}
                          value={line.batchCode}
                          onChange={(e) => update(line.id, { batchCode: e.target.value })}
                        />
                      </Field>
                      <Field label="Hạn sử dụng">
                        <input
                          type="date"
                          value={line.expiry}
                          onChange={(e) => update(line.id, { expiry: e.target.value })}
                        />
                      </Field>
                    </>
                  )}
                </div>
                {item && item.onHandQty == null && (
                  <label className="v25-check">
                    <input
                      type="checkbox"
                      required
                      checked={line.openingZero}
                      onChange={(e) => update(line.id, { openingZero: e.target.checked })}
                    />
                    Xác nhận tồn đầu bằng 0
                  </label>
                )}
                <div className="row-wrap">
                  <span>
                    {new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 6 }).format(baseQty)}{' '}
                    {item?.unit} · {lineTotal === null ? 'Chưa có giá' : money(lineTotal)}
                  </span>
                  {lines.length > 1 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setLines((prev) => prev.filter((entry) => entry.id !== line.id))}
                    >
                      Xóa dòng {index + 1}
                    </Button>
                  )}
                </div>
              </fieldset>
            )
          })}
          <Button
            variant="secondary"
            onClick={() =>
              setLines((prev) => [
                ...prev,
                newLine(items.find((item) => !prev.some((line) => line.itemId === item.id)) ?? items[0]),
              ])
            }
            disabled={lines.length >= 200}
          >
            Thêm dòng
          </Button>
          <Field label="Ghi chú">
            <textarea value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <strong>Tổng tiền {hasAllPrices ? money(total) : 'chưa đủ dữ liệu giá'}</strong>
          {error && <p role="alert">{error}</p>}
          <Button type="submit" disabled={busy}>
            {busy ? 'Đang lưu…' : 'Xác nhận nhập kho'}
          </Button>
        </fieldset>
      </form>
    </Dialog>
  )
}
