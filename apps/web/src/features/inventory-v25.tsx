import { useState } from 'react'
import type { Tables, Workspace } from '../../../../packages/contracts/src/index'
import { Badge, Button, Panel } from '../components/ui'
import { can, money } from '../lib/client'
import type { Save } from './operations'
import { ReceiptDialog } from './receipt-v25'

type Ingredient = Tables['Ingredients'][number]
export type KhoFilter = 'all' | 'prepared' | 'raw' | 'restock' | 'expiring'

export function formatStockQty(qty: number | null | undefined, unit: string): string {
  if (qty === null || qty === undefined) return 'Chưa xác định tồn'
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(qty)} ${unit}`
}

export function KhoV25Section({
  data,
  save,
  onEditItem,
}: {
  data: Workspace
  save?: Save
  onEditItem?: (item: Ingredient) => void
}) {
  const [filter, setFilter] = useState<KhoFilter>('all')
  const [receiptOpen, setReceiptOpen] = useState(false)
  const receiptItems = data.ingredients.filter((item) => item.active && item.itemType !== 'PREPARED_PRODUCT')
  const canEdit = can(data, 'ingredients.edit')
  const batches = data.inventoryBatches ?? []
  const nowMs = Date.parse(data.now)
  const soonMs = nowMs + 72 * 3600 * 1000

  const expiringItemIds = new Set(
    batches
      .filter(
        (b) =>
          b.remainingQty > 0 &&
          b.qualityStatus === 'GOOD' &&
          b.expiresAt !== null &&
          Date.parse(b.expiresAt) <= soonMs,
      )
      .map((b) => b.itemId),
  )

  const items = data.ingredients.filter((item) => {
    if (filter === 'prepared') return item.itemType === 'PREPARED_PRODUCT'
    if (filter === 'raw') return (item.itemType ?? 'RAW_MATERIAL') === 'RAW_MATERIAL'
    if (filter === 'restock')
      return (
        item.active &&
        item.availableQty !== null &&
        item.availableQty !== undefined &&
        item.availableQty <= item.minimum
      )
    if (filter === 'expiring') return expiringItemIds.has(item.id)
    return true
  })

  const chips: { id: KhoFilter; label: string }[] = [
    { id: 'all', label: 'Tất cả' },
    { id: 'prepared', label: 'Thành phẩm' },
    { id: 'raw', label: 'Nguyên liệu' },
    { id: 'restock', label: 'Cần nấu/mua' },
    { id: 'expiring', label: 'Sắp hết hạn' },
  ]

  const newReports = new Set(
    data.reports.filter((report) => report.reviewMode === 'REPORT').map((report) => report.id),
  )
  const pendingReviews = data.stock.filter(
    (d) => d.reconcileStatus === 'PENDING_REVIEW' && !newReports.has(d.reportId),
  )

  return (
    <div className="stack-sm">
      {receiptOpen && save && receiptItems.length > 0 && (
        <ReceiptDialog
          items={receiptItems}
          today={data.today}
          save={save}
          onClose={() => setReceiptOpen(false)}
        />
      )}
      {canEdit && save && pendingReviews.length > 0 && (
        <Panel className="stack-sm">
          <strong>Dòng kiểm kê chờ đối soát ({pendingReviews.length})</strong>
          <div className="table-wrap">
            <table className="responsive-table">
              <thead>
                <tr>
                  <th>Mặt hàng</th>
                  <th>Số đếm</th>
                  <th>Tham chiếu</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {pendingReviews.map((d) => {
                  const ing = data.ingredients.find((i) => i.id === d.ingredientId)
                  return (
                    <tr key={d.id}>
                      <td data-label="Mặt hàng">{ing?.name ?? d.ingredientId}</td>
                      <td data-label="Số đếm" className="tabular">
                        {d.quantity} {ing?.unit ?? ''}
                      </td>
                      <td data-label="Tham chiếu" className="tabular">
                        {d.referenceQty === null || d.referenceQty === undefined
                          ? 'Chưa xác định'
                          : d.referenceQty}
                      </td>
                      <td className="table-actions-cell">
                        <Button
                          size="sm"
                          onClick={() =>
                            void save(`stock-report-reviews/${d.id}`, { action: 'APPROVE' }, 'POST')
                          }
                        >
                          Duyệt
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            void save(`stock-report-reviews/${d.id}`, { action: 'RECOUNT' }, 'POST')
                          }
                        >
                          Đếm lại
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      <Panel className="stack-sm">
        <div className="row-wrap" style={{ gap: '8px', justifyContent: 'space-between' }}>
          <div className="row-wrap" style={{ gap: '8px' }}>
            {chips.map((chip) => (
              <Button
                key={chip.id}
                size="sm"
                variant={filter === chip.id ? 'primary' : 'secondary'}
                onClick={() => setFilter(chip.id)}
              >
                {chip.label}
              </Button>
            ))}
          </div>
          {canEdit && save && (
            <Button size="sm" disabled={receiptItems.length === 0} onClick={() => setReceiptOpen(true)}>
              Nhập kho
            </Button>
          )}
        </div>
        {items.length === 0 ? (
          <p className="muted">Chưa có mặt hàng phù hợp bộ lọc.</p>
        ) : (
          <div className="table-wrap">
            <table className="responsive-table">
              <thead>
                <tr>
                  <th>Mặt hàng</th>
                  <th>Loại</th>
                  <th>Tồn vật lý</th>
                  <th>Khả dụng</th>
                  <th>Tối thiểu / Mục tiêu</th>
                  <th>Kiểm kê đầu ca</th>
                  <th>Giá vốn BQ</th>
                  {canEdit && <th>Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const isPrepared = item.itemType === 'PREPARED_PRODUCT'
                  const onHand = formatStockQty(item.onHandQty, item.unit)
                  const avail = formatStockQty(item.availableQty, item.unit)
                  const targetText =
                    item.targetQty !== null && item.targetQty !== undefined ? ` / ${item.targetQty}` : ''
                  return (
                    <tr key={item.id}>
                      <td data-label="Mặt hàng">
                        <strong>{item.name}</strong>
                        {!item.active && (
                          <>
                            {' '}
                            <Badge status="CANCELLED">Ngừng hoạt động</Badge>
                          </>
                        )}
                        {item.displayUnit && item.displayUnit !== item.unit && item.conversionFactor && (
                          <div className="muted">
                            1 {item.displayUnit} = {item.conversionFactor} {item.unit}
                          </div>
                        )}
                      </td>
                      <td data-label="Loại">{isPrepared ? 'Thành phẩm' : 'Nguyên liệu'}</td>
                      <td data-label="Tồn vật lý" className="tabular">
                        {onHand}
                      </td>
                      <td data-label="Khả dụng" className="tabular">
                        {avail}
                      </td>
                      <td data-label="Tối thiểu / Mục tiêu" className="tabular">
                        {item.minimum}
                        {targetText} {item.unit}
                      </td>
                      <td data-label="Kiểm kê đầu ca">
                        {item.staffCountEnabled === false ? 'Quản lý kiểm' : 'NV kiểm đầu ca'}
                      </td>
                      <td data-label="Giá vốn BQ" className="tabular">
                        {item.averageUnitCost !== null && item.averageUnitCost !== undefined
                          ? `${money(Math.round(item.averageUnitCost))} / ${item.unit}`
                          : 'Chưa đủ dữ liệu'}
                      </td>
                      {canEdit && onEditItem && (
                        <td className="table-actions-cell">
                          <Button size="sm" variant="ghost" onClick={() => onEditItem(item)}>
                            Chi tiết
                          </Button>
                        </td>
                      )}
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
