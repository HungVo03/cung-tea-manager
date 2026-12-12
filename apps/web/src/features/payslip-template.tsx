import { useEffect, useRef, useState } from 'react'
import { toPng } from 'html-to-image'
import type { Workspace } from '../../../../packages/contracts/src/index'
import { Button, Dialog, Field } from '../components/ui'
import { api, date, money, roleLabels } from '../lib/client'
import type { Save } from './operations'
import './payslip-template.css'

type Template = NonNullable<NonNullable<Workspace['settings']>['payslipTemplate']>
const defaults: Template = {
  showBrand: true,
  color: 'green',
  style: 'modern',
  showHours: true,
  showBonus: true,
  showAllowance: true,
  showAdvances: true,
  footer: 'Mọi thắc mắc vui lòng phản hồi Quản lý. Cảm ơn em đã đồng hành cùng Cưng Tea!',
}
type Slip = {
  employee: { name: string; code: string; role: string }
  period: { from: string; to: string; status: string }
  shiftsCount: number
  minutes: number
  basePay: number
  allowance: number
  bonus: number
  attendanceBonus?: number
  performanceBonus?: number
  deduction?: number
  adjustment: number
  advancesDeducted: number
  snapshotTotal: number
  supplementsSum: number
  paidAmount: number
  remainingPayable: number
}
const sample: Slip = {
  employee: { name: 'Lan Phạm', code: 'CT-NV06', role: 'Nhân viên' },
  period: { from: '2026-12-04', to: '2026-12-11', status: 'PENDING' },
  shiftsCount: 6,
  minutes: 1620,
  basePay: 756000,
  allowance: 0,
  bonus: 0,
  adjustment: 0,
  advancesDeducted: 0,
  snapshotTotal: 756000,
  supplementsSum: 0,
  paidAmount: 0,
  remainingPayable: 756000,
}
function SlipView({ slip, template, name }: { slip: Slip; template: Template; name: string }) {
  return (
    <div className={`payslip payslip-${template.color} payslip-${template.style}`}>
      <header>
        {template.showBrand && <strong>{name}</strong>}
        <h3>PHIẾU LƯƠNG ĐIỆN TỬ</h3>
        <span>
          Kỳ lương: {date(slip.period.from)} – {date(slip.period.to)}
        </span>
        <p>
          Trạng thái:{' '}
          {(
            {
              ESTIMATED: 'Dự kiến',
              PENDING: 'Chờ xác nhận',
              CONFIRMED: 'Đã xác nhận',
              PAID: 'Đã thanh toán',
            } as Record<string, string>
          )[slip.period.status] ?? slip.period.status}
        </p>
      </header>
      <div className="payslip-body">
        <h3>{slip.employee.name}</h3>
        <p>
          Mã NV: {slip.employee.code || '—'} ·{' '}
          {roleLabels[slip.employee.role as keyof typeof roleLabels] ?? slip.employee.role}
        </p>
        {template.showHours && (
          <p>
            Số ca: {slip.shiftsCount} · Tổng giờ công: {Math.round(slip.minutes / 6) / 10} giờ
          </p>
        )}
        <h4>CHI TIẾT THU NHẬP</h4>
        <div className="payslip-line">
          <span>Lương cơ bản</span>
          <b>{money(slip.basePay)}</b>
        </div>
        {template.showBonus && (
          <>
            <div className="payslip-line">
              <span>Thưởng chuyên cần</span>
              <b>{money(slip.attendanceBonus ?? 0)}</b>
            </div>
            <div className="payslip-line">
              <span>Thưởng hiệu suất</span>
              <b>{money(slip.performanceBonus ?? 0)}</b>
            </div>
            {slip.bonus !== 0 && (
              <div className="payslip-line">
                <span>Thưởng khác</span>
                <b>{money(slip.bonus)}</b>
              </div>
            )}
          </>
        )}
        {template.showAllowance && (
          <div className="payslip-line">
            <span>Phụ cấp</span>
            <b>{money(slip.allowance)}</b>
          </div>
        )}
        <h4>KHẤU TRỪ & TẠM ỨNG</h4>
        <div className="payslip-line">
          <span>Khấu trừ khác</span>
          <b>{money(slip.deduction ?? 0)}</b>
        </div>
        {template.showAdvances && (
          <div className="payslip-line">
            <span>Tạm ứng đã đối trừ</span>
            <b>{money(slip.advancesDeducted)}</b>
          </div>
        )}
        {slip.adjustment + slip.advancesDeducted !== 0 && (
          <div className="payslip-line">
            <span>Điều chỉnh khác</span>
            <b>{money(slip.adjustment + slip.advancesDeducted)}</b>
          </div>
        )}
        <div className="payslip-line">
          <span>Điều chỉnh bổ sung</span>
          <b>{money(slip.supplementsSum)}</b>
        </div>
        <div className="payslip-line payslip-total">
          <span>Thực lĩnh</span>
          <b>{money(slip.snapshotTotal + slip.supplementsSum)}</b>
        </div>
        <div className="payslip-line">
          <span>Đã thanh toán</span>
          <b>{money(slip.paidAmount)}</b>
        </div>
        <div className="payslip-line">
          <span>Còn phải trả</span>
          <b>{money(slip.remainingPayable)}</b>
        </div>
      </div>
      <p className="payslip-footer">{template.footer}</p>
    </div>
  )
}
export function PayslipDialog({
  data,
  token,
  employeeId,
  periodId,
  onClose,
}: {
  data: Workspace
  token: string
  employeeId: string
  periodId: string
  onClose: () => void
}) {
  const [slip, setSlip] = useState<Slip>()
  const [error, setError] = useState('')
  const [exportError, setExportError] = useState('')
  const slipRef = useRef<HTMLDivElement>(null)
  async function exportPng() {
    if (!slipRef.current) return
    try {
      setExportError('')
      const url = await toPng(slipRef.current, { pixelRatio: 2, backgroundColor: '#ffffff' })
      const link = document.createElement('a')
      link.href = url
      link.download = `phieu-luong-${periodId}.png`
      link.click()
    } catch {
      setExportError('Không thể xuất ảnh. Vui lòng thử lại.')
    }
  }
  function printSlip() {
    document.body.classList.add('printing-payslip')
    const cleanup = () => document.body.classList.remove('printing-payslip')
    window.addEventListener('afterprint', cleanup, { once: true })
    window.print()
    cleanup()
  }
  useEffect(() => {
    let active = true
    api<Slip>(`payslips/${encodeURIComponent(periodId)}?employeeId=${encodeURIComponent(employeeId)}`, token)
      .then((x) => {
        if (active) setSlip(x)
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [token, periodId, employeeId])
  const rows = data.payroll.filter((row) => row.periodId === periodId && row.employeeId === employeeId)
  const preview =
    slip && (slip.period.status === 'ESTIMATED' || slip.period.status === 'PENDING')
      ? {
          ...slip,
          shiftsCount: rows.length,
          minutes: rows.reduce((s, r) => s + r.minutes, 0),
          basePay: rows.reduce((s, r) => s + r.basePay, 0),
          allowance: rows.reduce((s, r) => s + r.allowance, 0),
          bonus: rows.reduce((s, r) => s + r.bonus, 0),
          attendanceBonus: rows.reduce((s, r) => s + (r.attendanceBonus ?? 0), 0),
          performanceBonus: rows.reduce((s, r) => s + (r.performanceBonus ?? 0), 0),
          deduction: rows.reduce((s, r) => s + (r.deduction ?? 0), 0),
          adjustment: rows.reduce((s, r) => s + r.adjustment, 0),
          snapshotTotal: rows.reduce((s, r) => s + r.total, 0),
          remainingPayable: rows.reduce((s, r) => s + r.total, 0) + slip.supplementsSum - slip.paidAmount,
        }
      : slip
  return (
    <Dialog title="Phiếu lương" onClose={onClose}>
      {error ? (
        <p role="alert">{error}</p>
      ) : preview ? (
        <>
          <div className="payslip-export-actions">
            <Button variant="secondary" onClick={() => void exportPng()}>
              Tải PNG
            </Button>
            <Button variant="secondary" onClick={printSlip}>
              In / PDF
            </Button>
          </div>
          {exportError && <p role="alert">{exportError}</p>}
          <div ref={slipRef} className="payslip-print-target">
            <SlipView
              slip={preview}
              template={data.settings?.payslipTemplate ?? defaults}
              name={data.settings?.name ?? 'Cưng Tea'}
            />
          </div>
        </>
      ) : (
        <p>Đang tải phiếu lương…</p>
      )}
    </Dialog>
  )
}
export function PayslipTemplateDialog({
  data,
  save,
  onClose,
}: {
  data: Workspace
  save: Save
  onClose: () => void
}) {
  const [template, setTemplate] = useState<Template>(data.settings?.payslipTemplate ?? defaults)
  const [busy, setBusy] = useState(false)
  const toggle = (
    key: 'showBrand' | 'showHours' | 'showBonus' | 'showAllowance' | 'showAdvances',
    label: string,
  ) => (
    <label className="payslip-option">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={template[key]}
        onChange={(e) => setTemplate({ ...template, [key]: e.target.checked })}
      />
    </label>
  )
  return (
    <Dialog title="Thiết lập mẫu phiếu lương" onClose={onClose}>
      <div className="payslip-setup">
        <div className="stack-sm">
          <h3>Giao diện & thương hiệu</h3>
          {toggle('showBrand', 'Hiển thị tên quán')}
          <Field label="Màu chủ đạo">
            <select
              value={template.color}
              onChange={(e) => setTemplate({ ...template, color: e.target.value as Template['color'] })}
            >
              {[
                ['green', 'Xanh lá'],
                ['sage', 'Xanh nhạt'],
                ['gold', 'Vàng'],
                ['teal', 'Xanh ngọc'],
                ['red', 'Đỏ'],
                ['blue', 'Xanh dương'],
              ].map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Phong cách">
            <select
              value={template.style}
              onChange={(e) => setTemplate({ ...template, style: e.target.value as Template['style'] })}
            >
              <option value="simple">Tối giản</option>
              <option value="modern">Hiện đại</option>
              <option value="detailed">Chi tiết</option>
            </select>
          </Field>
          <h3>Trường thông tin hiển thị</h3>
          {toggle('showHours', 'Số ca & giờ công')}
          {toggle('showBonus', 'Thưởng')}
          {toggle('showAllowance', 'Phụ cấp & điều chỉnh')}
          {toggle('showAdvances', 'Tạm ứng')}
          <Field label="Ghi chú chân trang">
            <textarea
              maxLength={500}
              value={template.footer}
              onChange={(e) => setTemplate({ ...template, footer: e.target.value })}
            />
          </Field>
          <div className="actions">
            <Button variant="secondary" onClick={() => setTemplate(defaults)}>
              Khôi phục mặc định
            </Button>
            <Button
              disabled={busy || !data.settings}
              onClick={() => {
                if (!data.settings) return
                setBusy(true)
                void save(
                  'settings',
                  { ...data.settings, payslipTemplate: template, version: data.settings.version },
                  'PATCH',
                )
                  .then((ok) => {
                    if (ok) onClose()
                  })
                  .finally(() => setBusy(false))
              }}
            >
              Lưu thiết lập
            </Button>
          </div>
        </div>
        <div>
          <h3>Xem trước trực tiếp</h3>
          <SlipView slip={sample} template={template} name={data.settings?.name ?? 'Cưng Tea'} />
        </div>
      </div>
    </Dialog>
  )
}
