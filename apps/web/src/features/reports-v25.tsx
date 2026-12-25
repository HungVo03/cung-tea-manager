import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Button, Empty, Field, Panel, SectionTitle, Tabs } from '../components/ui'
import { api, can, download, money } from '../lib/client'
import type { PageProps } from './operations'

const reportTypes = [
  {
    label: 'Tồn kho',
    kind: 'inventory',
    export: 'inventory-v25',
    columns: [
      ['name', 'Mặt hàng'],
      ['group', 'Nhóm'],
      ['onHandQty', 'Tồn vật lý'],
      ['availableQty', 'Khả dụng'],
      ['stockValue', 'Giá trị tồn'],
    ],
  },
  {
    label: 'Biến động',
    kind: 'movements',
    export: 'movements',
    columns: [
      ['itemName', 'Mặt hàng'],
      ['createdAt', 'Thời gian'],
      ['qtyBefore', 'Tồn trước'],
      ['qtyDelta', 'Thay đổi'],
      ['qtyAfter', 'Tồn sau'],
      ['reason', 'Lý do'],
    ],
  },
  {
    label: 'Sản xuất',
    kind: 'cogs',
    export: 'cogs',
    columns: [
      ['outputItemName', 'Thành phẩm'],
      ['docDate', 'Ngày nấu'],
      ['outputQty', 'Sản lượng'],
      ['totalMaterialCost', 'Nguyên liệu'],
      ['otherCost', 'Chi phí khác'],
      ['totalCost', 'Giá vốn'],
    ],
  },
  {
    label: 'Lương',
    kind: 'payroll',
    export: 'payroll',
    columns: [
      ['employeeId', 'Nhân viên'],
      ['date', 'Ngày'],
      ['minutes', 'Phút công'],
      ['basePay', 'Lương cơ bản'],
      ['total', 'Tổng'],
    ],
  },
] as const

type ReportPage = { items: Record<string, unknown>[]; total: number; page: number; limit: number }

export function ReportsV25({ data, token, flash, go }: PageProps & { go: (route: string) => void }) {
  const available = reportTypes.filter((entry) => entry.kind !== 'payroll' || can(data, 'payroll'))
  const [tab, setTab] = useState<string>('Tồn kho')
  const report = available.find((entry) => entry.label === tab) ?? available[0]
  const [from, setFrom] = useState(`${data.today.slice(0, 7)}-01`)
  const [to, setTo] = useState(data.today)
  const [group, setGroup] = useState('')
  const [page, setPage] = useState(1)
  const [exporting, setExporting] = useState(false)
  const dateRange = report.kind !== 'inventory'
  const valid = !dateRange || (!!from && !!to && from <= to)
  const params = new URLSearchParams(dateRange ? { from, to } : {})
  if (group && report.kind !== 'payroll') params.set('group', group)
  const request = params.toString()
  params.set('page', String(page))
  params.set('limit', '25')
  const query = useQuery({
    queryKey: ['report', token, report.kind, params.toString()],
    queryFn: () => api<ReportPage>(`reports-v25/${report.kind}?${params}`, token),
    enabled: valid,
  })
  const nameById = new Map(data.employees.map((employee) => [employee.id, employee.name]))
  const itemById = new Map(data.ingredients.map((item) => [item.id, item.name]))
  const groups = [
    ...new Set(data.ingredients.filter((item) => item.active).map((item) => item.group.trim()).filter(Boolean)),
  ].sort()
  function format(key: string, row: Record<string, unknown>) {
    const value = row[key]
    if (key === 'itemName') return String(value ?? itemById.get(String(row.itemId)) ?? '—')
    if (key === 'employeeId') return nameById.get(String(value)) ?? '—'
    if (key === 'createdAt' && typeof value === 'string')
      return new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
    if (
      typeof value === 'number' &&
      ['stockValue', 'totalMaterialCost', 'otherCost', 'totalCost', 'basePay', 'total'].includes(key)
    )
      return money(value)
    return value == null ? 'Chưa xác định' : String(value)
  }

  return (
    <Panel className="stack-sm v25-page">
      <SectionTitle
        title="Báo cáo vận hành"
        action={
          <Button size="sm" variant="secondary" onClick={() => go('more/reports')}>
            Báo cáo tổng hợp
          </Button>
        }
      />
      <Tabs
        tabs={available.map((entry) => entry.label)}
        current={tab}
        onChange={(next) => {
          setPage(1)
          setTab(next)
        }}
      />
      <div className="v25-field-grid">
        {dateRange && (
          <>
            <Field label="Từ ngày">
              <input
                type="date"
                value={from}
                onChange={(e) => {
                  setPage(1)
                  setFrom(e.target.value)
                }}
              />
            </Field>
            <Field label="Đến ngày">
              <input
                type="date"
                value={to}
                min={from}
                onChange={(e) => {
                  setPage(1)
                  setTo(e.target.value)
                }}
              />
            </Field>
          </>
        )}
        {report.kind !== 'payroll' && (
          <Field label="Nhóm">
            <select
              value={group}
              onChange={(e) => {
                setPage(1)
                setGroup(e.target.value)
              }}
            >
              <option value="">Tất cả</option>
              {groups.map((entry) => (
                <option key={entry}>{entry}</option>
              ))}
            </select>
          </Field>
        )}
      </div>
      <Button
        variant="secondary"
        disabled={!valid || exporting}
        onClick={async () => {
          setExporting(true)
          try {
            await download(`${report.export}?${request}`, token)
          } catch (error) {
            flash(error instanceof Error ? error.message : 'Không tải được báo cáo.', true)
          } finally {
            setExporting(false)
          }
        }}
      >
        {exporting ? 'Đang xuất…' : 'Xuất Excel'}
      </Button>
      {!valid ? (
        <p role="alert">Chọn khoảng ngày hợp lệ.</p>
      ) : query.isPending ? (
        <p role="status">Đang tải báo cáo…</p>
      ) : query.isError ? (
        <Empty action={<Button onClick={() => void query.refetch()}>Thử lại</Button>}>
          Không tải được báo cáo.
        </Empty>
      ) : query.data.items.length === 0 ? (
        <Empty>Chưa có dữ liệu.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="responsive-table">
            <thead>
              <tr>
                {report.columns.map(([key, label]) => (
                  <th key={key}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {query.data.items.map((row, index) => (
                <tr key={String(row.id ?? index)}>
                  {report.columns.map(([key, label]) => (
                    <td key={key} data-label={label}>
                      {format(key, row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!!query.data && query.data.total > query.data.limit && (
        <div className="row-wrap">
          <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Trang trước
          </Button>
          <span>Trang {page}</span>
          <Button
            size="sm"
            variant="secondary"
            disabled={page * query.data.limit >= query.data.total}
            onClick={() => setPage(page + 1)}
          >
            Trang sau
          </Button>
        </div>
      )}
    </Panel>
  )
}
