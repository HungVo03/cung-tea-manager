import { Info, Search } from 'lucide-react'
import { useState } from 'react'
import './stock-template-dialog.css'
import type { Workspace } from '../../../../packages/contracts/src/index'
import { Button, Dialog, Field } from '../components/ui'
import { randomId } from '../lib/client'
import { type Save, useForm } from './operations'

type Template = NonNullable<Workspace['stockCountTemplates']>[number]

export function StockTemplateDialog({
  data,
  save,
  close,
}: {
  data: Workspace
  save: Save
  close: () => void
}) {
  const templates = data.stockCountTemplates ?? []
  const [editingId, setEditingId] = useState('')
  const [name, setName] = useState('')
  const [search, setSearch] = useState('')
  const [openTime, setOpenTime] = useState('')
  const [ingredientIds, setIngredientIds] = useState<string[]>([])
  const { busy, submit } = useForm(save, close)
  const items = data.ingredients.filter((item) => item.active)
  const activeIds = new Set(items.map((item) => item.id))
  const filteredItems = items.filter((item) => item.name.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')))
  const select = (template: Template) => {
    setEditingId(template.id)
    setName(template.name)
    setOpenTime(template.openTime)
    setIngredientIds(template.ingredientIds.filter((id) => activeIds.has(id)))
  }
  const reset = () => {
    setEditingId('')
    setName('')
    setOpenTime('')
    setIngredientIds([])
  }
  const saveTemplates = (next: Template[]) => {
    if (!data.settings) return
    submit('stock-count-templates', { version: data.settings.version, templates: next }, 'PATCH')
  }
  return (
    <Dialog title="Mẫu kiểm kê" className="stock-template-dialog" onClose={() => !busy && close()}>
      <div className="stack-sm">
        <div className="stock-template-notice">
          <Info size={21} aria-hidden="true" />
          <span>Chọn nguyên liệu và giờ mở theo giờ Việt Nam. Nhân viên chỉ kiểm được khi đến giờ.</span>
          <strong>GMT+7</strong>
        </div>
        {templates.map((template) => (
          <div className="stock-template-saved" key={template.id}>
            <span>
              <strong>{template.name}</strong> · từ {template.openTime} ·{' '}
              {template.ingredientIds.filter((id) => activeIds.has(id)).length} mặt hàng
            </span>
            <div className="stock-template-saved-actions">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => select(template)}
            >
              Sửa
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => {
                if (window.confirm(`Xóa mẫu ${template.name}?`))
                  saveTemplates(templates.filter((item) => item.id !== template.id))
              }}
            >
              Xóa
            </Button>
            </div>
          </div>
        ))}
        <form
          className="stock-template-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (busy || !name.trim() || !openTime || ingredientIds.length === 0) return
            const template = { id: editingId || randomId(), name: name.trim(), openTime, ingredientIds }
            saveTemplates(
              editingId
                ? templates.map((item) => (item.id === editingId ? template : item))
                : [...templates, template],
            )
          }}
        >
          <h3>{editingId ? 'Sửa mẫu' : 'Tạo mẫu mới'}</h3>
          <div className="stock-template-fields">
          <Field label="Tên mẫu">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Ví dụ: Kiểm đầu ca"
              maxLength={120}
              required
            />
          </Field>
          <Field label="Giờ bắt đầu kiểm">
            <input
              type="time"
              value={openTime}
              onChange={(event) => setOpenTime(event.target.value)}
              required
            />
          </Field>
          </div>
          <fieldset className="stock-template-ingredients">
            <legend>Nguyên liệu cần kiểm</legend>
            <div className="stock-template-toolbar">
              <button type="button" onClick={() => setIngredientIds(items.map((item) => item.id))}>Chọn tất cả</button>
              <button type="button" onClick={() => setIngredientIds([])}>Bỏ chọn</button>
              <span>Đã chọn: {ingredientIds.length}/{items.length}</span>
            </div>
            <div className="stock-template-search">
              <Search size={20} aria-hidden="true" />
              <input aria-label="Tìm kiếm nguyên liệu" placeholder="Tìm kiếm nguyên liệu..." value={search} onChange={(event) => setSearch(event.target.value)} />
            </div>
            <div className="stock-template-grid">
            {filteredItems.map((item) => (
              <label key={item.id}>
                <input
                  type="checkbox"
                  checked={ingredientIds.includes(item.id)}
                  onChange={(event) =>
                    setIngredientIds((current) =>
                      event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id),
                    )
                  }
                />{' '}
                {item.name} ({item.unit})
              </label>
            ))}
            </div>
            {!filteredItems.length && <p className="muted">Không tìm thấy nguyên liệu.</p>}
          </fieldset>
          <div className="stock-template-actions">
            <Button type="button" variant="secondary" onClick={close} disabled={busy}>Hủy</Button>
            <Button type="submit" disabled={busy || !name.trim() || !openTime || !ingredientIds.length}>
              {busy ? 'Đang lưu…' : editingId ? 'Lưu mẫu' : 'Tạo mẫu'}
            </Button>
            {editingId && (
              <Button type="button" variant="secondary" onClick={reset}>
                Tạo mẫu khác
              </Button>
            )}
          </div>
        </form>
      </div>
    </Dialog>
  )
}
