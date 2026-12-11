import { useState } from 'react'
import type { Tables } from '../../../../packages/contracts/src/index'
import { Badge, Button, Dialog, Empty, Field, Panel, SectionTitle } from '../components/ui'
import { can, uploadImage } from '../lib/client'
import { FormActions, type PageProps, useForm } from './operations'

type Item = Tables['Ingredients'][number]
type Document = Tables['InventoryDocuments'][number]
const reasons = {
  DAMAGED: 'Hư hỏng',
  EXPIRED: 'Hết hạn',
  DEFECTIVE: 'Đổ vỡ',
  BREW_ERROR: 'Pha chế lỗi',
  DISCARDED: 'Hủy bỏ',
  INTERNAL_USE: 'Dùng nội bộ',
  OTHER: 'Khác',
}

function WasteForm({
  data,
  save,
  flash,
  token,
  items,
  close,
}: PageProps & { items: Item[]; close: () => void }) {
  const owner = can(data, 'ingredients.edit')
  const [itemId, setItemId] = useState(items[0].id)
  const [busy, setBusy] = useState(false)
  const item = items.find((entry) => entry.id === itemId)
  const batches =
    data.inventoryBatches?.filter((batch) => batch.itemId === itemId && batch.remainingQty > 0) ?? []
  return (
    <Dialog title={owner ? 'Ghi nhận hao hụt' : 'Gửi báo cáo hao hụt'} onClose={() => !busy && close()}>
      <form
        className="stack-sm"
        onSubmit={async (event) => {
          event.preventDefault()
          if (busy) return
          const fields = new FormData(event.currentTarget)
          const file = fields.get('photo')
          setBusy(true)
          try {
            const evidenceUrl = file instanceof File && file.size ? await uploadImage(file, token) : undefined
            if (
              await save('inventory-waste', {
                itemId,
                qty: Number(fields.get('qty')),
                reasonCode: fields.get('reason'),
                note: String(fields.get('note') ?? ''),
                mode: fields.get('mode') ?? 'DISPOSE',
                batchId: fields.get('batch') || undefined,
                evidenceUrl,
              })
            )
              close()
          } catch (error) {
            flash(error instanceof Error ? error.message : 'Không tải được ảnh.', true)
          } finally {
            setBusy(false)
          }
        }}
      >
        <Field label="Mặt hàng">
          <select value={itemId} onChange={(e) => setItemId(e.target.value)}>
            {items.map((entry) => (
              <option value={entry.id} key={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </Field>
        {owner && batches.length > 0 && (
          <Field label="Lô / mẻ">
            <select name="batch" required={item?.trackBatch}>
              <option value="">Chọn lô / mẻ</option>
              {batches.map((batch) => (
                <option key={batch.id} value={batch.id}>
                  {batch.batchCode} · {batch.remainingQty} {item?.unit}
                </option>
              ))}
            </select>
          </Field>
        )}
        {owner && (
          <Field label="Xử lý">
            <select name="mode">
              <option value="DISPOSE">Hủy và giảm tồn vật lý</option>
              <option value="MARK_UNUSABLE">Đánh dấu hỏng</option>
            </select>
          </Field>
        )}
        <Field label={`Số lượng (${item?.unit})`}>
          <input
            name="qty"
            type="number"
            min="0.000001"
            max={owner ? (item?.onHandQty ?? undefined) : undefined}
            step="any"
            inputMode="decimal"
            required
          />
        </Field>
        <Field label="Lý do">
          <select name="reason">
            {Object.entries(reasons).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Ghi chú">
          <textarea name="note" maxLength={1000} />
        </Field>
        <Field label="Ảnh minh chứng">
          <input type="file" name="photo" accept="image/*" />
        </Field>
        <FormActions busy={busy} close={close} label={owner ? 'Xác nhận hao hụt' : 'Gửi chờ duyệt'} />
      </form>
    </Dialog>
  )
}

function WasteReview({
  doc,
  data,
  save,
  close,
}: {
  doc: Document
  data: PageProps['data']
  save: PageProps['save']
  close: () => void
}) {
  const { busy, submit } = useForm(save, close)
  const [reject, setReject] = useState(false)
  const item = data.ingredients.find((entry) => entry.id === doc.lines[0]?.itemId)
  const batches =
    data.inventoryBatches?.filter((entry) => entry.itemId === item?.id && entry.remainingQty > 0) ?? []
  return (
    <Dialog title="Duyệt hao hụt" onClose={() => !busy && close()}>
      <form
        className="stack-sm"
        onSubmit={(event) => {
          event.preventDefault()
          const fields = new FormData(event.currentTarget)
          submit(
            `inventory-waste/${doc.id}`,
            {
              action: reject ? 'REJECT' : 'APPROVE',
              version: doc.version,
              qty: reject ? undefined : Number(fields.get('qty')),
              batchId: fields.get('batch') || undefined,
              note: String(fields.get('note') ?? '') || undefined,
            },
            'PATCH',
          )
        }}
      >
        <Field label="Kết quả">
          <select
            value={reject ? 'reject' : 'approve'}
            onChange={(e) => setReject(e.target.value === 'reject')}
          >
            <option value="approve">Duyệt và giảm tồn</option>
            <option value="reject">Từ chối</option>
          </select>
        </Field>
        {!reject && (
          <Field label="Số lượng xác nhận">
            <input
              name="qty"
              type="number"
              min="0.000001"
              step="any"
              defaultValue={Number(doc.lines[0]?.qty)}
              required
            />
          </Field>
        )}
        {!reject && item?.trackBatch && (
          <Field label="Lô / mẻ xác nhận">
            <select name="batch" defaultValue={String(doc.lines[0]?.batchId ?? '')} required>
              <option value="">Chọn lô / mẻ</option>
              {batches.map((batch) => (
                <option key={batch.id} value={batch.id}>
                  {batch.batchCode} · {batch.remainingQty} {item.unit}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Ghi chú duyệt">
          <textarea name="note" maxLength={1000} />
        </Field>
        <FormActions busy={busy} close={close} label={reject ? 'Xác nhận từ chối' : 'Xác nhận duyệt'} />
      </form>
    </Dialog>
  )
}

export function WastePage(props: PageProps & { go: (route: string) => void }) {
  const { data, save, go } = props
  const owner = can(data, 'ingredients.edit')
  const [open, setOpen] = useState(false)
  const [review, setReview] = useState<Document>()
  const items = data.ingredients.filter(
    (item) =>
      item.active &&
      (owner || (data.staffWasteEnabled && item.itemType === 'PREPARED_PRODUCT' && item.staffWasteAllowed)),
  )
  const names = new Map(data.ingredients.map((item) => [item.id, item.name]))
  const docs = (data.inventoryDocuments ?? [])
    .filter((doc) => doc.docType === 'WASTE')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return (
    <Panel className="stack-sm v25-page">
      <SectionTitle
        title={owner ? 'Hao hụt kho' : 'Hao hụt của tôi'}
        action={
          <Button size="sm" variant="secondary" onClick={() => go(owner ? 'stock' : 'history')}>
            Quay lại
          </Button>
        }
      />
      {items.length > 0 && (
        <Button onClick={() => setOpen(true)}>{owner ? 'Ghi nhận hao hụt' : 'Báo cáo hao hụt'}</Button>
      )}
      {docs.length === 0 && <Empty>Chưa có báo cáo hao hụt.</Empty>}
      {docs.map((doc) => {
        const line = doc.lines[0]
        const reason = reasons[String(line?.reasonCode) as keyof typeof reasons]
        return (
          <article key={doc.id} className="v25-list-row stack-sm">
            <div className="v25-row-heading">
              <strong>
                {names.get(String(line?.itemId)) ?? 'Mặt hàng'} · {String(line?.qty ?? '')}
              </strong>
              <Badge
                status={
                  doc.status === 'PENDING_REVIEW'
                    ? 'PENDING'
                    : doc.status === 'CONFIRMED'
                      ? 'ENOUGH'
                      : 'CANCELLED'
                }
              >
                {doc.status === 'PENDING_REVIEW'
                  ? 'Chờ duyệt'
                  : doc.status === 'CONFIRMED'
                    ? 'Đã xác nhận'
                    : 'Đã từ chối'}
              </Badge>
            </div>
            <small>
              {doc.docDate} · {reason}
              {doc.note && ` · ${doc.note}`}
            </small>
            {doc.evidenceUrl && (
              <a href={doc.evidenceUrl} target="_blank" rel="noreferrer">
                Xem ảnh minh chứng
              </a>
            )}
            {owner && doc.status === 'PENDING_REVIEW' && (
              <Button size="sm" variant="secondary" onClick={() => setReview(doc)}>
                Duyệt hao hụt
              </Button>
            )}
          </article>
        )
      })}
      {open && items.length > 0 && <WasteForm {...props} items={items} close={() => setOpen(false)} />}
      {review && <WasteReview doc={review} data={data} save={save} close={() => setReview(undefined)} />}
    </Panel>
  )
}
