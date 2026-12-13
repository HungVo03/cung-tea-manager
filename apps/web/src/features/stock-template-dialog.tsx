import { useState } from 'react'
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
  const [openTime, setOpenTime] = useState('')
  const [ingredientIds, setIngredientIds] = useState<string[]>([])
  const { busy, submit } = useForm(save, close)
  const items = data.ingredients.filter((item) => item.active)
  const select = (template: Template) => {
    setEditingId(template.id)
    setName(template.name)
    setOpenTime(template.openTime)
    setIngredientIds(template.ingredientIds)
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
    <Dialog title="Mẫu kiểm kê" onClose={() => !busy && close()}>
      <div className="stack-sm">
        <p className="muted">
          Chọn nguyên liệu và giờ mở theo giờ Việt Nam. Nhân viên chỉ kiểm được khi đến giờ.
        </p>
        {templates.map((template) => (
          <div className="v25-row-heading" key={template.id}>
            <span>
              <strong>{template.name}</strong> · từ {template.openTime} · {template.ingredientIds.length} mặt
              hàng
            </span>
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
        ))}
        <form
          className="stack-sm"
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
          <fieldset className="stack-sm">
            <legend>Nguyên liệu cần kiểm</legend>
            {items.map((item) => (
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
          </fieldset>
          <div className="v25-row-heading">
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
