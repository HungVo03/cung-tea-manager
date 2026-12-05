import {
  type Actor,
  type Tables,
  employeeInput,
  checklistDue,
  inputs,
  permissions,
  roleSchema,
  tableNames,
  databaseSchema,
  patchInputs,
  extraInputs,
  versionInput,
} from '../../../packages/contracts/src/index.ts'
import {
  activeRegistrations,
  addDays,
  attendanceTotals,
  calculatePayroll,
  classify,
  isCommitMarker,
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
const protectedFields = ['version', 'id', 'createdAt', 'updatedAt']
export const writeRoutes = {
  employees: ['POST', 'PATCH'],
  roles: ['POST', 'PATCH'],
  'shift-templates': ['POST', 'PATCH'],
  shifts: ['POST', 'PATCH'],
  'shift-registrations': ['POST', 'PATCH'],
  'attendance-events': ['POST'],
  'attendance-requests': ['POST', 'PATCH'],
  'salary-rates': ['POST'],
  'payroll-periods': ['POST', 'PATCH'],
  checklists: ['POST', 'PATCH'],
  'checklist-results': ['POST', 'PATCH'],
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
      if (t.weekdays && !t.weekdays.includes(new Date(`${date}T00:00:00Z`).getUTCDay())) continue
      const bounds = shiftBounds(date, t.start, t.end)
      db.Shifts.push({
        ...metadata(undefined, now),
        name: t.name,
        templateId: t.id,
        date,
        capacity: t.capacity,
        ...bounds,
        opensAt: localInstant(
          addDays(date, -(t.registrationDays ?? db.Settings[0]?.registrationDays ?? 7)),
          '00:00',
        ),
        closesAt: new Date(Date.parse(bounds.startsAt) - (t.closeBeforeMinutes ?? 0) * 60000).toISOString(),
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
  for (const s of db.Shifts.filter((shift) => (manual || now >= shift.opensAt) && now < shift.closesAt)) {
    job('registration', s.id, () => {
      for (const e of db.Employees.filter((x) => x.active))
        notify(db, e.id, 'Đã mở đăng ký ca', `${s.name} · ${s.date}`, 'shifts', now)
    })
  }
  db.Shifts.filter((s) => s.date >= addDays(today, -1) && s.date <= addDays(today, 1)).forEach((s) => {
    const begin = (Date.parse(s.startsAt) - clock.getTime()) / 60000
    const end = (Date.parse(s.endsAt) - clock.getTime()) / 60000
    for (const item of tasksFor(db, s)) {
      if (
        !item.dueTime ||
        checklistDue(s, item.dueTime) > now ||
        db.ChecklistResults.some((x) => x.shiftId === s.id && x.itemId === item.id && x.status === 'DONE')
      )
        continue
      job('overdue', `${s.id}_${item.id}`, () => {
        const recipients = new Set([
          ...activeRegistrations(db, s.id).map((r) => r.employeeId),
          ...db.Employees.filter((e) => e.active && allowed(db, e, 'work')).map((e) => e.id),
        ])
        for (const id of recipients)
          notify(db, id, 'Công việc quá hạn', `${s.name} · ${item.name}`, 'work', now)
      })
    }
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
  const opsCutoff = new Date(clock.getTime() - 30 * 86400000).toISOString()
  if (db.Operations.some((x) => !isCommitMarker(x) && x.updatedAt < opsCutoff))
    db.Operations = db.Operations.filter((x) => isCommitMarker(x) || x.updatedAt >= opsCutoff)
  const jobsCutoff = new Date(clock.getTime() - 90 * 86400000).toISOString()
  if (db.ScheduledJobs.some((x) => x.updatedAt < jobsCutoff))
    db.ScheduledJobs = db.ScheduledJobs.filter((x) => x.updatedAt >= jobsCutoff)
  return { count }
}

export function mutate(db: Tables, input: Mutation): unknown {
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
      requireThat(
        row.version === versionInput.parse(body).version,
        'Dữ liệu đã thay đổi. Hãy tải lại và thử lại.',
      )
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
    db.PayrollPeriods.some(
      (p) => (p.status === 'CONFIRMED' || p.status === 'PAID') && p.from <= date && p.to >= date,
    )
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
    requireThat(
      restored.Employees.every((e) => restored.Roles.some((r) => r.code === e.role)),
      'Bản sao có nhân viên với chức vụ không tồn tại.',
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
    right(method === 'POST' ? 'employees.create' : 'employees.edit')
    const item = employeeInput.parse(body)
    const existing = method === 'PATCH' ? byId(db.Employees, id) : undefined
    requireThat(
      !item.employmentStatus || item.active === (item.employmentStatus === 'ACTIVE'),
      'Trạng thái tài khoản không hợp lệ.',
    )
    if (existing && existing.active !== item.active) right('employees.lock')
    requireThat(
      db.Roles.some((r) => r.code === item.role),
      'Chức vụ không tồn tại.',
    )
    if (item.role !== 'EMPLOYEE' || (existing && existing.role !== 'EMPLOYEE')) owner()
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
    const creating = method === 'POST'
    const data = creating ? inputs.roles.parse(body) : patchInputs.roles.parse(body)
    const role = creating ? (data as ReturnType<typeof inputs.roles.parse>).code : roleSchema.parse(id)
    requireThat(
      role !== 'OWNER' && role !== 'EMPLOYEE',
      'Không thể thay đổi quyền mặc định của chủ quán hoặc nhân viên.',
    )
    if (creating) {
      requireThat(!db.Roles.some((r) => r.code === role), 'Chức vụ đã tồn tại.')
      insert(db.Roles, { code: role, name: (data as ReturnType<typeof inputs.roles.parse>).name })
    } else
      requireThat(
        db.Roles.some((r) => r.code === role),
        'Chức vụ không tồn tại.',
        404,
      )
    for (const key of permissions) {
      const row = db.Permissions.find((x) => x.role === role && x.key === key)
      if (row) update(row, { enabled: data.permissions.includes(key) }, false)
      else insert(db.Permissions, { role, key, enabled: data.permissions.includes(key) })
    }
    audit(role, 'Cập nhật chức vụ và quyền')
    return { updated: true }
  }
  if (resource === 'shift-templates') {
    right('shifts.edit')
    const item = inputs['shift-templates'].parse(body)
    return method === 'PATCH' ? update(byId(db.ShiftTemplates, id), item) : insert(db.ShiftTemplates, item)
  }
  if (resource === 'shifts') {
    right('shifts.edit')
    if (id === 'generate') {
      const { from, days } = extraInputs['shifts/generate'].parse(body)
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
      opensAt: localInstant(
        addDays(data.date, -(t.registrationDays ?? db.Settings[0]?.registrationDays ?? 7)),
        '00:00',
      ),
      closesAt: new Date(Date.parse(bounds.startsAt) - (t.closeBeforeMinutes ?? 0) * 60000).toISOString(),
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
    const cancel = (
      row: Tables['ShiftRegistrations'][number],
      shift: Tables['Shifts'][number],
      reviewedBy?: string,
    ) => {
      const wasConfirmed = row.status === 'CONFIRMED'
      update(
        row,
        {
          status: 'CANCELLED',
          cancelStatus: reviewedBy ? 'APPROVED' : undefined,
          cancelReviewedBy: reviewedBy,
        },
        false,
      )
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
    if (method === 'PATCH') {
      right('shifts.assign')
      const row = byId(db.ShiftRegistrations, id)
      const shift = byId(db.Shifts, row.shiftId)
      const decision = patchInputs['shift-registrations'].parse(body)
      requireThat(
        row.cancelStatus === 'PENDING' && row.status === 'CONFIRMED',
        'Yêu cầu hủy ca đã được xử lý.',
      )
      requireThat(
        !db.Attendance.some((a) => a.shiftId === shift.id && a.employeeId === row.employeeId),
        'Ca đã được chấm công.',
      )
      requireThat(row.version === decision.version, 'Dữ liệu đã thay đổi. Hãy tải lại và thử lại.')
      if (decision.status === 'APPROVED') cancel(row, shift, me.id)
      else update(row, { cancelStatus: 'REJECTED', cancelReviewedBy: me.id }, false)
      notify(
        db,
        row.employeeId,
        'Yêu cầu hủy ca đã được xử lý',
        decision.status === 'APPROVED' ? 'Đã phê duyệt' : 'Đã từ chối',
        'shifts',
        now,
      )
      audit(row.id, `Duyệt hủy ca: ${decision.status}`)
      return row
    }
    if (id === 'bulk') {
      const { shiftIds } = extraInputs['shift-registrations/bulk'].parse(body)
      return shiftIds.map((shiftId) => mutate(db, { ...input, id: undefined, body: { shiftId } }))
    }
    const req = inputs[resource].parse(body),
      shift = byId(db.Shifts, req.shiftId)
    const employeeId = req.employeeId ?? me.id
    if (req.employeeId && req.employeeId !== me.id) right('shifts.assign')
    requireThat(byId(db.Employees, employeeId).active, 'Tài khoản đã ngừng hoạt động.')
    if (!req.cancel && employeeId === me.id)
      requireThat(now >= shift.opensAt && now < shift.closesAt, 'Ca nằm ngoài thời gian đăng ký.')
    let row = db.ShiftRegistrations.find((r) => r.shiftId === shift.id && r.employeeId === employeeId)
    if (req.cancel) {
      requireThat(row && row.status !== 'CANCELLED', 'Bạn chưa đăng ký ca.')
      requireThat(
        !db.Attendance.some((a) => a.shiftId === shift.id && a.employeeId === employeeId),
        'Ca đã được chấm công.',
      )
      if (
        row.status === 'CONFIRMED' &&
        employeeId === me.id &&
        me.role !== 'OWNER' &&
        Date.parse(shift.startsAt) - clock.getTime() <= (db.Settings[0]?.lateCancelHours ?? 2) * 3600000
      ) {
        if (row.cancelStatus === 'PENDING') return row
        update(row, { cancelStatus: 'PENDING', cancelReviewedBy: undefined }, false)
        for (const person of db.Employees.filter((e) => e.active && allowed(db, e, 'shifts.assign')))
          notify(db, person.id, 'Yêu cầu hủy ca sát giờ', `${shift.name} · ${me.name}`, 'shifts', now)
        return row
      }
      return cancel(row, shift)
    }
    if (row && row.status !== 'CANCELLED') return row
    requireThat(!overlapFor(employeeId, shift), 'Ca này trùng với ca đã đăng ký.')
    const status = activeRegistrations(db, shift.id).length >= shift.capacity ? 'WAITING' : 'CONFIRMED'
    row = row
      ? update(row, { status, cancelStatus: undefined, cancelReviewedBy: undefined }, false)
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
      requireThat(
        req.location.accuracy !== undefined &&
          req.location.accuracy <= (settings.gpsAccuracy ?? settings.radius),
        'Độ chính xác GPS chưa đạt yêu cầu. Hãy thử lại.',
        403,
      )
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
    const outstanding = tasksFor(db, shift).filter(
      (item) =>
        !db.ChecklistResults.some(
          (r) => r.shiftId === shift.id && r.itemId === item.id && r.status === 'DONE',
        ),
    )
    const othersWorking = db.Attendance.some(
      (a) => a.shiftId === shift.id && a.employeeId !== me.id && !a.outAt,
    )
    if (outstanding.length && !othersWorking) {
      requireThat(req.outstandingReason?.trim(), 'Cần ghi lý do công việc tồn đọng trước khi chấm công ra.')
      for (const person of db.Employees.filter((e) => e.active && allowed(db, e, 'work')))
        notify(
          db,
          person.id,
          'Công việc tồn đọng',
          `${shift.name} · ${req.outstandingReason?.trim()}`,
          'work',
          now,
        )
    }
    requireThat(
      req.breakMinutes <= Math.floor((Date.parse(now) - Date.parse(previous.inAt)) / 60000),
      'Thời gian nghỉ vượt quá thời gian có mặt.',
    )
    return update(
      previous,
      {
        outAt: now,
        outstandingReason: outstanding.length && !othersWorking ? req.outstandingReason?.trim() : undefined,
        breakMinutes: req.breakMinutes,
        ...attendanceTotals(shift, previous.inAt, now, req.breakMinutes, grace),
      },
      false,
    )
  }
  if (resource === 'attendance-requests') {
    if (method === 'POST') {
      const req = inputs[resource].parse(body)
      const event = req.attendanceId ? byId(db.Attendance, req.attendanceId) : undefined
      requireThat(event || req.shiftId, 'Chọn ca hoặc bản ghi chấm công.')
      if (event) requireThat(event.employeeId === me.id, 'Bạn chỉ có thể điều chỉnh giờ công của mình.', 403)
      const shift = byId(db.Shifts, event?.shiftId ?? req.shiftId)
      ownShift(shift.id)
      requireThat(!req.shiftId || req.shiftId === shift.id, 'Ca làm không khớp bản ghi chấm công.')
      requireThat(!locked(shift.date), 'Ca thuộc kỳ lương đã khóa.')
      requireThat(
        req.inAt < req.outAt &&
          req.breakMinutes <= Math.floor((Date.parse(req.outAt) - Date.parse(req.inAt)) / 60000),
        'Giờ công điều chỉnh không hợp lệ.',
      )
      requireThat(
        !db.AttendanceRequests.some(
          (x) =>
            x.employeeId === me.id &&
            x.status === 'PENDING' &&
            ((x.attendanceId === event?.id && !!event) || x.shiftId === shift.id),
        ),
        'Đã có yêu cầu đang chờ xét duyệt.',
      )
      for (const person of db.Employees.filter((e) => e.active && allowed(db, e, 'attendance')))
        notify(db, person.id, 'Yêu cầu điều chỉnh chấm công', `${shift.name} · ${me.name}`, 'shifts', now)
      return insert(db.AttendanceRequests, {
        ...req,
        attendanceId: event?.id,
        shiftId: shift.id,
        employeeId: me.id,
        status: 'PENDING',
      })
    }
    right('attendance.approve')
    const req = byId(db.AttendanceRequests, id)
    let event = req.attendanceId ? byId(db.Attendance, req.attendanceId) : undefined
    const shift = byId(db.Shifts, event?.shiftId ?? req.shiftId)
    const { status } = patchInputs['attendance-requests'].parse(body)
    requireThat(req.status === 'PENDING' && !locked(shift.date), 'Yêu cầu đã xử lý hoặc kỳ lương đã khóa.')
    if (status === 'APPROVED') {
      if (!event) {
        requireThat(
          !db.Attendance.some((a) => a.shiftId === shift.id && a.employeeId === req.employeeId),
          'Ca đã có bản ghi chấm công. Hãy tạo yêu cầu mới.',
        )
        event = insert(db.Attendance, {
          shiftId: shift.id,
          employeeId: req.employeeId,
          inAt: req.inAt,
          outAt: req.outAt,
          breakMinutes: req.breakMinutes,
          ...attendanceTotals(shift, req.inAt, req.outAt, req.breakMinutes, db.Settings[0]?.lateGrace ?? 0),
        })
      } else {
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
      }
    }
    audit(
      event?.id ?? shift.id,
      JSON.stringify({ status, request: req.id, inAt: req.inAt, outAt: req.outAt }),
    )
    notify(
      db,
      req.employeeId,
      'Yêu cầu giờ công đã được xử lý',
      status === 'APPROVED' ? 'Đã phê duyệt' : 'Đã từ chối',
      'history',
      now,
    )
    return update(req, { status, reviewedBy: me.id, attendanceId: event?.id })
  }
  if (resource === 'salary-rates') {
    right('payroll.edit')
    const req = inputs[resource].parse(body)
    byId(db.Employees, req.employeeId)
    requireThat(
      !db.PayrollPeriods.some(
        (p) => (p.status === 'CONFIRMED' || p.status === 'PAID') && req.effective <= p.to,
      ),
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
    right(method === 'PATCH' && (body as { status?: string }).status ? 'payroll.confirm' : 'payroll.edit')
    if (method === 'POST') {
      const req = inputs[resource].parse(body)
      requireThat(
        !db.PayrollPeriods.some((p) => p.from <= req.to && req.from <= p.to),
        'Kỳ lương bị trùng ngày.',
      )
      return insert(db.PayrollPeriods, { ...req, status: 'ESTIMATED' })
    }
    const period = byId(db.PayrollPeriods, id)
    const patch = patchInputs['payroll-periods'].parse(body)
    if (patch.status === undefined) {
      requireThat(period.status === 'ESTIMATED' || period.status === 'PENDING', 'Kỳ lương đã khóa.')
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
      patch.status === 'PENDING'
        ? period.status === 'ESTIMATED'
        : patch.status === 'CONFIRMED'
          ? period.status === 'ESTIMATED' || period.status === 'PENDING'
          : period.status === 'CONFIRMED',
      'Trạng thái kỳ lương không hợp lệ.',
    )
    if (patch.status === 'PENDING')
      for (const person of db.Employees.filter((e) => e.active && allowed(db, e, 'payroll.confirm')))
        notify(db, person.id, 'Kỳ lương cần xác nhận', period.name, 'shifts', now)
    if (patch.status === 'CONFIRMED') {
      const shifts = new Set(
        db.Shifts.filter((s) => s.date >= period.from && s.date <= period.to).map((s) => s.id),
      )
      requireThat(
        !db.AttendanceRequests.some(
          (r) =>
            r.status === 'PENDING' &&
            (shifts.has(r.shiftId ?? '') ||
              db.Attendance.some((a) => a.id === r.attendanceId && shifts.has(a.shiftId))),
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
    right('work.edit')
    const req = inputs[resource].parse(body)
    byId(db.ShiftTemplates, req.templateId)
    const checklist =
      method === 'PATCH'
        ? update(byId(db.ChecklistTemplates, id), {
            name: req.name,
            templateId: req.templateId,
            requiresReview: req.requiresReview ?? false,
          })
        : insert(db.ChecklistTemplates, {
            name: req.name,
            templateId: req.templateId,
            active: true,
            requiresReview: req.requiresReview ?? false,
          })
    const items = db.ChecklistItems.filter((x) => x.checklistId === checklist.id)
    items.forEach((x) => {
      const active = req.items.includes(x.name)
      const requiresReview = req.reviewItems ? req.reviewItems.includes(x.name) : x.requiresReview
      const dueTime = req.dueItems ? req.dueItems.find((entry) => entry.name === x.name)?.dueTime : x.dueTime
      if (x.active !== active || x.requiresReview !== requiresReview || x.dueTime !== dueTime)
        update(x, { active, requiresReview, dueTime }, false)
    })
    for (const item of new Set(req.items))
      if (!items.some((x) => x.name === item))
        insert(db.ChecklistItems, {
          checklistId: checklist.id,
          name: item,
          active: true,
          requiresReview: req.reviewItems?.includes(item),
          dueTime: req.dueItems?.find((entry) => entry.name === item)?.dueTime,
        })
    return checklist
  }
  if (resource === 'checklist-results') {
    if (method === 'PATCH') {
      right('work.review')
      const result = byId(db.ChecklistResults, id)
      const decision = patchInputs['checklist-results'].parse(body)
      requireThat(result.status === 'REVIEW', 'Công việc không chờ kiểm tra.')
      const updated = update(result, { status: decision.status })
      notify(
        db,
        result.employeeId,
        'Checklist đã được kiểm tra',
        decision.status === 'DONE' ? 'Đã duyệt' : 'Yêu cầu làm lại',
        'today',
        now,
      )
      audit(result.id, `Kiểm tra checklist: ${decision.status}`)
      return updated
    }
    const req = inputs[resource].parse(body),
      shift = byId(db.Shifts, req.shiftId)
    ownShift(shift.id)
    const item = tasksFor(db, shift).find((x) => x.id === req.itemId)
    requireThat(item, 'Công việc không thuộc ca này.')
    const previous = db.ChecklistResults.find((x) => x.shiftId === shift.id && x.itemId === req.itemId)
    if (previous?.status === 'DONE' || previous?.status === 'REVIEW') return previous
    const review =
      req.status === 'DONE' &&
      (item.requiresReview ??
        db.ChecklistTemplates.some((x) => x.id === item.checklistId && x.requiresReview))
    const result = previous
      ? update(previous, { ...req, status: review ? 'REVIEW' : req.status, employeeId: me.id }, false)
      : insert(db.ChecklistResults, { ...req, status: review ? 'REVIEW' : req.status, employeeId: me.id })
    if (review)
      for (const person of db.Employees.filter((e) => e.active && allowed(db, e, 'work')))
        notify(db, person.id, 'Checklist chờ kiểm tra', `${shift.name} · ${item.name}`, 'work', now)
    return result
  }
  if (resource === 'ingredients') {
    right('ingredients.edit')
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
        quantityStatus: classify(x.quantity, byId(active, x.ingredientId).minimum, true) as
          | 'ENOUGH'
          | 'LOW'
          | 'OUT',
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
      const req = extraInputs.broadcast.parse(body)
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
      const { active } = patchInputs.devices.parse(body)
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
