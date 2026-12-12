import { useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import type { ShiftView, Tables, Workspace } from '../../../../packages/contracts/src/index'
import { Badge, Dialog, Empty } from '../components/ui'
import { addDays, can, date, initials, roleLabels, staffName, time } from '../lib/client'

export function attendanceNeedsReview(data: Workspace, row: Tables['Attendance'][number]) {
  const shift = data.shifts.find((s) => s.id === row.shiftId)
  return Boolean(
    row.late ||
      row.early ||
      (!row.outAt && shift && shift.endsAt <= data.now) ||
      (row.outAt &&
        row.minutes !==
          Math.max(0, Math.floor((Date.parse(row.outAt) - Date.parse(row.inAt)) / 60000) - row.breakMinutes)),
  )
}

export function compactAmount(value: number) {
  return (
    new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(
      value >= 1000000 ? value / 1000000 : value >= 1000 ? value / 1000 : value,
    ) + (value >= 1000000 ? 'tr' : value >= 1000 ? 'k' : 'đ')
  )
}

export function EmployeeLink({
  data,
  id,
  avatar = false,
}: {
  data: Workspace
  id: string
  avatar?: boolean
}) {
  const [open, setOpen] = useState(false)
  const person = can(data, 'employees') ? data.employees.find((e) => e.id === id) : undefined
  const name = staffName(data, id)
  const face = person?.avatarUrl ? <img src={person.avatarUrl} alt="" decoding="async" /> : initials(name)
  if (!person)
    return avatar ? (
      <span className="avatar" title={name}>
        {face}
      </span>
    ) : (
      <strong>{name}</strong>
    )
  return (
    <>
      <button
        type="button"
        className={avatar ? 'avatar' : 'admin-person-link'}
        aria-label={name}
        onClick={() => setOpen(true)}
      >
        {avatar ? face : name}
      </button>
      {open && <EmployeeDetail data={data} detail={person} close={() => setOpen(false)} />}
    </>
  )
}

export function EmployeeDetail({
  data,
  detail,
  close,
  children,
}: {
  data: Workspace
  detail: Tables['Employees'][number]
  close: () => void
  children?: ReactNode
}) {
  const working = data.attendance.some((entry) => entry.employeeId === detail.id && !entry.outAt)
  return (
    <Dialog title="Chi tiết nhân viên" onClose={close}>
      <div className="profile-head">
        <span className="avatar">
          {detail.avatarUrl ? <img src={detail.avatarUrl} alt="" decoding="async" /> : initials(detail.name)}
        </span>
        <div>
          <strong>{detail.name}</strong>
          <small>
            {detail.code ? `${detail.code} · ` : ''}
            {data.roles.find((r) => r.code === detail.role)?.name ?? roleLabels[detail.role] ?? detail.role}
          </small>
        </div>
        <Badge status={detail.active ? 'ENOUGH' : 'CANCELLED'}>
          {detail.active
            ? working
              ? 'Đang trong ca'
              : 'Đang hoạt động'
            : detail.employmentStatus === 'PENDING'
              ? 'Chờ duyệt'
              : detail.employmentStatus === 'LEFT'
                ? 'Đã nghỉ'
                : 'Tạm khóa'}
        </Badge>
      </div>
      <dl className="definition">
        <dt>Email</dt>
        <dd>{detail.email}</dd>
        <dt>Điện thoại</dt>
        <dd>{detail.phone || 'Chưa cập nhật'}</dd>
        <dt>Ngày bắt đầu</dt>
        <dd>{detail.startedOn ? date(detail.startedOn) : 'Chưa cập nhật'}</dd>
        <dt>Ghi chú</dt>
        <dd>{detail.notes || '—'}</dd>
      </dl>
      {children}
      <h3>Lịch làm cá nhân</h3>
      <div className="list">
        {(() => {
          const entries = data.registrations
            .filter((r) => r.employeeId === detail.id && (r.status === 'CONFIRMED' || r.status === 'WAITING'))
            .map((r) => ({ r, shift: data.shifts.find((s) => s.id === r.shiftId) }))
            .filter((x): x is { r: (typeof x)['r']; shift: NonNullable<(typeof x)['shift']> } =>
              Boolean(x.shift),
            )
          const upcoming = entries
            .filter((x) => x.shift.date >= data.today)
            .sort((a, b) => a.shift.startsAt.localeCompare(b.shift.startsAt))
          const past = entries
            .filter((x) => x.shift.date < data.today)
            .sort((a, b) => b.shift.startsAt.localeCompare(a.shift.startsAt))
            .slice(0, 5)
          const visible = [...upcoming, ...past]
          if (!visible.length) return <Empty>Chưa có ca làm nào.</Empty>
          return visible.map(({ r, shift }) => (
            <div className="list-row" key={r.id}>
              <strong>{shift.name}</strong>
              <span>{`${date(shift.date)} · ${time(shift.startsAt)} – ${time(shift.endsAt)}`}</span>
              {r.status === 'WAITING' && <Badge status="WAITING" />}
            </div>
          ))
        })()}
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
  )
}

export function ShiftTeam({
  data,
  shift,
  assign,
}: {
  data: Workspace
  shift: ShiftView
  assign?: () => void
}) {
  const team = data.registrations.filter((r) => r.shiftId === shift.id && r.status === 'CONFIRMED')
  const missing = Math.max(0, shift.capacity - shift.registered)
  return (
    <fieldset className="admin-avatar-stack" aria-label="Đội ngũ ca làm">
      {team.slice(0, 5).map((r) => (
        <EmployeeLink key={r.id} data={data} id={r.employeeId} avatar />
      ))}
      {team.length > 5 && <span className="avatar">+{team.length - 5}</span>}
      {missing > 0 &&
        (assign ? (
          <button
            type="button"
            className="admin-open-slots"
            onClick={assign}
            aria-label={`Điều phối ${shift.name}, thiếu ${missing} vị trí`}
          >
            <Plus size={14} aria-hidden="true" />
            {missing}
          </button>
        ) : (
          <span className="admin-open-slots" title={`Thiếu ${missing} vị trí`}>
            <Plus size={14} aria-hidden="true" />
            {missing}
          </span>
        ))}
    </fieldset>
  )
}

export function AttendanceDiff({
  data,
  request,
}: {
  data: Workspace
  request: Tables['AttendanceRequests'][number]
}) {
  const previous = data.attendance.find(
    (x) => x.employeeId === request.employeeId && x.shiftId === request.shiftId,
  )
  const minutes = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 60000)
  const delta = previous?.outAt
    ? minutes(request.inAt, request.outAt) - minutes(previous.inAt, previous.outAt)
    : undefined
  return (
    <div className="admin-attendance-diff">
      <div>
        <small>Giờ đã ghi</small>
        <del>
          {previous ? `${time(previous.inAt)} – ${previous.outAt ? time(previous.outAt) : '—'}` : 'Chưa có'}
        </del>
      </div>
      <span aria-hidden="true">→</span>
      <div>
        <small>Giờ đề nghị</small>
        <strong>
          {date(request.inAt)} {time(request.inAt)} – {date(request.outAt)} {time(request.outAt)}
        </strong>
      </div>
      {delta !== undefined && (
        <Badge status={delta < 0 ? 'LOW' : 'ENOUGH'}>
          {delta > 0 ? '+' : ''}
          {delta} phút
        </Badge>
      )}
    </div>
  )
}

export function weekScheduledHours(data: Workspace, employeeId: string, shift: ShiftView) {
  const day = new Date(`${shift.date}T00:00:00Z`).getUTCDay()
  const monday = addDays(shift.date, -((day + 6) % 7))
  const sunday = addDays(monday, 6)
  const confirmed = new Set(
    data.registrations
      .filter((r) => r.employeeId === employeeId && r.status === 'CONFIRMED')
      .map((r) => r.shiftId),
  )
  return data.shifts
    .filter((s) => confirmed.has(s.id) && s.date >= monday && s.date <= sunday)
    .reduce((hours, s) => hours + (Date.parse(s.endsAt) - Date.parse(s.startsAt)) / 3600000, 0)
}
