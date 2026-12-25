import { useState } from 'react'
import type { Tables } from '../../../../packages/contracts/src/index'
import { Badge, Button, Dialog, Empty, Field, Panel, SectionTitle, Tabs } from '../components/ui'
import { money } from '../lib/client'
import { formatStockQty } from './inventory-v25'
import { FormActions, type PageProps, useForm } from './operations'

type Item = Tables['Ingredients'][number]
type Recipe = Tables['Recipes'][number]
type RecipeLine = Recipe['ingredients'][number]
const displayNumber = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 })
const expiryDate = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
})

function baseQty(line: RecipeLine, item: Item | undefined) {
  return line.qty * (item && line.unit !== item.unit ? (item.conversionFactor ?? 1) : 1)
}

function predictedCost(lines: RecipeLine[], items: Map<string, Item>, other: number) {
  let total = other
  for (const line of lines) {
    const item = items.get(line.ingredientId)
    if (!item || item.averageUnitCost == null) return null
    total += baseQty(line, item) * item.averageUnitCost
  }
  return total
}

export function RecipeDialog({
  output,
  recipe,
  items,
  save,
  close,
}: {
  output: Item
  recipe?: Recipe
  items: Item[]
  save: PageProps['save']
  close: () => void
}) {
  const { busy, submit } = useForm(save, close)
  const catalog = new Map(items.map((item) => [item.id, item]))
  const [lines, setLines] = useState(() =>
    (recipe?.ingredients ?? []).map((line) => ({ ...line, rowId: crypto.randomUUID() })),
  )
  const [other, setOther] = useState(recipe?.defaultOtherCost ?? 0)
  const [yieldQty, setYieldQty] = useState(recipe?.standardOutputQty ?? 1)
  const cost = predictedCost(lines, catalog, other)
  const options = items.filter((item) => item.active && item.id !== output.id)
  const next = options.find((item) => !lines.some((line) => line.ingredientId === item.id))
  return (
    <Dialog
      title={recipe ? 'Tạo phiên bản công thức mới' : 'Thêm công thức'}
      onClose={() => !busy && close()}
    >
      <form
        className="stack-sm"
        onSubmit={(event) => {
          event.preventDefault()
          const fields = new FormData(event.currentTarget)
          const shelf = fields.get('shelf')
          submit(
            recipe ? `recipes/${recipe.id}` : 'recipes',
            {
              outputItemId: output.id,
              standardOutputQty: yieldQty,
              outputUnit: output.unit,
              defaultOtherCost: other,
              shelfLifeHours: shelf ? Number(shelf) : null,
              instructions: String(fields.get('instructions') ?? ''),
              storageGuide: String(fields.get('storage') ?? ''),
              ingredients: lines.map(({ ingredientId, qty, unit }) => ({ ingredientId, qty, unit })),
              version: recipe?.version,
            },
            recipe ? 'PATCH' : 'POST',
          )
        }}
      >
        <strong>{output.name}</strong>
        <div className="v25-field-grid">
          <Field label={`Số thành phẩm từ 1 mẻ (${output.unit})`}>
            <input
              type="number"
              min="0.000001"
              step="any"
              inputMode="decimal"
              value={yieldQty || ''}
              onChange={(e) => setYieldQty(Number(e.target.value))}
              required
            />
          </Field>
          <Field label="Chi phí khác mỗi mẻ (₫)">
            <input
              type="number"
              min="0"
              value={other}
              onChange={(e) => setOther(Number(e.target.value))}
              required
            />
          </Field>
          <Field label="Hạn dùng (giờ)">
            <input name="shelf" type="number" min="1" defaultValue={recipe?.shelfLifeHours ?? ''} />
          </Field>
        </div>
        {lines.map((line, index) => {
          const item = catalog.get(line.ingredientId)
          const choices = options.filter(
            (option) =>
              option.id === line.ingredientId ||
              !lines.some((otherLine) => otherLine.ingredientId === option.id),
          )
          return (
            <fieldset className="v25-receipt-line" key={line.rowId}>
              <legend>Nguyên liệu {index + 1}</legend>
              <Field label="Mặt hàng">
                <select
                  value={line.ingredientId}
                  required
                  onChange={(e) => {
                    const picked = catalog.get(e.target.value)
                    if (picked)
                      setLines((previous) =>
                        previous.map((entry) =>
                          entry.rowId === line.rowId
                            ? { ...entry, ingredientId: picked.id, unit: picked.unit }
                            : entry,
                        ),
                      )
                  }}
                >
                  {item && !item.active && <option value={item.id}>{item.name} (đã ngừng)</option>}
                  {choices.map((option) => (
                    <option value={option.id} key={option.id}>
                      {option.name}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="v25-field-grid">
                <Field label={`Định lượng (${line.unit || item?.unit || ''})`}>
                  <input
                    type="number"
                    min="0.000001"
                    step="any"
                    inputMode="decimal"
                    required
                    value={line.qty || ''}
                    onChange={(e) =>
                      setLines((previous) =>
                        previous.map((entry) =>
                          entry.rowId === line.rowId ? { ...entry, qty: Number(e.target.value) } : entry,
                        ),
                      )
                    }
                  />
                </Field>
                <Field label="Đơn vị">
                  <select
                    value={line.unit}
                    onChange={(e) =>
                      setLines((previous) =>
                        previous.map((entry) =>
                          entry.rowId === line.rowId ? { ...entry, unit: e.target.value } : entry,
                        ),
                      )
                    }
                  >
                    <option value={item?.unit ?? ''}>{item?.unit ?? ''} (Đơn vị quy đổi)</option>
                    {item?.displayUnit &&
                      item.displayUnit !== item.unit &&
                      (item.conversionFactor ?? 0) > 0 && (
                        <option value={item.displayUnit}>
                          {item.displayUnit} (Đơn vị đóng gói · 1 {item.displayUnit} ={' '}
                          {displayNumber.format(item.conversionFactor!)} {item.unit})
                        </option>
                      )}
                  </select>
                </Field>
              </div>
              {item?.displayUnit &&
                line.unit === item.displayUnit &&
                item.displayUnit !== item.unit &&
                item.conversionFactor && (
                  <small className="muted">
                    Quy đổi: {displayNumber.format(line.qty * item.conversionFactor)} {item.unit}
                  </small>
                )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setLines((previous) => previous.filter((entry) => entry.rowId !== line.rowId))}
              >
                Xóa nguyên liệu {index + 1}
              </Button>
            </fieldset>
          )
        })}
        {next && (
          <Button
            variant="secondary"
            disabled={busy || lines.length >= 100}
            onClick={() =>
              setLines((previous) => [
                ...previous,
                { ingredientId: next.id, unit: next.unit, qty: 1, rowId: crypto.randomUUID() },
              ])
            }
          >
            Thêm dòng nguyên liệu
          </Button>
        )}
        <Field label="Hướng dẫn nấu">
          <textarea name="instructions" defaultValue={recipe?.instructions} maxLength={1000} />
        </Field>
        <Field label="Bảo quản">
          <textarea name="storage" defaultValue={recipe?.storageGuide} maxLength={1000} />
        </Field>
        <p aria-live="polite">
          Giá vốn dự kiến{' '}
          {cost === null || lines.length === 0
            ? 'chưa đủ dữ liệu'
            : money(cost) +
              '/mẻ' +
              (yieldQty > 0 ? ` · ${displayNumber.format(cost / yieldQty)} ₫/${output.unit}` : '')}
        </p>
        <FormActions busy={busy} disabled={lines.length === 0} close={close} label="Lưu công thức" />
      </form>
    </Dialog>
  )
}

export function CookDialog({
  output,
  recipe,
  items,
  save,
  close,
}: {
  output: Item
  recipe: Recipe
  items: Map<string, Item>
  save: PageProps['save']
  close: () => void
}) {
  const { busy, submit } = useForm(save, close)
  const [batches, setBatches] = useState(1)
  const [actual, setActual] = useState<Record<number, string>>({})
  const [outputQty, setOutputQty] = useState<string>()
  const [other, setOther] = useState(recipe.defaultOtherCost)
  const standard = recipe.standardOutputQty * batches
  const lines = recipe.ingredients.map((line, i) => ({
    ...line,
    qty: Number(actual[i] ?? line.qty * batches),
  }))
  const stock = recipe.ingredients.map((line) => {
    const item = items.get(line.ingredientId)
    return { item, available: item?.availableQty ?? item?.onHandQty, perBatch: baseQty(line, item) }
  })
  const maximum = stock.some((entry) => entry.available == null)
    ? null
    : Math.floor(Math.min(...stock.map((entry) => (entry.available ?? 0) / entry.perBatch)))
  const insufficient = stock.some(
    (entry, i) => entry.available == null || entry.available < baseQty(lines[i], entry.item),
  )
  const cost = predictedCost(lines, items, other)
  return (
    <Dialog title="Nấu thành phẩm" onClose={() => !busy && close()}>
      <form
        className="stack-sm"
        onSubmit={(event) => {
          event.preventDefault()
          if (insufficient || busy) return
          const fields = new FormData(event.currentTarget)
          submit('production-orders', {
            outputItemId: output.id,
            recipeId: recipe.id,
            batchCount: batches,
            actualIngredients: lines.map((line) => ({
              itemId: line.ingredientId,
              qty: line.qty,
              unit: line.unit,
            })),
            outputQty: Number(outputQty ?? standard),
            otherCost: other,
            note: String(fields.get('note') ?? ''),
          })
        }}
      >
        <strong>
          {output.name} · Công thức v{recipe.recipeVersion}
        </strong>
        <div className="v25-field-grid">
          <Field label="Số mẻ">
            <input
              type="number"
              min="1"
              value={batches || ''}
              onChange={(e) => {
                setBatches(Number(e.target.value))
                setActual({})
                setOutputQty(undefined)
                setOther(recipe.defaultOtherCost * Number(e.target.value))
              }}
              required
            />
          </Field>
          <Field label={`Sản lượng thực tế (${output.unit})`}>
            <input
              type="number"
              min="0.000001"
              step="any"
              inputMode="decimal"
              value={outputQty ?? standard}
              onChange={(e) => setOutputQty(e.target.value)}
              required
            />
          </Field>
          <Field label="Chi phí khác (₫)">
            <input
              type="number"
              min="0"
              value={other}
              onChange={(e) => setOther(Number(e.target.value))}
              required
            />
          </Field>
        </div>
        <small>
          1 mẻ tạo ra {displayNumber.format(recipe.standardOutputQty)} {recipe.outputUnit} · Tối đa{' '}
          {maximum ?? 'chưa xác định'} mẻ · Sản lượng dự kiến {displayNumber.format(standard)}{' '}
          {recipe.outputUnit}
        </small>
        {lines.map((line, index) => {
          const { item, available } = stock[index]
          const required = baseQty(line, item)
          return (
            <div className="v25-list-row" key={`${line.ingredientId}-${index}`}>
              <Field label={`${item?.name ?? line.ingredientId} thực dùng (${line.unit})`}>
                <input
                  type="number"
                  min="0.000001"
                  step="any"
                  inputMode="decimal"
                  value={actual[index] ?? line.qty}
                  onChange={(e) => setActual((previous) => ({ ...previous, [index]: e.target.value }))}
                  required
                />
              </Field>
              <small>
                Khả dụng {formatStockQty(available, item?.unit ?? line.unit)} · Sau nấu{' '}
                {available == null
                  ? 'chưa xác định'
                  : `${displayNumber.format(available - required)} ${item?.unit ?? line.unit}`}
              </small>
            </div>
          )
        })}
        <p aria-live="polite">
          {insufficient
            ? 'Kiểm tra lại tồn khả dụng của nguyên liệu.'
            : `Tổng chi phí dự kiến ${cost === null ? 'chưa xác định' : money(cost)}`}
        </p>
        <Field label="Ghi chú">
          <textarea name="note" maxLength={1000} />
        </Field>
        <FormActions busy={busy} disabled={insufficient} close={close} label="Xác nhận sản xuất" />
      </form>
    </Dialog>
  )
}

export function ProductionPage({
  data,
  save,
  go,
  embedded = false,
}: PageProps & { go: (route: string) => void; embedded?: boolean }) {
  const [tab, setTab] = useState(embedded ? 'Tồn và hạn dùng' : 'Nấu thành phẩm')
  const [dialog, setDialog] = useState<{ item: Item; cook?: Recipe }>()
  const items = new Map(data.ingredients.map((item) => [item.id, item]))
  const products = data.ingredients.filter((item) => item.active && item.itemType === 'PREPARED_PRODUCT')
  const recipes = data.recipes ?? []
  const currentRecipes = new Map(
    recipes.filter((recipe) => recipe.active).map((recipe) => [recipe.outputItemId, recipe]),
  )
  const batches = (data.inventoryBatches ?? []).filter(
    (batch) => items.get(batch.itemId)?.itemType === 'PREPARED_PRODUCT' && batch.remainingQty > 0,
  )
  const production = (data.inventoryDocuments ?? [])
    .filter((doc) => doc.docType === 'PRODUCTION')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const close = () => setDialog(undefined)
  return (
    <div className="stack v25-page">
      <Panel className="stack-sm">
        <SectionTitle
          title="Sản xuất"
          action={
            !embedded && (
              <Button size="sm" variant="secondary" onClick={() => go('stock/prepared')}>
                Về Thành phẩm
              </Button>
            )
          }
        />
        <Tabs
          tabs={embedded ? ['Tồn và hạn dùng', 'Lịch sử'] : ['Nấu thành phẩm', 'Tồn và hạn dùng', 'Lịch sử']}
          current={tab}
          onChange={setTab}
        />
        {tab === 'Nấu thành phẩm' &&
          (products.length === 0 ? (
            <Empty action={<Button onClick={() => go('stock/prepared')}>Thêm thành phẩm</Button>}>
              Tạo thành phẩm để bắt đầu.
            </Empty>
          ) : (
            products.map((item) => {
              const recipe = currentRecipes.get(item.id)
              const cost = recipe ? predictedCost(recipe.ingredients, items, recipe.defaultOtherCost) : null
              return (
                <article className="v25-list-row stack-sm" key={item.id}>
                  <div className="v25-row-heading">
                    <strong>{item.name}</strong>
                    {recipe && <Badge status="ENOUGH">Phiên bản {recipe.recipeVersion}</Badge>}
                  </div>
                  <small>
                    {recipe
                      ? recipe.standardOutputQty +
                        ' ' +
                        recipe.outputUnit +
                        '/mẻ · ' +
                        (cost === null ? 'Chưa rõ giá vốn' : `${money(cost)}/mẻ`)
                      : 'Chưa có công thức'}
                  </small>
                  <div className="row-wrap">
                    {!recipe && (
                      <Button size="sm" variant="secondary" onClick={() => go('stock/prepared')}>
                        Thiết lập công thức
                      </Button>
                    )}
                    {recipe && (
                      <Button size="sm" onClick={() => setDialog({ item, cook: recipe })}>
                        Nấu mẻ mới
                      </Button>
                    )}
                  </div>
                  {recipes.some((entry) => entry.outputItemId === item.id && !entry.active) && (
                    <details>
                      <summary>Phiên bản trước</summary>
                      {recipes
                        .filter((entry) => entry.outputItemId === item.id && !entry.active)
                        .map((entry) => (
                          <small key={entry.id}>
                            v{entry.recipeVersion} · {entry.standardOutputQty} {entry.outputUnit}/mẻ ·{' '}
                            {expiryDate.format(new Date(entry.createdAt))}
                          </small>
                        ))}
                    </details>
                  )}
                </article>
              )
            })
          ))}
        {tab === 'Tồn và hạn dùng' &&
          (batches.length === 0 ? (
            <Empty>Chưa có mẻ còn tồn.</Empty>
          ) : (
            batches
              .sort((a, b) => (a.expiresAt ?? '9999').localeCompare(b.expiresAt ?? '9999'))
              .map((batch) => {
                const expiry = batch.expiresAt ? Date.parse(batch.expiresAt) - Date.parse(data.now) : null
                const status =
                  batch.qualityStatus === 'DAMAGED'
                    ? 'Hư hỏng'
                    : batch.qualityStatus === 'EXPIRED' || (expiry !== null && expiry <= 0)
                      ? 'Hết hạn'
                      : expiry === null
                        ? 'Chưa xác định hạn'
                        : expiry < 3 * 86400000
                          ? 'Sắp hết hạn'
                          : 'Còn hạn'
                return (
                  <article className="v25-list-row" key={batch.id}>
                    <div className="v25-row-heading">
                      <strong>
                        {items.get(batch.itemId)?.name} · {batch.batchCode}
                      </strong>
                      <span>{status}</span>
                    </div>
                    <small>
                      Còn {formatStockQty(batch.remainingQty, items.get(batch.itemId)?.unit ?? '')} · Hạn{' '}
                      {batch.expiresAt ? expiryDate.format(new Date(batch.expiresAt)) : 'chưa xác định'}
                    </small>
                  </article>
                )
              })
          ))}
        {tab === 'Lịch sử' &&
          (production.length === 0 ? (
            <Empty>Chưa có lịch sử sản xuất.</Empty>
          ) : (
            production.slice(0, 100).map((doc) => (
              <details className="v25-list-row" key={doc.id}>
                <summary>
                  <strong>{items.get(doc.outputItemId ?? '')?.name ?? doc.outputItemId}</strong> ·{' '}
                  {doc.docDate}
                </summary>
                <small>
                  {doc.batchCount} mẻ · Công thức v{doc.recipeVersion ?? '—'} · Sản lượng {doc.outputQty} ·
                  Giá vốn thực tế {doc.totalCost == null ? 'chưa xác định' : money(doc.totalCost)}
                </small>
                {(data.inventoryMovements ?? [])
                  .filter(
                    (movement) =>
                      movement.documentId === doc.id && movement.movementType === 'PRODUCTION_OUT',
                  )
                  .map((movement) => (
                    <small key={movement.id}>
                      {items.get(movement.itemId)?.name} ·{' '}
                      {formatStockQty(Math.abs(movement.qtyDelta), movement.unit)}
                    </small>
                  ))}
              </details>
            ))
          ))}
      </Panel>
      {dialog?.cook && (
        <CookDialog output={dialog.item} recipe={dialog.cook} items={items} save={save} close={close} />
      )}
      {dialog && !dialog.cook && (
        <RecipeDialog
          output={dialog.item}
          recipe={currentRecipes.get(dialog.item.id)}
          items={data.ingredients}
          save={save}
          close={close}
        />
      )}
    </div>
  )
}
