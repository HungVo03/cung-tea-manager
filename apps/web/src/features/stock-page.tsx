import './stock-item-dialog.css'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  Bell,
  Box,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  Clock3,
  Download,
  FileText,
  History,
  Inbox,
  Moon,
  Sunrise,
  PackageX,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Calculator,
} from 'lucide-react'
import type { Tables } from '../../../../packages/contracts/src/index'
import { isStockBatchShiftId } from '../../../../packages/contracts/src/index'
import { Badge, Button, Dialog, Empty, Field, Panel, SectionTitle, Tabs } from '../components/ui'
import { addDays, can, money } from '../lib/client'
import { reminderShift } from '../lib/current-shift'
import { formatStockQty } from './inventory-v25'
import { latestPurchasePrices } from './stock-prices'
import { displayStockQty, normalizeBaseUnit, stockToBaseQty, stockUnit, stockUnitPrice, stockQuantityPair } from './stock-unit'
import { FormActions, type PageProps, useForm } from './operations'
import { ReceiptDialog } from './receipt-v25'
import { StockCountConfig } from './stock-count-config'
import { StockTemplateDialog } from './stock-template-dialog'
import { StockReviewDialog } from './stock-review-v25'
import { CookDialog, ProductionPage, RecipeDialog } from './production-page'
import { SwitchControl } from '../components/lucian'

type Item = Tables['Ingredients'][number]
const tabs = ['Tổng quan', 'Nguyên liệu', 'Thành phẩm']
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 6 })
const movementLabels: Record<Tables['InventoryMovements'][number]['movementType'], string> = {
  OPENING_BALANCE: 'Tồn đầu',
  STOCK_IN: 'Nhập kho',
  PRODUCTION_IN: 'Nhập thành phẩm',
  PRODUCTION_OUT: 'Xuất sản xuất',
  STOCKTAKE_ADJUSTMENT: 'Kiểm kê',
  ADJUSTMENT: 'Điều chỉnh',
  WASTE_OUT: 'Hao hụt',
  REVERSAL: 'Đảo giao dịch',
}

function ItemDialog({
  item,
  recipe,
  purchasePrice,
  prepared,
  items,
  today,
  save,
  close,
}: {
  item?: Item
  recipe?: Tables['Recipes'][number]
  purchasePrice?: { qty: number; total: number; complete: boolean }
  prepared: boolean
  items: Item[]
  today: string
  save: PageProps['save']
  close: () => void
}) {
  const initialPackFactor =
    item?.displayUnit && item.displayUnit !== item.unit && item.conversionFactor ? item.conversionFactor : 1
  const initialUnitBasePrice = purchasePrice?.complete
    ? purchasePrice.total / purchasePrice.qty
    : (item?.averageUnitCost ?? null)
  const initialStockQty =
    item?.onHandQty != null ? String(Number((item.onHandQty / initialPackFactor).toFixed(6))) : ''
  const initialUnitPrice =
    initialUnitBasePrice != null ? String(Number((initialUnitBasePrice * initialPackFactor).toFixed(2))) : ''
  const [busy, setBusy] = useState(false)
  const [packUnit, setPackUnit] = useState(item?.displayUnit ?? '')
  const [baseUnit, setBaseUnit] = useState(item?.unit ?? '')
  const [factor, setFactor] = useState(item?.conversionFactor ?? 1)
  const [stockQty, setStockQty] = useState(initialStockQty)
  const [unitPrice, setUnitPrice] = useState(initialUnitPrice)
  const [yieldQty, setYieldQty] = useState(recipe?.standardOutputQty ?? 1)
  const [otherCost, setOtherCost] = useState(recipe?.defaultOtherCost ?? 0)
  const [lines, setLines] = useState<{ id: string; qty: number; unit: string }[]>(
    () => recipe?.ingredients.map((line) => ({ id: line.ingredientId, qty: line.qty, unit: line.unit })) ?? [],
  )
  const options = items.filter((entry) => entry.active && entry.id !== item?.id)
  const estimatedCost = lines.reduce<number | null>((total, line) => {
    const ingredient = items.find((entry) => entry.id === line.id)
    if (total == null || ingredient?.averageUnitCost == null) return null
    return total + ingredient.averageUnitCost * line.qty * (line.unit !== ingredient.unit ? (ingredient.conversionFactor ?? 1) : 1)
  }, otherCost)
  const packFactor = packUnit && packUnit !== baseUnit && factor > 0 ? factor : 1
  return (
    <Dialog
      title={
        item
          ? prepared
            ? 'Sửa thành phẩm'
            : 'Sửa nguyên liệu'
          : prepared
            ? 'Thêm thành phẩm'
            : 'Thêm nguyên liệu'
      }
      onClose={() => !busy && close()}
      className="stock-item-dialog"
    >
      <form
        className="stack-sm stock-item-form"
        onSubmit={async (event) => {
          event.preventDefault()
          const fields = new FormData(event.currentTarget)
          const value = (key: string) => String(fields.get(key) ?? '').trim()
          const payload = {
            name: value('name'),
            group: value('group'),
            unit: value('unit'),
            displayUnit: prepared ? (item?.displayUnit || value('unit')) : value('displayUnit') || value('unit'),
            conversionFactor: prepared ? (item?.conversionFactor ?? 1) : value('displayUnit') ? Number(value('conversionFactor')) : 1,
            itemType: prepared ? 'PREPARED_PRODUCT' : 'RAW_MATERIAL',
            replenishMethod: prepared ? 'PRODUCE' : 'PURCHASE',
            minimum: stockToBaseQty(Number(value('minimum')), {
                    unit: baseUnit,
                    displayUnit: packUnit,
                    conversionFactor: factor,
                  }),
            defaultSupplier: prepared ? undefined : value('defaultSupplier'),
            targetQty: item?.targetQty ?? null,
            active: fields.has('active'),
            trackBatch: prepared || fields.has('trackBatch'),
            staffCountEnabled: fields.has('staffCount'),
            staffWasteAllowed: fields.has('staffWaste'),
            order: item?.order ?? 99999,
            version: item?.version,
          }
          setBusy(true)
          try {
            if (item) {
              const ok = await save(`ingredients/${item.id}`, payload, 'PATCH')
              if (!ok) return
              if (!prepared && stockQty !== '') {
                if (item.onHandQty == null) {
                  const receiptOk = await save(
                    'inventory-receipts',
                    {
                      docDate: today,
                      status: 'CONFIRMED',
                      supplier: payload.defaultSupplier,
                      lines: [
                        {
                          itemId: item.id,
                          qty: Number(stockQty),
                          unit: payload.displayUnit || payload.unit,
                          unitPrice: Number(unitPrice),
                          confirmOpeningZero: true,
                        },
                      ],
                    },
                    'POST',
                  )
                  if (!receiptOk) return
                } else {
                  const nextBaseQty = Number(stockQty) * packFactor
                  const deltaBase = nextBaseQty - item.onHandQty
                  if (Math.abs(deltaBase) > 1e-6) {
                    if (deltaBase > 0 && unitPrice !== '') {
                      const receiptOk = await save(
                        'inventory-receipts',
                        {
                          docDate: today,
                          status: 'CONFIRMED',
                          supplier: payload.defaultSupplier,
                          lines: [
                            {
                              itemId: item.id,
                              qty: Number((deltaBase / packFactor).toFixed(6)),
                              unit: payload.displayUnit || payload.unit,
                              unitPrice: Number(unitPrice),
                              confirmOpeningZero: true,
                            },
                          ],
                        },
                        'POST',
                      )
                      if (!receiptOk) return
                    } else {
                      const adjOk = await save(
                        'inventory-adjustments',
                        {
                          itemId: item.id,
                          movementType: 'ADJUSTMENT',
                          qtyDelta: deltaBase,
                          reason: 'Điều chỉnh từ mục sửa mặt hàng',
                        },
                        'POST',
                      )
                      if (!adjOk) return
                    }
                  }
                }
              }
              if (prepared && lines.length > 0) {
                const nextIngredients = lines.map((line) => ({
                  ingredientId: line.id,
                  qty: line.qty,
                  unit: line.unit,
                }))
                const recipeChanged =
                  !recipe ||
                  recipe.standardOutputQty !== yieldQty ||
                  recipe.outputUnit !== payload.unit ||
                  recipe.defaultOtherCost !== otherCost ||
                  recipe.shelfLifeHours !== (value('shelf') ? Number(value('shelf')) : null) ||
                  recipe.instructions !== value('instructions') ||
                  recipe.storageGuide !== value('storage') ||
                  JSON.stringify(recipe.ingredients) !== JSON.stringify(nextIngredients)
                if (recipeChanged) {
                  const recipeOk = await save(
                    recipe ? `recipes/${recipe.id}` : 'recipes',
                    {
                      outputItemId: item.id,
                      standardOutputQty: yieldQty,
                      outputUnit: payload.unit,
                      defaultOtherCost: otherCost,
                      shelfLifeHours: value('shelf') ? Number(value('shelf')) : null,
                      instructions: value('instructions'),
                      storageGuide: value('storage'),
                      ingredients: nextIngredients,
                      version: recipe?.version,
                    },
                    recipe ? 'PATCH' : 'POST',
                  )
                  if (!recipeOk) return
                }
              }
              close()
            } else {
              const ok = await save('catalog-create', {
                item: payload,
                recipe: prepared
                  ? {
                      standardOutputQty: yieldQty,
                      defaultOtherCost: otherCost,
                      shelfLifeHours: value('shelf') ? Number(value('shelf')) : null,
                      instructions: value('instructions'),
                      storageGuide: value('storage'),
                      ingredients: lines.map((line) => ({
                        ingredientId: line.id,
                        qty: line.qty,
                        unit: line.unit,
                      })),
                    }
                  : undefined,
                openingReceipt:
                  !prepared && stockQty !== ''
                    ? { qty: Number(stockQty), unitPrice: Number(unitPrice), docDate: today }
                    : undefined,
              })
              if (ok) close()
            }
          } finally {
            setBusy(false)
          }
        }}
      >
        <h3>Thông tin cơ bản</h3>
        <Field label={prepared ? 'Tên thành phẩm' : 'Tên nguyên liệu'}>
          <input name="name" defaultValue={item?.name} required />
        </Field>
        <div className="v25-field-grid stock-basic-grid">
          <Field label="Nhóm">
            <input
              name="group"
              list={prepared ? 'prepared-groups' : 'raw-groups'}
              defaultValue={item?.group ?? (prepared ? 'Thành phẩm' : '')}
              required
            />
            <datalist id={prepared ? 'prepared-groups' : 'raw-groups'}>
              {[
                ...new Set(
                  items
                    .filter(
                      (entry) =>
                        entry.active &&
                        (prepared
                          ? entry.itemType === 'PREPARED_PRODUCT'
                          : entry.itemType !== 'PREPARED_PRODUCT'),
                    )
                    .map((entry) => entry.group.trim())
                    .filter(Boolean),
                ),
              ].map((group) => (
                <option key={group} value={group} />
              ))}
            </datalist>
          </Field>
          {!prepared && (
            <Field label="Nhà cung cấp mặc định">
              <input name="defaultSupplier" maxLength={150} defaultValue={item?.defaultSupplier} />
            </Field>
          )}
        </div>
        <h3 className="stock-item-section">{prepared ? 'Đơn vị & tồn kho' : 'Định lượng & nhập kho'}</h3>
        <div className="v25-field-grid">
          <Field label="Đơn vị cơ sở">
            <input
              name="unit"
              list={prepared ? 'prepared-output-units' : 'stock-base-units'}
              placeholder={prepared ? 'Ví dụ: khay, can' : 'Chọn đơn vị'}
              value={baseUnit}
              onChange={(e) => setBaseUnit(e.target.value)}
              onBlur={() => {
                if (item?.onHandQty != null) return
                const normalized = normalizeBaseUnit(baseUnit, factor)
                if (normalized.unit !== baseUnit) {
                  if (!packUnit) setPackUnit(baseUnit)
                  setBaseUnit(normalized.unit)
                  setFactor(normalized.factor)
                }
              }}
              readOnly={item?.onHandQty != null}
              required
            />
          </Field>
          {!prepared && <>
          <Field label="Đơn vị đóng gói">
            <input
              name="displayUnit"
              list="stock-pack-units"
              placeholder="Chọn đơn vị"
              value={packUnit}
              onChange={(e) => setPackUnit(e.target.value)}
            />
          </Field>
          <Field label="Định lượng mỗi gói">
            <div className="stock-quantity-unit">
              <input
                name="conversionFactor"
                type="number"
                min="0.000001"
                step="any"
                value={factor}
                onChange={(e) => setFactor(Number(e.target.value))}
                required
              />
              <span>{baseUnit || 'đơn vị'}</span>
            </div>
          </Field>
          </>}
          <Field label={`Tồn tối thiểu (${packUnit || baseUnit || 'đơn vị'})`}>
            <div className="stock-quantity-unit">
              <input
                name="minimum"
                type="number"
                min="0"
                step="any"
                defaultValue={
                  item?.minimum != null ? Number((item.minimum / initialPackFactor).toFixed(6)) : 0
                }
                required
              />
              <span>{packUnit || baseUnit || 'đơn vị'}</span>
            </div>
          </Field>
        </div>
        <datalist id="stock-base-units">
          <option value="g" />
          <option value="kg" />
          <option value="ml" />
          <option value="lít" />
          <option value="cái" />
        </datalist>
        <datalist id="stock-pack-units">
          <option value="Gói" />
          <option value="Hộp" />
          <option value="Chai" />
          <option value="Túi" />
          <option value="Thùng" />
        </datalist>
        <datalist id="prepared-output-units">
          <option value="khay" />
          <option value="can" />
          <option value="nồi" />
          <option value="hộp" />
        </datalist>
        {packUnit && baseUnit && factor > 0 && (
          <small>
            1 {packUnit} = {number.format(factor)} {baseUnit} (đơn vị tính công thức)
          </small>
        )}
        {prepared && (
          <>
            <div className="v25-field-grid">
              <Field label="Số thành phẩm từ 1 mẻ">
                <input
                  type="number"
                  value={yieldQty || ''}
                  min="0.000001"
                  step="any"
                  required
                  onChange={(e) => setYieldQty(Number(e.target.value))}
                />
              </Field>
              <Field label="Chi phí khác mỗi mẻ (₫)">
                <input type="number" min="0" step="any" value={otherCost} onChange={(e) => setOtherCost(Number(e.target.value))} required />
              </Field>
              <Field label="Hạn dùng (giờ)">
                <input name="shelf" type="number" min="1" step="1" defaultValue={recipe?.shelfLifeHours ?? ''} />
              </Field>
            </div>
            <small>
              Ví dụ: 1 nồi tạo ra 5 can thì nhập 5, đơn vị can. Định lượng nguyên liệu bên dưới áp dụng cho cả
              mẻ.
            </small>
          </>
        )}
        {!prepared && (
          <>
            <h3 className="stock-item-heading">
              <Box size={20} /> Tồn kho &amp; giá nhập
            </h3>
            <div className="v25-field-grid">
              <Field label="Số lượng tồn kho (đơn vị)">
                <input
                  type="number"
                  placeholder="Nhập số lượng"
                  min={item?.onHandQty != null ? '0' : '0.000001'}
                  step="any"
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                />
              </Field>
              <Field label="Giá nhập mỗi đơn vị đóng gói (đ)">
                <input
                  type="number"
                  placeholder="Nhập giá tiền"
                  min="0"
                  step="any"
                  required={stockQty !== '' && item?.onHandQty == null}
                  readOnly={item?.onHandQty != null && Number(stockQty) * packFactor <= item.onHandQty}
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                />
              </Field>
            </div>
            <div className="stock-calculation" aria-live="polite">
              <strong className="stock-calculation-title">
                <Calculator size={20} /> Hệ thống tự tính <em>Tự động</em>
              </strong>
              <span>
                Tổng tiền tồn kho{' '}
                <b>
                  {stockQty && unitPrice !== ''
                    ? money(Number(stockQty) * Number(unitPrice))
                    : 'Chưa xác định'}
                </b>
              </span>
              <span>
                Tổng tồn quy đổi{' '}
                <b>
                  {stockQty ? `${number.format(Number(stockQty) * packFactor)} ${baseUnit}` : 'Chưa xác định'}
                </b>
              </span>
              <span>
                Đơn giá pha chế{' '}
                <b>
                  {unitPrice !== '' && factor > 0
                    ? `${number.format(Number(unitPrice) / packFactor)} đ/${baseUnit}`
                    : 'Chưa xác định'}
                </b>
              </span>
            </div>
            <small>{item?.onHandQty != null ? 'Giá nhập áp dụng khi tăng số lượng tồn và tạo phiếu nhập mới.' : 'Để trống số lượng nếu chưa xác định tồn đầu. Số lượng nhập sẽ tạo phiếu nhập kho.'}</small>
          </>
        )}
        {prepared && (
          <>
            <h3>Công thức</h3>
            {lines.map((line, index) => {
              const selected = items.find((entry) => entry.id === line.id)
              return (
                <div className="v25-receipt-line stack-sm stock-recipe-line" key={index}>
                  <div className="stock-recipe-heading">
                    <strong>Nguyên liệu {index + 1}</strong>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setLines(lines.filter((_, i) => i !== index))}
                    >
                      × Xóa nguyên liệu {index + 1}
                    </Button>
                  </div>
                  <Field label={`Chọn nguyên liệu ${index + 1}`}>
                    <select
                      value={line.id}
                      onChange={(e) =>
                        setLines(lines.map((x, i) => (i === index ? { ...x, id: e.target.value, unit: items.find((entry) => entry.id === e.target.value)?.unit ?? '' } : x)))
                      }
                    >
                      {options
                        .filter(
                          (entry) => entry.id === line.id || !lines.some((other) => other.id === entry.id),
                        )
                        .map((entry) => (
                          <option key={entry.id} value={entry.id}>
                            {entry.name}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <div className="v25-field-grid">
                    <Field label={`Định lượng (${line.unit || selected?.unit || ''})`}>
                      <input
                        type="number"
                        min="0.000001"
                        step="any"
                        inputMode="decimal"
                        required
                        value={line.qty}
                        onChange={(e) =>
                          setLines(
                            lines.map((x, i) => (i === index ? { ...x, qty: Number(e.target.value) } : x)),
                          )
                        }
                      />
                    </Field>
                    <Field label={`Đơn vị nguyên liệu ${index + 1}`}>
                      <select
                        value={line.unit}
                        onChange={(e) =>
                          setLines(lines.map((x, i) => (i === index ? { ...x, unit: e.target.value } : x)))
                        }
                      >
                        <option value={selected?.unit ?? ''}>
                          {selected?.unit ?? ''} (Đơn vị quy đổi)
                        </option>
                        {selected?.displayUnit &&
                          selected.displayUnit !== selected.unit &&
                          (selected.conversionFactor ?? 0) > 0 && (
                            <option value={selected.displayUnit}>
                              {selected.displayUnit} (Đơn vị đóng gói · 1 {selected.displayUnit} ={' '}
                              {number.format(selected.conversionFactor!)} {selected.unit})
                            </option>
                          )}
                      </select>
                    </Field>
                  </div>
                  <small>
                    {selected?.displayUnit &&
                      line.unit === selected.displayUnit &&
                      selected.displayUnit !== selected.unit &&
                      selected.conversionFactor
                      ? `Quy đổi: ${number.format(line.qty * selected.conversionFactor)} ${selected.unit} · `
                      : ''}
                    {selected?.averageUnitCost == null
                      ? 'Chưa xác định giá vốn'
                      : money(
                          selected.averageUnitCost *
                            line.qty *
                            (line.unit !== selected.unit ? (selected.conversionFactor ?? 1) : 1),
                        )}
                  </small>
                </div>
              )
            })}
            {options.some((entry) => !lines.some((line) => line.id === entry.id)) && (
              <Button
                className="stock-add-ingredient"
                type="button"
                variant="secondary"
                onClick={() => {
                  const next = options.find((entry) => !lines.some((line) => line.id === entry.id))
                  if (next) setLines([...lines, { id: next.id, qty: 1, unit: next.unit }])
                }}
              >
                <Plus size={18} /> Thêm nguyên liệu
              </Button>
            )}
            <p aria-live="polite">
              Giá vốn dự kiến {estimatedCost == null || lines.length === 0 ? 'chưa đủ dữ liệu' : `${money(estimatedCost)}/mẻ${yieldQty > 0 ? ` · ${number.format(estimatedCost / yieldQty)} ₫/${baseUnit}` : ''}`}
            </p>
            <Field label="Hướng dẫn nấu">
              <textarea name="instructions" defaultValue={recipe?.instructions ?? ''} maxLength={1000} />
            </Field>
            <Field label="Bảo quản">
              <textarea name="storage" defaultValue={recipe?.storageGuide ?? ''} maxLength={1000} />
            </Field>
          </>
        )}
        <h3 className="stock-item-heading">
          <Settings size={20} /> Cảnh báo &amp; cài đặt
        </h3>
        <SwitchControl name="active" label="Đang sử dụng" defaultChecked={item?.active ?? true} />
        <SwitchControl
          name="staffCount"
          label="Kiểm kê đầu ca"
          defaultChecked={item?.staffCountEnabled !== false}
        />
        {prepared ? (
          <label className="v25-check">
            <input type="checkbox" name="staffWaste" defaultChecked={item?.staffWasteAllowed} /> Cho nhân viên
            báo hao hụt
          </label>
        ) : (
          <label className="v25-check">
            <input type="checkbox" name="trackBatch" defaultChecked={item?.trackBatch} /> Theo dõi lô và hạn
            dùng
          </label>
        )}
        <FormActions
          busy={busy}
          disabled={prepared && !item && lines.length === 0}
          close={close}
          label={prepared ? 'Lưu thành phẩm' : 'Lưu nguyên liệu'}
        />
      </form>
    </Dialog>
  )
}

function AdjustmentDialog({ item, save, close }: { item: Item; save: PageProps['save']; close: () => void }) {
  const { busy, submit } = useForm(save, close)
  const [direction, setDirection] = useState('1')
  const [qty, setQty] = useState('')
  const opening = item.onHandQty == null
  const delta = stockToBaseQty(Number(direction) * Number(qty), item)
  const after = (item.onHandQty ?? 0) + delta
  return (
    <Dialog title={opening ? 'Xác nhận tồn đầu' : 'Điều chỉnh tồn kho'} onClose={() => !busy && close()}>
      <form
        className="stack-sm"
        onSubmit={(event) => {
          event.preventDefault()
          if (busy || after < 0) return
          const fields = new FormData(event.currentTarget)
          submit('inventory-adjustments', {
            itemId: item.id,
            qtyDelta: delta,
            expectedVersion: item.version,
            movementType: opening ? 'OPENING_BALANCE' : 'ADJUSTMENT',
            reason: [fields.get('reason'), fields.get('note')].filter(Boolean).join(' · '),
          })
        }}
      >
        <strong>{item.name}</strong>
        {!opening && (
          <Field label="Loại điều chỉnh">
            <select value={direction} onChange={(e) => setDirection(e.target.value)}>
              <option value="1">Tăng tồn</option>
              <option value="-1">Giảm tồn</option>
            </select>
          </Field>
        )}
        <Field label={`Số lượng (${stockUnit(item)})`}>
          <input
            type="number"
            required
            min={opening ? '0' : '0.000001'}
            inputMode="decimal"
            step="any"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
          />
        </Field>
        <Field label="Lý do">
          <select name="reason">
            <option>Đối soát tồn thực tế</option>
            <option>Cập nhật số đầu kỳ</option>
            <option>Điều chỉnh khác</option>
          </select>
        </Field>
        <Field label="Ghi chú">
          <textarea name="note" maxLength={900} />
        </Field>
        <p aria-live="polite">
          Trước{' '}
          {item.onHandQty == null
            ? 'Chưa xác định tồn'
            : formatStockQty(displayStockQty(item.onHandQty, item), stockUnit(item))}{' '}
          → Sau {formatStockQty(displayStockQty(after, item), stockUnit(item))}
        </p>
        <FormActions busy={busy} disabled={after < 0} close={close} label="Xác nhận điều chỉnh" />
      </form>
    </Dialog>
  )
}

export function StockPage({
  data,
  save,
  token,
  flash,
  go,
  route,
}: PageProps & { go: (route: string) => void; route: string }) {
  const queryClient = useQueryClient()
  const sub = route.split('/')[1]
  const activeTab = sub === 'raw' ? tabs[1] : sub === 'prepared' ? tabs[2] : tabs[0]
  const [query, setQuery] = useState('')
  const [day, setDay] = useState(data.today)
  const [shift, setShift] = useState('')
  const [movementType, setMovementType] = useState('')
  const [receipt, setReceipt] = useState(false)
  const [editing, setEditing] = useState<Item | 'new'>()
  const [deleting, setDeleting] = useState<Item>()
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [adjusting, setAdjusting] = useState<Item>()
  const [recipeItem, setRecipeItem] = useState<Item>()
  const [cookItem, setCookItem] = useState<Item>()
  const [rawFilter, setRawFilter] = useState('all')
  const [preparedFilter, setPreparedFilter] = useState('all')
  const [showProductionHistory, setShowProductionHistory] = useState(false)
  const [countConfig, setCountConfig] = useState<Item[]>()
  const [templateDialog, setTemplateDialog] = useState(false)
  const [review, setReview] = useState<Tables['StockReports'][number]>()
  const [reviewQuantities, setReviewQuantities] = useState<Record<string, string>>({})
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({})
  const [reviewVerified, setReviewVerified] = useState<Record<string, boolean>>({})
  const [reviewBusy, setReviewBusy] = useState<string>()
  const [reminding, setReminding] = useState(false)
  const targetShift = reminderShift(data.shifts, shift, day, data.today, data.now)
  const edit = can(data, 'ingredients.edit')
  const raws = data.ingredients.filter((item) => item.itemType !== 'PREPARED_PRODUCT')
  const active = data.ingredients.filter((item) => item.active)
  const low = active.filter(
    (item) => item.availableQty != null && item.availableQty > 0 && item.availableQty <= item.minimum,
  )
  const out = active.filter((item) => item.availableQty === 0)
  const unknown = active.filter((item) => item.availableQty == null)
  const find = (name: string) => name.toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi'))
  const names = new Map(data.ingredients.map((item) => [item.id, item.name]))
  const actors = new Map(data.employees.map((item) => [item.id, item.name]))
  const purchasePrices = latestPurchasePrices(data)
  const recipes = new Map(
    data.recipes?.filter((recipe) => recipe.active).map((recipe) => [recipe.outputItemId, recipe]),
  )
  const reports = data.reports.filter(
    (report) =>
      report.date === day &&
      (shift === '' || report.shiftId === shift) &&
      !isStockBatchShiftId(report.shiftId) &&
      Boolean(report.templateId) &&
      (report.reportStatus !== 'DRAFT' ||
        data.stock.some(
          (line) => line.reportId === report.id && line.reconcileStatus === 'RECOUNT_REQUIRED',
        )),
  )
  const reportGroups: Array<{ id: string | undefined; name: string; reports: typeof reports }> = (
    data.stockCountTemplates ?? []
  ).map((template) => ({ id: template.id, name: template.name, reports: [] }))
  for (const report of reports) {
    let group = reportGroups.find((item) => item.id === report.templateId)
    if (!group) {
      group = { id: report.templateId, name: report.templateName || 'Kiểm kê không theo mẫu', reports: [] }
      reportGroups.push(group)
    }
    group.reports.push(report)
  }
  const pending = new Set(
    data.stock.filter((line) => line.reconcileStatus === 'PENDING_REVIEW').map((line) => line.reportId),
  )
  const visiblePending = reports.filter((report) => pending.has(report.id)).length
  const rawItems = raws.filter((item) => find(`${item.name} ${item.group}`))
  const rawGroups = [...new Set(rawItems.map((item) => item.group.trim()).filter(Boolean))]
  const unknownRawCount = rawItems.filter((item) => item.availableQty == null).length
  const effectiveRawFilter =
    (rawFilter === 'unknown' && unknownRawCount === 0) ||
    (rawFilter.startsWith('group:') && !rawGroups.includes(rawFilter.slice(6)))
      ? 'all'
      : rawFilter
  const visibleRaw = rawItems.filter(
    (item) =>
      effectiveRawFilter === 'all' ||
      (effectiveRawFilter === 'unknown'
        ? item.availableQty == null
        : `group:${item.group.trim()}` === effectiveRawFilter),
  )
  const preparedItems = data.ingredients.filter(
    (item) => item.itemType === 'PREPARED_PRODUCT' && find(`${item.name} ${item.group}`),
  )
  const preparedGroups = [...new Set(preparedItems.map((item) => item.group.trim()).filter(Boolean))]
  const unknownPreparedCount = preparedItems.filter((item) => item.availableQty == null).length
  const noRecipePreparedCount = preparedItems.filter((item) => !recipes.has(item.id)).length
  const effectivePreparedFilter =
    (preparedFilter === 'unknown' && unknownPreparedCount === 0) ||
    (preparedFilter === 'no-recipe' && noRecipePreparedCount === 0) ||
    (preparedFilter.startsWith('group:') && !preparedGroups.includes(preparedFilter.slice(6)))
      ? 'all'
      : preparedFilter
  const visiblePrepared = preparedItems.filter(
    (item) =>
      effectivePreparedFilter === 'all' ||
      (effectivePreparedFilter === 'unknown'
        ? item.availableQty == null
        : effectivePreparedFilter === 'no-recipe'
          ? !recipes.has(item.id)
          : `group:${item.group.trim()}` === effectivePreparedFilter),
  )
  const receiptItems = raws.filter((item) => item.active)
  const close = () => setEditing(undefined)
  return (
    <div className="stack v25-page">
      <Tabs
        tabs={tabs}
        current={activeTab}
        onChange={(tab) => go(tab === tabs[1] ? 'stock/raw' : tab === tabs[2] ? 'stock/prepared' : 'stock')}
      />
      {sub === 'history' ? (
        <Panel className="stack-sm">
          <SectionTitle title="Lịch sử kho" />
          <div className="v25-field-grid">
            <Field label="Ngày giao dịch">
              <input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
            </Field>
            <Field label="Tìm mặt hàng hoặc người thực hiện">
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
            </Field>
            <Field label="Loại giao dịch">
              <select value={movementType} onChange={(e) => setMovementType(e.target.value)}>
                <option value="">Tất cả</option>
                {Object.entries(movementLabels).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {(data.inventoryMovements ?? [])
            .filter(
              (movement) =>
                (!day ||
                  new Date(movement.createdAt).toLocaleDateString('sv-SE', {
                    timeZone: 'Asia/Ho_Chi_Minh',
                  }) === day) &&
                (!movementType || movement.movementType === movementType) &&
                find(`${names.get(movement.itemId) ?? ''} ${actors.get(movement.actorId) ?? ''}`),
            )
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .slice(0, 100)
            .map((movement) => (
              <article className="v25-list-row" key={movement.id}>
                <strong>{names.get(movement.itemId) ?? movement.itemId}</strong>
                <span>
                  {movementLabels[movement.movementType]} · {movement.qtyDelta > 0 ? '+' : ''}
                  {number.format(movement.qtyDelta)} {movement.unit}
                </span>
                <small>
                  {formatStockQty(movement.qtyBefore, movement.unit)} →{' '}
                  {formatStockQty(movement.qtyAfter, movement.unit)} ·{' '}
                  {actors.get(movement.actorId) ?? movement.actorId} · {movement.reason}
                </small>
              </article>
            ))}
          {!data.inventoryMovements?.length && <Empty>Chưa có giao dịch kho.</Empty>}
        </Panel>
      ) : sub === 'prepared' ? (
        <section className="prepared-page" aria-label="Thành phẩm">
          <div className="prepared-toolbar">
            <label className="prepared-search">
              <Search size={20} aria-hidden="true" />
              <input
                type="search"
                aria-label="Tìm thành phẩm"
                placeholder="Tìm thành phẩm..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            {edit && (
              <Button onClick={() => setEditing('new')}>
                <Plus size={19} /> Thêm mới
              </Button>
            )}
          </div>
          <div className="prepared-filters">
            <button
              type="button"
              aria-pressed={effectivePreparedFilter === 'all'}
              onClick={() => setPreparedFilter('all')}
            >
              Tất cả ({preparedItems.length})
            </button>
            {unknownPreparedCount > 0 && (
              <button
                type="button"
                aria-pressed={effectivePreparedFilter === 'unknown'}
                onClick={() => setPreparedFilter('unknown')}
              >
                Chưa xác định ({unknownPreparedCount})
              </button>
            )}
            {noRecipePreparedCount > 0 && (
              <button
                type="button"
                aria-pressed={effectivePreparedFilter === 'no-recipe'}
                onClick={() => setPreparedFilter('no-recipe')}
              >
                Chưa có công thức ({noRecipePreparedCount})
              </button>
            )}
            {preparedGroups.map((group) => (
              <button
                key={group}
                type="button"
                aria-pressed={effectivePreparedFilter === `group:${group}`}
                onClick={() => setPreparedFilter(`group:${group}`)}
              >
                {group} ({preparedItems.filter((item) => item.group.trim() === group).length})
              </button>
            ))}
          </div>
          {visiblePrepared.length === 0 && <Empty>Chưa tìm thấy thành phẩm.</Empty>}
          {visiblePrepared.map((item) => {
            const recipe = recipes.get(item.id)
            const qty = item.availableQty
            const quantityPair = stockQuantityPair(qty, item)
            return (
              <article className="prepared-card" key={item.id}>
                <div className="prepared-card-head">
                  <div className="prepared-name">
                    <strong>{item.name}</strong>
                    <span>{item.group}</span>
                  </div>
                  <div className="prepared-card-status">
                    {!item.active ? (
                      <Badge status="CANCELLED">Ngừng sử dụng</Badge>
                    ) : qty == null ? (
                      <span className="prepared-unknown">● Chưa xác định</span>
                    ) : (
                      <Badge status={qty === 0 ? 'OUT' : qty <= item.minimum ? 'LOW' : 'ENOUGH'} />
                    )}
                    {edit && (
                      <button
                        type="button"
                        className="prepared-edit"
                        aria-label={`Sửa ${item.name}`}
                        onClick={() => setEditing(item)}
                      >
                        <Pencil size={19} />
                      </button>
                    )}
                  </div>
                </div>
                {recipe && (
                  <div className="prepared-recipe">
                    <FileText size={16} /> Công thức v{recipe.recipeVersion} · {recipe.standardOutputQty}{' '}
                    {recipe.outputUnit}/mẻ ·{' '}
                    {recipe.shelfLifeHours ? `${recipe.shelfLifeHours} giờ` : 'Chưa xác định hạn'}
                  </div>
                )}
                <div className="prepared-stats">
                  <div>
                    <span>Tồn kho / Quy đổi</span>
                    <strong>
                      {quantityPair.pack == null ? '—' : formatStockQty(quantityPair.pack, stockUnit(item))} /{' '}
                      {quantityPair.base == null ? '—' : formatStockQty(quantityPair.base, item.unit)}
                    </strong>
                    {item.onHandQty != null && qty != null && item.onHandQty !== qty && (
                      <small>Tồn vật lý: {formatStockQty(displayStockQty(item.onHandQty, item), stockUnit(item))}</small>
                    )}
                  </div>
                  <div>
                    <span>Tối thiểu</span>
                    <strong>{formatStockQty(displayStockQty(item.minimum, item), stockUnit(item))}</strong>
                  </div>
                  <div>
                    <span>Giá vốn BQ</span>
                    <strong>
                      {item.averageUnitCost == null
                        ? '—'
                        : `${number.format(item.averageUnitCost)} ₫/${item.unit}`}
                    </strong>
                  </div>
                </div>
                {edit && (
                  <div className="prepared-actions">
                    <Button size="sm" variant="secondary" onClick={() => setRecipeItem(item)}>
                      {recipe ? <Settings size={17} /> : <Plus size={17} />}
                      {recipe ? 'Sửa công thức' : 'Thêm công thức'}
                    </Button>
                    <div>
                      {recipe && item.active && (
                        <Button size="sm" onClick={() => setCookItem(item)}>
                          Nấu mẻ mới
                        </Button>
                      )}
                      <Button size="sm" variant="secondary" onClick={() => setAdjusting(item)}>
                        <Box size={17} /> Điều chỉnh tồn
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        aria-label={`Xóa ${item.name}`}
                        onClick={() => setDeleting(item)}
                      >
                        <Trash2 size={17} /> Xóa
                      </Button>
                    </div>
                  </div>
                )}
              </article>
            )
          })}
          <button
            type="button"
            className="prepared-history-toggle"
            aria-expanded={showProductionHistory}
            onClick={() => setShowProductionHistory(!showProductionHistory)}
          >
            {showProductionHistory ? 'Ẩn theo dõi sản xuất' : 'Xem tồn theo mẻ và lịch sử sản xuất'}
          </button>
          {showProductionHistory && (
            <ProductionPage data={data} save={save} token={token} flash={flash} go={go} embedded />
          )}
        </section>
      ) : sub === 'raw' ? (
        <section className="prepared-page" aria-label="Nguyên liệu">
          <label className="prepared-search raw-search">
            <Search size={20} aria-hidden="true" />
            <input
              type="search"
              aria-label="Tìm nguyên liệu"
              placeholder="Tìm nguyên liệu..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {edit && (
            <div className="raw-toolbar">
              <Button variant="secondary" disabled={!receiptItems.length} onClick={() => setReceipt(true)}>
                <Download size={19} /> Nhập kho
              </Button>
              <Button onClick={() => setEditing('new')}>
                <Plus size={19} /> Thêm mới
              </Button>
            </div>
          )}
          <div className="prepared-filters">
            <button
              type="button"
              aria-pressed={effectiveRawFilter === 'all'}
              onClick={() => setRawFilter('all')}
            >
              Tất cả ({rawItems.length})
            </button>
            {unknownRawCount > 0 && (
              <button
                type="button"
                aria-pressed={effectiveRawFilter === 'unknown'}
                onClick={() => setRawFilter('unknown')}
              >
                Chưa xác định ({unknownRawCount})
              </button>
            )}
            {rawGroups.map((group) => (
              <button
                key={group}
                type="button"
                aria-pressed={effectiveRawFilter === `group:${group}`}
                onClick={() => setRawFilter(`group:${group}`)}
              >
                {group} ({rawItems.filter((item) => item.group.trim() === group).length})
              </button>
            ))}
          </div>
          {visibleRaw.length === 0 && <Empty>Chưa tìm thấy nguyên liệu.</Empty>}
          {visibleRaw.map((item) => {
            const qty = item.availableQty
            const quantityPair = stockQuantityPair(qty, item)
            const price = purchasePrices.get(item.id)
            return (
              <article className="prepared-card" key={item.id}>
                <div className="prepared-card-head">
                  <div className="prepared-name">
                    <strong>{item.name}</strong>
                    <span>{item.group}</span>
                  </div>
                  {!item.active ? (
                    <Badge status="CANCELLED">Ngừng sử dụng</Badge>
                  ) : qty == null ? (
                    <span className="prepared-unknown">● Chưa xác định</span>
                  ) : (
                    <Badge status={qty === 0 ? 'OUT' : qty <= item.minimum ? 'LOW' : 'ENOUGH'} />
                  )}
                </div>
                {item.displayUnit && item.displayUnit !== item.unit && item.conversionFactor != null && (
                  <small className="prepared-recipe">
                    1 {item.displayUnit} = {number.format(item.conversionFactor)} {item.unit}
                  </small>
                )}
                <div className="prepared-stats raw-stats">
                  <div>
                    <span>Tồn kho / Quy đổi</span>
                    <strong>
                      {quantityPair.pack == null ? '—' : formatStockQty(quantityPair.pack, stockUnit(item))} /{' '}
                      {quantityPair.base == null ? '—' : formatStockQty(quantityPair.base, item.unit)}
                    </strong>
                    {item.onHandQty != null && qty != null && item.onHandQty !== qty && (
                      <small>Tồn vật lý: {formatStockQty(displayStockQty(item.onHandQty, item), stockUnit(item))}</small>
                    )}
                  </div>
                  <div>
                    <span>Tối thiểu</span>
                    <strong>{formatStockQty(displayStockQty(item.minimum, item), stockUnit(item))}</strong>
                  </div>
                  <div>
                    <span>Giá nhập / gói</span>
                    <strong>
                      {price?.complete
                        ? `${number.format(stockUnitPrice(price.total / price.qty, item))} ₫/${stockUnit(item)}`
                        : '—'}{' '}
                    </strong>
                  </div>
                  <div>
                    <span>Giá tồn kho</span>
                    <strong>
                      {item.averageUnitCost == null || item.onHandQty == null
                        ? 'Chưa xác định'
                        : money(item.averageUnitCost * item.onHandQty)}
                    </strong>
                  </div>
                </div>
                {edit && (
                  <div className="raw-actions">
                    <Button size="sm" variant="secondary" onClick={() => setEditing(item)}>
                      <Pencil size={17} /> Sửa
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setAdjusting(item)}>
                      <Box size={17} /> Điều chỉnh tồn
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      aria-label={`Xóa ${item.name}`}
                      onClick={() => setDeleting(item)}
                    >
                      <Trash2 size={17} /> Xóa
                    </Button>
                  </div>
                )}
              </article>
            )
          })}
        </section>
      ) : (
        <>
          <div className="v25-metrics stock-overview-metrics">
            <Panel className="stock-metric stock-metric-good">
              <Inbox aria-hidden="true" />
              <strong>{active.length - low.length - out.length - unknown.length}</strong>
              <small>Đủ hàng</small>
            </Panel>
            <Panel className="stock-metric stock-metric-low">
              <AlertTriangle aria-hidden="true" />
              <strong>{low.length}</strong>
              <small>Sắp hết</small>
            </Panel>
            <Panel className="stock-metric stock-metric-out">
              <AlertTriangle aria-hidden="true" />
              <strong>{out.length}</strong>
              <small>Hết hàng</small>
            </Panel>
            <Panel className="stock-metric stock-metric-unknown">
              <CircleHelp aria-hidden="true" />
              <strong>{unknown.length}</strong>
              <small>Chưa xác định</small>
            </Panel>
          </div>
          <Panel className="stack-sm stock-overview-panel stock-count-panel">
            <header className="stock-count-title">
              <h2>
                <span className="stock-count-title-icon" aria-hidden="true">
                  <ClipboardList size={18} />
                </span>
                {data.stockCountTemplates?.length ? 'Kiểm kê theo mẫu' : 'Kiểm kê đầu ca'}
              </h2>
              <Badge status={visiblePending > 0 ? 'PENDING' : 'ENOUGH'}>{visiblePending} chờ duyệt</Badge>
            </header>
            {(() => {
              const parsed = new Date(`${day}T00:00:00+07:00`)
              const formattedDate = Number.isNaN(parsed.getTime())
                ? day
                : new Intl.DateTimeFormat('vi-VN', {
                    timeZone: 'Asia/Ho_Chi_Minh',
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  }).format(parsed)
              const weekday = Number.isNaN(parsed.getTime())
                ? ''
                : new Intl.DateTimeFormat('vi-VN', {
                    timeZone: 'Asia/Ho_Chi_Minh',
                    weekday: 'long',
                  }).format(parsed)
              const weekdayLabel = weekday ? weekday.replace(/^./, (c) => c.toUpperCase()) : ''
              return (
                <div className="v25-field-grid stock-count-fields">
                  <div className="field stock-count-date-field">
                    <div className="stock-count-field-head">
                      <span>Ngày kiểm kê</span>
                      <small>(Ngày/Tháng/Năm)</small>
                    </div>
                    <div className="stock-date-control">
                      <Calendar size={17} aria-hidden="true" className="stock-date-icon" />
                      <span className="stock-date-display">
                        {formattedDate}
                        {weekdayLabel ? ` (${weekdayLabel})` : ''}
                      </span>
                      {day === data.today && <span className="stock-today-pill">Hôm nay</span>}
                      <div className="stock-date-nav">
                        <button
                          type="button"
                          className="stock-date-step"
                          aria-label="Ngày trước"
                          onClick={() => {
                            setDay(addDays(day, -1))
                            setShift('')
                          }}
                        >
                          <ChevronLeft size={16} />
                        </button>
                        <button
                          type="button"
                          className="stock-date-step"
                          aria-label="Ngày sau"
                          onClick={() => {
                            setDay(addDays(day, 1))
                            setShift('')
                          }}
                        >
                          <ChevronRight size={16} />
                        </button>
                        <span className="stock-date-picker-wrap">
                          <ChevronDown size={16} aria-hidden="true" />
                          <input
                            type="date"
                            aria-label="Ngày kiểm kê"
                            value={day}
                            onChange={(e) => {
                              if (!e.target.value) return
                              setDay(e.target.value)
                              setShift('')
                            }}
                          />
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="field stock-count-shift-field">
                    <label htmlFor="stock-count-shift-select">Ca làm</label>
                    <div className="stock-select-control">
                      <Clock3 size={17} aria-hidden="true" className="stock-select-icon" />
                      <select
                        id="stock-count-shift-select"
                        value={shift}
                        onChange={(e) => setShift(e.target.value)}
                      >
                        <option value="">Tất cả ca</option>
                        {data.shifts
                          .filter((item) => item.date === day)
                          .map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                      </select>
                      <ChevronDown size={16} aria-hidden="true" className="stock-select-chevron" />
                    </div>
                  </div>
                </div>
              )
            })()}
            <div className="stock-count-actions">
              {data.me.role === 'OWNER' && (
                <Button
                  type="button"
                  variant="secondary"
                  className="stock-template-create-btn"
                  onClick={() => setTemplateDialog(true)}
                >
                  <Plus size={18} /> Tạo mẫu kiểm kê
                </Button>
              )}
              {(edit || can(data, 'work.review')) && (
                <Button
                  className="stock-count-remind-button"
                  disabled={!targetShift || reminding}
                  onClick={() => {
                    if (!targetShift) return
                    setReminding(true)
                    void save('notifications', { kind: 'stock-count', shiftId: targetShift.id }).finally(() =>
                      setReminding(false),
                    )
                  }}
                >
                  <span className="stock-count-remind-icon">
                    <Bell size={18} aria-hidden="true" />
                  </span>
                  <span className="stock-count-remind-copy">
                    <strong>{reminding ? 'Đang gửi...' : 'Gửi nhắc nhở'}</strong>
                    <small>
                      {targetShift ? `${targetShift.name}${!shift ? ' đang diễn ra' : ''}` : 'Chọn ca làm'}
                    </small>
                  </span>
                </Button>
              )}
            </div>
            {edit && active.length > 0 && !data.stockCountTemplates?.length && (
              <Button
                className="stock-config-button"
                size="sm"
                variant="secondary"
                onClick={() => setCountConfig(active)}
              >
                <Settings size={18} />
                Cấu hình danh sách kiểm kê
              </Button>
            )}
          </Panel>
          <Panel className="stack-sm stock-overview-panel stock-report-panel-v2">
            <div className="stock-report-section-heading">
              <h3 className="stock-count-reports-title">
                <FileText size={20} /> Báo cáo của nhân viên
              </h3>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void queryClient.invalidateQueries({ queryKey: ['workspace'] })}
              >
                <RefreshCw size={16} /> Làm mới
              </Button>
            </div>
            {reportGroups.map((group) => (
              <section
                className="stock-report-group"
                key={group.id ?? 'legacy'}
                aria-label={`Báo cáo mẫu ${group.name}`}
              >
                <details className="stock-report-group-toggle" open>
                  <summary className="stock-report-group-heading">
                    <h4>
                      {/cuối|tối/i.test(group.name) ? (
                        <Moon size={20} aria-hidden="true" />
                      ) : /đầu|sáng/i.test(group.name) ? (
                        <Sunrise size={20} aria-hidden="true" />
                      ) : (
                        <ClipboardList size={20} aria-hidden="true" />
                      )}
                      {group.name}
                    </h4>
                    <span>
                      {group.reports.length} báo cáo ·{' '}
                      {group.reports.filter((report) => pending.has(report.id)).length} chờ duyệt
                    </span>
                    <ChevronRight className="stock-report-group-chevron" size={18} aria-hidden="true" />
                  </summary>
                  {!group.reports.length && (
                    <p className="stock-report-group-empty">Chưa có báo cáo cho mẫu này.</p>
                  )}
                  {group.reports.map((report) => {
                    const employee = actors.get(report.employeeId) ?? 'Nhân viên'
                    const lines = data.stock.filter((line) => line.reportId === report.id)
                    const recountRequested = lines.some((line) => line.reconcileStatus === 'RECOUNT_REQUIRED')
                    const canReview = pending.has(report.id) && (edit || can(data, 'work.review'))
                    const pendingLines = lines.filter((line) => line.reconcileStatus === 'PENDING_REVIEW')
                    const edited = pendingLines.some(
                      (line) =>
                        reviewQuantities[line.id] !== undefined &&
                        stockToBaseQty(
                          Number(reviewQuantities[line.id]),
                          data.ingredients.find((item) => item.id === line.ingredientId) ?? { unit: '' },
                        ) !== line.quantity,
                    )
                    const changed = pendingLines.some(
                      (line) =>
                        line.referenceVersion !== undefined &&
                        data.ingredients.find((item) => item.id === line.ingredientId)?.version !==
                          line.referenceVersion,
                    )
                    const sentAt = report.countedAt ?? report.createdAt
                    const sentDate = sentAt ? new Date(sentAt) : null
                    const sentLabel =
                      sentDate && !Number.isNaN(sentDate.getTime())
                        ? new Intl.DateTimeFormat('vi-VN', {
                            timeZone: 'Asia/Ho_Chi_Minh',
                            hour: '2-digit',
                            minute: '2-digit',
                            day: '2-digit',
                            month: '2-digit',
                          }).format(sentDate)
                        : ''
                    return (
                      <form
                        key={report.id}
                        className="stock-report-card"
                        onSubmit={(event) => {
                          event.preventDefault()
                          if (
                            !canReview ||
                            reviewBusy ||
                            (edited && !reviewNotes[report.id]?.trim()) ||
                            (changed && !reviewVerified[report.id])
                          )
                            return
                          setReviewBusy(report.id)
                          void save(`stock-report-reviews/${report.id}`, {
                            action: 'APPROVE',
                            version: report.version,
                            note: reviewNotes[report.id] ?? '',
                            confirmInterimTransactions: !!reviewVerified[report.id],
                            lines: pendingLines.map((line) => ({
                              id: line.id,
                              quantity:
                                reviewQuantities[line.id] === undefined
                                  ? line.quantity
                                  : stockToBaseQty(
                                      Number(reviewQuantities[line.id]),
                                      data.ingredients.find((item) => item.id === line.ingredientId) ?? {
                                        unit: '',
                                      },
                                    ),
                              itemVersion: data.ingredients.find((item) => item.id === line.ingredientId)
                                ?.version,
                            })),
                          }).finally(() => setReviewBusy(undefined))
                        }}
                      >
                        <div className="stock-report-header">
                          <span className="stock-report-avatar" aria-hidden="true">
                            {employee
                              .trim()
                              .split(/\s+/)
                              .slice(-2)
                              .map((part) => part[0])
                              .join('')
                              .toLocaleUpperCase('vi')}
                          </span>
                          <div className="stock-report-person">
                            <strong>{employee}</strong> ·{' '}
                            {data.shifts.find((item) => item.id === report.shiftId)?.name ?? report.date}
                            {report.templateName && <> · {report.templateName}</>}
                            {sentLabel && <small>Gửi lúc {sentLabel}</small>}
                          </div>
                          <span
                            className={
                              pending.has(report.id) ? 'stock-report-status pending' : 'stock-report-status'
                            }
                          >
                            {pending.has(report.id)
                              ? '● Chờ duyệt'
                              : recountRequested
                                ? '↻ Chờ kiểm lại'
                                : '✓ Đã duyệt'}
                          </span>
                        </div>
                        <table className="stock-report-table" aria-label={`Báo cáo của ${employee}`}>
                          <thead>
                            <tr className="stock-report-row stock-report-labels">
                              <th scope="col">Mặt hàng</th>
                              <th scope="col">Tồn khi đếm</th>
                              <th scope="col">Nhân viên báo</th>
                            </tr>
                          </thead>
                          <tbody>
                            {lines.map((line) => {
                              const unitItem = data.ingredients.find(
                                (item) => item.id === line.ingredientId,
                              ) ?? { unit: '' }
                              return (
                                <tr className="stock-report-row" key={line.id}>
                                  <td>
                                    <strong>{names.get(line.ingredientId) ?? line.ingredientId}</strong>
                                  </td>
                                  <td>
                                    {line.referenceQty == null
                                      ? 'Chưa xác định'
                                      : number.format(displayStockQty(line.referenceQty, unitItem))}
                                  </td>
                                  <td>
                                    <b>
                                      {number.format(displayStockQty(line.quantity, unitItem))}{' '}
                                      {stockUnit(unitItem)}
                                    </b>
                                    {canReview && line.reconcileStatus === 'PENDING_REVIEW' && (
                                      <label className="stock-report-edit">
                                        Quản lý xác nhận{' '}
                                        <input
                                          aria-label={`Số lượng xác nhận ${names.get(line.ingredientId) ?? line.ingredientId}`}
                                          type="number"
                                          min="0"
                                          step="any"
                                          required
                                          value={
                                            reviewQuantities[line.id] ??
                                            displayStockQty(line.quantity, unitItem)
                                          }
                                          onChange={(event) =>
                                            setReviewQuantities((previous) => ({
                                              ...previous,
                                              [line.id]: event.target.value,
                                            }))
                                          }
                                        />{' '}
                                        <span>{stockUnit(unitItem)}</span>
                                      </label>
                                    )}
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                        {canReview && edited && (
                          <Field label="Lý do điều chỉnh (bắt buộc)">
                            <textarea
                              required
                              maxLength={1000}
                              value={reviewNotes[report.id] ?? ''}
                              onChange={(event) =>
                                setReviewNotes((previous) => ({
                                  ...previous,
                                  [report.id]: event.target.value,
                                }))
                              }
                            />
                          </Field>
                        )}
                        {canReview && changed && (
                          <label className="v25-check">
                            <input
                              type="checkbox"
                              required
                              checked={!!reviewVerified[report.id]}
                              onChange={(event) =>
                                setReviewVerified((previous) => ({
                                  ...previous,
                                  [report.id]: event.target.checked,
                                }))
                              }
                            />{' '}
                            Tôi đã đối soát giao dịch phát sinh sau khi kiểm kê
                          </label>
                        )}
                        <div className="stock-report-footer">
                          <details>
                            <summary>
                              Xem chi tiết <span aria-hidden="true">→</span>
                            </summary>
                            <div className="stock-report-details">
                              {lines.map((line) => (
                                <div key={line.id}>
                                  <strong>{names.get(line.ingredientId) ?? line.ingredientId}</strong>:{' '}
                                  {number.format(line.quantity)}{' '}
                                  {data.ingredients.find((item) => item.id === line.ingredientId)?.unit ?? ''}
                                  {line.confirmedQuantity != null &&
                                    ` · Đã xác nhận ${number.format(line.confirmedQuantity)}`}
                                  {line.deltaQty != null && ` · Chênh lệch ${number.format(line.deltaQty)}`}
                                </div>
                              ))}
                            </div>
                          </details>
                          {canReview && (
                            <Button type="submit" size="sm" disabled={reviewBusy === report.id}>
                              <Check size={18} />{' '}
                              {reviewBusy === report.id ? 'Đang duyệt...' : 'Duyệt báo cáo'}
                            </Button>
                          )}
                        </div>
                        {canReview && (
                          <Button type="button" size="sm" variant="ghost" onClick={() => setReview(report)}>
                            Yêu cầu kiểm kê lại
                          </Button>
                        )}
                      </form>
                    )
                  })}
                </details>
              </section>
            ))}
            {!reportGroups.length && <Empty>Chưa có báo cáo kiểm kê.</Empty>}
          </Panel>
          <Panel className="stack-sm stock-overview-panel">
            <SectionTitle title="Mặt hàng cần bổ sung" />
            {[...out, ...low].map((item) => (
              <div className="v25-row-heading v25-list-row" key={item.id}>
                <strong>{item.name}</strong>
                <span>
                  {item.itemType === 'PREPARED_PRODUCT' ? 'Nấu thêm' : 'Nhập thêm'}{' '}
                  {formatStockQty(
                    displayStockQty(
                      Math.max(0, (item.targetQty ?? item.minimum) - (item.availableQty ?? 0)),
                      item,
                    ),
                    stockUnit(item),
                  )}
                </span>
              </div>
            ))}
            {!out.length && !low.length && <Empty>Chưa có mặt hàng dưới ngưỡng.</Empty>}
          </Panel>
          <Button className="stock-overview-link" variant="secondary" onClick={() => go('stock/waste')}>
            <PackageX size={21} />
            <span>Hao hụt kho</span>
            <small>
              {data.inventoryDocuments?.filter(
                (doc) => doc.docType === 'WASTE' && doc.status === 'PENDING_REVIEW',
              ).length ?? 0}{' '}
              chờ duyệt
            </small>
            <ChevronRight size={20} />
          </Button>
          <Button className="stock-overview-link" variant="secondary" onClick={() => go('stock/history')}>
            <History size={21} />
            <span>Lịch sử kho</span>
            <ChevronRight size={20} />
          </Button>
        </>
      )}
      {receipt && receiptItems.length > 0 && (
        <ReceiptDialog
          items={receiptItems}
          today={data.today}
          save={save}
          onClose={() => setReceipt(false)}
        />
      )}
      {cookItem && recipes.get(cookItem.id) && (
        <CookDialog
          output={cookItem}
          recipe={recipes.get(cookItem.id)!}
          items={new Map(data.ingredients.map((item) => [item.id, item]))}
          save={save}
          close={() => setCookItem(undefined)}
        />
      )}
      {editing && (
        <ItemDialog
          item={editing === 'new' ? undefined : editing}
          recipe={editing === 'new' ? undefined : recipes.get(editing.id)}
          purchasePrice={editing === 'new' ? undefined : purchasePrices.get(editing.id)}
          prepared={sub === 'prepared'}
          items={data.ingredients}
          today={data.today}
          save={save}
          close={close}
        />
      )}
      {templateDialog && data.settings && (
        <StockTemplateDialog data={data} save={save} close={() => setTemplateDialog(false)} />
      )}
      {countConfig && (
        <StockCountConfig items={countConfig} save={save} close={() => setCountConfig(undefined)} />
      )}
      {review && (
        <StockReviewDialog report={review} data={data} save={save} close={() => setReview(undefined)} />
      )}
      {adjusting && <AdjustmentDialog item={adjusting} save={save} close={() => setAdjusting(undefined)} />}
      {recipeItem && (
        <RecipeDialog
          output={recipeItem}
          recipe={recipes.get(recipeItem.id)}
          items={data.ingredients}
          save={save}
          close={() => setRecipeItem(undefined)}
        />
      )}
      {deleting && (
        <Dialog
          title={deleting.itemType === 'PREPARED_PRODUCT' ? 'Xóa thành phẩm' : 'Xóa nguyên liệu'}
          onClose={() => !deleteBusy && setDeleting(undefined)}
        >
          {(() => {
            const hasHistory =
              (data.inventoryMovements ?? []).some((m) => m.itemId === deleting.id) ||
              (data.inventoryBatches ?? []).some((b) => b.itemId === deleting.id) ||
              data.stock.some((s) => s.ingredientId === deleting.id) ||
              (data.stockCountTemplates ?? []).some((t) => t.ingredientIds.includes(deleting.id)) ||
              deleting.onHandQty != null
            return (
              <div className="stack-sm">
                <p className="muted">
                  Chọn thao tác cho{' '}
                  {deleting.itemType === 'PREPARED_PRODUCT' ? 'thành phẩm' : 'nguyên liệu'}{' '}
                  <strong>{deleting.name}</strong>:
                </p>
                <div className="delete-choice-list">
                  <div className="delete-choice-card">
                    <div className="delete-choice-body">
                      <strong>1. Ngưng hoạt động</strong>
                      <p className="muted">
                        Chỉ dừng sử dụng mặt hàng, giữ nguyên toàn bộ dữ liệu tồn kho và lịch sử trong DB (không xóa data).
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      disabled={deleteBusy || !deleting.active}
                      onClick={() => {
                        setDeleteBusy(true)
                        void save(
                          `ingredients/${deleting.id}`,
                          {
                            name: deleting.name,
                            group: deleting.group,
                            unit: deleting.unit,
                            minimum: deleting.minimum,
                            ...(deleting.order !== undefined ? { order: deleting.order } : {}),
                            active: false,
                            version: deleting.version,
                          },
                          'PATCH',
                        )
                          .then((ok) => {
                            if (ok) setDeleting(undefined)
                          })
                          .finally(() => setDeleteBusy(false))
                      }}
                    >
                      {!deleting.active
                        ? 'Đã ngưng hoạt động'
                        : deleteBusy
                          ? 'Đang cập nhật…'
                          : 'Ngưng hoạt động'}
                    </Button>
                  </div>
                  <div className="delete-choice-card delete-choice-danger">
                    <div className="delete-choice-body">
                      <strong>2. Xóa khỏi DB</strong>
                      <p className="muted">
                        Xóa hẳn mặt hàng khỏi cơ sở dữ liệu. Thao tác này không thể hoàn tác.
                        {hasHistory && ' Toàn bộ lịch sử tồn kho, công thức và tham chiếu liên quan cũng sẽ bị xóa khỏi DB.'}
                      </p>
                    </div>
                    <Button
                      variant="danger"
                      disabled={deleteBusy}
                      onClick={() => {
                        setDeleteBusy(true)
                        void save(`ingredients/${deleting.id}`, { version: deleting.version }, 'DELETE')
                          .then((ok) => {
                            if (ok) setDeleting(undefined)
                          })
                          .finally(() => setDeleteBusy(false))
                      }}
                    >
                      {deleteBusy ? 'Đang xóa…' : 'Xóa khỏi DB'}
                    </Button>
                  </div>
                </div>
                <div className="form-actions">
                  <Button variant="secondary" disabled={deleteBusy} onClick={() => setDeleting(undefined)}>
                    Hủy
                  </Button>
                </div>
              </div>
            )
          })()}
        </Dialog>
      )}
    </div>
  )
}
