import { z } from 'zod'
import {
  type Actor,
  type Tables,
  employeeInput,
  inputs,
  permissions,
  roleSchema,
  tableNames,
  databaseSchema,
  day,
  name,
} from '../../../packages/contracts/src/index.ts'
import {
  activeRegistrations,
  addDays,
  attendanceTotals,
  calculatePayroll,
  classify,
  localInstant,
  metadata,
  overlap,
  shiftBounds,
  tasksFor,
  vietnamDay,
} from './domain.ts'
import { seed } from './seed.ts'
import { allowed, type Right } from './views.ts'

export class Problem extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 503,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
export function requireThat(
  condition: unknown,
  message: string,
  status: Problem['status'] = 409,
): asserts condition {
  if (!condition) throw new Problem(status, 'BUSINESS_RULE', message)
}
const version = z.object({ version: z.number().int().positive() })
const _dateRange = z.object({ from: day, to: day }).refine((x) => x.from <= x.to, 'Khoảng ngày không hợp lệ')
const idValue = z.string().min(1)
const protectedFields = ['version', 'id', 'createdAt', 'updatedAt']
export const writeRoutes = {
  employees: ['POST', 'PATCH'],
  roles: ['PATCH'],
  'shift-templates': ['POST', 'PATCH'],
  shifts: ['POST', 'PATCH'],
  'shift-registrations': ['POST'],
  'attendance-events': ['POST'],
  'attendance-requests': ['POST', 'PATCH'],
  'salary-rates': ['POST'],
  'payroll-periods': ['POST', 'PATCH'],
  checklists: ['POST', 'PATCH'],
  'checklist-results': ['POST'],
  ingredients: ['POST', 'PATCH'],
  'stock-reports': ['POST'],
  notifications: ['POST', 'PATCH'],
  devices: ['POST', 'PATCH'],
  settings: ['PATCH'],
} as const
type Method = 'POST' | 'PATCH'
type Mutation = {
  method: Method
  resource: string
  id?: string
  body: unknown
  me: Actor
  clock: Date
  ip?: string
  mode: 'demo' | 'production'
}
export function notify(
  db: Tables,
  employeeId: string,
  title: string,
  body: string,
  page: Tables['Notifications'][number]['page'],
  now: string,
) {
  db.Notifications.push({ ...metadata(undefined, now), employeeId, title, body, page, read: false })
}
function generate(db: Tables, from: string, days: number, now: string, templateId?: string) {
  let created = 0
  for (let index = 0; index < days; index++) {
    const date = addDays(from, index)
    for (const t of db.ShiftTemplates.filter((x) => x.active && (!templateId || x.id === templateId))) {
      if (db.Shifts.some((s) => s.date === date && s.templateId === t.id)) continue
      const bounds = shiftBounds(date, t.start, t.end)
      db.Shifts.push({
        ...metadata(undefined, now),
        name: t.name,
        templateId: t.id,
        date,
        capacity: t.capacity,
        ...bounds,
        opensAt: localInstant(addDays(date, -(db.Settings[0]?.registrationDays ?? 7)), '00:00'),
        closesAt: bounds.startsAt,
      })
      created++
    }
  }
  return { created }
}
export function runJobs(db: Tables, clock: Date, manual = false) {
  const now = clock.toISOString(),
    today = vietnamDay(clock)
  let count = 0
  const job = (key: string, slot: string, task: () => void) => {
    if (db.ScheduledJobs.some((x) => x.key === key && x.slot === slot && x.status === 'DONE')) return
    task()
    db.ScheduledJobs.push({ ...metadata(undefined, now), key, slot, status: 'DONE' })
    count++
  }
  if (db.Settings[0]?.autoSchedule) {
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay()
    if (manual || weekday === 1)
      job('schedule', today, () => {
        generate(db, addDays(today, (8 - weekday) % 7 || 7), 7, now)
      })
  }
  db.Shifts.filter((s) => s.date >= addDays(today, -1) && s.date <= addDays(today, 1)).forEach((s) => {
    const begin = (Date.parse(s.startsAt) - clock.getTime()) / 60000
    const end = (Date.parse(s.endsAt) - clock.getTime()) / 60000
    if ((manual || now >= s.opensAt) && now < s.closesAt)
      job('registration', s.id, () => {
        for (const e of db.Employees.filter((x) => x.active && x.role === 'EMPLOYEE'))
          notify(db, e.id, 'Đã mở đăng ký ca', `${s.name} · ${s.date}`, 'shifts', now)
      })
    for (const r of activeRegistrations(db, s.id)) {
      const event = db.Attendance.find((a) => a.shiftId === s.id && a.employeeId === r.employeeId)
      const send = (key: string, title: string) =>
        job(key, `${s.id}_${r.employeeId}`, () =>
          notify(db, r.employeeId, title, `${s.name} · ${s.date}`, 'today', now),
        )
      if (!event && begin >= 0 && begin <= 30) send('clock-in', 'Sắp đến giờ vào ca')
      if (begin <= -15 && end > 0 && !db.StockReports.some((x) => x.shiftId === s.id))
        send('stock', 'Cần báo cáo nguyên liệu')
      if (
        end >= 0 &&
        end <= 30 &&
        tasksFor(db, s).some(
          (item) =>
            !db.ChecklistResults.some(
              (x) => x.shiftId === s.id && x.itemId === item.id && x.status === 'DONE',
            ),
        )
      )
        send('checklist', 'Còn công việc cần hoàn thành')
      if (db.Settings[0]?.checkoutReminder && event && !event.outAt && end <= 0)
        send('checkout', 'Đã đến giờ chấm công ra')
    }
  })
  return { count }
}

export function mutate(db: Tables, input: Mutation) {
  const { method, resource, id, body, me, clock, mode } = input
  const now = clock.toISOString(),
    _today = vietnamDay(clock)
  const right = (key: Right) =>
    requireThat(allowed(db, me, key), 'Bạn không có quyền thực hiện thao tác này.', 403)
  const owner = () => requireThat(me.role === 'OWNER', 'Thao tác dành cho chủ quán.', 403)
  const byId = <T extends { id: string }>(rows: T[], key: string | undefined) => {
    const row = rows.find((x) => x.id === key)
    requireThat(row, 'Không tìm thấy bản ghi.', 404)
    return row
  }
  const insert = <T>(rows: T[], item: Omit<T, keyof ReturnType<typeof metadata>>) => {
    const row = { ...item, ...metadata(undefined, now) } as T
    rows.push(row)
    return row
  }
  const update = <T extends ReturnType<typeof metadata>>(row: T, patch: Partial<T>, verify = true) => {
    if (verify)
      requireThat(row.version === version.parse(body).version, 'Dữ liệu đã thay đổi. Hãy tải lại và thử lại.')
    for (const key of protectedFields) delete (patch as Record<string, unknown>)[key]
    Object.assign(row, patch, { version: row.version + 1, updatedAt: now })
    return row
  }
  const audit = (subject: string, detail: string) =>
    insert(db.AuditLogs, { employeeId: me.id, action: resource, subject, detail })
  const ownShift = (shiftId: string) =>
    requireThat(
      activeRegistrations(db, shiftId).some((r) => r.employeeId === me.id),
      'Bạn chưa đăng ký ca này.',
      403,
    )
  const locked = (date: string) =>
    db.PayrollPeriods.some((p) => p.status !== 'ESTIMATED' && p.from <= date && p.to >= date)
  const overlapFor = (employeeId: string, shift: Tables['Shifts'][number]) =>
    db.ShiftRegistrations.some(
      (r) =>
        r.employeeId === employeeId &&
        r.shiftId !== shift.id &&
        r.status === 'CONFIRMED' &&
        db.Shifts.some((s) => s.id === r.shiftId && overlap(s, shift)),
    )
  if (resource === 'demo-reset') {
    owner()
    requireThat(mode === 'demo', 'Chức năng chỉ khả dụng trong demo.', 404)
    Object.assign(db, seed(clock))
    return { reset: true }
  }
  if (resource === 'jobs') {
    right('settings')
    return runJobs(db, clock, true)
  }
  if (resource === 'restore') {
    owner()
    const restored = databaseSchema.parse(body)
    const currentUid = db.Employees.find((e) => e.id === me.id)?.uid
    requireThat(
      restored.Employees.some(
        (e) =>
          e.active &&
          e.role === 'OWNER' &&
          e.id === me.id &&
          (mode === 'demo' || (!!currentUid && e.uid === currentUid)),
      ),
      'Bản sao lưu phải giữ tài khoản chủ quán đang hoạt động.',
    )
    const uids = restored.Employees.flatMap((e) => (e.uid ? [e.uid] : []))
    requireThat(new Set(uids).size === uids.length, 'Bản sao lưu có mã tài khoản Firebase bị trùng.')
    for (const key of tableNames)
      requireThat(
        new Set(restored[key].map((x) => x.id)).size === restored[key].length,
        'Bản sao lưu có mã bản ghi bị trùng.',
      )
    Object.assign(db, restored)
    audit(me.id, 'Khôi phục bản sao lưu')
    return { restored: true }
  }
  if (resource === 'employees') {
    right('employees')
    const item = employeeInput.parse(body)
    const existing = method === 'PATCH' ? byId(db.Employees, id) : undefined
    if (
      item.role === 'OWNER' ||
      existing?.role === 'OWNER' ||
      item.role === 'MANAGER' ||
      existing?.role === 'MANAGER'
    )
      owner()
    requireThat(
      !existing || existing.id !== me.id || (item.active && item.role === me.role),
      'Bạn không thể tự khóa hoặc đổi quyền của mình.',
    )
    requireThat(
      !db.Employees.some(
        (x) =>
          x.id !== id &&
          (x.email.toLowerCase() === item.email.toLowerCase() || (!!item.uid && x.uid === item.uid)),
      ),
      'Email hoặc mã tài khoản đã được sử dụng.',
    )
    const result = existing ? update(existing, item) : insert(db.Employees, item)
    audit(result.id, 'Cập nhật hồ sơ nhân viên')
    return result
  }
  if (resource === 'roles') {
    owner()
    const role = roleSchema.parse(id)
    requireThat(role === 'MANAGER', 'Chỉ có thể tùy chỉnh quyền quản lý.')
    const req = z.object({ permissions: z.array(z.enum(permissions)) }).parse(body)
    for (const key of permissions) {
      const row = db.Permissions.find((x) => x.role === role && x.key === key)
      if (row) update(row, { enabled: req.permissions.includes(key) }, false)
      else insert(db.Permissions, { role, key, enabled: req.permissions.includes(key) })
    }
    audit(role, 'Cập nhật quyền quản lý')
    return { updated: true }
  }
  if (resource === 'shift-templates') {
    right('shifts')
    const item = inputs['shift-templates'].parse(body)
    return method === 'PATCH' ? update(byId(db.ShiftTemplates, id), item) : insert(db.ShiftTemplates, item)
  }
  if (resource === 'shifts') {
    right('shifts')
    if (id === 'generate') {
      const { from, days } = z.object({ from: day, days: z.number().int().min(1).max(14) }).parse(body)
      return generate(db, from, days, now)
    }
    const data = inputs.shifts.parse(body),
      t = byId(db.ShiftTemplates, data.templateId)
    const bounds = shiftBounds(data.date, t.start, t.end)
    const payload = {
      ...data,
      name: t.name,
      capacity: data.capacity ?? t.capacity,
      ...bounds,
      opensAt: localInstant(addDays(data.date, -(db.Settings[0]?.registrationDays ?? 7)), '00:00'),
      closesAt: bounds.startsAt,
    }
    requireThat(
      !db.Shifts.some((s) => s.id !== id && s.date === data.date && s.templateId === t.id),
      'Ca làm đã có trong lịch.',
    )
    if (method === 'POST') return insert(db.Shifts, payload)
    const row = byId(db.Shifts, id),
      staff = activeRegistrations(db, row.id)
    requireThat(!db.Attendance.some((a) => a.shiftId === row.id), 'Ca đã có dữ liệu chấm công.')
    requireThat(
      staff.length <= payload.capacity &&
        !staff.some((r) => overlapFor(r.employeeId, { ...row, ...payload })),
      'Thay đổi làm giảm suất đã đăng ký hoặc gây trùng ca.',
    )
    for (const r of staff)
      notify(db, r.employeeId, 'Lịch làm đã thay đổi', `${payload.name} · ${payload.date}`, 'shifts', now)
    return update(row, payload)
  }
  if (resource === 'shift-registrations') {
    const req = inputs[resource].parse(body),
      shift = byId(db.Shifts, req.shiftId)
    const employeeId = req.employeeId ?? me.id
    if (req.employeeId && req.employeeId !== me.id) right('shifts')
    requireThat(byId(db.Employees, employeeId).active, 'Tài khoản đã ngừng hoạt động.')
    if (!allowed(db, me, 'shifts'))
      requireThat(now >= shift.opensAt && now < shift.closesAt, 'Ca nằm ngoài thời gian đăng ký.')
    let row = db.ShiftRegistrations.find((r) => r.shiftId === shift.id && r.employeeId === employeeId)
    if (req.cancel) {
      requireThat(row && row.status !== 'CANCELLED', 'Bạn chưa đăng ký ca.')
      requireThat(
        !db.Attendance.some((a) => a.shiftId === shift.id && a.employeeId === employeeId),
        'Ca đã được chấm công.',
      )
      const wasConfirmed = row.status === 'CONFIRMED'
      update(row, { status: 'CANCELLED' }, false)
      if (wasConfirmed) {
        const next = db.ShiftRegistrations.filter((r) => r.shiftId === shift.id && r.status === 'WAITING')
          .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
          .find(
            (r) =>
              db.Employees.some((e) => e.id === r.employeeId && e.active) && !overlapFor(r.employeeId, shift),
          )
        if (next) {
          update(next, { status: 'CONFIRMED' }, false)
          notify(db, next.employeeId, 'Đã có suất trống', `${shift.name} · ${shift.date}`, 'shifts', now)
        }
      }
      return row
    }
    if (row && row.status !== 'CANCELLED') return row
    requireThat(!overlapFor(employeeId, shift), 'Ca này trùng với ca đã đăng ký.')
    const status = activeRegistrations(db, shift.id).length >= shift.capacity ? 'WAITING' : 'CONFIRMED'
    row = row
      ? update(row, { status }, false)
      : insert(db.ShiftRegistrations, { shiftId: shift.id, employeeId, status })
    notify(
      db,
      employeeId,
      status === 'WAITING' ? 'Đã vào danh sách chờ' : 'Đăng ký ca thành công',
      `${shift.name} · ${shift.date}`,
      'shifts',
      now,
    )
    return row
  }
  if (resource === 'attendance-events') {
    const req = inputs[resource].parse(body),
      shift = byId(db.Shifts, req.shiftId)
    ownShift(shift.id)
    requireThat(!locked(shift.date), 'Kỳ lương của ca này đã khóa.')
    if (mode === 'production')
      requireThat(
        now >= new Date(Date.parse(shift.startsAt) - 3600000).toISOString() &&
          now <= new Date(Date.parse(shift.endsAt) + 43200000).toISOString(),
        'Đã ngoài thời gian chấm công.',
      )
    const settings = db.Settings[0]
    if (settings?.networkEnabled)
      requireThat(input.ip && settings.allowedIps.includes(input.ip), 'Hãy kết nối mạng của cửa hàng.', 403)
    if (settings?.gpsEnabled) {
      requireThat(req.location, 'Cần vị trí hiện tại để chấm công.', 403)
      const rad = Math.PI / 180
      const a =
        Math.sin(((req.location.latitude - settings.latitude) * rad) / 2) ** 2 +
        Math.cos(settings.latitude * rad) *
          Math.cos(req.location.latitude * rad) *
          Math.sin(((req.location.longitude - settings.longitude) * rad) / 2) ** 2
      requireThat(
        12742000 * Math.asin(Math.sqrt(Math.min(a, 1))) <= settings.radius,
        'Bạn đang ở ngoài phạm vi cửa hàng.',
        403,
      )
    }
    const previous = db.Attendance.find((a) => a.employeeId === me.id && a.shiftId === shift.id)
    const grace = settings?.lateGrace ?? 0
    if (req.action === 'in') {
      if (previous) return previous
      requireThat(
        !db.Attendance.some((a) => a.employeeId === me.id && !a.outAt),
        'Bạn còn ca chưa chấm công ra.',
      )
      return insert(db.Attendance, {
        shiftId: shift.id,
        employeeId: me.id,
        inAt: now,
        outAt: null,
        breakMinutes: 0,
        ...attendanceTotals(shift, now, null, 0, grace),
      })
    }
    requireThat(previous, 'Bạn chưa chấm công vào.')
    if (previous.outAt) return previous
    requireThat(
      req.breakMinutes <= Math.floor((Date.parse(now) - Date.parse(previous.inAt)) / 60000),
      'Thời gian nghỉ vượt quá thời gian có mặt.',
    )
    return update(
      previous,
      {
        outAt: now,
        breakMinutes: req.breakMinutes,
        ...attendanceTotals(shift, previous.inAt, now, req.breakMinutes, grace),
      },
      false,
    )
  }
  if (resource === 'attendance-requests') {
    if (method === 'POST') {
      const req = inputs[resource].parse(body),
        event = byId(db.Attendance, req.attendanceId)
      requireThat(event.employeeId === me.id, 'Bạn chỉ có thể điều chỉnh giờ công của mình.', 403)
      requireThat(
        event.outAt && !locked(byId(db.Shifts, event.shiftId).date),
        'Ca chưa kết thúc hoặc thuộc kỳ đã khóa.',
      )
      requireThat(
        req.inAt < req.outAt &&
          req.breakMinutes <= Math.floor((Date.parse(req.outAt) - Date.parse(req.inAt)) / 60000),
        'Giờ công điều chỉnh không hợp lệ.',
      )
      requireThat(
        !db.AttendanceRequests.some((x) => x.attendanceId === event.id && x.status === 'PENDING'),
        'Đã có yêu cầu đang chờ xét duyệt.',
      )
      return insert(db.AttendanceRequests, { ...req, employeeId: me.id, status: 'PENDING' })
    }
    right('attendance')
    const req = byId(db.AttendanceRequests, id),
      event = byId(db.Attendance, req.attendanceId),
      shift = byId(db.Shifts, event.shiftId)
    const { status } = z.object({ status: z.enum(['APPROVED', 'REJECTED']) }).parse(body)
    requireThat(req.status === 'PENDING' && !locked(shift.date), 'Yêu cầu đã xử lý hoặc kỳ lương đã khóa.')
    if (status === 'APPROVED')
      update(
        event,
        {
          inAt: req.inAt,
          outAt: req.outAt,
          breakMinutes: req.breakMinutes,
          ...attendanceTotals(shift, req.inAt, req.outAt, req.breakMinutes, db.Settings[0]?.lateGrace ?? 0),
        },
        false,
      )
    audit(event.id, JSON.stringify({ status, request: req.id, inAt: req.inAt, outAt: req.outAt }))
    notify(
      db,
      req.employeeId,
      'Yêu cầu giờ công đã được xử lý',
      status === 'APPROVED' ? 'Đã phê duyệt' : 'Đã từ chối',
      'history',
      now,
    )
    return update(req, { status, reviewedBy: me.id })
  }
  if (resource === 'salary-rates') {
    right('payroll')
    const req = inputs[resource].parse(body)
    byId(db.Employees, req.employeeId)
    requireThat(
      !db.PayrollPeriods.some((p) => p.status !== 'ESTIMATED' && req.effective <= p.to),
      'Chọn ngày hiệu lực sau kỳ lương đã khóa.',
    )
    requireThat(
      !db.SalaryRates.some((x) => x.employeeId === req.employeeId && x.effective === req.effective),
      'Đã có đơn giá tại ngày hiệu lực này.',
    )
    const rate = insert(db.SalaryRates, req)
    audit(rate.id, 'Thiết lập đơn giá lương')
    return rate
  }
  if (resource === 'payroll-periods') {
    right('payroll')
    if (method === 'POST') {
      const req = inputs[resource].parse(body)
      requireThat(
        !db.PayrollPeriods.some((p) => p.from <= req.to && req.from <= p.to),
        'Kỳ lương bị trùng ngày.',
      )
      return insert(db.PayrollPeriods, { ...req, status: 'ESTIMATED' })
    }
    const period = byId(db.PayrollPeriods, id)
    const patch = z
      .object({
        status: z.enum(['CONFIRMED', 'PAID']).optional(),
        attendanceId: idValue.optional(),
        allowance: z.number().int().nonnegative().max(1e9).optional(),
        bonus: z.number().int().nonnegative().max(1e9).optional(),
        adjustment: z.number().int().min(-1e9).max(1e9).optional(),
      })
      .parse(body)
    if (!patch.status) {
      requireThat(period.status === 'ESTIMATED', 'Kỳ lương đã khóa.')
      const detail = calculatePayroll(db, period).find((x) => x.attendanceId === patch.attendanceId)
      requireThat(detail, 'Ngày công không nằm trong kỳ lương.', 404)
      const allowance = patch.allowance ?? detail.allowance,
        bonus = patch.bonus ?? detail.bonus,
        adjustment = patch.adjustment ?? detail.adjustment
      db.PayrollDetails = db.PayrollDetails.filter((x) => x.id !== detail.id)
      db.PayrollDetails.push({
        ...detail,
        allowance,
        bonus,
        adjustment,
        total: detail.basePay + allowance + bonus + adjustment,
      })
      update(period, {})
      audit(period.id, 'Điều chỉnh chi tiết kỳ lương')
      return period
    }
    requireThat(
      patch.status === 'CONFIRMED' ? period.status === 'ESTIMATED' : period.status === 'CONFIRMED',
      'Trạng thái kỳ lương không hợp lệ.',
    )
    if (patch.status === 'CONFIRMED') {
      const shifts = new Set(
        db.Shifts.filter((s) => s.date >= period.from && s.date <= period.to).map((s) => s.id),
      )
      requireThat(
        !db.AttendanceRequests.some(
          (r) =>
            r.status === 'PENDING' &&
            db.Attendance.some((a) => a.id === r.attendanceId && shifts.has(a.shiftId)),
        ),
        'Cần xử lý yêu cầu giờ công trước khi chốt kỳ.',
      )
      const details = calculatePayroll(db, period)
      db.PayrollDetails = db.PayrollDetails.filter((x) => x.periodId !== period.id).concat(details)
      for (const employeeId of new Set(details.map((x) => x.employeeId)))
        notify(db, employeeId, 'Kỳ lương đã được xác nhận', period.name, 'shifts', now)
    }
    audit(period.id, 'Cập nhật trạng thái kỳ lương')
    return update(period, { status: patch.status })
  }
  if (resource === 'checklists') {
    right('work')
    const req = inputs[resource].parse(body)
    byId(db.ShiftTemplates, req.templateId)
    const checklist =
      method === 'PATCH'
        ? update(byId(db.ChecklistTemplates, id), { name: req.name, templateId: req.templateId })
        : insert(db.ChecklistTemplates, { name: req.name, templateId: req.templateId, active: true })
    const items = db.ChecklistItems.filter((x) => x.checklistId === checklist.id)
    items.forEach((x) => {
      if (x.active !== req.items.includes(x.name)) update(x, { active: req.items.includes(x.name) }, false)
    })
    for (const item of new Set(req.items))
      if (!items.some((x) => x.name === item))
        insert(db.ChecklistItems, { checklistId: checklist.id, name: item, active: true })
    return checklist
  }
  if (resource === 'checklist-results') {
    const req = inputs[resource].parse(body),
      shift = byId(db.Shifts, req.shiftId)
    ownShift(shift.id)
    requireThat(
      tasksFor(db, shift).some((x) => x.id === req.itemId),
      'Công việc không thuộc ca này.',
    )
    const previous = db.ChecklistResults.find((x) => x.shiftId === shift.id && x.itemId === req.itemId)
    if (previous?.status === 'DONE') return previous
    return previous
      ? update(previous, { ...req, employeeId: me.id }, false)
      : insert(db.ChecklistResults, { ...req, employeeId: me.id })
  }
  if (resource === 'ingredients') {
    right('work')
    const req = inputs[resource].parse(body)
    return method === 'PATCH' ? update(byId(db.Ingredients, id), req) : insert(db.Ingredients, req)
  }
  if (resource === 'stock-reports') {
    const req = inputs[resource].parse(body),
      shift = byId(db.Shifts, req.shiftId)
    ownShift(shift.id)
    requireThat(!db.StockReports.some((x) => x.shiftId === shift.id), 'Ca này đã có báo cáo nguyên liệu.')
    const active = db.Ingredients.filter((x) => x.active)
    requireThat(
      req.items.length === active.length &&
        new Set(req.items.map((x) => x.ingredientId)).size === active.length &&
        req.items.every((x) => active.some((i) => i.id === x.ingredientId)),
      'Vui lòng báo cáo đủ các nguyên liệu đang hoạt động.',
    )
    const report = insert(db.StockReports, { shiftId: shift.id, employeeId: me.id, date: shift.date })
    const details = req.items.map((x) =>
      insert(db.StockReportDetails, {
        ...x,
        reportId: report.id,
        status: classify(x.quantity, byId(active, x.ingredientId).minimum, x.good),
      }),
    )
    const alerts = details.filter((x) => x.status !== 'ENOUGH').length
    for (const person of db.Employees.filter((e) => e.active && allowed(db, e, 'work')))
      notify(
        db,
        person.id,
        alerts ? 'Cảnh báo nguyên liệu' : 'Báo cáo nguyên liệu mới',
        `${shift.name} · ${alerts ? `${alerts} mặt hàng cần kiểm tra` : 'Đã gửi báo cáo'}`,
        'work',
        now,
      )
    return report
  }
  if (resource === 'notifications') {
    if (method === 'POST') {
      right('settings')
      const req = z.object({ title: name, body: z.string().max(1000) }).parse(body)
      for (const e of db.Employees.filter((e) => e.active))
        notify(db, e.id, req.title, req.body, 'today', now)
      return { sent: true }
    }
    const own = db.Notifications.filter((n) => n.employeeId === me.id)
    if (id === 'all') {
      for (const n of own.filter((x) => !x.read)) update(n, { read: true }, false)
      return { read: true }
    }
    return update(byId(own, id), { read: true }, false)
  }
  if (resource === 'devices') {
    const own = db.Devices.filter((d) => d.employeeId === me.id)
    if (method === 'PATCH') {
      const { active } = z.object({ active: z.boolean() }).parse(body)
      const device = update(byId(own, id), { active }, false)
      return { id: device.id, label: device.label, active: device.active }
    }
    const req = inputs[resource].parse(body)
    for (const device of db.Devices.filter(
      (d) => d.employeeId !== me.id && d.token === req.token && d.active,
    ))
      update(device, { active: false }, false)
    const previous = own.find((x) => x.token === req.token)
    const result = previous ? update(previous, req, false) : insert(db.Devices, { ...req, employeeId: me.id })
    return { id: result.id, label: result.label, active: result.active }
  }
  if (resource === 'settings') {
    right('settings')
    return update(byId(db.Settings, 'store'), inputs.settings.parse(body))
  }
  throw new Problem(404, 'NOT_FOUND', 'Không tìm thấy thao tác.')
}
