import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  LogIn,
  LogOut,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
  Users,
} from 'lucide-react'
import {
  checklistDue,
  type ShiftView,
  type Tables,
  type Workspace,
} from '../../../../packages/contracts/src/index'
import { ProgressRing } from '../components/lucian'
import { Badge, Button, Dialog, Empty, Field, Panel, SectionTitle, Tabs, values } from '../components/ui'
import {
  addDays,
  api,
  can,
  date,
  initials,
  money,
  roleLabels,
  staffName,
  time,
  uploadImage,
} from '../lib/client'
export type Save = (path: string, body: unknown, method?: 'POST' | 'PATCH' | 'DELETE') => Promise<boolean>
export type PageProps = {
  data: Workspace
  save: Save
  token: string
  flash: (message: string, error?: boolean) => void
}
const isStaff = (data: Workspace) =>
  data.me.role === 'EMPLOYEE' ||
  (data.me.role !== 'OWNER' &&
    data.me.role !== 'MANAGER' &&
    !data.permissions.some((p) => !p.key.includes('.') && p.enabled))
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
  close,
  label = 'Lưu thay đổi',
}: {
  busy: boolean
  close: () => void
  label?: string
}) {
  return (
    <div className="form-actions">
      <Button type="button" variant="secondary" onClick={close}>
        Hủy
      </Button>
      <Button disabled={busy} type="submit">
        {busy ? 'Đang lưu…' : label}
      </Button>
    </div>
  )
}
export function Generate({ data, save, close }: { data: Workspace; save: Save; close: () => void }) {
  const { busy, submit } = useForm(save, close)
  return (
    <Dialog title="Tạo lịch làm việc" onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const v = values(e)
          submit('shifts/generate', { from: v.from, days: Number(v.days) })
        }}
      >
        <p className="muted">Tạo những ca còn thiếu dựa trên các mẫu ca đang hoạt động.</p>
        <Field label="Ngày bắt đầu">
          <input type="date" name="from" defaultValue={addDays(data.today, 1)} required />
        </Field>
        <Field label="Số ngày">
          <input type="number" name="days" min={1} max={14} defaultValue={7} required />
        </Field>
        <FormActions busy={busy} close={close} label="Tạo lịch" />
      </form>
    </Dialog>
  )
}
export function Employees({ data, save, token, flash }: PageProps) {
  const [search, setSearch] = useState('')
  const [employeeStatus, setEmployeeStatus] = useState('ALL')
  const [roleFilter, setRoleFilter] = useState('ALL')
  const [editing, setEditing] = useState<Tables['Employees'][number] | 'new'>()
  const [avatarUrl, setAvatarUrl] = useState('')
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [detail, setDetail] = useState<Tables['Employees'][number]>()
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
  const list = data.employees.filter(
    (x) =>
      `${x.code ?? ''} ${x.name} ${x.email} ${x.phone}`.toLowerCase().includes(search.trim().toLowerCase()) &&
      (employeeStatus === 'ALL' ||
        (x.employmentStatus ?? (x.active ? 'ACTIVE' : 'LOCKED')) === employeeStatus) &&
      (roleFilter === 'ALL' || x.role === roleFilter),
  )
  return (
    <Panel>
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
      <div className="toolbar">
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
            <option value="LOCKED">Tạm khóa</option>
            <option value="LEFT">Đã nghỉ</option>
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
                        {e.avatarUrl ? <img src={e.avatarUrl} alt="" /> : initials(e.name)}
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
                    <Badge status={e.active ? 'ENOUGH' : 'CANCELLED'}>
                      {e.active ? 'Đang hoạt động' : e.employmentStatus === 'LEFT' ? 'Đã nghỉ' : 'Tạm khóa'}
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
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openEdit(e)}
                        aria-label={`Sửa ${e.name}`}
                      >
                        <Pencil size={15} /> Sửa
                      </Button>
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
              submit(
                `employees${employee ? `/${employee.id}` : ''}`,
                {
                  name: v.name,
                  email: v.email,
                  phone: v.phone,
                  role: v.role,
                  active: v.employmentStatus === 'ACTIVE',
                  employmentStatus: v.employmentStatus,
                  startedOn: v.startedOn || undefined,
                  avatarUrl: avatarUrl || undefined,
                  notes: v.notes || undefined,
                  uid: v.uid || undefined,
                  version: employee?.version,
                },
                employee ? 'PATCH' : 'POST',
              )
            }}
          >
            <Field label="Họ và tên">
              <input name="name" required maxLength={150} defaultValue={employee?.name} />
            </Field>
            <Field label="Email">
              <input name="email" type="email" required defaultValue={employee?.email} />
            </Field>
            <Field label="Điện thoại">
              <input name="phone" type="tel" defaultValue={employee?.phone} />
            </Field>
            <Field label="Chức vụ">
              <select name="role" defaultValue={employee?.role ?? 'EMPLOYEE'}>
                {data.roles
                  .filter(
                    (role) =>
                      data.me.role === 'OWNER' ||
                      can(data, 'settings.roles') ||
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
            {data.mode === 'production' && (
              <Field label="UID Firebase">
                <input name="uid" defaultValue={employee?.uid} />
              </Field>
            )}
            <Field label="Ngày bắt đầu">
              <input name="startedOn" type="date" defaultValue={employee?.startedOn} />
            </Field>
            <Field label="Ảnh đại diện">
              <div className="actions">
                <input
                  name="avatarUrl"
                  type="url"
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="https://... hoặc tải ảnh"
                />
                <label className="btn btn-secondary">
                  {avatarBusy ? 'Đang tải…' : 'Tải ảnh'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (!f) return
                      setAvatarBusy(true)
                      void uploadImage(f, token)
                        .then((url) => setAvatarUrl(url))
                        .catch((err) => flash((err as Error).message, true))
                        .finally(() => setAvatarBusy(false))
                    }}
                  />
                </label>
              </div>
            </Field>
            <Field label="Ghi chú">
              <textarea name="notes" defaultValue={employee?.notes} maxLength={1000} />
            </Field>
            <Field label="Trạng thái">
              <select
                name="employmentStatus"
                disabled={!!employee && !canLock}
                defaultValue={
                  employee?.employmentStatus ?? (employee?.active === false ? 'LOCKED' : 'ACTIVE')
                }
              >
                <option value="ACTIVE">Đang hoạt động</option>
                <option value="LOCKED">Tạm khóa</option>
                <option value="LEFT">Đã nghỉ</option>
              </select>
            </Field>
            <FormActions busy={busy} close={close} />
          </form>
        </Dialog>
      )}
      {detail && (
        <Dialog
          title={`${detail.code ? `${detail.code} · ` : ''}${detail.name}`}
          onClose={() => setDetail(undefined)}
        >
          <dl className="definition">
            <dt>Email</dt>
            <dd>{detail.email}</dd>
            <dt>Chức vụ</dt>
            <dd>
              {data.roles.find((r) => r.code === detail.role)?.name ?? roleLabels[detail.role] ?? detail.role}
            </dd>
            <dt>Điện thoại</dt>
            <dd>{detail.phone || 'Chưa cập nhật'}</dd>
            <dt>Ngày bắt đầu</dt>
            <dd>{detail.startedOn ? date(detail.startedOn) : 'Chưa cập nhật'}</dd>
            <dt>Ghi chú</dt>
            <dd>{detail.notes || '—'}</dd>
          </dl>
          {canLock && detail.id !== data.me.id && (
            <div className="actions">
              <Button
                variant="secondary"
                onClick={() => void save('sessions/revoke', { employeeId: detail.id })}
              >
                Thu hồi phiên đăng nhập
              </Button>
            </div>
          )}
          <h3>Lịch làm cá nhân</h3>
          <div className="list">
            {data.registrations
              .filter((r) => r.employeeId === detail.id && r.status === 'CONFIRMED')
              .slice(-5)
              .reverse()
              .map((r) => {
                const shift = data.shifts.find((s) => s.id === r.shiftId)
                return (
                  <div className="list-row" key={r.id}>
                    <strong>{shift?.name ?? r.shiftId}</strong>
                    <span>
                      {shift ? `${date(shift.date)} · ${time(shift.startsAt)} – ${time(shift.endsAt)}` : ''}
                    </span>
                  </div>
                )
              })}
          </div>
          <h3>Lịch sử chấm công</h3>
          <div className="list">
            {data.attendance
              .filter((x) => x.employeeId === detail.id)
              .slice(-10)
              .reverse()
              .map((x) => (
                <div className="list-row" key={x.id}>
                  <strong>{date(x.inAt)}</strong>
                  <span>
                    {time(x.inAt)} – {x.outAt ? time(x.outAt) : 'Đang làm'}
                  </span>
                  <span>{x.minutes} phút</span>
                </div>
              ))}
          </div>
          <h3>Lịch sử công việc</h3>
          <div className="list">
            {data.results
              .filter((x) => x.employeeId === detail.id)
              .slice(-5)
              .reverse()
              .map((x) => (
                <div className="list-row" key={x.id}>
                  <strong>{data.items.find((i) => i.id === x.itemId)?.name ?? x.itemId}</strong>
                  <Badge status={x.status} />
                </div>
              ))}
          </div>
        </Dialog>
      )}
    </Panel>
  )
}
export function Shifts(props: PageProps & { initialTab?: string }) {
  const { data, save } = props
  const staff = isStaff(data)
  const [tab, setTab] = useState(props.initialTab ?? 'Lịch làm')
  const [selected, setSelected] = useState(data.today)
  const [selectedShifts, setSelectedShifts] = useState<string[]>([])
  const [range, setRange] = useState('week')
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
  const [assign, setAssign] = useState<ShiftView>()
  const localClock = (v: string) => new Date(Date.parse(v) + 7 * 3600000).toISOString().slice(11, 16)
  const openShiftModal = (target?: ShiftView) => {
    const tpl =
      (target ? data.templates.find((t) => t.id === target.templateId) : undefined) ??
      data.templates.find((t) => t.active) ??
      data.templates[0]
    setEditShift(target)
    setShiftForm({
      templateId: target?.templateId ?? tpl?.id ?? '',
      name: target?.name ?? tpl?.name ?? '',
      date: target?.date ?? selected,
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
    ? ['Lịch làm', 'Lịch của tôi', 'Thu nhập']
    : [
        'Lịch làm',
        'Ca của tôi',
        ...(can(data, 'shifts.edit') ? ['Mẫu ca'] : []),
        ...(can(data, 'shifts.assign') ? ['Yêu cầu hủy ca'] : []),
        'Chấm công',
        ...(can(data, 'attendance') ? ['Yêu cầu điều chỉnh'] : []),
        can(data, 'payroll') ? 'Tiền lương' : 'Thu nhập',
      ]
  const canEditShift = can(data, 'shifts.edit')
  const canAssignShift = can(data, 'shifts.assign')
  const last = addDays(selected, range === 'day' ? 0 : 6)
  const shifts = data.shifts.filter((s) => s.date >= selected && s.date <= last)
  const dates = [...new Set(shifts.map((s) => s.date))]
  return (
    <div className="stack">
      <Tabs tabs={options} current={tab} onChange={setTab} />
      {tab === 'Lịch làm' && (
        <Panel>
          <SectionTitle
            title="Lịch làm việc"
            sub={
              staff
                ? 'Đăng ký ca và theo dõi lịch cá nhân.'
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
          {selectedShifts.length > 0 && (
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
          {!dates.length && (
            <>
              <Empty>Chưa có ca trong khoảng thời gian này.</Empty>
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
                <section className={`shift-day-card ${day === data.today ? 'is-today' : ''}`} key={day}>
                  <div className="shift-day-head">
                    <div className="shift-day-title">
                      <h3>
                        <CalendarDays size={16} />{' '}
                        {date(day, { weekday: 'long', day: 'numeric', month: 'numeric' })}
                      </h3>
                      {day === data.today && <span className="day-today-pill">Hôm nay</span>}
                    </div>
                    <span className="shift-day-summary">
                      {dayShifts.length} ca · {dayRegistered}/{dayCapacity} suất
                    </span>
                  </div>
                  <div className="shift-grid">
                    {dayShifts.map((s) => (
                      <article key={s.id} className="shift-card">
                        <div className="shift-card-body">
                          <div className="shift-card-title">
                            <strong>{s.name}</strong>
                            <Badge
                              status={
                                s.mine && s.mine !== 'CANCELLED'
                                  ? s.mine
                                  : s.registered >= s.capacity
                                    ? 'LOW'
                                    : 'ENOUGH'
                              }
                            >
                              {s.mine && s.mine !== 'CANCELLED'
                                ? undefined
                                : s.registered >= s.capacity
                                  ? 'Đủ người'
                                  : `Còn ${s.capacity - s.registered} suất`}
                            </Badge>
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
                                width: `${Math.min(100, Math.round((s.registered / Math.max(1, s.capacity)) * 100))}%`,
                              }}
                            />
                          </div>
                          {!staff && s.team?.length ? <p className="team-list">{s.team.join(', ')}</p> : null}
                          {s.note && <p className="shift-note">{s.note}</p>}
                        </div>
                        <div className="shift-card-footer">
                          {s.allowedRoles?.length && !s.allowedRoles.includes(data.me.role) ? (
                            <Badge status="CANCELLED">Dành cho chức vụ khác</Badge>
                          ) : (
                            <>
                              {data.now >= s.opensAt &&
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
                              {((data.now >= s.opensAt && data.now < s.closesAt) ||
                                ((s.mine === 'CONFIRMED' || s.mine === 'WAITING') &&
                                  data.now < s.endsAt)) && (
                                <Button
                                  size="sm"
                                  disabled={s.mineCancelStatus === 'PENDING'}
                                  variant={
                                    s.mine === 'CONFIRMED' || s.mine === 'WAITING' ? 'secondary' : 'primary'
                                  }
                                  onClick={() =>
                                    void save('shift-registrations', {
                                      shiftId: s.id,
                                      cancel: s.mine === 'CONFIRMED' || s.mine === 'WAITING',
                                    })
                                  }
                                >
                                  {s.mineCancelStatus === 'PENDING'
                                    ? 'Chờ duyệt hủy ca'
                                    : s.mine === 'CONFIRMED' || s.mine === 'WAITING'
                                      ? 'Hủy đăng ký'
                                      : s.registered >= s.capacity
                                        ? 'Vào danh sách chờ'
                                        : 'Đăng ký ca'}
                                </Button>
                              )}
                            </>
                          )}
                          {!staff && (canAssignShift || canEditShift) && (
                            <div className="actions">
                              {canAssignShift && (
                                <Button variant="secondary" size="sm" onClick={() => setAssign(s)}>
                                  Đăng ký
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
        </Panel>
      )}
      {tab === 'Lịch của tôi' && (
        <Panel>
          <SectionTitle title="Lịch làm cá nhân" sub="Các ca bạn đã đăng ký hoặc đang chờ." />
          <div className="list">
            {data.shifts
              .filter((s) => s.mine === 'CONFIRMED' || s.mine === 'WAITING')
              .map((s) => (
                <div className="list-row" key={s.id}>
                  <div>
                    <strong>{s.name}</strong>
                    <small>
                      {date(s.date)} · {time(s.startsAt)} – {time(s.endsAt)}
                    </small>
                  </div>
                  <Badge status={s.mine} />
                </div>
              ))}
            {!data.shifts.some((s) => s.mine === 'CONFIRMED' || s.mine === 'WAITING') && (
              <Empty>Chưa có ca làm cá nhân.</Empty>
            )}
          </div>
        </Panel>
      )}
      {tab === 'Mẫu ca' && (
        <Panel>
          <SectionTitle
            title="Mẫu ca làm"
            action={
              <Button onClick={() => setModal('template')}>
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
                      {data.checklists.find((c) => c.templateId === t.id && c.active)?.name ??
                        'Chưa gắn checklist'}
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
        </Panel>
      )}
      {tab === 'Yêu cầu hủy ca' && (
        <Panel>
          <SectionTitle title="Yêu cầu hủy ca sát giờ" />
          {data.registrations.filter((r) => r.cancelStatus === 'PENDING').length === 0 && (
            <Empty>Không có yêu cầu chờ duyệt.</Empty>
          )}
          {data.registrations
            .filter((r) => r.cancelStatus === 'PENDING')
            .map((r) => {
              const shift = data.shifts.find((s) => s.id === r.shiftId)
              return (
                <div className="list-row" key={r.id}>
                  <div>
                    <strong>{data.employees.find((e) => e.id === r.employeeId)?.name ?? 'Nhân viên'}</strong>
                    <small>
                      {shift?.name} · {shift ? date(shift.date) : ''}
                    </small>
                  </div>
                  <div className="actions">
                    <Button
                      variant="secondary"
                      onClick={() =>
                        void save(
                          `shift-registrations/${r.id}`,
                          { version: r.version, status: 'REJECTED' },
                          'PATCH',
                        )
                      }
                    >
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
                      Duyệt hủy ca
                    </Button>
                  </div>
                </div>
              )
            })}
        </Panel>
      )}
      {tab === 'Ca của tôi' && <Today {...props} />}
      {tab === 'Chấm công' && <AttendanceList {...props} />}
      {tab === 'Yêu cầu điều chỉnh' && <Requests {...props} />}
      {(tab === 'Tiền lương' || tab === 'Thu nhập') && <Payroll {...props} />}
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
                <input name="start" type="time" defaultValue={editTemplate?.start ?? '08:00'} required />
              </Field>
              <Field label="Giờ kết thúc">
                <input name="end" type="time" defaultValue={editTemplate?.end ?? '12:00'} required />
              </Field>
            </div>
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
        <Dialog title={`Đăng ký · ${assign.name}`} onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const v = values(e)
              submit('shift-registrations', {
                shiftId: assign.id,
                employeeId: v.employee,
                cancel: v.action === 'cancel',
              })
            }}
          >
            <Field label="Nhân viên">
              <select name="employee" required>
                {data.employees
                  .filter((x) => x.active)
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Thao tác">
              <select name="action">
                <option value="add">Đăng ký</option>
                <option value="cancel">Hủy đăng ký</option>
              </select>
            </Field>
            <FormActions busy={busy} close={close} />
          </form>
        </Dialog>
      )}
    </div>
  )
}
export function AttendanceList({ data, save }: PageProps) {
  const [edit, setEdit] = useState<Tables['Attendance'][number]>()
  const close = () => setEdit(undefined)
  const { busy, submit } = useForm(save, close)
  const rows = [...data.attendance].sort((a, b) => b.inAt.localeCompare(a.inAt))
  const local = (v: string) => new Date(Date.parse(v) + 7 * 3600000).toISOString().slice(0, 16)
  return (
    <Panel>
      <SectionTitle title="Lịch sử chấm công" sub={`${rows.length} bản ghi`} />
      {data.shifts
        .filter(
          (shift) =>
            shift.mine === 'CONFIRMED' &&
            shift.startsAt <= data.now &&
            !rows.some((a) => a.shiftId === shift.id && a.employeeId === data.me.id),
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
      {!rows.length ? (
        <Empty />
      ) : (
        <div className="table-wrap">
          <table className="responsive-table">
            <thead>
              <tr>
                <th>{isStaff(data) ? 'Ca làm' : 'Nhân viên'}</th>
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
              {rows.slice(0, 100).map((x) => (
                <tr key={x.id}>
                  <td data-label={isStaff(data) ? 'Ca làm' : 'Nhân viên'}>
                    <strong>
                      {isStaff(data)
                        ? data.shifts.find((s) => s.id === x.shiftId)?.name
                        : staffName(data, x.employeeId)}
                    </strong>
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
                    <Badge status={x.late ? 'LOW' : 'ENOUGH'}>
                      {x.late
                        ? `Muộn ${x.late} phút`
                        : x.early
                          ? `Về sớm ${x.early} phút`
                          : x.outAt
                            ? 'Đã kết thúc'
                            : 'Đang làm'}
                    </Badge>
                  </td>
                  <td data-label="Ghi chú tồn đọng">{x.outstandingReason || '—'}</td>
                  <td className="table-actions-cell">
                    {x.employeeId === data.me.id && (
                      <Button variant="secondary" size="sm" onClick={() => setEdit(x)}>
                        Yêu cầu
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && (
        <Dialog title="Yêu cầu điều chỉnh giờ công" onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const v = values(e)
              submit('attendance-requests', {
                attendanceId: edit.id || undefined,
                shiftId: edit.shiftId,
                inAt: new Date(`${v.inAt}+07:00`).toISOString(),
                outAt: new Date(`${v.outAt}+07:00`).toISOString(),
                breakMinutes: Number(v.breakMinutes),
                reason: v.reason,
              })
            }}
          >
            <Field label="Giờ vào (giờ Việt Nam)">
              <input name="inAt" type="datetime-local" defaultValue={local(edit.inAt)} required />
            </Field>
            <Field label="Giờ ra (giờ Việt Nam)">
              <input
                name="outAt"
                type="datetime-local"
                defaultValue={local(
                  edit.outAt ?? data.shifts.find((s) => s.id === edit.shiftId)?.endsAt ?? edit.inAt,
                )}
                required
              />
            </Field>
            <Field label="Số phút nghỉ">
              <input
                name="breakMinutes"
                type="number"
                min={0}
                max={720}
                defaultValue={edit.breakMinutes}
                required
              />
            </Field>
            <Field label="Lý do">
              <textarea name="reason" required maxLength={150} />
            </Field>
            <FormActions busy={busy} close={close} label="Gửi yêu cầu" />
          </form>
        </Dialog>
      )}
    </Panel>
  )
}
export function Requests({ data, save }: PageProps) {
  const list = [...data.requests].sort(
    (a, b) =>
      Number(b.status === 'PENDING') - Number(a.status === 'PENDING') ||
      b.createdAt.localeCompare(a.createdAt),
  )
  return (
    <Panel>
      <SectionTitle
        title="Yêu cầu điều chỉnh"
        sub={`${list.filter((r) => r.status === 'PENDING').length} yêu cầu đang chờ`}
      />
      {!list.length ? (
        <Empty />
      ) : (
        <div className="list">
          {list.map((r) => (
            <div key={r.id} className="list-row request-row">
              <div>
                <strong>
                  {staffName(data, r.employeeId)} · {date(r.inAt)}
                </strong>
                <small>
                  {time(r.inAt)} – {time(r.outAt)} • {r.reason}
                  {r.reviewedBy ? ` • Người duyệt: ${staffName(data, r.reviewedBy)}` : ''}
                </small>
              </div>
              <Badge status={r.status} />
              {r.status === 'PENDING' && can(data, 'attendance.approve') && (
                <div className="actions">
                  <Button
                    variant="secondary"
                    onClick={() =>
                      void save(
                        `attendance-requests/${r.id}`,
                        { status: 'REJECTED', version: r.version },
                        'PATCH',
                      )
                    }
                  >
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
                    Phê duyệt
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Panel>
  )
}
export function Payroll({ data, save, token, flash }: PageProps) {
  const staff = isStaff(data) || !can(data, 'payroll')
  const canEditPay = can(data, 'payroll.edit')
  const canConfirmPay = can(data, 'payroll.confirm')
  const [id, setId] = useState(
    data.periods.find((p) => p.status === 'ESTIMATED')?.id ?? data.periods.at(-1)?.id ?? '',
  )
  const [modal, setModal] = useState<'period' | 'rate' | 'adjust' | 'confirm'>()
  const [detail, setDetail] = useState<Tables['PayrollDetails'][number]>()
  const close = () => {
    setModal(undefined)
    setDetail(undefined)
  }
  const { busy, submit } = useForm(save, close)
  const period = data.periods.find((p) => p.id === id),
    rows = data.payroll.filter((x) => x.periodId === id && (!staff || x.employeeId === data.me.id))
  const totalMinutes = rows.reduce((sum, row) => sum + row.minutes, 0)
  const totalBase = rows.reduce((sum, row) => sum + row.basePay, 0)
  const totalAllowance = rows.reduce((sum, row) => sum + row.allowance, 0)
  const totalBonus = rows.reduce((sum, row) => sum + row.bonus, 0)
  const totalAdjustment = rows.reduce((sum, row) => sum + row.adjustment, 0)
  const totalIncome = rows.reduce((sum, row) => sum + row.total, 0)
  const myRate = data.rates
    .filter((r) => r.employeeId === data.me.id && r.effective <= data.today)
    .sort((a, b) => b.effective.localeCompare(a.effective))[0]
  return (
    <Panel>
      <SectionTitle
        title={staff ? 'Thu nhập cá nhân' : 'Quản lý tiền lương'}
        sub="Đơn giá áp dụng theo ngày công."
        action={
          !staff &&
          canEditPay && (
            <div className="actions">
              <Button variant="secondary" onClick={() => setModal('rate')}>
                Đơn giá
              </Button>
              <Button onClick={() => setModal('period')}>
                <Plus size={16} /> Tạo kỳ lương
              </Button>
            </div>
          )
        }
      />
      <div className="toolbar">
        <Field label="Kỳ lương">
          <select value={id} onChange={(e) => setId(e.target.value)}>
            {data.periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        {period && (
          <Badge status={period.status}>{period.status === 'PENDING' ? 'Chờ xác nhận' : undefined}</Badge>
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
                <strong>{myRate ? `${money(myRate.hourly)}/giờ` : '—'}</strong>
              </div>
            )}
            <div className="income-card">
              <small>Lương cơ bản</small>
              <strong>{money(totalBase)}</strong>
            </div>
            <div className="income-card">
              <small>Phụ cấp</small>
              <strong>{money(totalAllowance)}</strong>
            </div>
            <div className="income-card">
              <small>Thưởng & điều chỉnh</small>
              <strong>{money(totalBonus + totalAdjustment)}</strong>
            </div>
          </div>
          <div className="pay-summary">
            <div>
              <small>Tổng thu nhập</small>
              <strong>{money(totalIncome)}</strong>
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
                  ? 'Xác nhận kỳ lương'
                  : 'Ghi nhận đã thanh toán'}
              </Button>
            )}
          </div>
        </>
      )}
      {!rows.length ? (
        <Empty>Chưa có chi tiết ngày công trong kỳ.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="responsive-table">
            <thead>
              <tr>
                <th>Ngày công</th>
                {!staff && <th>Nhân viên</th>}
                <th>Phút</th>
                <th>Đơn giá</th>
                <th>Lương cơ bản</th>
                <th>Phụ cấp/thưởng/điều chỉnh</th>
                <th>Tổng</th>
                {!staff && canEditPay && (period?.status === 'ESTIMATED' || period?.status === 'PENDING') && (
                  <th>Thao tác</th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td data-label="Ngày công" className="tabular">
                    {date(r.date)}
                  </td>
                  {!staff && <td data-label="Nhân viên">{staffName(data, r.employeeId)}</td>}
                  <td data-label="Phút" className="tabular">
                    {r.minutes}
                  </td>
                  <td data-label="Đơn giá" className="tabular">
                    {money(r.hourly)}
                  </td>
                  <td data-label="Lương cơ bản" className="tabular">
                    {money(r.basePay)}
                  </td>
                  <td data-label="Phụ cấp/thưởng/điều chỉnh" className="tabular">
                    {money(r.allowance + r.bonus + r.adjustment)}
                  </td>
                  <td data-label="Tổng" className="tabular">
                    <strong>{money(r.total)}</strong>
                  </td>
                  {!staff &&
                    canEditPay &&
                    (period?.status === 'ESTIMATED' || period?.status === 'PENDING') && (
                      <td className="table-actions-cell">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setDetail(r)
                            setModal('adjust')
                          }}
                        >
                          Điều chỉnh
                        </Button>
                      </td>
                    )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
              submit(
                `payroll-periods/${period.id}`,
                {
                  version: period.version,
                  status: period.status === 'ESTIMATED' || period.status === 'PENDING' ? 'CONFIRMED' : 'PAID',
                },
                'PATCH',
              )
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
              submit('salary-rates', { employeeId: v.employee, effective: v.date, hourly: Number(v.hourly) })
            }}
          >
            <Field label="Nhân viên">
              <select name="employee" required>
                {data.employees.map((e) => (
                  <option value={e.id} key={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Ngày hiệu lực">
              <input name="date" type="date" defaultValue={data.today} required />
            </Field>
            <Field label="Đơn giá (VND/giờ)">
              <input name="hourly" type="number" min={0} required />
            </Field>
            <FormActions busy={busy} close={close} />
          </form>
        </Dialog>
      )}
      {modal === 'adjust' && detail && period && (
        <Dialog title="Điều chỉnh thu nhập" onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const v = values(e)
              submit(
                `payroll-periods/${period.id}`,
                {
                  version: period.version,
                  attendanceId: detail.attendanceId,
                  allowance: Number(v.allowance),
                  bonus: Number(v.bonus),
                  adjustment: Number(v.adjustment),
                },
                'PATCH',
              )
            }}
          >
            <Field label="Phụ cấp (VND)">
              <input type="number" min={0} name="allowance" defaultValue={detail.allowance} />
            </Field>
            <Field label="Thưởng (VND)">
              <input type="number" min={0} name="bonus" defaultValue={detail.bonus} />
            </Field>
            <Field label="Điều chỉnh (VND)">
              <input type="number" name="adjustment" defaultValue={detail.adjustment} />
            </Field>
            <FormActions busy={busy} close={close} />
          </form>
        </Dialog>
      )}
    </Panel>
  )
}
export function Today({ data, save, token, flash }: PageProps) {
  const qc = useQueryClient()
  const assigned = data.shifts.filter(
    (s) =>
      s.mine === 'CONFIRMED' &&
      (s.date === data.today || data.attendance.some((a) => a.shiftId === s.id && !a.outAt)),
  )
  const [choice, setChoice] = useState('')
  const shift =
    assigned.find((s) => s.id === choice) ??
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
  const [stockOpen, setStockOpen] = useState(false)
  const [cleanOpen, setCleanOpen] = useState(true)
  const [stockGroup, setStockGroup] = useState('ALL')
  const [stockNoteId, setStockNoteId] = useState<string | null>(null)
  const [stockDraft, setStockDraft] = useState<
    Record<string, { quantity: number; good: boolean; note: string; checked: boolean }>
  >({})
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
              () => reject(new Error('Không thể lấy vị trí hiện tại.')),
              { enableHighAccuracy: true, timeout: 12000 },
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
            data.checklists.some(
              (c) => c.active && c.id === x.checklistId && c.templateId === shift.templateId,
            ),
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
  const activeIngredients = data.ingredients
    .filter((x) => x.active)
    .sort((a, b) => (a.order ?? 99999) - (b.order ?? 99999))
  const stockGroups = [...new Set(activeIngredients.map((x) => x.group))]
  const stockReport = data.reports.find((r) => r.shiftId === shift?.id)
  const stock = Boolean(stockReport)
  const submittedStock = stockReport ? data.stock.filter((x) => x.reportId === stockReport.id) : []
  const stockTotal = activeIngredients.length
  const stockDone = stock ? stockTotal : activeIngredients.filter((x) => stockDraft[x.id]?.checked).length
  const stockPercent = stockTotal ? Math.round((stockDone / stockTotal) * 100) : 0
  const cleanPercent = checklist.length ? Math.round((done / checklist.length) * 100) : 0
  const getDraft = (id: string) => stockDraft[id] ?? { quantity: 0, good: true, note: '', checked: false }
  const updateIngredient = (
    id: string,
    patch: Partial<{ quantity: number; good: boolean; note: string; checked: boolean }>,
  ) =>
    setStockDraft((prev) => {
      const cur = prev[id] ?? { quantity: 0, good: true, note: '', checked: false }
      return { ...prev, [id]: { ...cur, checked: patch.checked ?? true, ...patch } }
    })
  const localInput = (v: string) => new Date(Date.parse(v) + 7 * 3600000).toISOString().slice(0, 16)
  return (
    <div className="stack">
      <div className="today-banner">
        <div className="today-banner-meta">
          <CalendarDays size={16} strokeWidth={1.75} />
          <span>{date(data.today, { weekday: 'long', day: 'numeric', month: 'numeric' })}</span>
        </div>
        <strong>{data.settings?.name ?? 'Cưng Tea'}</strong>
      </div>
      <div className="overview-grid">
        <Panel className="today-shift-card">
          <SectionTitle
            title="Ca làm của tôi"
            action={
              assigned.length > 1 && (
                <select aria-label="Chọn ca" value={shift?.id} onChange={(e) => setChoice(e.target.value)}>
                  {assigned.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )
            }
          />
          {shift ? (
            <>
              <div className="pay-summary">
                <div>
                  <strong>{shift.name}</strong>
                  <span className="tabular">
                    {time(shift.startsAt)} – {time(shift.endsAt)}
                  </span>
                </div>
                <Badge status={event?.outAt ? 'DONE' : event ? 'ENOUGH' : 'LOW'}>
                  {event?.outAt ? 'Đã kết thúc' : event ? 'Đang làm' : 'Chưa vào ca'}
                </Badge>
              </div>
              <div className="today-shift-meta">
                {event && !event.outAt && <span className="live-dot" aria-hidden="true" />}
                <span>
                  {event
                    ? `Giờ vào ${time(event.inAt)}${event.outAt ? ` · Giờ ra ${time(event.outAt)} · ${event.minutes} phút công` : ` · Đã làm ${Math.max(0, Math.floor((Date.parse(data.now) - Date.parse(event.inAt)) / 60000))} phút`}`
                    : 'Chấm công khi bắt đầu làm việc.'}
                </span>
              </div>
              {!event?.outAt && (
                <Button
                  size="lg"
                  block
                  disabled={working}
                  onClick={() => (event ? setModal('out') : void record('in'))}
                >
                  {event ? <LogOut size={18} strokeWidth={1.75} /> : <LogIn size={18} strokeWidth={1.75} />}{' '}
                  {event ? 'Chấm công ra' : 'Chấm công vào'}
                </Button>
              )}
              {attendanceError && (
                <div className="recovery-box">
                  <p className="error-copy">{attendanceError}</p>
                  <div className="actions">
                    <Button
                      variant="secondary"
                      disabled={working}
                      onClick={() => (event ? setModal('out') : void record('in'))}
                    >
                      Thử lại
                    </Button>
                    <Button variant="secondary" onClick={() => setModal('request')}>
                      Gửi yêu cầu điều chỉnh
                    </Button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <Empty>Bạn chưa có ca làm hôm nay.</Empty>
          )}
        </Panel>
        <Panel className="checklist-panel">
          <button
            type="button"
            className="accordion-trigger"
            aria-expanded={stockOpen}
            onClick={() => setStockOpen((v) => !v)}
          >
            <div className="accordion-trigger-main">
              <div className="accordion-heading-row">
                <h2>Checklist nguyên liệu</h2>
                <ChevronDown size={18} className={`accordion-chevron ${stockOpen ? 'open' : ''}`} />
              </div>
              <p className="accordion-sub">
                {stock
                  ? 'Ca này đã gửi báo cáo nguyên liệu.'
                  : `Đã kiểm ${stockDone}/${stockTotal} nguyên liệu`}
              </p>
              <div className="fill-bar">
                <i style={{ width: `${stockPercent}%` }} />
              </div>
            </div>
            <ProgressRing done={stockDone} total={stockTotal} />
          </button>
          <div className={`accordion-body ${stockOpen ? 'open' : ''}`} aria-hidden={!stockOpen}>
            <div className="accordion-inner">
              {!shift ? (
                <Empty>Bạn chưa có ca làm hôm nay.</Empty>
              ) : stock ? (
                <div className="list">
                  {submittedStock.map((item) => {
                    const ing = data.ingredients.find((x) => x.id === item.ingredientId)
                    const qStatus = item.quantityStatus ?? item.status
                    return (
                      <div className="list-row" key={item.id}>
                        <div>
                          <div className="task-title-row">
                            <strong>{ing?.name ?? item.ingredientId}</strong>
                            <Badge status={qStatus} />
                            {!item.good && <Badge status="BAD" />}
                          </div>
                          <small className="tabular">
                            Số lượng: {item.quantity} {ing?.unit}
                            {item.note ? ` · ${item.note}` : ''}
                          </small>
                        </div>
                        <Badge status="DONE">Đã gửi</Badge>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <>
                  <div className="stock-filter-bar">
                    <div className="stock-group-chips">
                      <Button
                        size="sm"
                        variant={stockGroup === 'ALL' ? 'primary' : 'secondary'}
                        onClick={() => setStockGroup('ALL')}
                      >
                        Tất cả ({stockTotal})
                      </Button>
                      {stockGroups.map((g) => (
                        <Button
                          key={g}
                          size="sm"
                          variant={stockGroup === g ? 'primary' : 'secondary'}
                          onClick={() => setStockGroup(g)}
                        >
                          {g}
                        </Button>
                      ))}
                    </div>
                    {stockDone < stockTotal && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setStockDraft((prev) => {
                            const next = { ...prev }
                            for (const ing of activeIngredients) {
                              const cur = next[ing.id] ?? {
                                quantity: 0,
                                good: true,
                                note: '',
                                checked: false,
                              }
                              next[ing.id] = { ...cur, checked: true }
                            }
                            return next
                          })
                        }
                      >
                        <Check size={14} /> Đánh dấu tất cả đã kiểm
                      </Button>
                    )}
                  </div>
                  <div className="list">
                    {activeIngredients
                      .filter((x) => stockGroup === 'ALL' || x.group === stockGroup)
                      .map((x) => {
                        const draft = getDraft(x.id)
                        const liveStatus =
                          draft.quantity === 0 ? 'OUT' : draft.quantity <= x.minimum ? 'LOW' : 'ENOUGH'
                        const showNote = stockNoteId === x.id || Boolean(draft.note)
                        return (
                          <div className="list-row stock-check-row" key={x.id}>
                            <div className="task-title-row">
                              <strong>{x.name}</strong>
                              <small className="stock-unit">({x.unit})</small>
                              <Badge status={liveStatus} />
                              {!draft.good && <Badge status="BAD" />}
                              {draft.checked && <Badge status="DONE">Đã kiểm</Badge>}
                            </div>
                            <div className="stock-row-controls">
                              <div className="stepper stepper-sm">
                                <button
                                  type="button"
                                  className="stepper-btn"
                                  aria-label={`Giảm ${x.name}`}
                                  onClick={() =>
                                    updateIngredient(x.id, { quantity: Math.max(0, draft.quantity - 1) })
                                  }
                                >
                                  −
                                </button>
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  aria-label={`Số lượng ${x.name}`}
                                  value={draft.quantity}
                                  onChange={(e) =>
                                    updateIngredient(x.id, {
                                      quantity: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                />
                                <button
                                  type="button"
                                  className="stepper-btn"
                                  aria-label={`Tăng ${x.name}`}
                                  onClick={() => updateIngredient(x.id, { quantity: draft.quantity + 1 })}
                                >
                                  +
                                </button>
                              </div>
                              <Button
                                size="sm"
                                variant={draft.good ? 'secondary' : 'danger'}
                                onClick={() => updateIngredient(x.id, { good: !draft.good })}
                              >
                                {draft.good ? 'Đạt' : 'Không đạt'}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setStockNoteId((prev) => (prev === x.id ? null : x.id))}
                              >
                                <MessageSquare size={14} /> Ghi chú
                              </Button>
                              <Button
                                size="sm"
                                variant={draft.checked ? 'secondary' : 'primary'}
                                onClick={() => updateIngredient(x.id, { checked: !draft.checked })}
                              >
                                <Check size={14} /> {draft.checked ? 'Đã kiểm' : 'Xác nhận'}
                              </Button>
                            </div>
                            {showNote && (
                              <input
                                type="text"
                                className="stock-inline-note"
                                placeholder="Ghi chú nguyên liệu…"
                                value={draft.note}
                                maxLength={1000}
                                onChange={(e) => updateIngredient(x.id, { note: e.target.value })}
                              />
                            )}
                          </div>
                        )
                      })}
                  </div>
                </>
              )}
            </div>
          </div>
          {shift && !stock && (
            <div className="checklist-footer">
              <Button block onClick={() => setModal('stock')}>
                Gửi báo cáo nguyên liệu
              </Button>
            </div>
          )}
        </Panel>
        <Panel className="checklist-panel">
          <button
            type="button"
            className="accordion-trigger"
            aria-expanded={cleanOpen}
            onClick={() => setCleanOpen((v) => !v)}
          >
            <div className="accordion-trigger-main">
              <div className="accordion-heading-row">
                <h2>Checklist vệ sinh</h2>
                <ChevronDown size={18} className={`accordion-chevron ${cleanOpen ? 'open' : ''}`} />
              </div>
              <p className="accordion-sub">
                {done}/{checklist.length} công việc hoàn thành
              </p>
              <div className="fill-bar">
                <i style={{ width: `${cleanPercent}%` }} />
              </div>
            </div>
            <ProgressRing done={done} total={checklist.length} />
          </button>
          <div className={`accordion-body ${cleanOpen ? 'open' : ''}`} aria-hidden={!cleanOpen}>
            <div className="accordion-inner">
              {checklist.length && shift ? (
                <div className="list">
                  {checklist.map((task) => {
                    const result = data.results.find((x) => x.shiftId === shift.id && x.itemId === task.id)
                    const tpl = data.checklists.find((c) => c.id === task.checklistId)
                    const needsPhoto = task.requiresPhoto ?? tpl?.requiresPhoto ?? false
                    const isOverdue =
                      result?.status !== 'DONE' &&
                      !!task.dueTime &&
                      checklistDue(shift, task.dueTime) <= data.now
                    const isBacklog = !result && shift.endsAt <= data.now
                    return (
                      <div className="list-row" key={task.id}>
                        <div>
                          <div className="task-title-row">
                            <strong>{task.name}</strong>
                            {isBacklog && <Badge status="BACKLOG" />}
                            {!result && !isBacklog && isOverdue && <Badge status="OVERDUE" />}
                          </div>
                          {task.dueTime && (
                            <small>
                              Hạn {task.dueTime}
                              {isOverdue ? ' · Quá hạn' : ''}
                            </small>
                          )}
                          {result?.status === 'REWORK' && <small>Quản lý yêu cầu làm lại</small>}
                          {result && (
                            <small>
                              {staffName(data, result.employeeId)} · {time(result.updatedAt)}
                            </small>
                          )}
                          {result?.note && <small>{result.note}</small>}
                          {result?.evidenceUrl && (
                            <a href={result.evidenceUrl} target="_blank" rel="noreferrer">
                              <img src={result.evidenceUrl} alt="Minh chứng" className="evidence-thumb" />
                            </a>
                          )}
                        </div>
                        {result?.status === 'DONE' || result?.status === 'REVIEW' ? (
                          <Badge status={result.status} />
                        ) : (
                          <div className="actions">
                            <Button
                              variant="secondary"
                              onClick={() => {
                                setIssue(task.id)
                                setEvidenceUrl(result?.evidenceUrl ?? '')
                                setModal('issue')
                              }}
                            >
                              Ghi chú
                            </Button>
                            <Button
                              onClick={() => {
                                if (needsPhoto) {
                                  setIssue(task.id)
                                  setEvidenceUrl(result?.evidenceUrl ?? '')
                                  setModal('photo')
                                  return
                                }
                                void save('checklist-results', {
                                  shiftId: shift.id,
                                  itemId: task.id,
                                  status: 'DONE',
                                  note: result?.note ?? '',
                                })
                              }}
                            >
                              Hoàn thành
                            </Button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              ) : (
                <Empty>Chưa có công việc cho ca này.</Empty>
              )}
            </div>
          </div>
        </Panel>
        <Panel>
          <SectionTitle title="Thông báo mới" />
          {data.notifications
            .filter((n) => !n.read)
            .slice(0, 3)
            .map((n) => (
              <div className="list-row" key={n.id}>
                <div>
                  <strong>{n.title}</strong>
                  <small>{n.body}</small>
                </div>
              </div>
            ))}
          {!data.notifications.some((n) => !n.read) && <Empty />}
        </Panel>
      </div>
      {modal === 'stock' && shift && (
        <Dialog title="Xác nhận báo cáo nguyên liệu" onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              submit('stock-reports', {
                shiftId: shift.id,
                items: activeIngredients.map((x) => {
                  const d = getDraft(x.id)
                  return {
                    ingredientId: x.id,
                    quantity: d.quantity,
                    good: d.good,
                    note: d.note,
                  }
                }),
              })
            }}
          >
            {(() => {
              let enough = 0
              let low = 0
              let out = 0
              let bad = 0
              const flagged: Array<{
                id: string
                name: string
                unit: string
                quantity: number
                good: boolean
                status: string
              }> = []
              for (const x of activeIngredients) {
                const d = getDraft(x.id)
                const st = d.quantity === 0 ? 'OUT' : d.quantity <= x.minimum ? 'LOW' : 'ENOUGH'
                if (st === 'ENOUGH') enough += 1
                else if (st === 'LOW') low += 1
                else out += 1
                if (!d.good) bad += 1
                if (st !== 'ENOUGH' || !d.good) {
                  flagged.push({
                    id: x.id,
                    name: x.name,
                    unit: x.unit,
                    quantity: d.quantity,
                    good: d.good,
                    status: st,
                  })
                }
              }
              const unchecked = stockTotal - stockDone
              return (
                <>
                  {stockTotal > 0 && (
                    <div className="stock-bar" aria-hidden="true">
                      {enough > 0 && <span className="seg-enough" style={{ flex: enough }} />}
                      {low > 0 && <span className="seg-low" style={{ flex: low }} />}
                      {out > 0 && <span className="seg-out" style={{ flex: out }} />}
                      {bad > 0 && <span className="seg-bad" style={{ flex: bad }} />}
                    </div>
                  )}
                  <div className="stock-pills">
                    <Badge status="ENOUGH">Đủ: {enough}</Badge>
                    <Badge status="LOW">Sắp hết: {low}</Badge>
                    <Badge status="OUT">Hết: {out}</Badge>
                    <Badge status="BAD">Không đạt: {bad}</Badge>
                  </div>
                  {unchecked > 0 && (
                    <p className="muted">
                      Còn {unchecked} nguyên liệu chưa đánh dấu đã kiểm (sẽ gửi với số lượng hiện tại).
                    </p>
                  )}
                  {flagged.length > 0 && (
                    <div className="list">
                      {flagged.slice(0, 6).map((f) => (
                        <div className="list-row" key={f.id}>
                          <div>
                            <strong>{f.name}</strong>
                            <small className="tabular">
                              {f.quantity} {f.unit}
                            </small>
                          </div>
                          <div className="actions">
                            <Badge status={f.status} />
                            {!f.good && <Badge status="BAD" />}
                          </div>
                        </div>
                      ))}
                      {flagged.length > 6 && (
                        <small className="muted">Và {flagged.length - 6} nguyên liệu cảnh báo khác.</small>
                      )}
                    </div>
                  )}
                </>
              )
            })()}
            <FormActions busy={busy} close={close} label="Gửi báo cáo" />
          </form>
        </Dialog>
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
                  void uploadImage(f, token)
                    .then((url) => setEvidenceUrl(url))
                    .catch((err) => flash((err as Error).message, true))
                    .finally(() => setPhotoBusy(false))
                }}
              />
            </Field>
            {evidenceUrl && <img src={evidenceUrl} alt="Xem trước minh chứng" className="evidence-thumb" />}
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
            <Field label="Chọn ảnh minh chứng">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                required={!evidenceUrl}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (!f) return
                  setPhotoBusy(true)
                  void uploadImage(f, token)
                    .then((url) => setEvidenceUrl(url))
                    .catch((err) => flash((err as Error).message, true))
                    .finally(() => setPhotoBusy(false))
                }}
              />
            </Field>
            {evidenceUrl && <img src={evidenceUrl} alt="Xem trước minh chứng" className="evidence-thumb" />}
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
                defaultValue={localInput(event?.outAt ?? shift.endsAt)}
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
export function History(props: PageProps) {
  const { data } = props
  const [tab, setTab] = useState('Chấm công')
  let content: ReactNode
  if (tab === 'Chấm công') content = <AttendanceList {...props} />
  else if (tab === 'Yêu cầu') content = <Requests {...props} />
  else if (tab === 'Ca làm')
    content = (
      <Panel>
        <SectionTitle title="Lịch sử ca làm" />
        <div className="list">
          {data.shifts
            .filter((s) => s.mine && s.date <= data.today)
            .reverse()
            .map((s) => (
              <div className="list-row" key={s.id}>
                <strong>{s.name}</strong>
                <span>
                  {date(s.date)} · {time(s.startsAt)} – {time(s.endsAt)}
                </span>
                <Badge status={s.mine} />
              </div>
            ))}
        </div>
      </Panel>
    )
  else if (tab === 'Checklist')
    content = (
      <Panel>
        <SectionTitle title="Lịch sử checklist" />
        <div className="list">
          {[...data.results]
            .reverse()
            .slice(0, 60)
            .map((r) => (
              <div className="list-row" key={r.id}>
                <div>
                  <strong>{data.items.find((i) => i.id === r.itemId)?.name}</strong>
                  <small>
                    {date(r.createdAt)} {r.note}
                  </small>
                </div>
                <Badge status={r.status} />
              </div>
            ))}
        </div>
      </Panel>
    )
  else content = <StockReports data={data} />
  return (
    <div className="stack">
      <Tabs
        tabs={['Chấm công', 'Ca làm', 'Checklist', 'Nguyên liệu', 'Yêu cầu']}
        current={tab}
        onChange={setTab}
      />
      {content}
    </div>
  )
}
export function StockReports({ data }: { data: Workspace }) {
  const [selected, setSelected] = useState('')
  const [filterDay, setFilterDay] = useState('')
  const [filterShift, setFilterShift] = useState('')
  const [filterGroup, setFilterGroup] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const reports = data.reports
    .filter((r) => (!filterDay || r.date === filterDay) && (!filterShift || r.shiftId === filterShift))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
  const report = reports.find((r) => r.id === selected) ?? reports[0]
  const details = data.stock.filter((x) => x.reportId === report?.id)
  const quantityStatus = (x: (typeof details)[number]) =>
    x.quantityStatus ?? (x.status === 'BAD' ? undefined : x.status)
  const filtered = details.filter(
    (x) =>
      (!filterGroup || data.ingredients.find((i) => i.id === x.ingredientId)?.group === filterGroup) &&
      (!filterStatus || (filterStatus === 'BAD' ? !x.good : quantityStatus(x) === filterStatus)),
  )
  return (
    <Panel>
      <SectionTitle
        title="Báo cáo nguyên liệu"
        sub={`${reports.length} báo cáo đã gửi`}
        action={
          reports.length > 0 && (
            <select
              aria-label="Chọn báo cáo"
              value={report?.id}
              onChange={(e) => setSelected(e.target.value)}
            >
              {reports.map((r) => (
                <option key={r.id} value={r.id}>
                  {date(r.date)} · {data.shifts.find((s) => s.id === r.shiftId)?.name ?? 'Ca làm'}
                </option>
              ))}
            </select>
          )
        }
      />
      <div className="toolbar">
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
      {report && (
        <p className="muted">
          Người báo cáo: {data.employees.find((e) => e.id === report.employeeId)?.name ?? 'Nhân viên'} ·{' '}
          {date(report.createdAt)} {time(report.createdAt)} · Đủ:{' '}
          {details.filter((x) => quantityStatus(x) === 'ENOUGH').length} · Sắp hết:{' '}
          {details.filter((x) => quantityStatus(x) === 'LOW').length} · Hết:{' '}
          {details.filter((x) => quantityStatus(x) === 'OUT').length} · Chất lượng có vấn đề:{' '}
          {details.filter((x) => !x.good).length}
        </p>
      )}
      {!report ? (
        <Empty>Chưa có báo cáo nguyên liệu.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="responsive-table">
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
              {filtered.map((x) => {
                const item = data.ingredients.find((i) => i.id === x.ingredientId)
                return (
                  <tr key={x.id}>
                    <td data-label="Nguyên liệu">
                      <strong>{item?.name}</strong>
                    </td>
                    <td data-label="Số lượng" className="tabular">
                      {x.quantity} {item?.unit}
                    </td>
                    <td data-label="Tình trạng số lượng">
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
        </div>
      )}
    </Panel>
  )
}
