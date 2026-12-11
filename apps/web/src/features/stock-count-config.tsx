import { useState } from 'react'
import type { Tables } from '../../../../packages/contracts/src/index'
import { Dialog, Field } from '../components/ui'
import { FormActions, type Save, useForm } from './operations'

type Item = Tables['Ingredients'][number]

export function StockCountConfig({ items, save, close }: { items: Item[]; save: Save; close: () => void }) {
  const { busy, submit } = useForm(save, close)
  const [draft, setDraft] = useState(() =>
    items.map((item, index) => ({
      id: item.id,
      version: item.version,
      enabled: item.staffCountEnabled !== false,
      order: String(item.order ?? index + 1),
    })),
  )
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const touched = draft.filter(
    (row, index) =>
      row.enabled !== (items[index].staffCountEnabled !== false) ||
      row.order !== String(items[index].order ?? index + 1),
  )
  const valid = touched.every(
    (row) =>
      row.order.trim() !== '' &&
      Number.isInteger(Number(row.order)) &&
      Number(row.order) >= 0 &&
      Number(row.order) <= 99999,
  )
  const change = (id: string, patch: { enabled?: boolean; order?: string }) =>
    setDraft((previous) => previous.map((row) => (row.id === id ? { ...row, ...patch } : row)))

  return (
    <Dialog title="Danh sách kiểm kê đầu ca" onClose={() => !busy && close()}>
      <form
        className="stack-sm"
        onSubmit={(event) => {
          event.preventDefault()
          if (busy || !valid || touched.length === 0) return
          submit(
            'stock-count-config',
            { items: touched.map((row) => ({ ...row, order: Number(row.order) })) },
            'PATCH',
          )
        }}
      >
        <p className="muted">Áp dụng cho báo cáo tạo sau khi lưu.</p>
        <div className="v25-field-grid">
          <Field label="Tìm mặt hàng">
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
          </Field>
          <Field label="Loại mặt hàng">
            <select value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="">Tất cả</option>
              <option value="RAW_MATERIAL">Nguyên liệu</option>
              <option value="PREPARED_PRODUCT">Thành phẩm</option>
            </select>
          </Field>
        </div>
        {draft.map((row, index) => {
          const item = items[index]
          if (
            !item.name.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')) ||
            (filter && filter !== (item.itemType ?? 'RAW_MATERIAL'))
          )
            return null
          return (
            <div className="v25-row-heading v25-list-row" key={row.id}>
              <label className="v25-check">
                <input
                  type="checkbox"
                  checked={row.enabled}
                  onChange={(event) => change(row.id, { enabled: event.target.checked })}
                />
                {item.name}
              </label>
              <Field label={`Thứ tự ${item.name}`}>
                <input
                  inputMode="numeric"
                  type="number"
                  min="0"
                  max="99999"
                  value={row.order}
                  onChange={(event) => change(row.id, { order: event.target.value })}
                />
              </Field>
            </div>
          )
        })}
        <FormActions
          busy={busy}
          disabled={!valid || touched.length === 0}
          close={close}
          label="Lưu danh sách kiểm kê"
        />
      </form>
    </Dialog>
  )
}
