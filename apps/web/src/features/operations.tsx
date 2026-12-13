import { displayStockQty, stockToBaseQty, stockUnit } from './stock-unit'
import { useEffect, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  Eye,
  EyeOff,
  Ellipsis,
  Search,
  Settings2,
  Clock3,
  Pencil,
  MessageSquareWarning,
  Package,
  Sparkles,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import {
  checklistApplies,
  isDailyChecklist,
  stockTemplateOpensAt,
  isStockBatchShiftId,
  type ShiftView,
  type Tables,
  type Workspace,
} from '../../../../packages/contracts/src/index'
import {
  ComplaintReason,
  ComplaintSheet,
  ShiftElapsed,
  SwipeClockInButton,
  UndoToast,
  undoDuration,
} from '../components/staff-ui'
import { Badge, Button, Dialog, Empty, Field, Panel, SectionTitle, Tabs, values } from '../components/ui'
import {
  addDays,
  api,
  can,
  date,
  initials,
  isStaff,
  money,
  roleLabels,
  sendPasswordReset,
  shortDate,
  staffName,
  time,
  uploadImage,
} from '../lib/client'
import {
  AttendanceDiff,
  attendanceNeedsReview,
  EmployeeDetail,
  EmployeeLink,
  ShiftTeam,
  weekScheduledHours,
} from './admin-mobile-ui'
import { UndoReview, useSwipeReview } from './review-swipe'
import { PayrollAdvancesSection } from './payroll-v25'
import { PayslipDialog, PayslipTemplateDialog } from './payslip-template'
export type Save = (path: string, body: unknown, method?: 'POST' | 'PATCH' | 'DELETE') => Promise<boolean>
export type PageProps = {
  data: Workspace
  save: Save
  token: string
  flash: (message: string, error?: boolean) => void
}
export function useForm(save: Save, close: () => void) {
  const [busy, setBusy] = useState(false)
  return {
    busy,
    submit: (path: string, body: unknown, method?: 'POST' | 'PATCH' | 'DELETE') => {
      setBusy(true)
      void save(path, body, method)
        .then((success) => {
          if (success) close()
        })
        .finally(() => setBusy(false))
    },
  }
}
export function FormActions({
  busy,
  disabled = false,
  close,
  label = 'Lưu thay đổi',
}: {
  busy: boolean
  disabled?: boolean
  close: () => void
  label?: string
}) {
  return (
    <div className="form-actions">
      <Button type="button" variant="secondary" onClick={close}>
        Hủy
      </Button>
      <Button disabled={busy || disabled} type="submit">
        {busy ? 'Đang lưu…' : label}
      </Button>
    </div>
  )
}
export function Generate({ data, save, close }: { data: Workspace; save: Save; close: () => void }) {
  const { busy, submit } = useForm(save, close)
  const [from, setFrom] = useState(addDays(data.today, 1))
  return (
    <Dialog title="Tạo lịch làm việc" onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const v = values(e)
          submit('shifts/generate', { from: v.from, days: Number(v.days) })
        }}
      >
        <Field label="Ngày bắt đầu">
          <input type="date" name="from" value={from} onChange={(e) => setFrom(e.target.value)} required />
        </Field>
        <Button
          block
          disabled={busy || !from || from < data.today}
          onClick={() => submit('shifts/generate', { from, days: 7, copyPreviousWeek: true })}
        >
          Sao chép lịch tuần trước
        </Button>
        <p className="muted">
          Sao chép giờ, sức chứa và ghi chú ca vào các ngày còn thiếu, chưa phân công nhân viên.
        </p>
        <Field label="Số ngày">
          <input type="number" name="days" min={1} max={14} defaultValue={7} required />
        </Field>
        <FormActions busy={busy} close={close} label="Tạo từ mẫu ca" />
      </form>
    </Dialog>
  )
}
export function Employees({
  data,
  save,
  token,
  flash,
  workingOnly,
  identity,
}: PageProps & { workingOnly?: boolean; identity?: { apiKey: string } }) {
  const [search, setSearch] = useState('')
  const [employeeStatus, setEmployeeStatus] = useState(workingOnly ? 'WORKING' : 'ALL')
  const [roleFilter, setRoleFilter] = useState('ALL')
  const [editing, setEditing] = useState<Tables['Employees'][number] | 'new'>()
  const [pendingAction, setPendingAction] = useState<{ id: string; status: 'ACTIVE' | 'LOCKED' }>()
  const [avatarUrl, setAvatarUrl] = useState('')
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [detail, setDetail] = useState<Tables['Employees'][number]>()
  const [accountAction, setAccountAction] = useState<'reset' | 'deactivate' | 'delete'>()
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [accountBusy, setAccountBusy] = useState(false)
  const close = () => {
    setEditing(undefined)
    setAvatarUrl('')
  }
  const openEdit = (target: Tables['Employees'][number] | 'new') => {
    setAvatarUrl(target === 'new' ? '' : (target.avatarUrl ?? ''))
    setEditing(target)
  }
  const { busy, submit } = useForm(save, close)
  const employee = editing === 'new' ? undefined : editing
  const canCreate = can(data, 'employees.create')
  const canEdit = can(data, 'employees.edit')
  const canLock = can(data, 'employees.lock')
  const canApprove = canEdit && canLock
  const production = data.mode === 'production'
  const pendingCount = data.employees.filter((row) => row.employmentStatus === 'PENDING').length
  const workingIds = new Set(data.attendance.filter((a) => !a.outAt).map((a) => a.employeeId))
  const matchesStatus = (x: Tables['Employees'][number], status: string) =>
    status === 'ALL' ||
    (status === 'WORKING'
      ? workingIds.has(x.id)
      : (x.employmentStatus ?? (x.active ? 'ACTIVE' : 'LOCKED')) === status)
  const list = data.employees.filter(
    (x) =>
      `${x.code ?? ''} ${x.name} ${x.email} ${x.phone}`.toLowerCase().includes(search.trim().toLowerCase()) &&
      matchesStatus(x, employeeStatus) &&
      (roleFilter === 'ALL' || x.role === roleFilter),
  )
  return (
    <Panel className="team-panel">
      <SectionTitle
        title="Đội ngũ cửa hàng"
        sub={`${data.employees.filter((e) => e.active).length} tài khoản đang hoạt động`}
        action={
          canCreate && (
            <Button onClick={() => openEdit('new')}>
              <Plus size={17} /> Thêm nhân viên
            </Button>
          )
        }
      />
      {pendingCount > 0 && (
        <Button
          variant="secondary"
          aria-pressed={employeeStatus === 'PENDING'}
          onClick={() => setEmployeeStatus(employeeStatus === 'PENDING' ? 'ALL' : 'PENDING')}
        >
          {pendingCount} tài khoản chờ duyệt
        </Button>
      )}
      <fieldset className="admin-team-kpis" aria-label="Lọc nhân viên">
        {[
          ['ACTIVE', 'Hoạt động'],
          ['WORKING', 'Trong ca'],
          ['LOCKED', 'Tạm khóa'],
        ].map(([status, label]) => (
          <button
            type="button"
            key={status}
            aria-pressed={employeeStatus === status}
            onClick={() => setEmployeeStatus(employeeStatus === status ? 'ALL' : status)}
          >
            <strong>{data.employees.filter((x) => matchesStatus(x, status)).length}</strong>
            <span>{label}</span>
          </button>
        ))}
      </fieldset>
      <div className="toolbar team-filters">
        <input
          type="search"
          aria-label="Tìm nhân viên"
          placeholder="Tìm mã NV, tên, SĐT hoặc email…"
          className="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Field label="Lọc trạng thái">
          <select value={employeeStatus} onChange={(e) => setEmployeeStatus(e.target.value)}>
            <option value="ALL">Tất cả</option>
            <option value="ACTIVE">Đang hoạt động</option>
            <option value="WORKING">Trong ca</option>
            <option value="LOCKED">Tạm khóa</option>
            <option value="LEFT">Đã nghỉ</option>
            <option value="PENDING">Chờ duyệt</option>
          </select>
        </Field>
        <Field label="Lọc chức vụ">
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
            <option value="ALL">Tất cả</option>
            {data.roles.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="table-wrap">
        <table className="responsive-table">
          <thead>
            <tr>
              <th>Nhân viên</th>
              <th>Chức vụ</th>
              <th>Trạng thái</th>
              <th>Hiện diện</th>
              <th>Đơn giá hiện tại</th>
              {canEdit && <th>Thao tác</th>}
            </tr>
          </thead>
          <tbody>
            {list.map((e) => {
              const rate = data.rates
                .filter((r) => r.employeeId === e.id && r.effective <= data.today)
                .sort((a, b) => b.effective.localeCompare(a.effective))[0]
              const workingNow = data.attendance.some((a) => a.employeeId === e.id && !a.outAt)
              return (
                <tr key={e.id}>
                  <td data-label="Nhân viên">
                    <button type="button" className="person-cell" onClick={() => setDetail(e)}>
                      <span className="avatar">
                        {e.avatarUrl ? <img src={e.avatarUrl} alt="" decoding="async" /> : initials(e.name)}
                      </span>
                      <span>
                        <strong>
                          {e.code ? `${e.code} · ` : ''}
                          {e.name}
                        </strong>
                        <small>{e.email}</small>
                      </span>
                    </button>
                  </td>
                  <td data-label="Chức vụ">
                    {data.roles.find((r) => r.code === e.role)?.name ?? roleLabels[e.role] ?? e.role}
                  </td>
                  <td data-label="Trạng thái">
                    <Badge
                      status={
                        e.active ? 'ENOUGH' : e.employmentStatus === 'PENDING' ? 'PENDING' : 'CANCELLED'
                      }
                    >
                      {e.active
                        ? 'Đang hoạt động'
                        : e.employmentStatus === 'PENDING'
                          ? 'Chờ duyệt'
                          : e.employmentStatus === 'LEFT'
                            ? 'Đã nghỉ'
                            : 'Tạm khóa'}
                    </Badge>
                  </td>
                  <td data-label="Hiện diện">
                    <Badge status={workingNow ? 'DONE' : 'WAITING'}>
                      {workingNow ? 'Đang trong ca' : 'Ngoài ca'}
                    </Badge>
                  </td>
                  <td data-label="Đơn giá hiện tại" className="tabular">
                    {rate ? `${money(rate.hourly)}/giờ` : '—'}
                  </td>
                  {canEdit && (
                    <td className="table-actions-cell">
                      {e.employmentStatus === 'PENDING' && canApprove && (
                        <div className="actions">
                          <Button
                            size="sm"
                            disabled={Boolean(pendingAction)}
                            aria-label={`Duyệt ${e.name}`}
                            onClick={() => {
                              setPendingAction({ id: e.id, status: 'ACTIVE' })
                              void save(
                                `employees/${e.id}`,
                                { ...e, active: true, employmentStatus: 'ACTIVE' },
                                'PATCH',
                              ).finally(() => setPendingAction(undefined))
                            }}
                          >
                            {pendingAction?.id === e.id && pendingAction.status === 'ACTIVE'
                              ? 'Đang duyệt…'
                              : 'Duyệt'}
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={Boolean(pendingAction)}
                            aria-label={`Từ chối ${e.name}`}
                            onClick={() => {
                              setPendingAction({ id: e.id, status: 'LOCKED' })
                              void save(
                                `employees/${e.id}`,
                                { ...e, active: false, employmentStatus: 'LOCKED' },
                                'PATCH',
                              ).finally(() => setPendingAction(undefined))
                            }}
                          >
                            {pendingAction?.id === e.id && pendingAction.status === 'LOCKED'
                              ? 'Đang từ chối…'
                              : 'Từ chối'}
                          </Button>
                        </div>
                      )}
                      {e.employmentStatus !== 'PENDING' &&
                        (e.role !== 'OWNER' || data.me.role === 'OWNER') && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEdit(e)}
                            aria-label={`Sửa ${e.name}`}
                          >
                            <Pencil size={15} /> Sửa
                          </Button>
                        )}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!list.length && <Empty>Không tìm thấy nhân viên.</Empty>}
      {editing && (
        <Dialog title={employee ? 'Cập nhật nhân viên' : 'Thêm nhân viên'} onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const v = values(e)
              const employmentStatus = v.employmentStatus
                ? String(v.employmentStatus)
                : (employee?.employmentStatus ?? (employee?.active === false ? 'LOCKED' : 'ACTIVE'))
              submit(
                `employees${employee ? `/${employee.id}` : ''}`,
                {
                  name: v.name,
                  email: v.email,
                  password: v.password,
                  phone: v.phone ?? '',
                  role: v.role ?? employee?.role ?? 'EMPLOYEE',
                  active: employmentStatus === 'ACTIVE',
                  employmentStatus,
                  startedOn: v.startedOn || undefined,
                  avatarUrl: avatarUrl || undefined,
                  notes: employee ? String(v.notes ?? '') : v.notes || undefined,
                  version: employee?.version,
                },
                employee ? 'PATCH' : 'POST',
              )
            }}
          >
            <Field label="Họ và tên">
              <input name="name" autoComplete="name" required maxLength={150} defaultValue={employee?.name} />
            </Field>
            <Field label="Email đăng nhập">
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                readOnly={data.mode === 'production' && Boolean(employee?.uid)}
                defaultValue={employee?.email}
              />
            </Field>
            <Field label="Chức vụ">
              <select
                name="role"
                disabled={employee?.id === data.me.id}
                defaultValue={employee?.role ?? 'EMPLOYEE'}
              >
                {data.roles
                  .filter(
                    (role) =>
                      data.me.role === 'OWNER' ||
                      (can(data, 'settings.roles') && role.code !== 'OWNER') ||
                      role.code === 'EMPLOYEE' ||
                      role.code === employee?.role,
                  )
                  .map((role) => (
                    <option key={role.code} value={role.code}>
                      {role.name}
                    </option>
                  ))}
              </select>
            </Field>
            {!employee && production && (
              <>
                <Field label="Mật khẩu ban đầu">
                  <input
                    type="password"
                    name="password"
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    required
                  />
                </Field>
                <p className="dialog-hint">
                  Gửi email đăng nhập và mật khẩu ban đầu cho nhân viên qua kênh riêng.
                </p>
              </>
            )}
            {employee && (
              <>
                <Field label="Điện thoại">
                  <input
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    maxLength={30}
                    defaultValue={employee.phone}
                  />
                </Field>
                <Field label="Ngày bắt đầu">
                  <input name="startedOn" type="date" defaultValue={employee.startedOn} />
                </Field>
                <Field label="Ảnh đại diện">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      setAvatarBusy(true)
                      void uploadImage(file, token)
                        .then(setAvatarUrl)
                        .catch((err) => flash((err as Error).message, true))
                        .finally(() => setAvatarBusy(false))
                    }}
                  />
                </Field>
                {avatarBusy && (
                  <p className="dialog-hint" role="status">
                    Đang tải ảnh…
                  </p>
                )}
                <Field label="Ghi chú">
                  <textarea name="notes" defaultValue={employee.notes} maxLength={1000} />
                </Field>
                <Field label="Trạng thái">
                  <select
                    name="employmentStatus"
                    disabled={!!employee && (!canLock || employee.id === data.me.id)}
                    defaultValue={
                      employee?.employmentStatus ?? (employee?.active === false ? 'LOCKED' : 'ACTIVE')
                    }
                  >
                    <option value="ACTIVE">Đang hoạt động</option>
                    <option value="LOCKED">Tạm khóa</option>
                    <option value="LEFT">Đã nghỉ</option>
                  </select>
                </Field>
              </>
            )}
            <FormActions
              busy={busy || avatarBusy}
              close={close}
              label={employee ? 'Lưu thay đổi' : 'Thêm nhân viên'}
            />
          </form>
        </Dialog>
      )}
      {detail && (
        <EmployeeDetail
          data={data}
          detail={detail}
          close={() => {
            setDetail(undefined)
            setAccountAction(undefined)
          }}
        >
          {canLock && detail.id !== data.me.id && (detail.role !== 'OWNER' || data.me.role === 'OWNER') && (
            <div className="actions">
              <Button
                variant="secondary"
                onClick={() => void save('sessions/revoke', { employeeId: detail.id })}
              >
                Thu hồi phiên đăng nhập
              </Button>
            </div>
          )}
          {data.me.role === 'OWNER' && detail.role !== 'OWNER' && (
            <div className="actions">
              {production && identity && detail.active && (
                <Button variant="secondary" onClick={() => setAccountAction('reset')}>
                  Cấp lại mật khẩu
                </Button>
              )}
              {detail.employmentStatus !== 'LEFT' && (
                <Button variant="secondary" onClick={() => setAccountAction('deactivate')}>
                  Xóa mềm
                </Button>
              )}
              <Button
                variant="secondary"
                onClick={() => {
                  setDeleteConfirmation('')
                  setAccountAction('delete')
                }}
              >
                Xóa vĩnh viễn
              </Button>
            </div>
          )}
        </EmployeeDetail>
      )}
      {detail && accountAction && (
        <Dialog
          title={
            accountAction === 'reset'
              ? 'Cấp lại mật khẩu'
              : accountAction === 'delete'
                ? 'Xóa vĩnh viễn nhân viên'
                : 'Xóa mềm nhân viên'
          }
          onClose={() => setAccountAction(undefined)}
        >
          <p>
            {accountAction === 'reset'
              ? `Gửi liên kết đặt lại mật khẩu đến ${detail.email}?`
              : accountAction === 'delete'
                ? `Xóa vĩnh viễn ${detail.name}, tài khoản đăng nhập và lịch sử cá nhân. Giao dịch kho chung được giữ lại và ẩn danh người thực hiện. Bản sao lưu và lịch sử phiên bản cũ vẫn có thể chứa dữ liệu này. Thao tác không thể hoàn tác. Nhập XÓA để xác nhận.`
                : `Ngừng đăng nhập của ${detail.name}? Lịch sử ca làm, chấm công và lương vẫn được giữ lại.`}
          </p>
          {accountAction === 'delete' && (
            <Field label="Nhập XÓA để xác nhận">
              <input
                value={deleteConfirmation}
                onChange={(event) => setDeleteConfirmation(event.target.value)}
                autoComplete="off"
              />
            </Field>
          )}
          <div className="actions">
            <Button variant="secondary" onClick={() => setAccountAction(undefined)} disabled={accountBusy}>
              Hủy
            </Button>
            <Button
              disabled={accountBusy || (accountAction === 'delete' && deleteConfirmation !== 'XÓA')}
              onClick={() => {
                setAccountBusy(true)
                const action =
                  accountAction === 'reset'
                    ? sendPasswordReset(identity?.apiKey ?? '', detail.email)
                        .then(() => {
                          flash('Đã yêu cầu gửi email đặt lại mật khẩu.')
                          return true
                        })
                        .catch((error: Error) => {
                          flash(error.message, true)
                          return false
                        })
                    : save(
                        `${accountAction === 'delete' ? 'account-delete' : 'account-deactivate'}/${detail.id}`,
                        { version: detail.version },
                      )
                void action
                  .then((success) => {
                    if (success) {
                      setAccountAction(undefined)
                      setDetail(undefined)
                    }
                  })
                  .finally(() => setAccountBusy(false))
              }}
            >
              {accountBusy ? 'Đang xử lý…' : 'Xác nhận'}
            </Button>
          </div>
        </Dialog>
      )}
    </Panel>
  )
}
export function Shifts(props: PageProps & { initialTab?: string }) {
  const { data, save } = props
  const staff = isStaff(data)
  const defaultTab = 'Lịch làm'
  const [tab, setTab] = useState(props.initialTab ?? defaultTab)
  const [selected, setSelected] = useState(data.today)
  const [selectedShifts, setSelectedShifts] = useState<string[]>([])
  const [expandedActions, setExpandedActions] = useState<string>()
  const [range, setRange] = useState('week')
  const [confirmCancel, setConfirmCancel] = useState<string>()
  const [lateCancelShift, setLateCancelShift] = useState<ShiftView>()
  const [cancelReason, setCancelReason] = useState('')
  const [lateCancelBusy, setLateCancelBusy] = useState(false)
  const [registrationBusy, setRegistrationBusy] = useState<string[]>([])
  const [cancelBusy, setCancelBusy] = useState<string>()
  const [cancelledIds, setCancelledIds] = useState<string[]>([])
  const [highlightDay, setHighlightDay] = useState(data.today)
  const [requestFilter, setRequestFilter] = useState('Tất cả')
  const [modal, setModal] = useState<'generate' | 'shift' | 'template'>()
  const [editShift, setEditShift] = useState<ShiftView>()
  const [deleteShift, setDeleteShift] = useState<ShiftView>()
  const [deleteShiftBusy, setDeleteShiftBusy] = useState(false)
  const [shiftForm, setShiftForm] = useState({
    templateId: '',
    name: '',
    date: data.today,
    start: '08:00',
    end: '12:00',
    capacity: 4,
    note: '',
  })
  const [editTemplate, setEditTemplate] = useState<Tables['ShiftTemplates'][number]>()
  const [templateTime, setTemplateTime] = useState({ start: '08:00', end: '12:00' })
  const [assign, setAssign] = useState<ShiftView>()
  const localClock = (v: string) => new Date(Date.parse(v) + 7 * 3600000).toISOString().slice(11, 16)
  const shiftDurationHours = (start: string, end: string) => {
    const [sh, sm] = start.split(':').map(Number)
    const [eh, em] = end.split(':').map(Number)
    if ([sh, sm, eh, em].some((x) => !Number.isFinite(x))) return 0
    return Number((((eh * 60 + em - (sh * 60 + sm) + 1440) % 1440) / 60).toFixed(1))
  }
  const lateCancelHours = data.settings?.lateCancelHours ?? 2
  const isLateCancel = (s: ShiftView) =>
    s.mine === 'CONFIRMED' &&
    data.me.role !== 'OWNER' &&
    Date.parse(s.startsAt) - Date.parse(data.now) <= lateCancelHours * 3600000
  const openShiftModal = (target?: ShiftView, day = selected) => {
    const tpl =
      (target ? data.templates.find((t) => t.id === target.templateId) : undefined) ??
      data.templates.find((t) => t.active) ??
      data.templates[0]
    setEditShift(target)
    setShiftForm({
      templateId: target?.templateId ?? tpl?.id ?? '',
      name: target?.name ?? tpl?.name ?? '',
      date: target?.date ?? day,
      start: target ? localClock(target.startsAt) : (tpl?.start ?? '08:00'),
      end: target ? localClock(target.endsAt) : (tpl?.end ?? '12:00'),
      capacity: target?.capacity ?? tpl?.capacity ?? 4,
      note: target?.note ?? '',
    })
    setModal('shift')
  }
  const close = () => {
    setModal(undefined)
    setEditShift(undefined)
    setEditTemplate(undefined)
    setAssign(undefined)
  }
  const { busy, submit } = useForm(save, close)
  const options = staff
    ? ['Lịch làm', 'Đăng ký ca', 'Thu nhập']
    : [
        'Lịch làm',
        'Chấm công',
        ...(can(data, 'shifts.assign') || can(data, 'attendance') ? ['Yêu cầu'] : []),
        can(data, 'payroll') ? 'Tiền lương' : 'Thu nhập',
      ]
  const activeTab =
    options.includes(tab) || (!staff && tab === 'Ca của tôi' && data.me.role !== 'OWNER') ? tab : defaultTab
  const [showTemplates, setShowTemplates] = useState(false)
  const canEditShift = can(data, 'shifts.edit')
  const canAssignShift = can(data, 'shifts.assign')
  const canReviewAttendance = can(data, 'attendance')
  const adminWeek = !staff && range === 'week'
  const weekday = (new Date(`${selected}T00:00:00Z`).getUTCDay() + 6) % 7
  const first = adminWeek ? addDays(selected, -weekday) : selected
  const daysAfterStart = range === 'day' ? 0 : 6
  const last = addDays(selected, daysAfterStart)
  const calendarEnd = addDays(first, daysAfterStart)
  const viewedDay = highlightDay >= first && highlightDay <= calendarEnd ? highlightDay : selected
  const moveWeek = (offset: number) => {
    setSelected(addDays(selected, offset))
    setHighlightDay(addDays(viewedDay, offset))
  }
  const isMyScheduleTab = staff && activeTab === 'Lịch làm'
  const isRegisterTab = staff && activeTab === 'Đăng ký ca'
  const isScheduleTab = activeTab === 'Lịch làm' || isMyScheduleTab || isRegisterTab
  const rangeShifts = data.shifts.filter((s) => s.date >= first && s.date <= last)
  const shifts = isMyScheduleTab
    ? rangeShifts.filter(
        (s) =>
          s.mine === 'CONFIRMED' ||
          s.mine === 'WAITING' ||
          (s.mine === 'CANCELLED' && cancelledIds.includes(s.id)),
      )
    : isRegisterTab
      ? rangeShifts.filter(
          (s) =>
            s.mine !== 'CONFIRMED' &&
            s.mine !== 'WAITING' &&
            data.now >= s.opensAt &&
            data.now < s.closesAt &&
            (!s.allowedRoles?.length || s.allowedRoles.includes(data.me.role)),
        )
      : rangeShifts
  const dates = [...new Set(shifts.map((s) => s.date))].sort()
  const pendingCancellations = canAssignShift
    ? data.registrations.filter((r) => r.cancelStatus === 'PENDING').length
    : 0
  const pendingAdjustments = canReviewAttendance
    ? data.requests.filter((r) => r.status === 'PENDING').length
    : 0
  const pendingRequests = pendingCancellations + pendingAdjustments
  const weekStatus = (shift: ShiftView) => {
    if (shift.mineCancelStatus === 'PENDING' || shift.mine === 'WAITING') return 'Chờ duyệt'
    if (shift.mine === 'CONFIRMED') return shift.endsAt <= data.now ? 'Đã kết thúc' : 'Đã xác nhận'
    return shift.startsAt > data.now && shift.registered < shift.capacity ? 'Ca trống' : undefined
  }
  const dayStatusTones = {
    'Đã xác nhận': 'confirmed',
    'Đã kết thúc': 'ended',
    'Chờ duyệt': 'waiting',
    'Ca trống': 'vacant',
  } as const
  const registerShift = async (shift: ShiftView) => {
    setRegistrationBusy((ids) => [...ids, shift.id])
    try {
      await save('shift-registrations', { shiftId: shift.id, cancel: false })
    } finally {
      setRegistrationBusy((ids) => ids.filter((id) => id !== shift.id))
    }
  }

  return (
    <div className={staff ? 'stack staff-shifts' : 'stack admin-v5-shifts'}>
      <div className={staff ? 'staff-reference-header' : 'admin-shift-tabs'}>
        {staff && <h1>Ca làm</h1>}
        {!staff && (
          <div className="admin-v5-shift-heading">
            <div className="admin-v5-only">
              <h1>{isScheduleTab ? 'Ca làm' : activeTab}</h1>
              <p>
                {activeTab === 'Yêu cầu'
                  ? 'Duyệt nhanh các ngoại lệ'
                  : isScheduleTab
                    ? `Lịch tuần · ${data.settings?.name ?? 'Cưng Tea'}`
                    : 'Quản lý ca làm và giờ công'}
              </p>
            </div>
            {canEditShift && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowTemplates(true)}
                className={isScheduleTab ? undefined : 'admin-v5-desktop'}
              >
                <Settings2 size={16} className="admin-v5-desktop" /> Mẫu ca
              </Button>
            )}
          </div>
        )}
        <Tabs
          tabs={options}
          current={activeTab}
          onChange={(next) => {
            setTab(next)
            setSelectedShifts([])
          }}
        />
      </div>
      {isMyScheduleTab && (
        <div className="week-schedule tab-motion">
          <div className="week-controls">
            <button
              type="button"
              aria-label="Tuần trước"
              onClick={() => {
                const day = addDays(selected, -7)
                setSelected(day)
                setHighlightDay(day)
              }}
            >
              <ChevronLeft size={20} />
            </button>
            <label className="week-date-picker">
              <span>
                {date(selected, { day: 'numeric', month: 'numeric' })} –{' '}
                {date(last, { day: 'numeric', month: 'numeric' })} <ChevronDown size={15} />
              </span>
              <input
                aria-label="Chọn ngày bắt đầu"
                type="date"
                value={selected}
                onChange={(e) => {
                  if (e.target.value) {
                    setSelected(e.target.value)
                    setHighlightDay(e.target.value)
                  }
                }}
              />
            </label>
            <button
              type="button"
              aria-label="Tuần sau"
              onClick={() => {
                const day = addDays(selected, 7)
                setSelected(day)
                setHighlightDay(day)
              }}
            >
              <ChevronRight size={20} />
            </button>
            <button
              type="button"
              className="week-today"
              onClick={() => {
                setSelected(data.today)
                setHighlightDay(data.today)
              }}
            >
              Hôm nay
            </button>
          </div>
          <label className="week-range">
            Hiển thị:{' '}
            <select aria-label="Hiển thị" value={range} onChange={(e) => setRange(e.target.value)}>
              <option value="week">Theo tuần</option>
              <option value="day">Theo ngày</option>
            </select>
          </label>
          {range === 'week' && (
            <nav aria-label="Ngày trong tuần" className="week-days">
              {Array.from({ length: 7 }, (_, i) => {
                const day = addDays(selected, i)
                const weekday = new Date(`${day}T12:00:00`).getDay()
                const statuses = [
                  ...new Set(rangeShifts.filter((shift) => shift.date === day).map(weekStatus)),
                ].filter((status) => status !== undefined)
                return (
                  <button
                    type="button"
                    key={day}
                    className={day === highlightDay ? 'active' : ''}
                    aria-pressed={day === highlightDay}
                    aria-current={day === data.today ? 'date' : undefined}
                    aria-label={[
                      date(day, { weekday: 'long', day: 'numeric', month: 'numeric' }),
                      ...statuses,
                    ].join(', ')}
                    onClick={() => {
                      setHighlightDay(day)
                      document
                        .getElementById(`week-${day}`)
                        ?.scrollIntoView({ block: 'start', behavior: 'smooth' })
                    }}
                  >
                    <span>{weekday === 0 ? 'CN' : `T${weekday + 1}`}</span>
                    <strong>{Number(day.slice(8))}</strong>
                    <span className="staff-week-dots" aria-hidden="true">
                      {statuses.map((status) => (
                        <i key={status} data-tone={dayStatusTones[status]} title={status} />
                      ))}
                    </span>
                  </button>
                )
              })}
            </nav>
          )}
          <div className="staff-week-legend" aria-hidden="true">
            {Object.entries(dayStatusTones).map(([label, tone]) => (
              <span key={tone}>
                <i data-tone={tone} /> {label}
              </span>
            ))}
          </div>
          <div className="week-list">
            {!dates.length && <Empty>Chưa có ca đã đăng ký trong khoảng thời gian này.</Empty>}
            {Array.from({ length: range === 'week' ? 7 : 1 }, (_, i) => addDays(selected, i)).map((day) => {
              const dayShifts = shifts
                .filter((s) => s.date === day)
                .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
              return (
                <section id={`week-${day}`} key={day} className="week-day-section">
                  {dayShifts.length > 0 && (
                    <>
                      <div className="week-day-heading">
                        <h2>
                          {day === data.today ? 'Hôm nay · ' : ''}
                          {date(day, { weekday: 'long', day: 'numeric', month: 'numeric' })}
                        </h2>
                        <span>{dayShifts.length} ca</span>
                      </div>
                      {dayShifts.map((s) => {
                        const ended = data.now >= s.endsAt
                        const ongoing = data.now >= s.startsAt && !ended
                        const cancelled = s.mine === 'CANCELLED'
                        const full = s.registered >= s.capacity
                        const status = cancelled
                          ? 'Đã hủy'
                          : s.mineCancelStatus === 'PENDING'
                            ? 'Chờ duyệt hủy ca'
                            : s.mine === 'WAITING'
                              ? 'Đang chờ'
                              : ended
                                ? 'Đã kết thúc'
                                : ongoing
                                  ? 'Đang diễn ra'
                                  : 'Đã xác nhận'
                        return (
                          <article
                            className={`shift-card week-shift ${ended ? 'is-ended' : ongoing ? 'is-ongoing' : ''} ${full ? 'is-full' : ''}`}
                            key={s.id}
                          >
                            <div className="week-time">
                              <strong>{time(s.startsAt)}</strong>
                              <span>{time(s.endsAt)}</span>
                            </div>
                            <div className="week-bar" />
                            <div className="week-shift-info">
                              <strong>{s.name}</strong>
                              <div className="week-meta">
                                <span className={`week-status ${ended ? 'ended' : ongoing ? 'ongoing' : ''}`}>
                                  {status}
                                </span>
                                <span>
                                  <Users size={14} /> {full ? 'Đủ ' : ''}
                                  {s.registered}/{s.capacity}
                                </span>
                              </div>
                              {s.note && <p className="shift-note">{s.note}</p>}
                              {s.allowedRoles?.length && !s.allowedRoles.includes(data.me.role) ? (
                                <span className="week-pending">Dành cho chức vụ khác</span>
                              ) : null}
                            </div>
                            {(!s.allowedRoles?.length || s.allowedRoles.includes(data.me.role)) &&
                              !cancelled &&
                              data.now < s.endsAt &&
                              (s.mine === 'CONFIRMED' || s.mine === 'WAITING') &&
                              (s.mineCancelStatus === 'PENDING' ? (
                                <span className="week-pending">Chờ duyệt</span>
                              ) : confirmCancel === s.id ? (
                                <div className="week-confirm">
                                  <Button
                                    variant="secondary"
                                    disabled={!!cancelBusy}
                                    onClick={() => setConfirmCancel(undefined)}
                                  >
                                    Giữ
                                  </Button>
                                  <Button
                                    variant="danger"
                                    disabled={!!cancelBusy}
                                    onClick={() => {
                                      setCancelBusy(s.id)
                                      void save('shift-registrations', { shiftId: s.id, cancel: true })
                                        .then((ok) => {
                                          if (ok) {
                                            setCancelledIds((ids) => [...ids, s.id])
                                            setConfirmCancel(undefined)
                                          }
                                        })
                                        .finally(() => setCancelBusy(undefined))
                                    }}
                                  >
                                    {cancelBusy === s.id ? 'Đang xử lý…' : 'Xác nhận'}
                                  </Button>
                                </div>
                              ) : (
                                <Button
                                  variant="secondary"
                                  className="week-cancel"
                                  onClick={() => {
                                    if (isLateCancel(s)) {
                                      setCancelReason('')
                                      setLateCancelShift(s)
                                    } else {
                                      setConfirmCancel(s.id)
                                    }
                                  }}
                                >
                                  Hủy ca
                                </Button>
                              ))}
                          </article>
                        )
                      })}
                    </>
                  )}
                </section>
              )
            })}
            <Button className="week-register" onClick={() => setTab('Đăng ký ca')}>
              <Plus size={18} /> Đăng ký thêm ca
            </Button>
          </div>
        </div>
      )}
      {isScheduleTab && !isMyScheduleTab && (
        <Panel className={staff ? 'tab-motion' : 'admin-v5-schedule tab-motion'}>
          <SectionTitle
            title={
              isRegisterTab ? 'Đăng ký ca làm' : isMyScheduleTab ? 'Lịch làm theo tuần' : 'Lịch làm việc'
            }
            sub={
              isMyScheduleTab
                ? 'Các ca làm bạn đã đăng ký trong khoảng thời gian này.'
                : isRegisterTab
                  ? 'Chọn và đăng ký các ca làm đang mở.'
                  : data.settings?.autoSchedule !== false
                    ? 'Lịch chuẩn lặp tự động hàng tuần từ Mẫu ca; quản lý có thể sửa từng ca.'
                    : 'Đang tắt tự tạo lịch tuần. Xem lịch hoặc tạo thủ công.'
            }
            action={
              !staff &&
              canEditShift && (
                <div className="actions">
                  <Button variant="secondary" onClick={() => setModal('generate')}>
                    Tạo lịch tuần
                  </Button>
                  <Button onClick={() => openShiftModal()}>
                    <Plus size={16} /> Thêm ca
                  </Button>
                </div>
              )
            }
          />
          <div className="quick-nav-row">
            <Button variant="secondary" size="sm" onClick={() => setSelected(addDays(selected, -7))}>
              Tuần trước
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setSelected(data.today)}>
              Hôm nay
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setSelected(addDays(selected, 7))}>
              Tuần sau
            </Button>
          </div>
          <div className="toolbar">
            <Field label="Bắt đầu từ">
              <input
                aria-label="Chọn ngày bắt đầu"
                type="date"
                value={selected}
                onChange={(e) => {
                  if (e.target.value) setSelected(e.target.value)
                }}
              />
            </Field>
            <Field label="Hiển thị">
              <select value={range} onChange={(e) => setRange(e.target.value)}>
                <option value="week">Theo tuần</option>
                <option value="day">Theo ngày</option>
              </select>
            </Field>
          </div>
          {!staff && (
            <div className="admin-v5-calendar">
              <div className="admin-v5-week-controls">
                <button type="button" aria-label="Tuần trước" onClick={() => moveWeek(-7)}>
                  <ChevronLeft size={20} />
                </button>
                <div>
                  <strong>
                    {shortDate(first).replace('-', '/')}
                    {first === calendarEnd ? '' : ` – ${shortDate(calendarEnd).replace('-', '/')}`}
                  </strong>
                  <span>
                    {data.today >= first && data.today <= calendarEnd ? 'Tuần hiện tại' : 'Lịch tuần'}
                  </span>
                </div>
                <button type="button" aria-label="Tuần sau" onClick={() => moveWeek(7)}>
                  <ChevronRight size={20} />
                </button>
              </div>
              {adminWeek && (
                <fieldset className="admin-v5-week-days" aria-label="Chọn ngày trong tuần">
                  {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((label, index) => {
                    const day = addDays(first, index)
                    return (
                      <button
                        type="button"
                        key={day}
                        aria-label={date(day, { weekday: 'long', day: '2-digit', month: '2-digit' })}
                        aria-current={day === data.today ? 'date' : undefined}
                        aria-pressed={day === viewedDay}
                        onClick={() => setHighlightDay(day)}
                      >
                        <span>{label}</span>
                        <strong>{Number(day.slice(-2))}</strong>
                      </button>
                    )
                  })}
                </fieldset>
              )}
              {canEditShift && (
                <Button block onClick={() => setModal('generate')}>
                  Tạo lịch
                </Button>
              )}
              <h2>Các ca trong ngày</h2>
              {!dates.includes(viewedDay) && <Empty>Chưa có ca trong ngày này.</Empty>}
            </div>
          )}
          {selectedShifts.length > 0 && !isMyScheduleTab && (
            <div className="sticky-bulk-bar">
              <span>Đã chọn {selectedShifts.length} ca</span>
              <div className="actions">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedShifts([])}
                  style={{ color: '#e6f0ea' }}
                >
                  Bỏ chọn
                </Button>
                <Button
                  size="sm"
                  onClick={() =>
                    void save('shift-registrations/bulk', { shiftIds: selectedShifts }).then((ok) => {
                      if (ok) setSelectedShifts([])
                    })
                  }
                >
                  Đăng ký {selectedShifts.length} ca đã chọn
                </Button>
              </div>
            </div>
          )}
          {!dates.some((day) => day >= selected) && (
            <>
              <Empty>
                {isMyScheduleTab
                  ? 'Chưa có ca đã đăng ký trong khoảng thời gian này.'
                  : isRegisterTab
                    ? 'Không có ca nào đang mở đăng ký trong khoảng thời gian này.'
                    : 'Chưa có ca trong khoảng thời gian này.'}
              </Empty>
              {isMyScheduleTab && (
                <div className="shift-empty-action">
                  <Button variant="secondary" onClick={() => setTab('Đăng ký ca')}>
                    Đi tới Đăng ký ca
                  </Button>
                </div>
              )}
              {!staff && canEditShift && (
                <div className="shift-empty-action">
                  <Button
                    variant="secondary"
                    onClick={() =>
                      void save('shifts/generate', { from: selected, days: range === 'week' ? 7 : 1 })
                    }
                  >
                    Tạo lịch tuần này từ mẫu
                  </Button>
                </div>
              )}
            </>
          )}
          <div className="shift-days-stack">
            {dates.map((day) => {
              const dayShifts = shifts.filter((s) => s.date === day)
              const dayRegistered = dayShifts.reduce((n, s) => n + s.registered, 0)
              const dayCapacity = dayShifts.reduce((n, s) => n + s.capacity, 0)
              return (
                <section
                  className={`shift-day-card ${day === data.today ? 'is-today' : ''}`}
                  key={day}
                  data-viewed-day={staff ? undefined : day === viewedDay}
                  data-before-range={staff ? undefined : day < selected}
                >
                  <div className="shift-day-head">
                    <div className="shift-day-title">
                      <h3>
                        <CalendarDays size={16} />{' '}
                        {date(day, { weekday: 'long', day: 'numeric', month: 'numeric' })}
                      </h3>
                      {day === data.today && <span className="day-today-pill">Hôm nay</span>}
                    </div>
                    <span className="shift-day-summary">
                      {isMyScheduleTab
                        ? `${dayShifts.length} ca đã đăng ký`
                        : `${dayShifts.length} ca · ${dayRegistered}/${dayCapacity} suất`}
                    </span>
                  </div>
                  <div className="shift-grid">
                    {dayShifts.map((s) => (
                      <article
                        key={s.id}
                        className="shift-card"
                        data-actions-expanded={staff ? undefined : expandedActions === s.id}
                      >
                        <div className="shift-card-body">
                          <div className="shift-card-title">
                            <strong>{s.name}</strong>
                            <Badge
                              status={
                                s.mine && s.mine !== 'CANCELLED'
                                  ? s.mine
                                  : s.registered >= s.capacity
                                    ? 'ENOUGH'
                                    : 'LOW'
                              }
                            >
                              {s.mine && s.mine !== 'CANCELLED'
                                ? undefined
                                : s.registered >= s.capacity
                                  ? 'Đủ người'
                                  : `Thiếu ${s.capacity - s.registered} người`}
                            </Badge>
                            {!staff ? (
                              <button
                                type="button"
                                className="icon-button admin-v5-only admin-v5-shift-actions"
                                aria-label="Thao tác ca"
                                aria-expanded={expandedActions === s.id}
                                aria-controls={`shift-actions-${s.id}`}
                                onClick={() =>
                                  setExpandedActions(expandedActions === s.id ? undefined : s.id)
                                }
                              >
                                <Ellipsis size={18} aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                          <p>
                            <Clock3 size={15} /> {time(s.startsAt)} – {time(s.endsAt)}{' '}
                            <span>
                              <Users size={15} /> {s.registered}/{s.capacity}
                            </span>
                          </p>
                          <div className={`fill-bar ${s.registered < s.capacity ? 'warn' : ''}`}>
                            <i
                              style={{
                                transform: `scaleX(${Math.min(100, Math.round((s.registered / Math.max(1, s.capacity)) * 100)) / 100})`,
                              }}
                            />
                          </div>
                          {!staff && (
                            <div className="admin-v5-shift-team">
                              <ShiftTeam
                                data={data}
                                shift={s}
                                assign={
                                  canAssignShift && s.endsAt > data.now ? () => setAssign(s) : undefined
                                }
                              />
                              <small className="admin-v5-only">
                                {s.registered}/{s.capacity} NV
                              </small>
                              {canAssignShift && s.endsAt > data.now ? (
                                <Button
                                  variant="secondary"
                                  className="admin-v5-only"
                                  onClick={() => setAssign(s)}
                                >
                                  <CalendarDays size={18} /> Điều phối
                                </Button>
                              ) : (
                                canEditShift && (
                                  <Button
                                    variant="secondary"
                                    className="admin-v5-only"
                                    onClick={() => openShiftModal(s)}
                                  >
                                    <ArrowRight size={18} /> Chi tiết
                                  </Button>
                                )
                              )}
                            </div>
                          )}
                          {s.note && <p className="shift-note">{s.note}</p>}
                        </div>
                        <div className="shift-card-footer" id={`shift-actions-${s.id}`}>
                          {s.allowedRoles?.length && !s.allowedRoles.includes(data.me.role) ? (
                            <Badge status="CANCELLED">Dành cho chức vụ khác</Badge>
                          ) : (
                            <>
                              {!isMyScheduleTab &&
                                data.now >= s.opensAt &&
                                data.now < s.closesAt &&
                                s.mine !== 'CONFIRMED' &&
                                s.mine !== 'WAITING' && (
                                  <label className="checkbox">
                                    <input
                                      type="checkbox"
                                      checked={selectedShifts.includes(s.id)}
                                      onChange={(e) =>
                                        setSelectedShifts((previous) =>
                                          e.target.checked
                                            ? [...previous, s.id]
                                            : previous.filter((id) => id !== s.id),
                                        )
                                      }
                                    />{' '}
                                    Chọn ca
                                  </label>
                                )}
                              {(isRegisterTab
                                ? data.now >= s.opensAt &&
                                  data.now < s.closesAt &&
                                  s.mine !== 'CONFIRMED' &&
                                  s.mine !== 'WAITING'
                                : isMyScheduleTab
                                  ? (s.mine === 'CONFIRMED' || s.mine === 'WAITING') && data.now < s.endsAt
                                  : (data.now >= s.opensAt && data.now < s.closesAt) ||
                                    ((s.mine === 'CONFIRMED' || s.mine === 'WAITING') &&
                                      data.now < s.endsAt)) && (
                                <Button
                                  size="sm"
                                  disabled={
                                    s.mineCancelStatus === 'PENDING' || registrationBusy.includes(s.id)
                                  }
                                  variant={
                                    s.mine === 'CONFIRMED' || s.mine === 'WAITING' ? 'secondary' : 'primary'
                                  }
                                  onClick={() => {
                                    if (isRegisterTab) {
                                      void registerShift(s)
                                      return
                                    }
                                    if (isLateCancel(s)) {
                                      setCancelReason('')
                                      setLateCancelShift(s)
                                      return
                                    }
                                    void save('shift-registrations', {
                                      shiftId: s.id,
                                      cancel: s.mine === 'CONFIRMED' || s.mine === 'WAITING',
                                    })
                                  }}
                                >
                                  {registrationBusy.includes(s.id)
                                    ? 'Đang đăng ký…'
                                    : s.mineCancelStatus === 'PENDING'
                                      ? 'Chờ duyệt hủy ca'
                                      : s.mine === 'CONFIRMED' || s.mine === 'WAITING'
                                        ? 'Hủy đăng ký'
                                        : s.registered >= s.capacity
                                          ? 'Vào danh sách chờ'
                                          : isRegisterTab
                                            ? '+ Chọn'
                                            : 'Đăng ký ca'}
                                </Button>
                              )}
                            </>
                          )}
                          {!staff && (canAssignShift || canEditShift) && (
                            <div className="actions">
                              {canAssignShift && (
                                <Button variant="secondary" size="sm" onClick={() => setAssign(s)}>
                                  Điều phối
                                </Button>
                              )}
                              {canEditShift && (
                                <Button variant="ghost" size="sm" onClick={() => openShiftModal(s)}>
                                  <Pencil size={15} /> Sửa ca
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )
            })}
          </div>
          {!staff && canEditShift && (
            <Button
              className="admin-v5-only"
              variant="secondary"
              onClick={() => openShiftModal(undefined, viewedDay)}
            >
              <Plus size={16} /> Thêm ca
            </Button>
          )}
        </Panel>
      )}
      {showTemplates && canEditShift && (
        <Dialog title="Mẫu ca" onClose={() => setShowTemplates(false)}>
          <SectionTitle
            title="Mẫu ca làm"
            action={
              <Button
                onClick={() => {
                  setEditTemplate(undefined)
                  setTemplateTime({ start: '08:00', end: '12:00' })
                  setModal('template')
                }}
              >
                <Plus size={16} /> Thêm mẫu
              </Button>
            }
          />
          <div className="list">
            {data.templates.map((t) => {
              const weekdayNames = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
              const dayText =
                !t.weekdays || t.weekdays.length === 7
                  ? 'Hằng ngày'
                  : t.weekdays.map((d) => weekdayNames[d]).join(', ')
              return (
                <div className="list-row" key={t.id}>
                  <div>
                    <strong>{t.name}</strong>
                    <small>
                      {t.start} – {t.end} · {t.capacity} người · {dayText}
                    </small>
                    <small>
                      {data.checklists.find((c) => !isDailyChecklist(c) && c.templateId === t.id && c.active)
                        ?.name ?? 'Chưa gắn checklist'}
                    </small>
                  </div>
                  <div className="actions">
                    <Badge status={t.autoRepeat !== false ? 'DONE' : 'WAITING'}>
                      {t.autoRepeat !== false ? 'Lặp hàng tuần' : 'Thủ công'}
                    </Badge>
                    <Badge status={t.active ? 'ENOUGH' : 'CANCELLED'}>
                      {t.active ? 'Đang dùng' : 'Đã ngừng'}
                    </Badge>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setEditTemplate(t)
                        setTemplateTime({ start: t.start, end: t.end })
                        setModal('template')
                      }}
                    >
                      <Pencil size={16} /> Sửa
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        </Dialog>
      )}
      {activeTab === 'Yêu cầu' && (
        <section className="admin-v5-requests tab-motion">
          <fieldset className="admin-v5-request-filters" aria-label="Loại yêu cầu">
            {[
              'Tất cả',
              ...(canAssignShift ? ['Hủy ca'] : []),
              ...(canReviewAttendance ? ['Điều chỉnh'] : []),
            ].map((filter) => (
              <button
                type="button"
                key={filter}
                aria-pressed={requestFilter === filter}
                onClick={() => setRequestFilter(filter)}
              >
                {filter === 'Tất cả' ? `Tất cả · ${pendingRequests}` : filter}
              </button>
            ))}
          </fieldset>
          <h2>Chờ xử lý</h2>
          {requestFilter === 'Tất cả' && pendingRequests === 0 && <Empty>Không có yêu cầu chờ duyệt.</Empty>}
          {canReviewAttendance &&
            (requestFilter === 'Điều chỉnh' || (requestFilter === 'Tất cả' && pendingAdjustments > 0)) && (
              <Requests {...props} pendingOnly reviewCards />
            )}
          {canAssignShift &&
            (requestFilter === 'Hủy ca' || (requestFilter === 'Tất cả' && pendingCancellations > 0)) && (
              <CancellationRequests data={data} save={save} reviewCards />
            )}
          {canReviewAttendance &&
            requestFilter !== 'Hủy ca' &&
            data.requests.some((r) => r.status !== 'PENDING') && (
              <>
                <h2>Đã xử lý</h2>
                <Requests {...props} reviewedOnly reviewCards />
              </>
            )}
        </section>
      )}
      {activeTab === 'Ca của tôi' && (
        <div className="tab-motion">
          <Today {...props} />
        </div>
      )}
      {activeTab === 'Chấm công' && (
        <div className="tab-motion">
          <AttendanceList {...props} />
        </div>
      )}
      {(activeTab === 'Tiền lương' || activeTab === 'Thu nhập') && (
        <div className="tab-motion stack">
          <Payroll {...props} />
          <PayrollAdvancesSection data={data} save={save} />
        </div>
      )}
      {modal === 'generate' && <Generate data={data} save={save} close={close} />}
      {modal === 'template' && (
        <Dialog title={editTemplate ? 'Sửa mẫu ca' : 'Thêm mẫu ca'} onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const v = values(e)
              submit(
                `shift-templates${editTemplate ? `/${editTemplate.id}` : ''}`,
                {
                  name: v.name,
                  start: v.start,
                  end: v.end,
                  capacity: Number(v.capacity),
                  active: v.active === 'on',
                  weekdays: new FormData(e.currentTarget).getAll('weekdays').map(Number),
                  allowedRoles: (() => {
                    const picked = new FormData(e.currentTarget).getAll('allowedRoles').map(String)
                    return picked.length ? picked : undefined
                  })(),
                  autoRepeat: v.autoRepeat === 'on',
                  registrationDays: v.registrationDays ? Number(v.registrationDays) : undefined,
                  closeBeforeMinutes: v.closeBeforeMinutes ? Number(v.closeBeforeMinutes) : undefined,
                  version: editTemplate?.version,
                },
                editTemplate ? 'PATCH' : 'POST',
              )
            }}
          >
            <Field label="Tên ca">
              <input name="name" defaultValue={editTemplate?.name} required />
            </Field>
            <div className="form-grid">
              <Field label="Giờ bắt đầu">
                <input
                  name="start"
                  type="time"
                  value={templateTime.start}
                  onChange={(e) => setTemplateTime((prev) => ({ ...prev, start: e.target.value }))}
                  required
                />
              </Field>
              <Field label="Giờ kết thúc">
                <input
                  name="end"
                  type="time"
                  value={templateTime.end}
                  onChange={(e) => setTemplateTime((prev) => ({ ...prev, end: e.target.value }))}
                  required
                />
              </Field>
            </div>
            {templateTime.start === templateTime.end && (
              <p className="error-copy" role="alert">
                Giờ bắt đầu và giờ kết thúc phải khác nhau.
              </p>
            )}
            {templateTime.end < templateTime.start && (
              <p className="dialog-hint">
                Ca qua ngày hôm sau ({shiftDurationHours(templateTime.start, templateTime.end)} giờ — kết thúc
                vào ngày kế tiếp).
              </p>
            )}
            <Field label="Số người">
              <input
                type="number"
                min={1}
                max={50}
                name="capacity"
                defaultValue={editTemplate?.capacity ?? 4}
                required
              />
            </Field>
            <fieldset>
              <legend>Ngày áp dụng</legend>
              {['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'].map(
                (label, value) => (
                  <label className="checkbox" key={label}>
                    <input
                      type="checkbox"
                      name="weekdays"
                      value={value}
                      defaultChecked={editTemplate?.weekdays?.includes(value) ?? true}
                    />{' '}
                    {label}
                  </label>
                ),
              )}
            </fieldset>
            <Field label="Mở đăng ký trước (ngày, để trống theo cửa hàng)">
              <input
                name="registrationDays"
                type="number"
                min={1}
                max={60}
                defaultValue={editTemplate?.registrationDays}
              />
            </Field>
            <Field label="Đóng đăng ký trước giờ ca (phút)">
              <input
                name="closeBeforeMinutes"
                type="number"
                min={0}
                max={10080}
                defaultValue={editTemplate?.closeBeforeMinutes ?? 0}
              />
            </Field>
            <fieldset>
              <legend>Chức vụ được đăng ký (để trống = tất cả)</legend>
              {data.roles.map((r) => (
                <label className="checkbox" key={r.code}>
                  <input
                    type="checkbox"
                    name="allowedRoles"
                    value={r.code}
                    defaultChecked={editTemplate?.allowedRoles?.includes(r.code) ?? false}
                  />{' '}
                  {r.name}
                </label>
              ))}
            </fieldset>
            <label className="checkbox">
              <input type="checkbox" name="autoRepeat" defaultChecked={editTemplate?.autoRepeat ?? true} /> Tự
              động lặp khi tạo lịch tuần
            </label>
            <label className="checkbox">
              <input type="checkbox" name="active" defaultChecked={editTemplate?.active ?? true} /> Sử dụng
              mẫu ca
            </label>
            <FormActions busy={busy} close={close} />
          </form>
        </Dialog>
      )}
      {modal === 'shift' && (
        <Dialog title={editShift ? 'Sửa ca làm' : 'Thêm ca làm'} onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              submit(
                `shifts${editShift ? `/${editShift.id}` : ''}`,
                {
                  templateId: shiftForm.templateId,
                  name: shiftForm.name.trim(),
                  date: shiftForm.date,
                  start: shiftForm.start,
                  end: shiftForm.end,
                  capacity: Number(shiftForm.capacity),
                  note: shiftForm.note.trim() || undefined,
                  version: editShift?.version,
                },
                editShift ? 'PATCH' : 'POST',
              )
            }}
          >
            <Field label="Mẫu ca">
              <select
                name="template"
                value={shiftForm.templateId}
                onChange={(e) => {
                  const nextId = e.target.value
                  const tpl = data.templates.find((t) => t.id === nextId)
                  setShiftForm((prev) => ({
                    ...prev,
                    templateId: nextId,
                    ...(editShift || !tpl
                      ? {}
                      : {
                          name: tpl.name,
                          start: tpl.start,
                          end: tpl.end,
                          capacity: tpl.capacity,
                        }),
                  }))
                }}
                required
              >
                {data.templates
                  .filter((t) => t.active || t.id === editShift?.templateId)
                  .map((t) => (
                    <option value={t.id} key={t.id}>
                      {t.name} ({t.start} – {t.end})
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Tên ca">
              <input
                name="name"
                value={shiftForm.name}
                onChange={(e) => setShiftForm((prev) => ({ ...prev, name: e.target.value }))}
                required
              />
            </Field>
            <Field label="Ngày làm">
              <input
                type="date"
                name="date"
                value={shiftForm.date}
                onChange={(e) => setShiftForm((prev) => ({ ...prev, date: e.target.value }))}
                required
              />
            </Field>
            <div className="form-grid">
              <Field label="Giờ bắt đầu">
                <input
                  type="time"
                  name="start"
                  value={shiftForm.start}
                  onChange={(e) => setShiftForm((prev) => ({ ...prev, start: e.target.value }))}
                  required
                />
              </Field>
              <Field label="Giờ kết thúc">
                <input
                  type="time"
                  name="end"
                  value={shiftForm.end}
                  onChange={(e) => setShiftForm((prev) => ({ ...prev, end: e.target.value }))}
                  required
                />
              </Field>
            </div>
            {shiftForm.start === shiftForm.end && (
              <p className="error-copy" role="alert">
                Giờ bắt đầu và giờ kết thúc phải khác nhau.
              </p>
            )}
            {shiftForm.end < shiftForm.start && (
              <p className="dialog-hint">
                Ca qua ngày hôm sau ({shiftDurationHours(shiftForm.start, shiftForm.end)} giờ — kết thúc vào
                ngày kế tiếp).
              </p>
            )}
            <Field label="Số người">
              <input
                type="number"
                name="capacity"
                min={1}
                max={50}
                value={shiftForm.capacity}
                onChange={(e) => setShiftForm((prev) => ({ ...prev, capacity: Number(e.target.value) || 1 }))}
                required
              />
            </Field>
            <Field label="Ghi chú nội dung ca">
              <textarea
                name="note"
                rows={2}
                placeholder="VD: Đông khách cuối tuần, tăng cường pha chế…"
                value={shiftForm.note}
                onChange={(e) => setShiftForm((prev) => ({ ...prev, note: e.target.value }))}
              />
            </Field>
            {editShift && (
              <div className="dialog-danger-row">
                <Button type="button" variant="danger" size="sm" onClick={() => setDeleteShift(editShift)}>
                  <Trash2 size={15} /> Xóa ca này
                </Button>
              </div>
            )}
            <FormActions busy={busy} close={close} />
          </form>
        </Dialog>
      )}
      {deleteShift && (
        <Dialog title="Xóa ca làm" onClose={() => !deleteShiftBusy && setDeleteShift(undefined)}>
          <p className="muted">
            Bạn có chắc muốn xóa ca <strong>{deleteShift.name}</strong> ngày{' '}
            <strong>{date(deleteShift.date)}</strong>? Nhân viên đã đăng ký sẽ nhận thông báo hủy ca.
          </p>
          <div className="form-actions">
            <Button variant="secondary" disabled={deleteShiftBusy} onClick={() => setDeleteShift(undefined)}>
              Hủy
            </Button>
            <Button
              variant="danger"
              disabled={deleteShiftBusy}
              onClick={() => {
                setDeleteShiftBusy(true)
                void save(`shifts/${deleteShift.id}`, { version: deleteShift.version }, 'DELETE')
                  .then((ok) => {
                    if (ok) {
                      setDeleteShift(undefined)
                      close()
                    }
                  })
                  .finally(() => setDeleteShiftBusy(false))
              }}
            >
              {deleteShiftBusy ? 'Đang xóa…' : 'Xác nhận xóa'}
            </Button>
          </div>
        </Dialog>
      )}
      {assign && (
        <Dialog title={`Điều phối · ${assign.name}`} onClose={close}>
          <ShiftAssignment data={data} save={save} shift={assign} close={close} />
        </Dialog>
      )}
      {lateCancelShift && (
        <Dialog
          title="Yêu cầu hủy ca sát giờ"
          onClose={() => !lateCancelBusy && setLateCancelShift(undefined)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const reason = cancelReason.trim()
              if (!reason) return
              setLateCancelBusy(true)
              void save('shift-registrations', {
                shiftId: lateCancelShift.id,
                cancel: true,
                reason,
              })
                .then((ok) => {
                  if (ok) setLateCancelShift(undefined)
                })
                .finally(() => setLateCancelBusy(false))
            }}
          >
            <p className="muted">
              Ca <strong>{lateCancelShift.name}</strong> ({time(lateCancelShift.startsAt)} –{' '}
              {time(lateCancelShift.endsAt)}) sắp bắt đầu trong vòng {lateCancelHours} giờ. Vui lòng nhập lý
              do để quản lý xét duyệt.
            </p>
            <Field label="Lý do hủy ca">
              <textarea
                name="reason"
                rows={3}
                required
                maxLength={1000}
                placeholder="VD: Bận việc gia đình đột xuất, ốm…"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </Field>
            <FormActions
              busy={lateCancelBusy}
              close={() => setLateCancelShift(undefined)}
              label="Gửi yêu cầu hủy ca"
            />
          </form>
        </Dialog>
      )}
    </div>
  )
}

export function CancellationRequests({
  data,
  save,
  reviewCards = false,
}: Pick<PageProps, 'data' | 'save'> & { reviewCards?: boolean }) {
  const swipe = useSwipeReview()
  return (
    <Panel className={reviewCards ? 'admin-v5-review-panel' : undefined}>
      <SectionTitle title="Yêu cầu hủy ca sát giờ" />
      {data.registrations.filter((r) => r.cancelStatus === 'PENDING').length === 0 && (
        <Empty>Không có yêu cầu chờ duyệt.</Empty>
      )}
      {data.registrations
        .filter((r) => r.cancelStatus === 'PENDING')
        .map((r) => {
          const shift = data.shifts.find((s) => s.id === r.shiftId)
          const id = `cancel-${r.id}`
          const approve = () =>
            save(`shift-registrations/${r.id}`, { version: r.version, status: 'APPROVED' }, 'PATCH')
          return (
            <div
              className="list-row admin-swipe-row admin-v5-review-row"
              key={r.id}
              {...swipe.bind(id, approve)}
            >
              <div className="admin-v5-review-content">
                <div className="admin-v5-review-person">
                  {reviewCards && (
                    <span className="avatar" aria-hidden="true">
                      {initials(staffName(data, r.employeeId))}
                    </span>
                  )}
                  <div>
                    <EmployeeLink data={data} id={r.employeeId} />
                    {reviewCards && <small>Yêu cầu hủy ca</small>}
                  </div>
                  {reviewCards && <Badge status="PENDING" />}
                </div>
                <small>
                  {shift
                    ? `${shift.name} · ${time(shift.startsAt)} – ${time(shift.endsAt)} · ${date(shift.date)}`
                    : 'Ca làm đã lưu trữ'}
                </small>
                {r.cancelReason && <small>Lý do: {r.cancelReason}</small>}
              </div>
              {swipe.queue?.contains(id) ? (
                <UndoReview id={id} label="Duyệt hủy ca" />
              ) : (
                <div className="actions">
                  <Button
                    variant="secondary"
                    className="admin-v5-reject"
                    onClick={() =>
                      void save(
                        `shift-registrations/${r.id}`,
                        { version: r.version, status: 'REJECTED' },
                        'PATCH',
                      )
                    }
                  >
                    {reviewCards && <X size={18} />}
                    Từ chối
                  </Button>
                  <Button
                    onClick={() =>
                      void save(
                        `shift-registrations/${r.id}`,
                        { version: r.version, status: 'APPROVED' },
                        'PATCH',
                      )
                    }
                  >
                    {reviewCards && <Check size={18} />}
                    Duyệt hủy ca
                  </Button>
                </div>
              )}
            </div>
          )
        })}
    </Panel>
  )
}

export function ShiftAssignment({
  data,
  save,
  shift,
  close,
}: {
  data: Workspace
  save: Save
  shift: ShiftView
  close: () => void
}) {
  const { busy, submit } = useForm(save, close)
  const [employeeSearch, setEmployeeSearch] = useState('')
  const current = data.shifts.find((s) => s.id === shift.id)
  const matches = data.registrations.filter((r) => r.shiftId === shift.id && r.status !== 'CANCELLED')
  const candidates = data.employees
    .filter(
      (e) =>
        e.active &&
        (!shift.allowedRoles?.length || shift.allowedRoles.includes(e.role)) &&
        !matches.some((r) => r.employeeId === e.id) &&
        !data.registrations.some(
          (r) =>
            r.employeeId === e.id &&
            r.status === 'CONFIRMED' &&
            data.shifts.some(
              (s) => s.id === r.shiftId && s.startsAt < shift.endsAt && s.endsAt > shift.startsAt,
            ),
        ),
    )
    .map((e) => ({ ...e, hours: weekScheduledHours(data, e.id, shift) }))
    .sort((a, b) => a.hours - b.hours || a.name.localeCompare(b.name, 'vi'))
  const searchText = employeeSearch.trim().toLocaleLowerCase('vi')
  const visibleCandidates = candidates.filter((employee) =>
    employee.name.toLocaleLowerCase('vi').includes(searchText),
  )
  const roster = matches.filter(
    (r) => !data.attendance.some((a) => a.shiftId === shift.id && a.employeeId === r.employeeId),
  )
  return (
    <div className="stack shift-assignment">
      <div className="shift-assignment-summary">
        <strong>{shift.name}</strong>
        <span>
          {date(shift.date)} · {time(shift.startsAt)} – {time(shift.endsAt)}
        </span>
        {current && (
          <span>
            {current.registered}/{current.capacity} người đã xếp
          </span>
        )}
      </div>
      {roster.length > 0 && (
        <section aria-labelledby="shift-roster-title">
          <h3 id="shift-roster-title">Nhân viên trong ca</h3>
          <form
            className="shift-assignment-remove"
            onSubmit={(e) => {
              e.preventDefault()
              const v = values(e)
              submit('shift-registrations', { shiftId: shift.id, employeeId: v.employee, cancel: true })
            }}
          >
            <Field label="Chọn nhân viên cần xóa khỏi ca">
              <select name="employee" required defaultValue="">
                <option value="" disabled>
                  Chọn nhân viên
                </option>
                {roster.map((r) => (
                  <option key={r.id} value={r.employeeId}>
                    {`${staffName(data, r.employeeId)}${r.status === 'WAITING' ? ' (Đang chờ)' : ''}`}
                  </option>
                ))}
              </select>
            </Field>
            <Button variant="danger" type="submit" disabled={busy}>
              Xóa khỏi ca
            </Button>
          </form>
        </section>
      )}
      {matches.length > roster.length && (
        <p className="muted">Nhân viên đã chấm công không thể xóa khỏi ca.</p>
      )}
      <h3>Thêm nhân viên</h3>
      {current && current.registered >= current.capacity && shift.endsAt > data.now && (
        <p className="muted">Ca đã đủ người; nhân viên được thêm vào danh sách chờ.</p>
      )}
      {candidates.length > 5 && (
        <Field label="Tìm nhân viên">
          <input
            type="search"
            value={employeeSearch}
            onChange={(event) => setEmployeeSearch(event.target.value)}
            placeholder="Tên nhân viên"
          />
        </Field>
      )}
      {current && shift.endsAt > data.now ? (
        visibleCandidates.length ? (
          <div className="list">
            {visibleCandidates.map((e) => (
              <Button
                variant="secondary"
                key={e.id}
                className="shift-assignment-candidate"
                disabled={busy}
                onClick={() =>
                  submit('shift-registrations', { shiftId: shift.id, employeeId: e.id, cancel: false })
                }
              >
                <span>{e.name}</span>
                <small>{Number(e.hours.toFixed(1)).toLocaleString('vi-VN')} giờ đã xếp/tuần</small>
              </Button>
            ))}
          </div>
        ) : (
          <Empty>
            {searchText
              ? 'Không tìm thấy nhân viên phù hợp.'
              : 'Không có nhân viên phù hợp và rảnh trong khung giờ này.'}
          </Empty>
        )
      ) : (
        <Empty>Ca đã đủ người hoặc đã kết thúc.</Empty>
      )}
    </div>
  )
}

export function AttendanceList({ data, save, onlyToday = false }: PageProps & { onlyToday?: boolean }) {
  const staff = isStaff(data)
  const ownOnly = isStaff(data) || !can(data, 'attendance')
  const [edit, setEdit] = useState<Tables['Attendance'][number]>()
  const [approvalEntry, setApprovalEntry] = useState<Tables['Attendance'][number]>()
  const [exceptionsOnly, setExceptionsOnly] = useState(!ownOnly)
  const [attendanceFilter, setAttendanceFilter] = useState<'review' | 'missing' | 'late' | 'all'>('review')
  const todayIds = new Set(data.shifts.filter((shift) => shift.date === data.today).map((shift) => shift.id))
  const rows = data.attendance
    .filter(
      (row) =>
        (!onlyToday || todayIds.has(row.shiftId)) && (!exceptionsOnly || attendanceNeedsReview(data, row)),
    )
    .sort((a, b) => b.inAt.localeCompare(a.inAt))
  if (!ownOnly && !onlyToday) {
    const allRows = data.attendance.slice().sort((a, b) => b.inAt.localeCompare(a.inAt))
    const needsReview = (row: Tables['Attendance'][number]) => attendanceNeedsReview(data, row)
    const missing = (row: Tables['Attendance'][number]) => !row.outAt && needsReview(row)
    const filtered = allRows.filter(
      (row) =>
        attendanceFilter === 'all' ||
        (attendanceFilter === 'review' && needsReview(row)) ||
        (attendanceFilter === 'missing' && missing(row)) ||
        (attendanceFilter === 'late' && row.late > 0),
    )
    const groups = new Map<string, typeof filtered>()
    for (const row of filtered.slice(0, 100)) {
      const day = date(row.inAt)
      groups.set(day, [...(groups.get(day) || []), row])
    }
    const filters = [
      { id: 'review' as const, label: `Cần kiểm tra (${allRows.filter(needsReview).length})` },
      { id: 'missing' as const, label: `Thiếu giờ ra (${allRows.filter(missing).length})` },
      { id: 'late' as const, label: `Đi muộn (${allRows.filter((row) => row.late > 0).length})` },
      { id: 'all' as const, label: 'Tất cả' },
    ]
    return (
      <section className="attendance-review" aria-label="Lịch sử chấm công">
        <div className="attendance-review-filters">
          {filters.map((filter) => (
            <button
              type="button"
              key={filter.id}
              aria-pressed={attendanceFilter === filter.id}
              onClick={() => setAttendanceFilter(filter.id)}
            >
              {filter.label}
            </button>
          ))}
        </div>
        {data.shifts
          .filter(
            (shift) =>
              shift.mine === 'CONFIRMED' &&
              shift.startsAt <= data.now &&
              !data.attendance.some((row) => row.shiftId === shift.id && row.employeeId === data.me.id),
          )
          .map((shift) => (
            <div className="list-row" key={shift.id}>
              <span>
                {shift.name} · {date(shift.date)} — Chưa có chấm công
              </span>
              <Button
                variant="secondary"
                onClick={() =>
                  setEdit({
                    id: '',
                    version: 1,
                    createdAt: data.now,
                    updatedAt: data.now,
                    shiftId: shift.id,
                    employeeId: data.me.id,
                    inAt: shift.startsAt,
                    outAt: shift.endsAt,
                    breakMinutes: 0,
                    minutes: 0,
                    late: 0,
                    early: 0,
                  })
                }
              >
                Yêu cầu bổ sung
              </Button>
            </div>
          ))}
        {!filtered.length && <Empty>Không có bản ghi phù hợp.</Empty>}
        {Array.from(groups, ([day, entries]) => (
          <section className="attendance-day" key={day}>
            <header>
              <h3>
                <CalendarDays size={20} /> {day}
              </h3>
              <span>{entries.length} bản ghi</span>
            </header>
            <div className="attendance-day-card">
              {entries.map((row) => {
                const calculated = row.outAt
                  ? Math.max(
                      0,
                      Math.floor((Date.parse(row.outAt) - Date.parse(row.inAt)) / 60000) - row.breakMinutes,
                    )
                  : 0
                const mismatch = Boolean(row.outAt && row.minutes !== calculated)
                const status = missing(row)
                  ? 'Thiếu giờ ra'
                  : mismatch
                    ? 'Lệch công'
                    : row.late
                      ? `Muộn ${row.late} phút`
                      : row.early
                        ? `Về sớm ${row.early} phút`
                        : row.outAt
                          ? 'Đã kết thúc'
                          : 'Đang làm'
                return (
                  <article className="attendance-review-row" key={row.id}>
                    <span className="attendance-review-avatar">
                      {initials(staffName(data, row.employeeId))}
                    </span>
                    <div className="attendance-review-person">
                      <div className="attendance-review-name">
                        <EmployeeLink data={data} id={row.employeeId} />
                        <span
                          className={`attendance-review-status ${missing(row) || mismatch ? 'is-alert' : row.late || row.early ? 'is-warning' : ''}`}
                        >
                          {status}
                        </span>
                      </div>
                      <div className="attendance-review-time">
                        <Clock3 size={16} /> {time(row.inAt)} → {row.outAt ? time(row.outAt) : '--:--'}{' '}
                        <span>· {row.minutes} phút</span>
                      </div>
                      {row.outstandingReason && <small>{row.outstandingReason}</small>}
                    </div>
                    <div className="attendance-review-actions">
                      {row.outAt && <strong>{row.minutes} phút</strong>}
                      {can(data, 'attendance.approve') && row.outAt && (
                        <Button variant="secondary" size="sm" onClick={() => setApprovalEntry(row)}>
                          {row.approval ? 'Duyệt lại giờ' : 'Duyệt giờ'}
                        </Button>
                      )}
                      {(row.employeeId === data.me.id || data.me.role === 'OWNER') && (
                        <Button variant="secondary" size="sm" onClick={() => setEdit(row)}>
                          {data.me.role === 'OWNER' ? 'Điều chỉnh giờ' : 'Yêu cầu'}
                        </Button>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          </section>
        ))}
        {approvalEntry && (
          <PayrollAttendanceApproval
            save={save}
            entry={approvalEntry}
            onClose={() => setApprovalEntry(undefined)}
          />
        )}
        {edit && (
          <AttendanceRequestForm data={data} save={save} entry={edit} onClose={() => setEdit(undefined)} />
        )}
      </section>
    )
  }
  return (
    <Panel className={staff ? 'staff-attendance' : undefined}>
      <SectionTitle title="Lịch sử chấm công" sub={`${rows.length} bản ghi`} />
      {!ownOnly && !onlyToday && (
        <Tabs
          tabs={['Cần kiểm tra', 'Tất cả']}
          current={exceptionsOnly ? 'Cần kiểm tra' : 'Tất cả'}
          onChange={(value) => setExceptionsOnly(value === 'Cần kiểm tra')}
        />
      )}
      {!onlyToday &&
        data.shifts
          .filter(
            (shift) =>
              shift.mine === 'CONFIRMED' &&
              shift.startsAt <= data.now &&
              !data.attendance.some((a) => a.shiftId === shift.id && a.employeeId === data.me.id),
          )
          .map((shift) => (
            <div className={staff ? 'list-row staff-attendance-issue severe' : 'list-row'} key={shift.id}>
              <span>
                {shift.name} · {date(shift.date)} — Chưa có chấm công
              </span>
              <Button
                variant="secondary"
                onClick={() =>
                  setEdit({
                    id: '',
                    version: 1,
                    createdAt: data.now,
                    updatedAt: data.now,
                    shiftId: shift.id,
                    employeeId: data.me.id,
                    inAt: shift.startsAt,
                    outAt: shift.endsAt,
                    breakMinutes: 0,
                    minutes: 0,
                    late: 0,
                    early: 0,
                  })
                }
              >
                {staff ? 'Yêu cầu bổ sung/khiếu nại' : 'Yêu cầu bổ sung'}
              </Button>
            </div>
          ))}
      {!rows.length ? (
        <Empty />
      ) : (
        <div className="table-wrap">
          <table className="responsive-table">
            <thead>
              <tr>
                <th>{ownOnly ? 'Ca làm' : 'Nhân viên'}</th>
                <th>Ngày</th>
                <th>Giờ vào</th>
                <th>Giờ ra</th>
                <th>Phút công</th>
                <th>Trạng thái</th>
                <th>Ghi chú tồn đọng</th>
                <th>Điều chỉnh</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 100).map((x) => {
                const minutes = x.outAt
                  ? Math.max(
                      0,
                      Math.floor((Date.parse(x.outAt) - Date.parse(x.inAt)) / 60000) - x.breakMinutes,
                    )
                  : 0
                const mismatch = Boolean(x.outAt && x.minutes !== minutes)
                const abnormal = attendanceNeedsReview(data, x)
                return (
                  <tr
                    key={x.id}
                    className={
                      staff && abnormal
                        ? mismatch
                          ? 'staff-attendance-issue severe'
                          : 'staff-attendance-issue'
                        : undefined
                    }
                  >
                    <td data-label={ownOnly ? 'Ca làm' : 'Nhân viên'}>
                      {ownOnly ? (
                        <strong>{data.shifts.find((s) => s.id === x.shiftId)?.name}</strong>
                      ) : (
                        <EmployeeLink data={data} id={x.employeeId} />
                      )}
                    </td>
                    <td data-label="Ngày" className="tabular">
                      {date(x.inAt)}
                    </td>
                    <td data-label="Giờ vào" className="tabular">
                      {time(x.inAt)}
                    </td>
                    <td data-label="Giờ ra" className="tabular">
                      {x.outAt ? time(x.outAt) : '—'}
                    </td>
                    <td data-label="Phút công" className="tabular">
                      {x.minutes}
                    </td>
                    <td data-label="Trạng thái">
                      <Badge status={mismatch ? 'OUT' : abnormal ? 'LOW' : 'ENOUGH'}>
                        {mismatch
                          ? 'Lệch công'
                          : x.late
                            ? `Muộn ${x.late} phút`
                            : x.early
                              ? `Về sớm ${x.early} phút`
                              : x.outAt
                                ? 'Đã kết thúc'
                                : abnormal
                                  ? 'Thiếu giờ ra'
                                  : 'Đang làm'}
                      </Badge>
                      {staff && mismatch && !!x.late && <Badge status="LOW">Muộn {x.late} phút</Badge>}
                      {staff && (mismatch || !!x.late) && !!x.early && (
                        <Badge status="LOW">Về sớm {x.early} phút</Badge>
                      )}
                    </td>
                    <td data-label="Ghi chú tồn đọng">{x.outstandingReason || '—'}</td>
                    <td className="table-actions-cell">
                      {can(data, 'attendance.approve') && x.outAt && (
                        <Button variant="secondary" size="sm" onClick={() => setApprovalEntry(x)}>
                          {x.approval ? 'Duyệt lại giờ' : 'Duyệt giờ tính lương'}
                        </Button>
                      )}
                      {(x.employeeId === data.me.id || data.me.role === 'OWNER') && (
                        <Button variant="secondary" size="sm" onClick={() => setEdit(x)}>
                          {data.me.role === 'OWNER'
                            ? 'Điều chỉnh giờ'
                            : staff
                              ? 'Yêu cầu bổ sung/khiếu nại'
                              : 'Yêu cầu'}
                        </Button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {approvalEntry && (
        <PayrollAttendanceApproval
          save={save}
          entry={approvalEntry}
          onClose={() => setApprovalEntry(undefined)}
        />
      )}
      {edit && (
        <AttendanceRequestForm data={data} save={save} entry={edit} onClose={() => setEdit(undefined)} />
      )}
    </Panel>
  )
}

function PayrollAttendanceApproval({
  save,
  entry,
  onClose,
}: Pick<PageProps, 'save'> & { entry: Tables['Attendance'][number]; onClose: () => void }) {
  const { busy, submit } = useForm(save, onClose)
  const [intervalCount, setIntervalCount] = useState(entry.minutes === 0 ? 0 : 1)
  return (
    <Dialog title="Duyệt giờ tính lương" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const v = values(event)
          const intervals = Array.from({ length: intervalCount }, (_, i) => ({
            start: new Date(`${v[`start${i}`]}+07:00`).toISOString(),
            end: new Date(`${v[`end${i}`]}+07:00`).toISOString(),
          }))
          submit(
            `attendance-approvals/${entry.id}`,
            { version: entry.version, minutes: entry.minutes, intervals },
            'PATCH',
          )
        }}
      >
        <p>
          Giờ công cần duyệt: {entry.minutes} phút. Nhập từng khoảng thực làm theo giờ Việt Nam, không bao gồm
          thời gian nghỉ. Nếu không có giờ công, duyệt 0 phút không cần khoảng giờ.
        </p>
        {Array.from({ length: intervalCount }, (_, i) => (
          <div className="form-grid" key={i}>
            <Field label={`Khoảng ${i + 1} từ`}>
              <input name={`start${i}`} type="datetime-local" step="0.001" required />
            </Field>
            <Field label="Đến">
              <input name={`end${i}`} type="datetime-local" step="0.001" required />
            </Field>
          </div>
        ))}
        <div className="actions">
          <Button
            type="button"
            variant="secondary"
            disabled={intervalCount >= 100}
            onClick={() => setIntervalCount((count) => count + 1)}
          >
            Thêm khoảng
          </Button>
          {intervalCount > 0 && (
            <Button type="button" variant="secondary" onClick={() => setIntervalCount((count) => count - 1)}>
              Bỏ khoảng cuối
            </Button>
          )}
        </div>
        <FormActions busy={busy} close={onClose} label="Duyệt giờ" />
      </form>
    </Dialog>
  )
}
function AttendanceRequestForm({
  data,
  save,
  entry,
  onClose,
}: Pick<PageProps, 'data' | 'save'> & {
  entry: Tables['Attendance'][number]
  onClose: () => void
}) {
  const staff = isStaff(data)
  const direct = data.me.role === 'OWNER' && !!entry.id
  const { busy, submit } = useForm(save, onClose)
  const local = (value: string) => new Date(Date.parse(value) + 7 * 3600000).toISOString().slice(0, 16)
  const RequestDialog = staff ? ComplaintSheet : Dialog
  return (
    <RequestDialog
      title={
        direct
          ? 'Điều chỉnh giờ công thực tế'
          : staff
            ? 'Gửi giải trình / Khiếu nại'
            : 'Yêu cầu điều chỉnh giờ công'
      }
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const v = values(e)
          submit(
            direct ? `attendance-events/${entry.id}` : 'attendance-requests',
            {
              ...(direct
                ? { version: entry.version }
                : { attendanceId: entry.id || undefined, shiftId: entry.shiftId }),
              inAt: new Date(`${v.inAt}+07:00`).toISOString(),
              outAt: new Date(`${v.outAt}+07:00`).toISOString(),
              breakMinutes: Number(v.breakMinutes),
              reason: v.reason,
            },
            direct ? 'PATCH' : undefined,
          )
        }}
      >
        <Field label="Giờ vào (giờ Việt Nam)">
          <input name="inAt" type="datetime-local" defaultValue={local(entry.inAt)} required />
        </Field>
        <Field label="Giờ ra (giờ Việt Nam)">
          <input
            name="outAt"
            type="datetime-local"
            defaultValue={entry.outAt ? local(entry.outAt) : ''}
            required
          />
        </Field>
        <Field label="Số phút nghỉ">
          <input
            name="breakMinutes"
            type="number"
            min={0}
            max={720}
            defaultValue={entry.breakMinutes}
            required
          />
        </Field>
        {staff ? (
          <ComplaintReason />
        ) : (
          <Field label="Lý do">
            <textarea name="reason" required maxLength={150} />
          </Field>
        )}
        <FormActions busy={busy} close={onClose} label={direct ? 'Lưu giờ công' : 'Gửi yêu cầu'} />
      </form>
    </RequestDialog>
  )
}

export function Requests({
  data,
  save,
  pendingOnly = false,
  reviewedOnly = false,
  reviewCards = false,
}: PageProps & { pendingOnly?: boolean; reviewedOnly?: boolean; reviewCards?: boolean }) {
  const swipe = useSwipeReview()
  const canApprove = can(data, 'attendance.approve')
  const list = data.requests
    .filter((r) => (reviewedOnly ? r.status !== 'PENDING' : !pendingOnly || r.status === 'PENDING'))
    .sort(
      (a, b) =>
        Number(b.status === 'PENDING') - Number(a.status === 'PENDING') ||
        b.createdAt.localeCompare(a.createdAt),
    )
  return (
    <Panel className={reviewCards ? 'admin-v5-review-panel' : undefined}>
      <SectionTitle
        title="Yêu cầu điều chỉnh"
        sub={
          reviewedOnly ? undefined : `${list.filter((r) => r.status === 'PENDING').length} yêu cầu đang chờ`
        }
      />
      {!list.length ? (
        <Empty />
      ) : (
        <div className="list">
          {list.map((r) => {
            const id = `request-${r.id}`
            const approve = () =>
              save(`attendance-requests/${r.id}`, { version: r.version, status: 'APPROVED' }, 'PATCH')
            return (
              <div
                key={r.id}
                className="list-row request-row admin-swipe-row admin-v5-review-row"
                {...swipe.bind(id, r.status === 'PENDING' && canApprove ? approve : undefined)}
              >
                <div className="admin-v5-review-content">
                  <div className="admin-v5-review-person">
                    {reviewCards && (
                      <span className="avatar" aria-hidden="true">
                        {initials(staffName(data, r.employeeId))}
                      </span>
                    )}
                    <div>
                      <EmployeeLink data={data} id={r.employeeId} />
                      {reviewCards && <small>Điều chỉnh giờ</small>}
                    </div>
                    {reviewCards && <Badge status={r.status} />}
                  </div>
                  <AttendanceDiff data={data} request={r} />
                  <small>
                    {date(r.inAt)} · {r.reason}
                    {r.reviewedBy ? ` · Người duyệt: ${staffName(data, r.reviewedBy)}` : ''}
                  </small>
                </div>
                {!reviewCards && <Badge status={r.status} />}
                {swipe.queue?.contains(id) ? (
                  <UndoReview id={id} label="Duyệt giờ công" />
                ) : (
                  r.status === 'PENDING' &&
                  canApprove && (
                    <div className="actions">
                      <Button
                        variant="secondary"
                        className="admin-v5-reject"
                        onClick={() =>
                          void save(
                            `attendance-requests/${r.id}`,
                            { status: 'REJECTED', version: r.version },
                            'PATCH',
                          )
                        }
                      >
                        {reviewCards && <X size={18} />}
                        Từ chối
                      </Button>
                      <Button
                        onClick={() =>
                          void save(
                            `attendance-requests/${r.id}`,
                            { status: 'APPROVED', version: r.version },
                            'PATCH',
                          )
                        }
                      >
                        {reviewCards && <Check size={18} />}
                        Phê duyệt
                      </Button>
                    </div>
                  )
                )}
              </div>
            )
          })}
        </div>
      )}
    </Panel>
  )
}
export function Payroll({ data, save, token, flash }: PageProps) {
  const staff = isStaff(data) || !can(data, 'payroll')
  const canEditPay = can(data, 'payroll.edit')
  const canConfirmPay = can(data, 'payroll.confirm')
  const privacyKey = `cung-tea-income-hidden:${data.me.id}`
  const [hidden, setHidden] = useState(() => staff && localStorage.getItem(privacyKey) === 'true')
  const payrollMoney = (value: number) => (hidden ? '•••••••• đ' : money(value))
  const [periodId, setPeriodId] = useState('')
  const id =
    data.periods.find((p) => p.id === periodId)?.id ??
    data.periods.find((p) => p.from <= data.today && data.today <= p.to)?.id ??
    data.periods[0]?.id ??
    ''
  const [detailEmployee, setDetailEmployee] = useState<string>()
  const [slipEmployee, setSlipEmployee] = useState<string>()
  const [templateOpen, setTemplateOpen] = useState(false)
  const [employeeFilter, setEmployeeFilter] = useState('ALL')
  const [modal, setModal] = useState<'period' | 'rate' | 'adjust' | 'confirm'>()
  const [detail, setDetail] = useState<Tables['PayrollDetails'][number]>()
  const close = () => {
    setModal(undefined)
    setDetail(undefined)
  }
  const { busy, submit } = useForm(save, close)
  const period = data.periods.find((p) => p.id === id),
    rows = data.payroll.filter(
      (x) =>
        x.periodId === id &&
        (!staff
          ? employeeFilter === 'ALL' ||
            (employeeFilter === 'MINE' ? x.employeeId === data.me.id : x.employeeId === employeeFilter)
          : x.employeeId === data.me.id),
    )
  const reviewDates = new Set(
    data.attendance
      .filter((entry) => attendanceNeedsReview(data, entry))
      .map((entry) => `${entry.employeeId}:${data.shifts.find((s) => s.id === entry.shiftId)?.date}`),
  )
  for (const request of data.requests) {
    if (request.status === 'PENDING' || request.status === 'APPROVED') {
      reviewDates.add(`${request.employeeId}:${data.shifts.find((s) => s.id === request.shiftId)?.date}`)
    }
  }
  const needsReview = (row: Tables['PayrollDetails'][number]) =>
    Boolean(row.adjustment || reviewDates.has(`${row.employeeId}:${row.date}`))
  const shiftById = new Map(data.shifts.map((shift) => [shift.id, shift]))
  const attendanceById = new Map(data.attendance.map((entry) => [entry.id, entry]))
  const employeeRows = new Map<string, Tables['PayrollDetails'][number][]>()
  for (const row of rows) {
    const employee = employeeRows.get(row.employeeId)
    if (employee) employee.push(row)
    else employeeRows.set(row.employeeId, [row])
  }
  const selectEmployee = (employeeId: string) =>
    staff
      ? employeeId === data.me.id
      : employeeFilter === 'ALL' || employeeId === (employeeFilter === 'MINE' ? data.me.id : employeeFilter)
  const roster = new Set([
    ...data.employees.filter((employee) => employee.active && selectEmployee(employee.id)).map((e) => e.id),
    ...employeeRows.keys(),
  ])
  const shiftDay = (entry: Tables['Attendance'][number]) =>
    shiftById.get(entry.shiftId)?.date ??
    new Date(Date.parse(entry.inAt) + 7 * 3600000).toISOString().slice(0, 10)
  const employeeDetails = detailEmployee ? (employeeRows.get(detailEmployee) ?? []) : []
  const detailedAttendanceIds = new Set(employeeDetails.map((entry) => entry.attendanceId))
  const detailShifts = [
    ...employeeDetails.map((row) => ({
      row,
      attendance: attendanceById.get(row.attendanceId),
      date: row.date,
      id: row.attendanceId,
    })),
    ...data.attendance
      .filter(
        (entry) =>
          period &&
          entry.employeeId === detailEmployee &&
          !detailedAttendanceIds.has(entry.id) &&
          shiftDay(entry) >= period.from &&
          shiftDay(entry) <= period.to,
      )
      .map((attendance) => ({ attendance, date: shiftDay(attendance), id: attendance.id, row: undefined })),
  ].sort(
    (a, b) =>
      a.date.localeCompare(b.date) || (a.attendance?.inAt ?? '').localeCompare(b.attendance?.inAt ?? ''),
  )

  const allMatched =
    rows.length > 0 &&
    can(data, 'attendance') &&
    !data.payroll.some((row) => row.periodId === id && needsReview(row))
  const totalMinutes = rows.reduce((sum, row) => sum + row.minutes, 0)
  const totalBase = rows.reduce((sum, row) => sum + row.basePay, 0)
  const totalAllowance = rows.reduce((sum, row) => sum + row.allowance, 0)
  const totalBonus = rows.reduce((sum, row) => sum + row.bonus, 0)
  const totalAdjustment = rows.reduce((sum, row) => sum + row.adjustment, 0)
  const totalIncome = rows.reduce((sum, row) => sum + row.total, 0)
  const effectiveRates = data.rates.filter((r) =>
    r.effectiveAt ? Date.parse(r.effectiveAt) <= Date.now() : r.effective <= data.today,
  )
  const myRate = [data.me.id, undefined]
    .map(
      (employeeId) =>
        effectiveRates
          .filter((r) => r.employeeId === employeeId)
          .sort((a, b) => (b.effectiveAt ?? b.effective).localeCompare(a.effectiveAt ?? a.effective))[0],
    )
    .find(Boolean)
  return (
    <Panel className={staff ? 'staff-payroll' : undefined}>
      <SectionTitle
        title={staff ? 'Thu nhập cá nhân' : 'Quản lý tiền lương'}
        sub="Đơn giá áp dụng theo ngày công."
        action={
          staff ? (
            <Button
              variant="secondary"
              className="staff-eye"
              aria-label={hidden ? 'Hiện thu nhập' : 'Ẩn thu nhập'}
              onClick={() => {
                localStorage.setItem(privacyKey, String(!hidden))
                setHidden(!hidden)
              }}
            >
              {hidden ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
            </Button>
          ) : (
            canEditPay && (
              <div className="actions">
                {can(data, 'settings') && (
                  <Button variant="secondary" onClick={() => setTemplateOpen(true)}>
                    Thiết lập mẫu phiếu lương
                  </Button>
                )}
                <Button variant="secondary" onClick={() => setModal('rate')}>
                  Đơn giá
                </Button>
                <Button onClick={() => setModal('period')}>
                  <Plus size={16} /> Tạo kỳ lương
                </Button>
              </div>
            )
          )
        }
      />
      <div className="toolbar">
        <Field label="Kỳ lương">
          <select value={id} onChange={(e) => setPeriodId(e.target.value)}>
            {data.periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        {!staff && (
          <Field label="Nhân viên">
            <select value={employeeFilter} onChange={(e) => setEmployeeFilter(e.target.value)}>
              <option value="ALL">Tất cả</option>
              <option value="MINE">Thu nhập của tôi</option>
              {data.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {period && (
          <Badge status={period.status}>{period.status === 'PENDING' ? 'Chờ xác nhận' : undefined}</Badge>
        )}
        {staff && period && (
          <Button variant="secondary" onClick={() => setSlipEmployee(data.me.id)}>
            Xuất PDF / PNG
          </Button>
        )}
        <Button
          variant="secondary"
          onClick={() =>
            void import('../lib/client')
              .then((x) =>
                x.download(period ? `payroll?from=${period.from}&to=${period.to}` : 'payroll', token),
              )
              .catch((e) => flash(e.message, true))
          }
        >
          Xuất Excel
        </Button>
      </div>
      {period && (
        <>
          {staff && (
            <div className="pay-summary staff-pay-summary">
              <div>
                <small>
                  {period.status === 'ESTIMATED' || period.status === 'PENDING'
                    ? 'Tổng thu nhập tạm tính'
                    : 'Tổng thu nhập'}
                </small>
                <strong>{payrollMoney(totalIncome)}</strong>
                <span>
                  {date(period.from)} – {date(period.to)}
                </span>
              </div>
            </div>
          )}
          <div className="income-grid">
            <div className="income-card">
              <small>Số ca đã làm</small>
              <strong>{rows.length} ca</strong>
            </div>
            <div className="income-card">
              <small>Tổng giờ công</small>
              <strong>{Math.round(totalMinutes / 6) / 10} giờ</strong>
            </div>
            {staff && (
              <div className="income-card">
                <small>Mức lương</small>
                <strong>{myRate ? payrollMoney(myRate.hourly) + (hidden ? '' : '/giờ') : '—'}</strong>
              </div>
            )}
            <div className="income-card">
              <small>Lương cơ bản</small>
              <strong>{payrollMoney(totalBase)}</strong>
            </div>
            <div className="income-card">
              <small>Phụ cấp</small>
              <strong>{payrollMoney(totalAllowance)}</strong>
            </div>
            <div className="income-card">
              <small>Thưởng chuyên cần</small>
              <strong>{payrollMoney(rows.reduce((sum, row) => sum + (row.attendanceBonus ?? 0), 0))}</strong>
            </div>
            <div className="income-card">
              <small>Thưởng hiệu suất</small>
              <strong>{payrollMoney(rows.reduce((sum, row) => sum + (row.performanceBonus ?? 0), 0))}</strong>
            </div>
            <div className="income-card">
              <small>Khấu trừ khác</small>
              <strong>{payrollMoney(rows.reduce((sum, row) => sum + (row.deduction ?? 0), 0))}</strong>
            </div>
            <div className="income-card">
              <small>Tạm ứng đã đối trừ</small>
              <strong>
                {payrollMoney(
                  (data.payrollTransactions ?? [])
                    .filter(
                      (tx) =>
                        tx.txType === 'ADVANCE' &&
                        tx.periodId === id &&
                        (staff
                          ? tx.employeeId === data.me.id
                          : employeeFilter === 'ALL' ||
                            (employeeFilter === 'MINE'
                              ? tx.employeeId === data.me.id
                              : tx.employeeId === employeeFilter)),
                    )
                    .reduce((sum, tx) => sum + (tx.deductedAmount ?? 0), 0),
                )}
              </strong>
            </div>
            <div className="income-card">
              <small>Thưởng khác & điều chỉnh</small>
              <strong>{payrollMoney(totalBonus + totalAdjustment)}</strong>
            </div>
          </div>
          {!staff && (
            <div className="pay-summary">
              <div>
                <small>Tổng thu nhập</small>
                <strong>{payrollMoney(totalIncome)}</strong>
                <span>
                  {date(period.from)} – {date(period.to)}
                </span>
              </div>
              {!staff && period.status === 'ESTIMATED' && (canEditPay || canConfirmPay) && (
                <Button
                  variant="secondary"
                  onClick={() =>
                    void save(
                      `payroll-periods/${period.id}`,
                      { version: period.version, status: 'PENDING' },
                      'PATCH',
                    )
                  }
                >
                  Chuyển chờ xác nhận
                </Button>
              )}
              {!staff && period.status !== 'PAID' && canConfirmPay && (
                <Button onClick={() => setModal('confirm')}>
                  {period.status === 'ESTIMATED' || period.status === 'PENDING'
                    ? allMatched
                      ? 'Xác nhận tất cả đã khớp'
                      : 'Xác nhận kỳ lương'
                    : 'Ghi nhận đã thanh toán'}
                </Button>
              )}
            </div>
          )}
        </>
      )}
      {!staff && period && (
        <section className="stack-sm" aria-labelledby="payroll-employees">
          <h3 id="payroll-employees">Lương theo nhân viên</h3>
          {roster.size === 0 ? (
            <Empty>Không có nhân viên trong bộ lọc này.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>Nhân viên</th>
                    <th>Số ca</th>
                    <th>Giờ công</th>
                    <th>Lương cơ bản</th>
                    <th>Thưởng chuyên cần</th>
                    <th>Thưởng hiệu suất</th>
                    <th>Phụ cấp</th>
                    <th>Khấu trừ khác</th>
                    <th>Thưởng khác & điều chỉnh</th>
                    <th>Tổng thu nhập</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {[...roster].map((employeeId) => {
                    const entries = employeeRows.get(employeeId) ?? []
                    const totals = entries.reduce(
                      (sum, row) => ({
                        minutes: sum.minutes + row.minutes,
                        base: sum.base + row.basePay,
                        extra: sum.extra + row.bonus + row.adjustment,
                        attendanceBonus: sum.attendanceBonus + (row.attendanceBonus ?? 0),
                        performanceBonus: sum.performanceBonus + (row.performanceBonus ?? 0),
                        allowance: sum.allowance + row.allowance,
                        deduction: sum.deduction + (row.deduction ?? 0),
                        income: sum.income + row.total,
                      }),
                      {
                        minutes: 0,
                        base: 0,
                        extra: 0,
                        attendanceBonus: 0,
                        performanceBonus: 0,
                        allowance: 0,
                        deduction: 0,
                        income: 0,
                      },
                    )
                    return (
                      <tr key={employeeId}>
                        <td data-label="Nhân viên">
                          <EmployeeLink data={data} id={employeeId} />
                        </td>
                        <td data-label="Số ca" className="tabular">
                          {entries.length}
                        </td>
                        <td data-label="Giờ công" className="tabular">
                          {Math.round(totals.minutes / 6) / 10} giờ
                        </td>
                        <td data-label="Lương cơ bản" className="tabular">
                          {money(totals.base)}
                        </td>
                        <td data-label="Thưởng chuyên cần" className="tabular">
                          {money(totals.attendanceBonus)}
                        </td>
                        <td data-label="Thưởng hiệu suất" className="tabular">
                          {money(totals.performanceBonus)}
                        </td>
                        <td data-label="Phụ cấp" className="tabular">
                          {money(totals.allowance)}
                        </td>
                        <td data-label="Khấu trừ khác" className="tabular">
                          {money(totals.deduction)}
                        </td>
                        <td data-label="Thưởng khác & điều chỉnh" className="tabular">
                          {money(totals.extra)}
                        </td>
                        <td data-label="Tổng thu nhập" className="tabular">
                          <strong>{money(totals.income)}</strong>
                        </td>
                        <td className="table-actions-cell">
                          <Button
                            size="sm"
                            variant="secondary"
                            aria-label={`Xem phiếu lương ${staffName(data, employeeId)}`}
                            onClick={() => setSlipEmployee(employeeId)}
                          >
                            Xem phiếu lương
                          </Button>
                          {canEditPay &&
                            entries.length > 0 &&
                            (period.status === 'ESTIMATED' || period.status === 'PENDING') && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setDetail(entries[0])
                                  setModal('adjust')
                                }}
                              >
                                Điều chỉnh khoản lương
                              </Button>
                            )}
                          <Button
                            size="sm"
                            variant="secondary"
                            aria-label={`Xem chi tiết ${staffName(data, employeeId)}`}
                            onClick={() => setDetailEmployee(employeeId)}
                          >
                            Xem chi tiết
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {staff &&
        (!rows.length ? (
          <Empty>Chưa có chi tiết ngày công trong kỳ.</Empty>
        ) : (
          <section className="staff-payroll-shifts">
            <h3>Chi tiết ca làm việc ({rows.length} ca)</h3>
            <div className="staff-payroll-shift-list">
              {[...rows]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((row) => (
                  <div className="staff-payroll-shift" key={row.id}>
                    <div>
                      <strong>{date(row.date)}</strong>
                      <small>
                        Ca làm ({row.minutes} phút / {Math.round(row.minutes / 6) / 10} giờ)
                      </small>
                    </div>
                    <strong>{payrollMoney(row.total)}</strong>
                  </div>
                ))}
            </div>
          </section>
        ))}
      {templateOpen && (
        <PayslipTemplateDialog data={data} save={save} onClose={() => setTemplateOpen(false)} />
      )}
      {slipEmployee && period && (
        <PayslipDialog
          data={data}
          token={token}
          employeeId={slipEmployee}
          periodId={period.id}
          onClose={() => setSlipEmployee(undefined)}
        />
      )}
      {detailEmployee && period && !modal && (
        <Dialog
          title={`Chi tiết ca làm · ${staffName(data, detailEmployee)}`}
          onClose={() => setDetailEmployee(undefined)}
        >
          <div className="stack-sm">
            <p className="muted">
              {date(period.from)} – {date(period.to)}
            </p>
            {detailShifts.length === 0 ? (
              <Empty>Chưa có ca làm trong kỳ này.</Empty>
            ) : (
              <ul className="stack-sm" aria-label="Danh sách ca làm">
                {detailShifts.map(({ row, attendance, date: day, id: attendanceId }) => {
                  const shift = attendance && shiftById.get(attendance.shiftId)
                  return (
                    <li className="v25-list-row stack-sm" key={attendanceId}>
                      <strong>
                        {date(day)}
                        {shift ? ` · ${shift.name}` : ''}
                      </strong>
                      <small>
                        {attendance
                          ? `${time(attendance.inAt)} – ${attendance.outAt ? time(attendance.outAt) : 'Chưa ra ca'} · `
                          : ''}
                        {row ? `${row.minutes} phút tính lương` : 'Chưa tính lương'}
                        {row && needsReview(row) ? ' · Cần rà soát' : ''}
                      </small>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </Dialog>
      )}
      {modal === 'confirm' && period && (
        <Dialog
          title={
            period.status === 'ESTIMATED' || period.status === 'PENDING'
              ? 'Xác nhận kỳ lương'
              : 'Ghi nhận thanh toán'
          }
          onClose={close}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (period.status === 'ESTIMATED' || period.status === 'PENDING') {
                submit(`payroll-confirm/${period.id}`, {}, 'POST')
              } else {
                submit(`payroll-periods/${period.id}`, { version: period.version, status: 'PAID' }, 'PATCH')
              }
            }}
          >
            <p>
              {period.status === 'ESTIMATED' || period.status === 'PENDING'
                ? 'Sau khi xác nhận, giờ công và chi tiết của kỳ này sẽ được khóa.'
                : 'Xác nhận rằng kỳ lương đã được chi trả.'}
            </p>
            <FormActions busy={busy} close={close} label="Xác nhận" />
          </form>
        </Dialog>
      )}
      {modal === 'period' && (
        <Dialog title="Tạo kỳ lương" onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const v = values(e)
              submit('payroll-periods', { name: v.name, from: v.from, to: v.to })
            }}
          >
            <Field label="Tên kỳ lương">
              <input name="name" required />
            </Field>
            <div className="form-grid">
              <Field label="Từ ngày">
                <input name="from" type="date" required />
              </Field>
              <Field label="Đến ngày">
                <input name="to" type="date" required />
              </Field>
            </div>
            <FormActions busy={busy} close={close} />
          </form>
        </Dialog>
      )}
      {modal === 'rate' && (
        <Dialog title="Thiết lập đơn giá giờ" onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const v = values(e)
              submit('salary-rates', {
                employeeId: v.employee || undefined,
                effective: v.effectiveAt.slice(0, 10),
                effectiveAt: new Date(`${v.effectiveAt}+07:00`).toISOString(),
                hourly: Number(v.hourly),
              })
            }}
          >
            <Field label="Nhân viên">
              <select name="employee">
                <option value="">Mặc định cho tất cả nhân viên</option>
                {data.employees.map((e) => (
                  <option value={e.id} key={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Thời điểm hiệu lực (giờ Việt Nam)">
              <input name="effectiveAt" type="datetime-local" defaultValue={`${data.today}T00:00`} required />
            </Field>
            <Field label="Đơn giá (VND/giờ)">
              <input name="hourly" type="number" min={0} required />
            </Field>
            <FormActions busy={busy} close={close} />
          </form>
        </Dialog>
      )}
      {modal === 'adjust' && detail && period && (
        <Dialog title={`Điều chỉnh khoản lương · ${staffName(data, detail.employeeId)}`} onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const v = values(e)
              submit(
                `payroll-periods/${period.id}`,
                {
                  version: period.version,
                  employeeId: detail.employeeId,
                  allowance: Number(v.allowance),
                  attendanceBonus: Number(v.attendanceBonus),
                  performanceBonus: Number(v.performanceBonus),
                  deduction: Number(v.deduction),
                },
                'PATCH',
              )
            }}
          >
            <Field label="Phụ cấp (VND)">
              <input
                type="number"
                min={0}
                name="allowance"
                defaultValue={(employeeRows.get(detail.employeeId) ?? []).reduce(
                  (sum, r) => sum + r.allowance,
                  0,
                )}
              />
            </Field>
            <Field label="Thưởng chuyên cần (VND)">
              <input
                type="number"
                min={0}
                name="attendanceBonus"
                defaultValue={(employeeRows.get(detail.employeeId) ?? []).reduce(
                  (sum, r) => sum + (r.attendanceBonus ?? 0),
                  0,
                )}
              />
            </Field>
            <Field label="Thưởng hiệu suất (VND)">
              <input
                type="number"
                min={0}
                name="performanceBonus"
                defaultValue={(employeeRows.get(detail.employeeId) ?? []).reduce(
                  (sum, r) => sum + (r.performanceBonus ?? 0),
                  0,
                )}
              />
            </Field>
            <Field label="Khấu trừ khác (VND)">
              <input
                type="number"
                min={0}
                name="deduction"
                defaultValue={(employeeRows.get(detail.employeeId) ?? []).reduce(
                  (sum, r) => sum + (r.deduction ?? 0),
                  0,
                )}
              />
            </Field>
            <FormActions busy={busy} close={close} />
          </form>
        </Dialog>
      )}
    </Panel>
  )
}
export function Today({ data, save, token, flash }: PageProps) {
  const staff = isStaff(data)
  const qc = useQueryClient()
  const assigned = data.shifts.filter(
    (s) =>
      s.mine === 'CONFIRMED' &&
      (s.date === data.today || data.attendance.some((a) => a.shiftId === s.id && !a.outAt)),
  )
  const todayShifts = assigned.filter((s) => s.date === data.today)
  const [choice, setChoice] = useState('')
  const shift =
    assigned.find((s) => s.id === choice) ??
    todayShifts.find((s) => s.startsAt <= data.now && s.endsAt >= data.now) ??
    todayShifts[0] ??
    assigned.find((s) => s.startsAt <= data.now && s.endsAt >= data.now) ??
    assigned[0]
  const event = data.attendance.find((a) => a.shiftId === shift?.id && a.employeeId === data.me.id)
  const [modal, setModal] = useState<'stock' | 'issue' | 'out' | 'photo' | 'request'>()
  const [issue, setIssue] = useState('')
  const [working, setWorking] = useState(false)
  const [attendanceError, setAttendanceError] = useState('')
  const [evidenceUrl, setEvidenceUrl] = useState('')
  const [photoBusy, setPhotoBusy] = useState(false)
  const [outReason, setOutReason] = useState('')
  const [todayTab, setTodayTab] = useState<'stock' | 'clean'>('stock')
  const [selectedTemplateId, setSelectedTemplateId] = useState('')
  const [currentTime, setCurrentTime] = useState(() => Date.parse(data.now))
  useEffect(() => {
    const serverTime = Date.parse(data.now)
    const started = Date.now()
    setCurrentTime(serverTime)
    const timer = window.setInterval(() => setCurrentTime(serverTime + Date.now() - started), 1000)
    return () => window.clearInterval(timer)
  }, [data.now])
  const [stockFilter, setStockFilter] = useState('Tất cả')
  const [stockSearch, setStockSearch] = useState('')
  const [openIngredient, setOpenIngredient] = useState<string>()
  const [customQuantity, setCustomQuantity] = useState('')
  const [sendingStock, setSendingStock] = useState(false)
  const [stockDraft, setStockDraft] = useState<
    Record<string, { quantity: number; good: boolean; note: string; checked: boolean }>
  >({})
  const [undo, setUndo] = useState<{
    id: string
    until: number
    previous: (typeof stockDraft)[string] | undefined
  }>()
  const close = () => {
    setModal(undefined)
    setEvidenceUrl('')
    setOutReason('')
  }
  const { busy, submit } = useForm(save, close)
  const record = async (action: 'in' | 'out', breakMinutes = 0, outstandingReason = '') => {
    if (!shift) return
    setWorking(true)
    setAttendanceError('')
    try {
      const me = await api<{ needsLocation: boolean }>('me', token)
      const location = me.needsLocation
        ? await new Promise<{ latitude: number; longitude: number; accuracy: number }>((resolve, reject) => {
            if (typeof window !== 'undefined' && !window.isSecureContext) {
              reject(new Error('Cần truy cập qua HTTPS để trình duyệt cho phép lấy vị trí GPS.'))
              return
            }
            if (!navigator.geolocation) {
              reject(new Error('Trình duyệt không hỗ trợ định vị.'))
              return
            }
            navigator.geolocation.getCurrentPosition(
              ({ coords }) =>
                resolve({
                  latitude: coords.latitude,
                  longitude: coords.longitude,
                  accuracy: coords.accuracy,
                }),
              (err) => {
                const msg =
                  err.code === 1
                    ? 'Bạn chưa cấp quyền vị trí để chấm công.'
                    : err.code === 2
                      ? 'Không thể xác định vị trí GPS hiện tại.'
                      : err.code === 3
                        ? 'Hết thời gian chờ lấy vị trí GPS. Hãy thử lại.'
                        : 'Không thể lấy vị trí hiện tại.'
                reject(new Error(msg))
              },
              { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
            )
          })
        : undefined
      const key = `${action}-${shift.id}-${Date.now()}`
      await api('attendance-events', token, {
        method: 'POST',
        body: {
          shiftId: shift.id,
          action,
          breakMinutes,
          outstandingReason,
          location,
        },
        key,
      })
      await qc.invalidateQueries({
        predicate: (q) => ['workspace', 'dashboard', 'report', 'devices'].includes(String(q.queryKey[0])),
      })
      flash('Đã lưu thay đổi.')
      close()
    } catch (e) {
      const message = (e as Error).message
      setAttendanceError(message)
      flash(message, true)
    } finally {
      setWorking(false)
    }
  }
  const checklist = shift
    ? data.items
        .filter(
          (x) =>
            x.active &&
            data.checklists.some((c) => c.id === x.checklistId && checklistApplies(c, shift, data.me.id)),
        )
        .sort((a, b) => (a.order ?? 99999) - (b.order ?? 99999))
    : []
  const done = checklist.filter((x) =>
    data.results.some((r) => r.shiftId === shift?.id && r.itemId === x.id && r.status === 'DONE'),
  ).length
  const unfinishedCount = checklist.filter((x) => {
    const r = data.results.find((res) => res.shiftId === shift?.id && res.itemId === x.id)
    return r?.status !== 'DONE' && r?.status !== 'REVIEW'
  }).length
  const isLastInShift = shift ? (data.shiftTeammatesWorking?.[shift.id] ?? 0) === 0 : false
  const stockTemplates = data.stockCountTemplates ?? []
  const selectedTemplate = stockTemplates.find((item) => item.id === selectedTemplateId)
  const showStockDetails = stockTemplates.length === 0 || Boolean(selectedTemplate)
  const templateLocked = Boolean(
    shift && selectedTemplate && currentTime < Date.parse(stockTemplateOpensAt(selectedTemplate, shift)),
  )
  const stockReport = data.reports.find(
    (r) => r.shiftId === shift?.id && r.employeeId === data.me.id && r.templateId === selectedTemplate?.id,
  )
  const missingTemplateItems = Boolean(
    selectedTemplate &&
      !stockReport?.assignedIngredientIds?.length &&
      selectedTemplate.ingredientIds.some(
        (id) => !data.ingredients.some((item) => item.id === id && item.active),
      ),
  )
  const submittedStock = stockReport ? data.stock.filter((x) => x.reportId === stockReport.id) : []
  const assignedIds = stockReport?.assignedIngredientIds
  const activeIngredients = data.ingredients
    .filter((x) =>
      assignedIds
        ? assignedIds.includes(x.id)
        : selectedTemplate
          ? x.active && selectedTemplate.ingredientIds.includes(x.id)
          : x.active && x.staffCountEnabled !== false,
    )
    .sort((a, b) =>
      assignedIds
        ? assignedIds.indexOf(a.id) - assignedIds.indexOf(b.id)
        : selectedTemplate
          ? selectedTemplate.ingredientIds.indexOf(a.id) - selectedTemplate.ingredientIds.indexOf(b.id)
          : (a.order ?? 99999) - (b.order ?? 99999),
    )
  const stock = Boolean(stockReport && stockReport.reportStatus !== 'DRAFT')
  const savedDraft = new Map(
    submittedStock
      .filter((line) => line.reconcileStatus !== 'RECOUNT_REQUIRED')
      .map((line) => [line.ingredientId, line]),
  )
  const getDraft = (id: string) => {
    const persisted = savedDraft.get(id)
    return (
      stockDraft[id] ??
      (persisted ? { ...persisted, checked: true } : { quantity: 0, good: true, note: '', checked: false })
    )
  }
  const stockTotal = activeIngredients.length
  const stockDone = stock ? stockTotal : activeIngredients.filter((x) => getDraft(x.id).checked).length
  const stockPercent = stockTotal ? Math.round((stockDone / stockTotal) * 100) : 0
  useEffect(() => {
    setChoice('')
    setStockFilter('Tất cả')
    setStockSearch('')
  }, [data.today])
  useEffect(() => {
    setStockDraft({})
    setOpenIngredient(undefined)
    setCustomQuantity('')
    setUndo(undefined)
  }, [shift?.id, selectedTemplate?.id])
  useEffect(() => {
    if (!undo) return
    const timeout = window.setTimeout(() => setUndo(undefined), Math.max(0, undo.until - Date.now()))
    return () => window.clearTimeout(timeout)
  }, [undo])
  const selectedIngredient = openIngredient ?? activeIngredients.find((x) => !getDraft(x.id).checked)?.id
  const selectQuantity = (id: string, quantity: number, quick = false) => {
    if (
      sendingStock ||
      stock ||
      templateLocked ||
      missingTemplateItems ||
      !Number.isFinite(quantity) ||
      quantity < 0
    )
      return
    setUndo(quick ? { id, previous: stockDraft[id], until: Date.now() + undoDuration } : undefined)
    const item = activeIngredients.find((entry) => entry.id === id)
    if (!item) return
    const next = {
      ...stockDraft,
      [id]: { ...getDraft(id), quantity: stockToBaseQty(quantity, item), checked: true },
    }
    setStockDraft(next)
    setOpenIngredient(
      activeIngredients.find((x) => x.id !== id && !next[x.id]?.checked && !getDraft(x.id).checked)?.id ?? '',
    )
    setCustomQuantity('')
  }
  const amounts = activeIngredients.map((x) => {
    const sent = stock ? submittedStock.find((item) => item.ingredientId === x.id) : undefined
    const d = getDraft(x.id)
    const quantity = sent?.quantity ?? d.quantity
    const checked = stock ? Boolean(sent) : d.checked
    return {
      ...x,
      quantity,
      checked,
      status: quantity === 0 ? 'OUT' : quantity < x.minimum ? 'LOW' : 'ENOUGH',
    }
  })
  const visibleAmounts = amounts.filter(
    (x) =>
      x.name.toLocaleLowerCase('vi').includes(stockSearch.trim().toLocaleLowerCase('vi')) &&
      (stockFilter === 'Tất cả' ||
        (stockFilter === 'Chưa kiểm' ? !x.checked : x.checked && x.status !== 'ENOUGH')),
  )
  const visibleIngredient =
    openIngredient === ''
      ? undefined
      : visibleAmounts.some((x) => x.id === selectedIngredient)
        ? selectedIngredient
        : visibleAmounts.find((x) => !x.checked)?.id
  const undoQuantity = () => {
    if (!undo || sendingStock || stock || undo.until <= Date.now()) return
    const { id, previous } = undo
    setStockDraft((current) => {
      const restored = { ...current }
      if (previous) restored[id] = previous
      else delete restored[id]
      return restored
    })
    setOpenIngredient(id)
    setCustomQuantity('')
    setUndo(undefined)
  }
  const outCount = amounts.filter((x) => x.checked && x.status === 'OUT').length
  const lowCount = amounts.filter((x) => x.checked && x.status === 'LOW').length
  const stockRemaining = stockTotal - stockDone
  const sendStock = async (draft = false) => {
    if (
      !shift ||
      stock ||
      templateLocked ||
      missingTemplateItems ||
      (!draft && stockRemaining > 0) ||
      !stockTotal ||
      sendingStock
    )
      return
    setSendingStock(true)
    try {
      const saved = await save('stock-reports', {
        shiftId: shift.id,
        ...(selectedTemplate ? { templateId: selectedTemplate.id } : {}),
        reportStatus: draft ? 'DRAFT' : 'SUBMITTED',
        items: activeIngredients
          .filter((item) => getDraft(item.id).checked)
          .map((item) => {
            const value = getDraft(item.id)
            return { ingredientId: item.id, quantity: value.quantity, good: value.good, note: value.note }
          }),
      })
      if (saved) {
        setUndo(undefined)
        setStockDraft({})
      }
    } finally {
      setSendingStock(false)
    }
  }
  const localInput = (v: string) => new Date(Date.parse(v) + 7 * 3600000).toISOString().slice(0, 16)
  return (
    <div className="today-mobile">
      {data.staffWasteEnabled &&
        data.ingredients.some(
          (item) => item.active && item.itemType === 'PREPARED_PRODUCT' && item.staffWasteAllowed,
        ) && (
          <a className="btn btn-secondary" href="#history/waste">
            Báo cáo hao hụt
          </a>
        )}
      {stockReport?.reportStatus === 'SUBMITTED' && <p role="status">Kiểm kê chờ chủ quán duyệt</p>}
      {submittedStock.some((line) => line.reconcileStatus === 'RECOUNT_REQUIRED') && (
        <p role="status">Chủ quán yêu cầu kiểm kê lại</p>
      )}
      <div className="staff-today-hero">
        <div className={`today-compact-shift ${event && !event.outAt ? 'is-working' : ''}`}>
          {shift ? (
            <>
              <div className="today-shift-line">
                {event && !event.outAt && staff ? (
                  <div className="staff-active-shift" title={shift.name}>
                    <i aria-hidden="true" />
                    <span>Vào {time(event.inAt)}</span>
                    <ShiftElapsed since={event.inAt} serverNow={data.now} />
                  </div>
                ) : (
                  <div>
                    <strong>
                      {event && !event.outAt ? `Đang trong ${shift.name.toLowerCase()}` : shift.name}
                    </strong>
                    <small>
                      {time(shift.startsAt)} – {time(shift.endsAt)}
                    </small>
                  </div>
                )}
                {(!event || event.outAt) && (
                  <span className="today-shift-status">
                    {event?.outAt ? 'Đã kết thúc' : 'Chưa chấm công'}
                  </span>
                )}
                {assigned.length > 1 && (
                  <select aria-label="Chọn ca" value={shift.id} onChange={(e) => setChoice(e.target.value)}>
                    {assigned.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.date === data.today ? x.name : `${x.name} (${shortDate(x.date)})`}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {!event && staff ? (
                <SwipeClockInButton key={shift.id} busy={working} onConfirm={() => void record('in')} />
              ) : (
                !event?.outAt && (
                  <Button
                    block={!event || !staff}
                    disabled={working}
                    onClick={() => {
                      if (event) {
                        setAttendanceError('')
                        setModal('out')
                      } else {
                        void record('in')
                      }
                    }}
                  >
                    {event ? (staff ? 'Tan ca' : 'Chấm công ra') : 'Chấm công vào'}
                  </Button>
                )
              )}
              {attendanceError && (
                <div className="recovery-box">
                  <p className="error-copy">{attendanceError}</p>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      if (event) {
                        setAttendanceError('')
                        setModal('out')
                      } else {
                        void record('in')
                      }
                    }}
                  >
                    Thử lại
                  </Button>
                  <Button variant="secondary" onClick={() => setModal('request')}>
                    Gửi yêu cầu điều chỉnh
                  </Button>
                </div>
              )}
            </>
          ) : (
            <Empty>Bạn chưa có ca làm hôm nay.</Empty>
          )}
        </div>
      </div>
      <div id="staff-stock-anchor" className="today-tabs" role="tablist" aria-label="Nội dung ca">
        <span
          className="today-tabs-thumb"
          data-active-index={todayTab === 'stock' ? 0 : 1}
          aria-hidden="true"
        />
        <button
          type="button"
          role="tab"
          aria-selected={todayTab === 'stock'}
          onClick={() => setTodayTab('stock')}
        >
          <Package size={15} aria-hidden="true" />
          <strong>Nguyên liệu</strong>
          <small>
            {stockDone}/{stockTotal}
          </small>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={todayTab === 'clean'}
          onClick={() => setTodayTab('clean')}
        >
          <Sparkles size={15} aria-hidden="true" />
          <strong>Vệ sinh</strong>
          <small>
            {done}/{checklist.length}
          </small>
        </button>
      </div>
      {todayTab === 'stock' ? (
        <>
          {shift && stockTemplates.length > 0 && (
            <div className="staff-stock-templates" aria-label="Mẫu kiểm kê">
              {stockTemplates.map((template) => {
                const expanded = selectedTemplate?.id === template.id
                const locked = currentTime < Date.parse(stockTemplateOpensAt(template, shift))
                const report = data.reports.find(
                  (item) =>
                    item.shiftId === shift.id &&
                    item.employeeId === data.me.id &&
                    item.templateId === template.id,
                )
                return (
                  <button
                    type="button"
                    key={template.id}
                    className="staff-stock-template"
                    aria-expanded={expanded}
                    onClick={() => {
                      if (
                        !stock &&
                        Object.keys(stockDraft).length &&
                        !window.confirm('Dữ liệu chưa lưu sẽ mất. Đổi mẫu kiểm kê?')
                      )
                        return
                      setSelectedTemplateId(expanded ? '' : template.id)
                      setStockDraft({})
                      setOpenIngredient(undefined)
                      setUndo(undefined)
                      setStockFilter('Tất cả')
                      setStockSearch('')
                    }}
                  >
                    <span>
                      <strong>{template.name}</strong>
                      <small>
                        {locked
                          ? `Mở lúc ${template.openTime}`
                          : `Từ ${template.openTime} · ${template.ingredientIds.length} nguyên liệu`}
                      </small>
                    </span>
                    <span className="staff-stock-template-status">
                      {report?.reportStatus === 'SUBMITTED'
                        ? 'Chờ duyệt'
                        : report?.reportStatus === 'RECONCILED'
                          ? 'Đã duyệt'
                          : report &&
                              data.stock.some(
                                (line) =>
                                  line.reportId === report.id && line.reconcileStatus === 'RECOUNT_REQUIRED',
                              )
                            ? 'Cần kiểm lại'
                            : report?.reportStatus === 'DRAFT'
                              ? 'Đã lưu nháp'
                              : locked
                                ? 'Chưa đến giờ'
                                : 'Kiểm kê'}
                      <ChevronDown size={18} aria-hidden="true" className={expanded ? 'is-open' : ''} />
                    </span>
                  </button>
                )
              })}
            </div>
          )}
          {showStockDetails && (
            <>
              {templateLocked && (
                <p role="status">
                  Mẫu {selectedTemplate?.name} mở lúc {selectedTemplate?.openTime}.
                </p>
              )}
              {missingTemplateItems && (
                <p role="status">
                  Mẫu có mặt hàng không còn hoạt động. Vui lòng liên hệ chủ quán cập nhật mẫu.
                </p>
              )}
              {shift && !templateLocked && !missingTemplateItems && (
                <div className="staff-stock-controls tab-motion">
                  <label className="staff-stock-search">
                    <Search size={18} aria-hidden="true" />
                    <input
                      type="search"
                      aria-label="Tìm nguyên liệu"
                      placeholder="Tìm nguyên liệu"
                      value={stockSearch}
                      onChange={(e) => {
                        setStockSearch(e.target.value)
                        setCustomQuantity('')
                      }}
                    />
                  </label>
                  <fieldset className="staff-pills" aria-label="Lọc nguyên liệu">
                    {['Tất cả', 'Chưa kiểm', 'Sắp hết'].map((filter) => (
                      <button
                        type="button"
                        key={filter}
                        aria-pressed={stockFilter === filter}
                        onClick={() => {
                          setStockFilter(filter)
                          setOpenIngredient(undefined)
                          setCustomQuantity('')
                        }}
                      >
                        {filter}
                      </button>
                    ))}
                  </fieldset>
                </div>
              )}
              {!templateLocked && !missingTemplateItems && (
                <div
                  className={`today-hint tab-motion ${outCount + lowCount ? 'warning' : stockDone === stockTotal && stockTotal ? 'success' : ''}`}
                >
                  {outCount + lowCount
                    ? `${outCount} mục hết, ${lowCount} mục thấp — sẽ báo quản lý khi gửi.`
                    : stockDone === stockTotal && stockTotal
                      ? 'Đã kiểm xong, không có mục thiếu.'
                      : 'Nhập số lượng thực tế cho từng mặt hàng, sau đó gửi báo cáo để quản lý duyệt.'}
                </div>
              )}
              {!shift ? (
                <Empty>Bạn chưa có ca làm hôm nay.</Empty>
              ) : templateLocked || missingTemplateItems ? null : (
                <div className="today-stock-list tab-motion">
                  {!visibleAmounts.length && <Empty>Không có nguyên liệu phù hợp</Empty>}
                  {visibleAmounts.map((x) => {
                    const expanded = !stock && visibleIngredient === x.id
                    return (
                      <div className="today-stock-item" key={x.id}>
                        <button
                          type="button"
                          className="today-stock-heading"
                          aria-expanded={!stock ? expanded : undefined}
                          disabled={stock || sendingStock}
                          onClick={() => {
                            if (!stock) {
                              setOpenIngredient(expanded ? '' : x.id)
                              setCustomQuantity('')
                            }
                          }}
                        >
                          <span>
                            <strong>{x.name}</strong>
                            {(!x.checked || expanded) && (
                              <small>
                                Tối thiểu {displayStockQty(x.minimum, x)} {stockUnit(x)}
                              </small>
                            )}
                          </span>
                          <span className="staff-stock-result">
                            {x.checked && (
                              <span>
                                {String(displayStockQty(x.quantity, x)).replace('.', ',')} {stockUnit(x)}
                              </span>
                            )}
                            <span
                              className={`today-stock-status ${x.checked ? x.status.toLowerCase() : 'unchecked'}`}
                            >
                              {!x.checked ? (
                                'Chưa kiểm'
                              ) : x.status === 'OUT' ? (
                                'Hết'
                              ) : x.status === 'LOW' ? (
                                'Sắp hết'
                              ) : (
                                <>
                                  <Check size={14} aria-hidden="true" /> Đã kiểm
                                </>
                              )}
                            </span>
                            {!stock && x.checked && <Pencil size={14} aria-hidden="true" />}
                          </span>
                        </button>
                        <div
                          className="staff-stock-collapse"
                          data-expanded={expanded}
                          inert={!expanded || sendingStock}
                        >
                          <div>
                            <div className="today-stock-editor">
                              <strong>Số lượng thực tế ({stockUnit(x)})</strong>
                              <div className="today-quick-grid">
                                {[0, 0.5, 1, 2, 3, 5].map((quantity) => (
                                  <button
                                    type="button"
                                    key={quantity}
                                    aria-label={`${x.name}: ${quantity} ${stockUnit(x)}`}
                                    onClick={() => selectQuantity(x.id, quantity, true)}
                                  >
                                    {String(quantity).replace('.', ',')}
                                  </button>
                                ))}
                              </div>
                              <form
                                className="today-custom-quantity"
                                onSubmit={(e) => {
                                  e.preventDefault()
                                  if (customQuantity !== '') selectQuantity(x.id, Number(customQuantity))
                                }}
                              >
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min="0"
                                  step="any"
                                  required
                                  placeholder="Số khác..."
                                  aria-label={`Số lượng ${x.name}`}
                                  value={expanded ? customQuantity : ''}
                                  onChange={(e) => setCustomQuantity(e.target.value)}
                                />
                                <span>{stockUnit(x)}</span>
                                {expanded && customQuantity !== '' && <Button type="submit">Lưu</Button>}
                              </form>
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <div className="today-clean-list tab-motion">
          {checklist.length && shift ? (
            checklist.map((task) => {
              const result = data.results.find((x) => x.shiftId === shift.id && x.itemId === task.id)
              const tpl = data.checklists.find((c) => c.id === task.checklistId)
              const completed = result?.status === 'DONE' || result?.status === 'REVIEW'
              return (
                <button
                  type="button"
                  key={task.id}
                  disabled={completed}
                  onClick={() => {
                    if (task.requiresPhoto ?? tpl?.requiresPhoto ?? false) {
                      setIssue(task.id)
                      setEvidenceUrl(result?.status === 'REWORK' ? '' : (result?.evidenceUrl ?? ''))
                      setModal('photo')
                    } else
                      void save('checklist-results', {
                        shiftId: shift.id,
                        itemId: task.id,
                        status: 'DONE',
                        note: result?.status === 'REWORK' ? '' : (result?.note ?? ''),
                      })
                  }}
                >
                  <span>
                    {task.name}
                    {tpl && isDailyChecklist(tpl) && (
                      <small className="daily-task-note">Việc riêng hôm nay</small>
                    )}
                    {task.instructions && <small>{task.instructions}</small>}
                    {result?.status === 'REWORK' && (
                      <small className="rework-note">
                        {result.note?.trim()
                          ? `Yêu cầu làm lại: ${result.note.trim()}`
                          : 'Quản lý yêu cầu làm lại'}
                      </small>
                    )}
                  </span>
                  <strong>
                    {completed ? (result?.status === 'REVIEW' ? 'Chờ duyệt' : '✓ Đã xong') : 'Hoàn thành'}
                  </strong>
                </button>
              )
            })
          ) : (
            <Empty>Chưa có việc vệ sinh nào cho ca này.</Empty>
          )}
        </div>
      )}
      {undo && !sendingStock && !stock && (
        <UndoToast
          key={undo.until}
          name={activeIngredients.find((item) => item.id === undo.id)?.name ?? ''}
          onUndo={undoQuantity}
        />
      )}
      {shift && showStockDetails && !templateLocked && !missingTemplateItems && (
        <div className="today-sticky-footer">
          <button
            type="button"
            className="staff-stock-progress"
            onClick={() => {
              setTodayTab('stock')
              setStockFilter('Chưa kiểm')
              setStockSearch('')
              setOpenIngredient(undefined)
              setCustomQuantity('')
              document.getElementById('staff-stock-anchor')?.scrollIntoView({ block: 'nearest' })
            }}
          >
            <strong>
              Đã kiểm {stockDone}/{stockTotal}
            </strong>
            <span> • Còn {stockRemaining} mục</span>
            <div className={`today-progress ${outCount + lowCount ? 'warning' : ''}`}>
              <i style={{ transform: `scaleX(${stockPercent / 100})` }} />
            </div>
          </button>
          <Button
            disabled={!shift || stock || stockRemaining > 0 || !stockTotal || sendingStock}
            onClick={() => void sendStock()}
          >
            {stock ? 'Đã gửi ✓' : sendingStock ? 'Đang gửi…' : 'Hoàn tất & gửi'}
          </Button>
          {!stock && stockDone > 0 && (
            <Button
              size="sm"
              variant="secondary"
              disabled={sendingStock}
              onClick={() => void sendStock(true)}
            >
              Lưu nháp
            </Button>
          )}
        </div>
      )}
      {modal === 'issue' && shift && (
        <Dialog title="Ghi chú công việc" onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const v = values(e)
              submit('checklist-results', {
                shiftId: shift.id,
                itemId: issue,
                status: v.status,
                note: v.note,
                evidenceUrl: evidenceUrl || undefined,
              })
            }}
          >
            <Field label="Trạng thái">
              <select name="status">
                <option value="ISSUE">Có vấn đề</option>
                <option value="DONE">Hoàn thành</option>
              </select>
            </Field>
            <Field label="Ghi chú">
              <textarea name="note" required maxLength={1000} />
            </Field>
            <Field label="Ảnh minh chứng (tùy chọn)">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (!f) return
                  setPhotoBusy(true)
                  void uploadImage(f, token, 'checklist')
                    .then((url) => setEvidenceUrl(url))
                    .catch((err) => flash((err as Error).message, true))
                    .finally(() => setPhotoBusy(false))
                }}
              />
            </Field>
            {evidenceUrl && (
              <img src={evidenceUrl} alt="Xem trước minh chứng" className="evidence-thumb" decoding="async" />
            )}
            <FormActions busy={busy || photoBusy} close={close} />
          </form>
        </Dialog>
      )}
      {modal === 'photo' && shift && (
        <Dialog title="Ảnh minh chứng công việc" onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!evidenceUrl) {
                flash('Vui lòng tải lên ảnh minh chứng.', true)
                return
              }
              const v = values(e)
              submit('checklist-results', {
                shiftId: shift.id,
                itemId: issue,
                status: 'DONE',
                note: String(v.note ?? ''),
                evidenceUrl,
              })
            }}
          >
            {(() => {
              const currentResult = data.results.find((x) => x.shiftId === shift.id && x.itemId === issue)
              return currentResult?.status === 'REWORK' && currentResult.note?.trim() ? (
                <p className="error-copy">Yêu cầu làm lại: {currentResult.note.trim()}</p>
              ) : null
            })()}
            <Field label="Chọn ảnh minh chứng">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                required={!evidenceUrl}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (!f) return
                  setPhotoBusy(true)
                  void uploadImage(f, token, 'checklist')
                    .then((url) => setEvidenceUrl(url))
                    .catch((err) => flash((err as Error).message, true))
                    .finally(() => setPhotoBusy(false))
                }}
              />
            </Field>
            {evidenceUrl && (
              <img src={evidenceUrl} alt="Xem trước minh chứng" className="evidence-thumb" decoding="async" />
            )}
            <Field label="Ghi chú (tùy chọn)">
              <input name="note" maxLength={1000} />
            </Field>
            <FormActions busy={busy || photoBusy} close={close} label="Hoàn thành" />
          </form>
        </Dialog>
      )}
      {modal === 'out' && (
        <Dialog title="Chấm công ra" onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void record('out', Number(values(e).minutes), outReason)
            }}
          >
            {attendanceError && (
              <p className="error-copy" role="alert">
                {attendanceError}
              </p>
            )}
            {unfinishedCount > 0 && isLastInShift && (
              <p className="error-copy">
                Bạn là nhân viên cuối ca và còn {unfinishedCount} công việc chưa hoàn thành. Vui lòng ghi lý
                do.
              </p>
            )}
            <Field label="Số phút nghỉ trong ca">
              <input type="number" name="minutes" defaultValue={0} min={0} max={720} required />
            </Field>
            {unfinishedCount > 0 && isLastInShift && (
              <div className="chip-row">
                {['Thiếu dụng cụ', 'Hết nguyên liệu', 'Quán đông khách cuối ca'].map((preset) => (
                  <Button key={preset} variant="secondary" onClick={() => setOutReason(preset)}>
                    {preset}
                  </Button>
                ))}
              </div>
            )}
            <Field label="Lý do nếu là người cuối ca và còn việc chưa hoàn thành">
              <textarea
                name="outstandingReason"
                value={outReason}
                onChange={(e) => setOutReason(e.target.value)}
                required={unfinishedCount > 0 && isLastInShift}
                maxLength={1000}
              />
            </Field>
            <FormActions busy={working} close={close} label="Xác nhận chấm công ra" />
          </form>
        </Dialog>
      )}
      {modal === 'request' && shift && (
        <Dialog title="Yêu cầu điều chỉnh giờ công" onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const v = values(e)
              submit('attendance-requests', {
                attendanceId: event?.id || undefined,
                shiftId: shift.id,
                inAt: new Date(`${v.inAt}+07:00`).toISOString(),
                outAt: new Date(`${v.outAt}+07:00`).toISOString(),
                breakMinutes: Number(v.breakMinutes),
                reason: v.reason,
              })
            }}
          >
            <Field label="Giờ vào (giờ Việt Nam)">
              <input
                name="inAt"
                type="datetime-local"
                defaultValue={localInput(event?.inAt ?? shift.startsAt)}
                required
              />
            </Field>
            <Field label="Giờ ra (giờ Việt Nam)">
              <input
                name="outAt"
                type="datetime-local"
                defaultValue={event?.outAt ? localInput(event.outAt) : ''}
                required
              />
            </Field>
            <Field label="Số phút nghỉ">
              <input
                name="breakMinutes"
                type="number"
                min={0}
                max={720}
                defaultValue={event?.breakMinutes ?? 0}
                required
              />
            </Field>
            <Field label="Lý do">
              <textarea name="reason" required maxLength={150} defaultValue={attendanceError} />
            </Field>
            <FormActions busy={busy} close={close} label="Gửi yêu cầu" />
          </form>
        </Dialog>
      )}
    </div>
  )
}
const historyFilters = ['Tất cả', 'Chấm công', 'Checklist', 'Nguyên liệu', 'Hao hụt', 'Lương'] as const
type HistoryFilter = (typeof historyFilters)[number]

export function History({ data, save, ...props }: PageProps) {
  const [filter, setFilter] = useState<HistoryFilter>('Tất cả')
  const [historyDay, setHistoryDay] = useState('')
  const [view, setView] = useState<'requests' | 'shifts' | 'stock'>()
  const [edit, setEdit] = useState<Tables['Attendance'][number]>()
  const shifts = new Map(data.shifts.map((shift) => [shift.id, shift]))
  const ownAttendance = data.attendance.filter((entry) => entry.employeeId === data.me.id)
  const requests = data.requests.filter((request) => request.employeeId === data.me.id)
  const missed = data.shifts
    .filter(
      (shift) =>
        shift.mine === 'CONFIRMED' &&
        shift.startsAt <= data.now &&
        !ownAttendance.some((entry) => entry.shiftId === shift.id),
    )
    .map((shift): Tables['Attendance'][number] => ({
      id: '',
      version: 1,
      createdAt: shift.startsAt,
      updatedAt: shift.startsAt,
      employeeId: data.me.id,
      shiftId: shift.id,
      inAt: shift.startsAt,
      outAt: shift.endsAt,
      breakMinutes: 0,
      minutes: 0,
      late: 0,
      early: 0,
    }))
  const localDay = (value: string) => new Date(Date.parse(value) + 7 * 3600000).toISOString().slice(0, 10)
  const shortDate = (value: string) => date(value, { day: '2-digit', month: '2-digit' }).replace('-', '/')
  const range = (start: string, end: string | null) => `${time(start)} – ${end ? time(end) : '—'}`
  const attendance = [...ownAttendance, ...missed].map((entry) => {
    const shift = shifts.get(entry.shiftId)
    const minutes = entry.outAt
      ? Math.max(
          0,
          Math.floor((Date.parse(entry.outAt) - Date.parse(entry.inAt)) / 60000) - entry.breakMinutes,
        )
      : 0
    const issue = !entry.id
      ? 'Chưa có chấm công'
      : entry.late
        ? `Muộn ${entry.late} phút`
        : entry.early
          ? `Về sớm ${entry.early} phút`
          : entry.outAt && entry.minutes !== minutes
            ? 'Lệch công'
            : ''
    const explained = requests.some(
      (request) =>
        request.status !== 'REJECTED' &&
        (entry.id ? request.attendanceId === entry.id : request.shiftId === entry.shiftId),
    )
    return {
      entry,
      shift,
      issue,
      explained,
      day: shift?.date ?? localDay(entry.inAt),
    }
  })
  const month = data.today.slice(0, 7)
  const monthRows = attendance.filter((row) => row.day.startsWith(month))
  const completed = monthRows.filter(({ entry }) => entry.id && entry.outAt)
  const onTime = completed.filter((row) => !row.issue).length
  const attention = monthRows.filter((row) => row.issue && !row.explained).length
  const timeline: {
    key: string
    day: string
    at: number
    type: HistoryFilter
    priority?: boolean
    content: ReactNode
  }[] = attendance.map(({ entry, shift, issue, explained, day }) => ({
    key: `attendance-${entry.id || entry.shiftId}`,
    day,
    at: Date.parse(entry.inAt),
    type: 'Chấm công',
    priority: Boolean(issue && !explained),
    content: (
      <article className="staff-history-card" data-alert={Boolean(issue && !explained)}>
        <div className="staff-history-row">
          <span className="staff-history-icon" data-warn={Boolean(issue)}>
            <Clock3 size={17} />
          </span>
          <div>
            <h2>
              {shift?.name ?? 'Ca làm'} · {shortDate(shift?.date ?? entry.inAt)}
            </h2>
            <p>
              {issue && shift
                ? `Lịch: ${range(shift.startsAt, shift.endsAt)}`
                : range(entry.inAt, entry.outAt)}
            </p>
          </div>
          <span className="staff-history-badge" data-alert={Boolean(issue && !explained)}>
            {explained ? 'Đã gửi giải trình' : issue || (entry.outAt ? 'Đúng giờ' : 'Đang làm')}
          </span>
        </div>
        {issue && entry.id && (
          <div className="staff-history-actual">
            <span>Thực tế chấm công:</span>
            <strong>{range(entry.inAt, entry.outAt)}</strong>
          </div>
        )}
        {entry.outstandingReason && <p className="muted">{entry.outstandingReason}</p>}
        {issue && !explained && (
          <button type="button" className="staff-history-explain" onClick={() => setEdit(entry)}>
            <MessageSquareWarning size={16} /> Gửi giải trình / Khiếu nại
          </button>
        )}
        {!issue && (
          <details className="staff-history-details">
            <summary>Chi tiết chấm công</summary>
            <p>
              {entry.minutes} phút công · {entry.breakMinutes} phút nghỉ
            </p>
            <Button variant="secondary" onClick={() => setEdit(entry)}>
              Yêu cầu điều chỉnh
            </Button>
          </details>
        )}
      </article>
    ),
  }))
  const checklistGroups = new Map<string, Workspace['results']>()
  for (const result of data.results) {
    if (result.employeeId !== data.me.id) continue
    const entries = checklistGroups.get(result.shiftId) ?? []
    entries.push(result)
    checklistGroups.set(result.shiftId, entries)
  }
  for (const [shiftId, results] of checklistGroups) {
    const shiftDate = shifts.get(shiftId)?.date ?? localDay(results[0].createdAt)
    timeline.push({
      key: `checklist-${shiftId}`,
      day: shiftDate,
      at: Math.max(...results.map((result) => Date.parse(result.createdAt))),
      type: 'Checklist',
      content: (
        <details className="staff-history-card">
          <summary className="staff-history-row">
            <span className="staff-history-icon">
              <Sparkles size={17} />
            </span>
            <div>
              <h2>Checklist vệ sinh · {shortDate(shiftDate)}</h2>
              <p>
                {results.filter((r) => r.status === 'DONE').length}/{results.length} hoàn thành
              </p>
            </div>
            <span className="staff-history-badge">
              {results.filter((r) => r.status === 'DONE').length}/{results.length} hoàn thành
            </span>
            <ChevronDown className="staff-history-chevron" size={16} />
          </summary>
          <ul className="staff-history-items">
            {results.map((r) => (
              <li key={r.id}>
                <span>
                  {data.items.find((item) => item.id === r.itemId)?.name ?? 'Công việc'}
                  {r.note && <small>{r.note}</small>}
                </span>
                <Badge status={r.status} />
              </li>
            ))}
          </ul>
        </details>
      ),
    })
  }
  for (const report of data.reports.filter((r) => r.employeeId === data.me.id)) {
    const stock = data.stock.filter((detail) => detail.reportId === report.id)
    const low = stock.filter((detail) => (detail.quantityStatus ?? detail.status) === 'LOW').length
    timeline.push({
      key: `stock-${report.id}`,
      day: report.date,
      at: Date.parse(report.createdAt),
      type: 'Nguyên liệu',
      content: (
        <details className="staff-history-card">
          <summary className="staff-history-row">
            <span className="staff-history-icon" data-warn={low > 0}>
              <Package size={17} />
            </span>
            <div>
              <h2>
                {report.templateName ?? 'Kiểm kê nguyên liệu'} · {shortDate(report.date)}
              </h2>
              <p>
                {report.reportStatus === 'SUBMITTED'
                  ? 'Chờ duyệt'
                  : report.reportStatus === 'RECONCILED'
                    ? 'Đã duyệt'
                    : stock.some((line) => line.reconcileStatus === 'RECOUNT_REQUIRED')
                      ? 'Cần kiểm lại'
                      : 'Bản nháp'}{' '}
                · {stock.length} đã kiểm{low > 0 ? ` · ${low} sắp hết` : ''}
              </p>
            </div>
            <span className="staff-history-badge">{stock.length} đã kiểm</span>
            <ChevronDown className="staff-history-chevron" size={16} />
          </summary>
          <ul className="staff-history-items">
            {stock.map((detail) => {
              const ingredient = data.ingredients.find((item) => item.id === detail.ingredientId)
              return (
                <li key={detail.id}>
                  <span>
                    {ingredient?.name ?? 'Nguyên liệu'}
                    {detail.note && <small>{detail.note}</small>}
                  </span>
                  <strong>
                    {detail.quantity} {ingredient?.unit}
                    {detail.confirmedQuantity != null && detail.confirmedQuantity !== detail.quantity && (
                      <small>
                        Quản lý xác nhận: {detail.confirmedQuantity} {ingredient?.unit}
                      </small>
                    )}
                  </strong>
                </li>
              )
            })}
          </ul>
        </details>
      ),
    })
  }

  for (const doc of data.inventoryDocuments ?? []) {
    if (doc.docType !== 'WASTE' || doc.actorId !== data.me.id) continue
    const line = doc.lines[0]
    const item = data.ingredients.find((entry) => entry.id === line?.itemId)
    timeline.push({
      key: doc.id,
      day: doc.docDate,
      at: Date.parse(doc.createdAt),
      type: 'Hao hụt',
      content: (
        <article className="staff-history-card v25-list-row">
          <h2>Hao hụt · {item?.name ?? 'Thành phẩm'}</h2>
          <p>
            {doc.docDate} · {String(line?.qty ?? '')} {item?.unit} ·{' '}
            {doc.status === 'PENDING_REVIEW'
              ? 'Chờ duyệt'
              : doc.status === 'CONFIRMED'
                ? 'Đã xác nhận'
                : 'Đã từ chối'}
          </p>
          <a href="#history/waste">Xem báo cáo hao hụt</a>
        </article>
      ),
    })
  }
  for (const transaction of data.payrollTransactions ?? []) {
    if (transaction.txType !== 'ADVANCE' || transaction.employeeId !== data.me.id) continue
    timeline.push({
      key: transaction.id,
      day: localDay(transaction.createdAt),
      at: Date.parse(transaction.createdAt),
      type: 'Lương',
      content: (
        <article className="staff-history-card v25-list-row">
          <h2>Đề nghị ứng lương</h2>
          <p>
            {localDay(transaction.createdAt)} · {money(transaction.requestedAmount ?? 0)}
          </p>
          <a href="#shifts/payroll">Xem trạng thái ứng lương</a>
        </article>
      ),
    })
  }
  const payPeriods = new Set(
    data.payroll.filter((detail) => detail.employeeId === data.me.id).map((detail) => detail.periodId),
  )
  for (const period of data.periods) {
    if (!payPeriods.has(period.id) || !['CONFIRMED', 'PAID'].includes(period.status)) continue
    timeline.push({
      key: period.id,
      day: period.to,
      at: Date.parse(period.confirmedAt ?? period.updatedAt),
      type: 'Lương',
      content: (
        <article className="staff-history-card v25-list-row">
          <h2>Phiếu lương · {period.name}</h2>
          <p>
            {period.from} → {period.to}
          </p>
          <a href="#shifts/payroll">Xem phiếu lương</a>
        </article>
      ),
    })
  }
  const visible = timeline
    .filter(
      (item) => (!historyDay || item.day === historyDay) && (filter === 'Tất cả' || item.type === filter),
    )
    .sort(
      (a, b) =>
        Number(Boolean(b.priority)) - Number(Boolean(a.priority)) ||
        b.day.localeCompare(a.day) ||
        b.at - a.at,
    )
    .slice(0, 100)

  return (
    <div className="stack staff-history">
      <div className="staff-history-title">
        <span>Lịch sử hoạt động · Cưng Tea</span>
        <h1>Lịch sử vận hành</h1>
      </div>
      <div className="staff-history-overview">
        <h2>
          <CalendarDays size={20} /> Tổng quan Tháng {Number(month.slice(5))}
        </h2>
        <dl className="staff-history-kpis">
          <div>
            <dt>Ca làm việc</dt>
            <dd>{monthRows.length} ca</dd>
          </div>
          <div>
            <dt>Đúng giờ</dt>
            <dd>{completed.length ? `${Math.round((onTime / completed.length) * 100)}%` : '—'}</dd>
          </div>
          <div data-alert={attention > 0}>
            <dt>Cần giải trình</dt>
            <dd>{attention}</dd>
          </div>
        </dl>
      </div>
      {view ? (
        <>
          <Button variant="secondary" className="staff-history-requests" onClick={() => setView(undefined)}>
            Quay lại lịch sử
          </Button>
          {view === 'requests' ? (
            <Requests data={data} save={save} {...props} />
          ) : view === 'stock' ? (
            <StockReports data={data} />
          ) : (
            <Panel>
              <SectionTitle title="Lịch sử ca làm" />
              <div className="list">
                {data.shifts
                  .filter((shift) => shift.mine && shift.date <= data.today)
                  .reverse()
                  .map((shift) => (
                    <div className="list-row" key={shift.id}>
                      <strong>{shift.name}</strong>
                      <span>
                        {date(shift.date)} · {range(shift.startsAt, shift.endsAt)}
                      </span>
                      <Badge status={shift.mine} />
                    </div>
                  ))}
              </div>
            </Panel>
          )}
        </>
      ) : (
        <>
          <Field label="Ngày hoạt động">
            <input type="date" value={historyDay} onChange={(event) => setHistoryDay(event.target.value)} />
          </Field>
          <fieldset className="staff-pills staff-history-filters no-scrollbar" aria-label="Lọc lịch sử">
            {historyFilters.map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {value === 'Tất cả' ? `Tất cả (${monthRows.length} ca)` : value}
              </button>
            ))}
          </fieldset>
          <div className="staff-history-feed">
            {visible.length ? (
              <>
                {visible.some((item) => item.day === data.today) && (
                  <h2 className="staff-history-heading">Hôm nay · {shortDate(data.today)}</h2>
                )}
                {visible
                  .filter((item) => item.day === data.today)
                  .map((item) => (
                    <div key={item.key}>{item.content}</div>
                  ))}
                {visible.some((item) => item.day !== data.today) && (
                  <h2 className="staff-history-heading">
                    <Clock3 size={18} /> Lịch sử trước đó
                  </h2>
                )}
                {visible
                  .filter((item) => item.day !== data.today)
                  .map((item) => (
                    <div key={item.key}>{item.content}</div>
                  ))}
              </>
            ) : (
              <Empty>Chưa có hoạt động.</Empty>
            )}
          </div>
          <div className="staff-history-links">
            <Button variant="ghost" onClick={() => setView('requests')}>
              Yêu cầu đã gửi
            </Button>
            <Button variant="ghost" onClick={() => setView('shifts')}>
              Lịch sử ca làm
            </Button>
            {filter === 'Nguyên liệu' && (
              <Button variant="ghost" onClick={() => setView('stock')}>
                Báo cáo nguyên liệu
              </Button>
            )}
          </div>
        </>
      )}

      {edit && (
        <AttendanceRequestForm data={data} save={save} entry={edit} onClose={() => setEdit(undefined)} />
      )}
    </div>
  )
}
export function StockReports({ data }: { data: Workspace }) {
  const [mode, setMode] = useState('Hôm nay')
  const [selected, setSelected] = useState('')
  const [filterDay, setFilterDay] = useState('')
  const [filterShift, setFilterShift] = useState('')
  const [filterGroup, setFilterGroup] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [showEnough, setShowEnough] = useState(false)
  const reports = data.reports
    .filter((r) =>
      mode === 'Hôm nay'
        ? r.date === data.today
        : (!filterDay || r.date === filterDay) && (!filterShift || r.shiftId === filterShift),
    )
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.updatedAt.localeCompare(a.updatedAt) ||
        b.createdAt.localeCompare(a.createdAt),
    )
  const report = reports.find((r) => r.id === selected) ?? reports[0]
  const details = data.stock.filter((x) => x.reportId === report?.id)
  const quantityStatus = (x: (typeof details)[number]) =>
    x.quantityStatus ?? (x.status === 'BAD' ? undefined : x.status)
  const filtered = details.filter(
    (x) =>
      (mode === 'Hôm nay' ||
        !filterGroup ||
        data.ingredients.find((i) => i.id === x.ingredientId)?.group === filterGroup) &&
      (!filterStatus || (filterStatus === 'BAD' ? !x.good : quantityStatus(x) === filterStatus)),
  )
  const ok = (x: (typeof details)[number]) => x.good && quantityStatus(x) === 'ENOUGH'
  const enough = filtered.filter(ok)
  const priority = (x: (typeof details)[number]) =>
    quantityStatus(x) === 'OUT' ? 0 : quantityStatus(x) === 'LOW' ? 1 : !x.good ? 2 : 3
  const sorted = [...filtered].sort((a, b) => priority(a) - priority(b))
  const visible = filterStatus || showEnough ? sorted : sorted.filter((x) => !ok(x))
  const bars = [
    { tone: 'enough', count: details.filter(ok).length },
    { tone: 'low', count: details.filter((x) => x.good && quantityStatus(x) === 'LOW').length },
    { tone: 'out', count: details.filter((x) => x.good && quantityStatus(x) === 'OUT').length },
    { tone: 'bad', count: details.filter((x) => !x.good).length },
  ]
  return (
    <Panel className="stock-report-panel">
      <SectionTitle
        title="Báo cáo nguyên liệu"
        sub={`${reports.length} báo cáo đã gửi`}
        action={
          reports.length > 0 && (
            <select
              aria-label="Chọn báo cáo"
              value={report?.id}
              onChange={(e) => {
                setSelected(e.target.value)
                setShowEnough(false)
              }}
            >
              {reports.map((r) => (
                <option key={r.id} value={r.id}>
                  {date(r.date)} ·{' '}
                  {isStockBatchShiftId(r.shiftId)
                    ? 'Nhập mẻ mới (Chủ quán)'
                    : (data.shifts.find((s) => s.id === r.shiftId)?.name ?? 'Ca làm')}
                  {r.templateName && ` · ${r.templateName}`}
                </option>
              ))}
            </select>
          )
        }
      />
      <div className="stock-report-mode">
        <Tabs
          tabs={['Hôm nay', 'Tùy chỉnh']}
          current={mode}
          onChange={(next) => {
            setMode(next)
            setSelected('')
            setFilterStatus('')
            setShowEnough(false)
          }}
        />
      </div>
      {mode === 'Tùy chỉnh' && (
        <div className="toolbar stock-report-filters">
          <Field label="Ngày">
            <input type="date" value={filterDay} onChange={(e) => setFilterDay(e.target.value)} />
          </Field>
          <Field label="Ca làm">
            <select value={filterShift} onChange={(e) => setFilterShift(e.target.value)}>
              <option value="">Tất cả</option>
              {data.shifts
                .filter((s) => data.reports.some((r) => r.shiftId === s.id))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {date(s.date)} · {s.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Nhóm">
            <select value={filterGroup} onChange={(e) => setFilterGroup(e.target.value)}>
              <option value="">Tất cả</option>
              {[...new Set(data.ingredients.map((x) => x.group))].map((group) => (
                <option key={group} value={group}>
                  {group}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tình trạng">
            <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
              <option value="">Tất cả</option>
              <option value="ENOUGH">Đủ</option>
              <option value="LOW">Sắp hết</option>
              <option value="OUT">Hết</option>
              <option value="BAD">Chất lượng có vấn đề</option>
            </select>
          </Field>
        </div>
      )}
      {report && (
        <div className="stock-report-summary">
          <p className="muted">
            {staffName(data, report.employeeId)} · {date(report.createdAt)} {time(report.createdAt)}
          </p>
          {bars.some((bar) => bar.count > 0) && (
            <div className="stock-bar" aria-hidden="true">
              {bars
                .filter((bar) => bar.count > 0)
                .map((bar) => (
                  <span className={`seg-${bar.tone}`} style={{ flex: bar.count }} key={bar.tone} />
                ))}
            </div>
          )}
          <div className="stock-summary-counts">
            {[
              {
                status: 'ENOUGH',
                label: 'Đủ',
                count: details.filter((x) => quantityStatus(x) === 'ENOUGH').length,
              },
              {
                status: 'LOW',
                label: 'Sắp hết',
                count: details.filter((x) => quantityStatus(x) === 'LOW').length,
              },
              {
                status: 'OUT',
                label: 'Hết',
                count: details.filter((x) => quantityStatus(x) === 'OUT').length,
              },
              { status: 'BAD', label: 'Chất lượng', count: details.filter((x) => !x.good).length },
            ].map(({ status, label, count }) => (
              <button
                type="button"
                key={status}
                aria-pressed={filterStatus === status}
                onClick={() => setFilterStatus(filterStatus === status ? '' : status)}
              >
                <strong>{count}</strong>
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {!report ? (
        <Empty>Chưa có báo cáo nguyên liệu.</Empty>
      ) : (
        <div className="table-wrap">
          {filtered.length === 0 && <Empty>Không có nguyên liệu phù hợp</Empty>}
          <table className="responsive-table stock-report-table">
            <thead>
              <tr>
                <th>Nguyên liệu</th>
                <th>Số lượng</th>
                <th>Tình trạng số lượng</th>
                <th>Chất lượng</th>
                <th>Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((x) => {
                const item = data.ingredients.find((i) => i.id === x.ingredientId)
                return (
                  <tr key={x.id}>
                    <td data-label="Nguyên liệu">
                      <strong>{item?.name}</strong>
                    </td>
                    <td data-label="Số lượng" className="tabular">
                      {x.quantity} {item?.unit}
                    </td>
                    <td data-label="Tình trạng">
                      {x.quantityStatus || x.status !== 'BAD' ? (
                        <Badge status={x.quantityStatus ?? x.status} />
                      ) : (
                        'Chưa lưu ngưỡng'
                      )}
                    </td>
                    <td data-label="Chất lượng">
                      <Badge status={x.good ? 'ENOUGH' : 'BAD'}>{x.good ? 'Đạt' : 'Có vấn đề'}</Badge>
                    </td>
                    <td data-label="Ghi chú">{x.note || '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!filterStatus && enough.length > 0 && (
            <Button
              variant="secondary"
              block
              aria-expanded={showEnough}
              onClick={() => setShowEnough(!showEnough)}
            >
              {showEnough ? 'Thu gọn' : 'Xem'} {enough.length} nguyên liệu đủ
            </Button>
          )}
        </div>
      )}
    </Panel>
  )
}
