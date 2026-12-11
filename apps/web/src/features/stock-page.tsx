import { useState } from 'react'
import type { Tables } from '../../../../packages/contracts/src/index'
import { Badge, Button, Dialog, Empty, Field, Panel, SectionTitle, Tabs } from '../components/ui'
import { can, money } from '../lib/client'
import { formatStockQty } from './inventory-v25'
import { FormActions, type PageProps, useForm } from './operations'
import { ReceiptDialog } from './receipt-v25'
import { StockCountConfig } from './stock-count-config'
import { StockReviewDialog } from './stock-review-v25'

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
  prepared,
  save,
  close,
}: {
  item?: Item
  prepared: boolean
  save: PageProps['save']
  close: () => void
}) {
  const { busy, submit } = useForm(save, close)
  return (
    <Dialog
      title={item ? 'Sửa mặt hàng' : prepared ? 'Thêm thành phẩm' : 'Thêm nguyên liệu'}
      onClose={() => !busy && close()}
    >
      <form
        className="stack-sm"
        onSubmit={(event) => {
          event.preventDefault()
          const fields = new FormData(event.currentTarget)
          const value = (key: string) => String(fields.get(key) ?? '').trim()
          submit(
            item ? `ingredients/${item.id}` : 'ingredients',
            {
              name: value('name'),
              group: value('group'),
              unit: value('unit'),
              displayUnit: value('displayUnit') || value('unit'),
              conversionFactor: value('displayUnit') ? Number(value('conversionFactor')) : 1,
              itemType: prepared ? 'PREPARED_PRODUCT' : 'RAW_MATERIAL',
              replenishMethod: prepared ? 'PRODUCE' : 'PURCHASE',
              minimum: Number(value('minimum')),
              targetQty: value('targetQty') ? Number(value('targetQty')) : null,
              active: fields.has('active'),
              trackBatch: prepared || fields.has('trackBatch'),
              staffCountEnabled: fields.has('staffCount'),
              staffWasteAllowed: fields.has('staffWaste'),
              order: Number(value('order')),
              version: item?.version,
            },
            item ? 'PATCH' : 'POST',
          )
        }}
      >
        <Field label="Tên mặt hàng">
          <input name="name" defaultValue={item?.name} required />
        </Field>
        <div className="v25-field-grid">
          <Field label="Nhóm">
            <input name="group" defaultValue={item?.group} required />
          </Field>
          <Field label="Đơn vị cơ sở">
            <input name="unit" defaultValue={item?.unit} readOnly={item?.onHandQty != null} required />
          </Field>
          <Field label="Đơn vị đóng gói">
            <input name="displayUnit" defaultValue={item?.displayUnit} />
          </Field>
          <Field label="Định lượng mỗi gói">
            <input
              name="conversionFactor"
              type="number"
              min="0.000001"
              step="any"
              defaultValue={item?.conversionFactor ?? 1}
              required
            />
          </Field>
          <Field label="Tồn tối thiểu">
            <input
              name="minimum"
              type="number"
              min="0"
              step="any"
              defaultValue={item?.minimum ?? 0}
              required
            />
          </Field>
          <Field label="Tồn mục tiêu">
            <input name="targetQty" type="number" min="0" step="any" defaultValue={item?.targetQty ?? ''} />
          </Field>
          <Field label="Thứ tự kiểm kê">
            <input
              name="order"
              type="number"
              min="0"
              max="99999"
              defaultValue={item?.order ?? 99999}
              required
            />
          </Field>
        </div>
        <label className="v25-check">
          <input type="checkbox" name="active" defaultChecked={item?.active ?? true} /> Đang sử dụng
        </label>
        <label className="v25-check">
          <input type="checkbox" name="staffCount" defaultChecked={item?.staffCountEnabled !== false} /> Kiểm
          kê đầu ca
        </label>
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
        <FormActions busy={busy} close={close} />
      </form>
    </Dialog>
  )
}

function AdjustmentDialog({ item, save, close }: { item: Item; save: PageProps['save']; close: () => void }) {
  const { busy, submit } = useForm(save, close)
  const [direction, setDirection] = useState('1')
  const [qty, setQty] = useState('')
  const opening = item.onHandQty == null
  const delta = Number(direction) * Number(qty)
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
        <Field label={`Số lượng (${item.unit})`}>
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
          Trước {formatStockQty(item.onHandQty, item.unit)} → Sau {formatStockQty(after, item.unit)}
        </p>
        <FormActions busy={busy} disabled={after < 0} close={close} label="Xác nhận điều chỉnh" />
      </form>
    </Dialog>
  )
}

export function StockPage({
  data,
  save,
  go,
  route,
}: PageProps & { go: (route: string) => void; route: string }) {
  const sub = route.split('/')[1]
  const activeTab = sub === 'raw' ? tabs[1] : sub === 'prepared' ? tabs[2] : tabs[0]
  const [query, setQuery] = useState('')
  const [day, setDay] = useState(data.today)
  const [shift, setShift] = useState('')
  const [movementType, setMovementType] = useState('')
  const [receipt, setReceipt] = useState(false)
  const [editing, setEditing] = useState<Item | 'new'>()
  const [adjusting, setAdjusting] = useState<Item>()
  const [countConfig, setCountConfig] = useState<Item[]>()
  const [review, setReview] = useState<Tables['StockReports'][number]>()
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
  const recipes = new Map(
    data.recipes?.filter((recipe) => recipe.active).map((recipe) => [recipe.outputItemId, recipe]),
  )
  const reports = data.reports.filter(
    (report) =>
      report.date === day && (shift === '' || report.shiftId === shift) && report.reportStatus !== 'DRAFT',
  )
  const pending = new Set(
    data.stock.filter((line) => line.reconcileStatus === 'PENDING_REVIEW').map((line) => line.reportId),
  )
  const items = (
    sub === 'prepared' ? data.ingredients.filter((item) => item.itemType === 'PREPARED_PRODUCT') : raws
  ).filter((item) => find(`${item.name} ${item.group}`))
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
      ) : sub === 'raw' || sub === 'prepared' ? (
        <Panel className="stack-sm">
          <SectionTitle
            title={activeTab}
            action={edit && <Button onClick={() => setEditing('new')}>Thêm mới</Button>}
          />
          <Field label="Tìm mặt hàng">
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
          </Field>
          {sub === 'raw' && edit && (
            <Button variant="secondary" disabled={!receiptItems.length} onClick={() => setReceipt(true)}>
              Nhập kho
            </Button>
          )}
          {sub === 'prepared' && edit && (
            <Button variant="secondary" onClick={() => go('more/production')}>
              Công thức và sản xuất
            </Button>
          )}
          {items.length === 0 && <Empty>Chưa tìm thấy mặt hàng.</Empty>}
          {items.map((item) => {
            const recipe = recipes.get(item.id)
            const qty = item.availableQty
            return (
              <article className="v25-list-row stack-sm" key={item.id}>
                <div className="v25-row-heading">
                  <div>
                    <strong>{item.name}</strong>
                    <small>
                      {item.group}
                      {item.displayUnit && item.displayUnit !== item.unit
                        ? ` · 1 ${item.displayUnit} = ${item.conversionFactor} ${item.unit}`
                        : ''}
                    </small>
                  </div>
                  {!item.active ? (
                    <Badge status="CANCELLED">Ngừng sử dụng</Badge>
                  ) : qty == null ? (
                    <Badge status="CANCELLED">Chưa xác định</Badge>
                  ) : (
                    <Badge status={qty === 0 ? 'OUT' : qty <= item.minimum ? 'LOW' : 'ENOUGH'} />
                  )}
                </div>
                <small>
                  Khả dụng {formatStockQty(qty, item.unit)} · Vật lý{' '}
                  {formatStockQty(item.onHandQty, item.unit)}
                </small>
                <small>
                  Tối thiểu {formatStockQty(item.minimum, item.unit)} · Mục tiêu{' '}
                  {formatStockQty(item.targetQty, item.unit)}
                </small>
                <small>
                  Giá vốn bình quân{' '}
                  {item.averageUnitCost == null
                    ? 'Chưa xác định'
                    : `${number.format(item.averageUnitCost)} ₫/${item.unit}`}
                  {item.onHandQty != null && item.averageUnitCost != null
                    ? ` · Giá trị tồn ${money(item.onHandQty * item.averageUnitCost)}`
                    : ''}
                </small>
                {recipe && (
                  <small>
                    Công thức v{recipe.recipeVersion} · {recipe.standardOutputQty} {recipe.outputUnit}/mẻ ·{' '}
                    {recipe.shelfLifeHours ? `${recipe.shelfLifeHours} giờ` : 'Chưa xác định hạn'}
                  </small>
                )}
                {edit && (
                  <div className="row-wrap">
                    <Button size="sm" variant="secondary" onClick={() => setEditing(item)}>
                      Sửa
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setAdjusting(item)}>
                      Điều chỉnh tồn
                    </Button>
                  </div>
                )}
              </article>
            )
          })}
        </Panel>
      ) : (
        <>
          <div className="v25-metrics">
            <Panel>
              <strong>{active.length - low.length - out.length - unknown.length}</strong>
              <small>Đủ hàng</small>
            </Panel>
            <Panel>
              <strong>{low.length}</strong>
              <small>Sắp hết</small>
            </Panel>
            <Panel>
              <strong>{out.length}</strong>
              <small>Hết hàng</small>
            </Panel>
            <Panel>
              <strong>{unknown.length}</strong>
              <small>Chưa xác định</small>
            </Panel>
          </div>
          <Panel className="stack-sm">
            <SectionTitle
              title="Kiểm kê đầu ca"
              action={
                <Badge status={pending.size > 0 ? 'PENDING' : 'ENOUGH'}>{pending.size} chờ duyệt</Badge>
              }
            />
            <div className="v25-field-grid">
              <Field label="Ngày kiểm kê">
                <input
                  type="date"
                  value={day}
                  onChange={(e) => {
                    setDay(e.target.value)
                    setShift('')
                  }}
                />
              </Field>
              <Field label="Ca làm">
                <select value={shift} onChange={(e) => setShift(e.target.value)}>
                  <option value="">Tất cả ca</option>
                  {data.shifts
                    .filter((item) => item.date === day)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                </select>
              </Field>
            </div>
            {edit && active.length > 0 && (
              <Button size="sm" variant="secondary" onClick={() => setCountConfig(active)}>
                Cấu hình danh sách kiểm kê
              </Button>
            )}
            {reports.length === 0 && <Empty>Chưa có báo cáo kiểm kê trong khoảng đã chọn.</Empty>}
            {reports.map((report) => (
              <details key={report.id} className="v25-list-row" open={pending.has(report.id) || undefined}>
                <summary>
                  <strong>{actors.get(report.employeeId) ?? 'Nhân viên'}</strong> ·{' '}
                  {data.shifts.find((item) => item.id === report.shiftId)?.name ?? report.date} ·{' '}
                  {pending.has(report.id) ? 'Chờ duyệt' : 'Đã xử lý'}
                </summary>
                {data.stock
                  .filter((line) => line.reportId === report.id)
                  .map((line) => (
                    <div className="v25-row-heading" key={line.id}>
                      <span>{names.get(line.ingredientId) ?? line.ingredientId}</span>
                      <small
                        className={line.reconcileStatus === 'PENDING_REVIEW' ? 'v25-attention' : undefined}
                      >
                        Tồn {line.referenceQty ?? 'Chưa xác định'} · Đếm {line.quantity}
                        {line.confirmedQuantity !== undefined &&
                          ` · Đã xác nhận ${number.format(line.confirmedQuantity)}`}
                        {line.deltaQty != null && ` · Chênh lệch ${number.format(line.deltaQty)}`}
                      </small>
                    </div>
                  ))}
                {pending.has(report.id) && (edit || can(data, 'work.review')) && (
                  <Button size="sm" variant="secondary" onClick={() => setReview(report)}>
                    Duyệt báo cáo
                  </Button>
                )}
              </details>
            ))}
          </Panel>
          <Panel className="stack-sm">
            <SectionTitle title="Mặt hàng cần bổ sung" />
            {[...out, ...low].map((item) => (
              <div className="v25-row-heading v25-list-row" key={item.id}>
                <strong>{item.name}</strong>
                <span>
                  {item.itemType === 'PREPARED_PRODUCT' ? 'Nấu thêm' : 'Nhập thêm'}{' '}
                  {formatStockQty(
                    Math.max(0, (item.targetQty ?? item.minimum) - (item.availableQty ?? 0)),
                    item.unit,
                  )}
                </span>
              </div>
            ))}
            {!out.length && !low.length && <Empty>Chưa có mặt hàng dưới ngưỡng.</Empty>}
          </Panel>
          <Button variant="secondary" onClick={() => go('stock/waste')}>
            Hao hụt kho (
            {data.inventoryDocuments?.filter(
              (doc) => doc.docType === 'WASTE' && doc.status === 'PENDING_REVIEW',
            ).length ?? 0}{' '}
            chờ duyệt)
          </Button>
          <Button variant="secondary" onClick={() => go('stock/history')}>
            Lịch sử kho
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
      {editing && (
        <ItemDialog
          item={editing === 'new' ? undefined : editing}
          prepared={sub === 'prepared'}
          save={save}
          close={close}
        />
      )}
      {countConfig && (
        <StockCountConfig items={countConfig} save={save} close={() => setCountConfig(undefined)} />
      )}
      {review && (
        <StockReviewDialog report={review} data={data} save={save} close={() => setReview(undefined)} />
      )}
      {adjusting && <AdjustmentDialog item={adjusting} save={save} close={() => setAdjusting(undefined)} />}
    </div>
  )
}
