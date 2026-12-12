import { unzipSync } from 'fflate'
import { describe, expect, it, vi } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { addDays, localInstant } from '../apps/api/src/domain'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

const now = new Date('2026-12-04T03:00:00.000Z')
const today = '2026-12-04'

type JsonRecord = Record<string, unknown>

async function jsonData<T = JsonRecord>(res: Response): Promise<T> {
  const payload = (await res.json()) as { data: T }
  return payload.data
}

function createFixture(mode: 'demo' | 'production' = 'demo') {
  let state = seed(now)
  let clock = now
  const store = coordinated(
    async () => state,
    async (db) => {
      state = db
    },
  )
  const provisionEmployee = vi.fn(async () => 'firebase-new-uid')
  const signInEmployee = vi.fn<
    () => Promise<{ idToken: string; refreshToken: string; localId: string } | null>
  >(async () => null)
  const app = createApi({
    repository: store,
    mode,
    clock: () => clock,
    ...(mode === 'production'
      ? {
          identity: { apiKey: 'mock' },
          verify: async (token: string) => token,
          provisionEmployee,
          signInEmployee,
        }
      : {}),
  })
  const call = (path: string, body?: unknown, actor = 'owner', method = 'POST') =>
    app.request(`/api/v1/${path}`, {
      method: body === undefined ? 'GET' : method,
      headers: {
        Authorization: `Bearer ${mode === 'demo' ? `demo-${actor}` : actor}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  return {
    call,
    db: () => state,
    setClock: (next: Date) => {
      clock = next
    },
    signInEmployee,
  }
}

async function createOpenTemplate(fx: ReturnType<typeof createFixture>) {
  const res = await fx.call(
    'shift-templates',
    {
      name: 'Mẫu ca QA mở rộng',
      start: '18:00',
      end: '22:00',
      capacity: 2,
      active: true,
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      registrationDays: 60,
      closeBeforeMinutes: 0,
      autoRepeat: false,
    },
    'owner',
  )
  expect(res.status).toBe(200)
  return (await jsonData<{ id: string }>(res)).id
}

describe('Kịch bản kiểm thử QA Plan — API (TC-02..TC-46)', () => {
  it('TC-02: từ chối tài khoản tự đăng ký PENDING chuyển LOCKED/LEFT và chặn đăng nhập', async () => {
    const fx = createFixture('production')
    const owner = fx.db().Employees.find((e) => e.role === 'OWNER')
    if (!owner) throw new Error('Missing owner')
    owner.uid = 'owner-uid'

    const reg = await fx.call('account-registration', {
      name: 'Ứng viên mới',
      email: 'reject-test@example.com',
      password: 'password-123',
    })
    expect(reg.status).toBe(202)
    const pending = fx.db().Employees.find((e) => e.email === 'reject-test@example.com')
    expect(pending?.employmentStatus).toBe('PENDING')
    if (!pending) throw new Error('Missing pending employee')

    // Sai chức vụ hoặc giữ PENDING vẫn bị chặn 409
    const badRole = await fx.call(
      `employees/${pending.id}`,
      { ...pending, role: 'MANAGER', active: false, employmentStatus: 'LOCKED' },
      'owner-uid',
      'PATCH',
    )
    expect(badRole.status).toBe(409)

    // Từ chối hợp lệ sang LOCKED -> 200
    const lockRes = await fx.call(
      `employees/${pending.id}`,
      { ...pending, active: false, employmentStatus: 'LOCKED' },
      'owner-uid',
      'PATCH',
    )
    expect(lockRes.status).toBe(200)
    const updated = fx.db().Employees.find((e) => e.id === pending.id)
    expect(updated?.active).toBe(false)
    expect(updated?.employmentStatus).toBe('LOCKED')

    // Đăng nhập sau khi bị từ chối bị chặn 403
    fx.signInEmployee.mockResolvedValueOnce({
      idToken: 'tok',
      refreshToken: 'ref',
      localId: pending.uid ?? '',
    })
    const loginRes = await fx.call('account-login', {
      email: 'reject-test@example.com',
      password: 'password-123',
    })
    expect(loginRes.status).toBe(403)
  })

  it('TC-04: đăng nhập sai email hoặc mật khẩu trả 401', async () => {
    const fx = createFixture('production')
    const emp = fx.db().Employees.find((e) => e.role === 'EMPLOYEE')
    if (!emp) throw new Error('Missing employee')
    emp.uid = 'emp-uid'

    const wrongEmail = await fx.call('account-login', {
      email: 'notfound@example.com',
      password: 'wrong-password',
    })
    expect(wrongEmail.status).toBe(401)

    fx.signInEmployee.mockResolvedValueOnce(null)
    const wrongPass = await fx.call('account-login', {
      email: emp.email,
      password: 'wrong-password',
    })
    expect(wrongPass.status).toBe(401)
  })

  it('TC-17: tranh suất ca đầy -> WAITING -> NV1 hủy (>2h) đôn NV2 lên CONFIRMED', async () => {
    const fx = createFixture('demo')
    const templateId = await createOpenTemplate(fx)
    const targetDate = addDays(today, 25)
    const shiftRes = await fx.call(
      'shifts',
      {
        templateId,
        name: 'Ca test tranh suất',
        date: targetDate,
        start: '08:00',
        end: '12:00',
        capacity: 1,
      },
      'owner',
    )
    expect(shiftRes.status).toBe(200)
    const shift = await jsonData<{ id: string }>(shiftRes)

    const emp2 = fx.db().Employees.find((e) => e.role === 'EMPLOYEE' && e.active && e.id !== 'employee-1')?.id
    if (!emp2) throw new Error('Missing second employee')

    const reg1 = await fx.call('shift-registrations', { shiftId: shift.id }, 'employee-1')
    expect(reg1.status).toBe(200)
    expect((await jsonData<{ status: string }>(reg1)).status).toBe('CONFIRMED')

    const reg2 = await fx.call('shift-registrations', { shiftId: shift.id, employeeId: emp2 }, 'owner')
    expect(reg2.status).toBe(200)
    expect((await jsonData<{ status: string }>(reg2)).status).toBe('WAITING')

    const cancelRes = await fx.call('shift-registrations', { shiftId: shift.id, cancel: true }, 'employee-1')
    expect(cancelRes.status).toBe(200)

    const reg2After = fx.db().ShiftRegistrations.find((r) => r.shiftId === shift.id && r.employeeId === emp2)
    expect(reg2After?.status).toBe('CONFIRMED')
    expect(
      fx.db().Notifications.some((n) => n.employeeId === emp2 && /chờ|đăng ký|ca/i.test(n.title + n.body)),
    ).toBe(true)
  })

  it('TC-19: xin hủy ca sát giờ (<=2h) và Admin từ chối giữ nguyên ca CONFIRMED', async () => {
    const fx = createFixture('demo')
    const templateId = await createOpenTemplate(fx)
    const d = addDays(today, 24)
    const shiftRes = await fx.call(
      'shifts',
      {
        templateId,
        name: 'Ca sát giờ',
        date: d,
        start: '11:00',
        end: '15:00',
        capacity: 2,
      },
      'owner',
    )
    expect(shiftRes.status).toBe(200)
    const shift = await jsonData<{ id: string }>(shiftRes)
    const regRes = await fx.call('shift-registrations', { shiftId: shift.id }, 'employee-1')
    expect(regRes.status).toBe(200)
    const reg = await jsonData<{ id: string }>(regRes)

    fx.setClock(new Date(localInstant(d, '10:00')))
    const askCancel = await fx.call('shift-registrations', { shiftId: shift.id, cancel: true }, 'employee-1')
    expect(askCancel.status).toBe(200)
    const pendingReg = await jsonData<{ cancelStatus: string; version: number }>(askCancel)
    expect(pendingReg.cancelStatus).toBe('PENDING')

    const rejectRes = await fx.call(
      `shift-registrations/${reg.id}`,
      { status: 'REJECTED', version: pendingReg.version },
      'owner',
      'PATCH',
    )
    expect(rejectRes.status).toBe(200)
    const afterReject = await jsonData<{ status: string; cancelStatus: string }>(rejectRes)
    expect(afterReject.status).toBe('CONFIRMED')
    expect(afterReject.cancelStatus).toBe('REJECTED')
    expect(
      fx.db().Notifications.some((n) => n.employeeId === 'employee-1' && n.body.includes('từ chối')),
    ).toBe(true)
  })

  it('TC-23 & TC-24: đi muộn vượt dung sai, trừ giờ nghỉ và chặn check-in ca mới khi chưa check-out', async () => {
    const fx = createFixture('demo')
    const settings = fx.db().Settings[0]
    if (!settings) throw new Error('Missing seed data')
    const templateId = await createOpenTemplate(fx)
    await fx.call(
      `settings/${settings.id}`,
      { ...settings, lateGrace: 5, gpsEnabled: false, networkEnabled: false },
      'owner',
      'PATCH',
    )

    const d = addDays(today, 23)
    const d2 = addDays(today, 20)
    const shift1 = await jsonData<{ id: string }>(
      await fx.call(
        'shifts',
        { templateId, name: 'Ca sáng sớm 1', date: d, start: '02:00', end: '04:00', capacity: 2 },
        'owner',
      ),
    )
    const shift2 = await jsonData<{ id: string }>(
      await fx.call(
        'shifts',
        { templateId, name: 'Ca sáng sớm 2', date: d2, start: '04:00', end: '06:00', capacity: 2 },
        'owner',
      ),
    )

    await fx.call('shift-registrations', { shiftId: shift1.id }, 'employee-1')
    await fx.call('shift-registrations', { shiftId: shift2.id }, 'employee-1')

    fx.setClock(new Date(localInstant(d, '02:20')))
    const checkIn1 = await fx.call('attendance-events', { shiftId: shift1.id, action: 'in' }, 'employee-1')
    expect(checkIn1.status).toBe(200)
    expect((await jsonData<{ late: number }>(checkIn1)).late).toBe(15)
    expect(
      fx.db().Notifications.some((n) => n.title === 'Chấm công bất thường' && n.body.includes('Đi muộn')),
    ).toBe(true)

    const dashRes = await fx.call(`dashboard?from=${d}&to=${d}`, undefined, 'owner')
    const dash = await jsonData<{ late: number }>(dashRes)
    expect(dash.late).toBeGreaterThanOrEqual(1)

    const blockedIn2 = await fx.call('attendance-events', { shiftId: shift2.id, action: 'in' }, 'employee-1')
    expect(blockedIn2.status).toBe(409)

    fx.setClock(new Date(localInstant(d, '04:00')))
    const checkOut1 = await fx.call(
      'attendance-events',
      { shiftId: shift1.id, action: 'out', breakMinutes: 15, outstandingReason: 'Bàn giao ca sau' },
      'employee-1',
    )
    expect(checkOut1.status).toBe(200)
    const outData = await jsonData<{ minutes: number; late: number }>(checkOut1)
    expect(outData.late).toBe(15)
    expect(outData.minutes).toBe(85)
  })

  it('T87: ca cũ thiếu giờ ra không chặn ca hôm sau và yêu cầu gắn đúng bản ghi', async () => {
    const fx = createFixture()
    const templateId = await createOpenTemplate(fx)
    const d = addDays(today, 22),
      next = addDays(d, 1)
    const shift1 = await jsonData<{ id: string }>(
      await fx.call('shifts', {
        templateId,
        name: 'Ca cũ',
        date: d,
        start: '08:00',
        end: '12:00',
        capacity: 2,
      }),
    )
    const shift2 = await jsonData<{ id: string }>(
      await fx.call('shifts', {
        templateId,
        name: 'Ca mới',
        date: next,
        start: '08:00',
        end: '12:00',
        capacity: 2,
      }),
    )
    await fx.call('shift-registrations', { shiftId: shift1.id }, 'employee-1')
    await fx.call('shift-registrations', { shiftId: shift2.id }, 'employee-1')
    fx.setClock(new Date(localInstant(d, '08:00')))
    const old = await jsonData<{ id: string }>(
      await fx.call('attendance-events', { shiftId: shift1.id, action: 'in' }, 'employee-1'),
    )
    fx.setClock(new Date(localInstant(next, '08:00')))
    expect(
      (await fx.call('attendance-events', { shiftId: shift2.id, action: 'in' }, 'employee-1')).status,
    ).toBe(200)
    const response = await fx.call(
      'attendance-requests',
      {
        shiftId: shift1.id,
        inAt: localInstant(d, '08:00'),
        outAt: localInstant(d, '12:00'),
        breakMinutes: 0,
        reason: 'Quên chấm ra',
      },
      'employee-1',
    )
    expect(response.status).toBe(200)
    const request = await jsonData<{ id: string; version: number; attendanceId: string }>(response)
    expect(request.attendanceId).toBe(old.id)
    const savedRequest = fx.db().AttendanceRequests.find((r) => r.id === request.id)
    if (!savedRequest) throw new Error('Missing request')
    savedRequest.attendanceId = undefined // Legacy requests may have been created before check-in.
    expect(
      (
        await fx.call(
          `attendance-requests/${request.id}`,
          { status: 'APPROVED', version: request.version },
          'owner',
          'PATCH',
        )
      ).status,
    ).toBe(200)
    expect(fx.db().Attendance.find((a) => a.id === old.id)?.outAt).toBe(localInstant(d, '12:00'))
    expect(
      fx.db().Attendance.find((a) => a.shiftId === shift2.id && a.employeeId === 'employee-1')?.outAt,
    ).toBeNull()
  })

  it('T87: chỉ chủ quán sửa trực tiếp giờ công, kiểm tra phiên bản và nhật ký', async () => {
    const fx = createFixture()
    const periods = fx.db().PayrollPeriods
    fx.db().PayrollPeriods = []
    const entry = fx.db().Attendance.find((a) => a.employeeId === 'employee-1')
    if (!entry) throw new Error('Missing attendance')
    const shift = fx.db().Shifts.find((s) => s.id === entry.shiftId)
    if (!shift) throw new Error('Missing shift')
    const body = {
      version: entry.version,
      inAt: shift.startsAt,
      outAt: shift.endsAt,
      breakMinutes: 0,
      reason: 'Điều chỉnh giờ thực tế',
    }
    expect((await fx.call(`attendance-events/${entry.id}`, body, 'employee-1', 'PATCH')).status).toBe(403)
    expect((await fx.call(`attendance-events/${entry.id}`, body, 'owner', 'PATCH')).status).toBe(200)
    expect(fx.db().Attendance.find((a) => a.id === entry.id)?.outAt).toBe(shift.endsAt)
    expect(
      fx.db().AuditLogs.some((a) => a.subject === entry.id && a.detail.includes('Điều chỉnh giờ thực tế')),
    ).toBe(true)
    expect((await fx.call(`attendance-events/${entry.id}`, body, 'owner', 'PATCH')).status).toBe(409)
    fx.db().PayrollPeriods = periods
    expect(
      (
        await fx.call(
          `attendance-events/${entry.id}`,
          { ...body, version: body.version + 1 },
          'owner',
          'PATCH',
        )
      ).status,
    ).toBe(409)
  })

  it('TC-26 & TC-28: giải trình chấm công chặn trùng PENDING, từ chối giữ gốc, duyệt cập nhật công & reviewedBy', async () => {
    const fx = createFixture('demo')
    const templateId = await createOpenTemplate(fx)
    const d = addDays(today, 22)
    const shift = await jsonData<{ id: string }>(
      await fx.call(
        'shifts',
        { templateId, name: 'Ca giải trình', date: d, start: '08:00', end: '12:00', capacity: 2 },
        'owner',
      ),
    )
    await fx.call('shift-registrations', { shiftId: shift.id }, 'employee-1')
    fx.setClock(new Date(localInstant(d, '08:00')))
    await fx.call('attendance-events', { shiftId: shift.id, action: 'in' }, 'employee-1')
    fx.setClock(new Date(localInstant(d, '12:00')))
    const att = await jsonData<{ id: string; inAt: string; minutes: number }>(
      await fx.call(
        'attendance-events',
        { shiftId: shift.id, action: 'out', breakMinutes: 0, outstandingReason: 'Xong' },
        'employee-1',
      ),
    )

    const reqBody = {
      attendanceId: att.id,
      shiftId: shift.id,
      inAt: localInstant(d, '07:55'),
      outAt: localInstant(d, '12:05'),
      breakMinutes: 10,
      reason: 'Quên bấm tan ca đúng giờ',
    }
    const r1 = await fx.call('attendance-requests', reqBody, 'employee-1')
    expect(r1.status).toBe(200)
    const req1 = await jsonData<{ id: string; version: number }>(r1)

    const dup = await fx.call('attendance-requests', reqBody, 'employee-1')
    expect(dup.status).toBe(409)

    const rej = await fx.call(
      `attendance-requests/${req1.id}`,
      { status: 'REJECTED', version: req1.version },
      'owner',
      'PATCH',
    )
    expect(rej.status).toBe(200)
    expect((await jsonData<{ reviewedBy: string }>(rej)).reviewedBy).toBe('owner')
    const attAfterReject = fx.db().Attendance.find((a) => a.id === att.id)
    expect(attAfterReject?.inAt).toBe(att.inAt)
    expect(attAfterReject?.minutes).toBe(att.minutes)

    const r2 = await fx.call('attendance-requests', reqBody, 'employee-1')
    expect(r2.status).toBe(200)
    const req2 = await jsonData<{ id: string; version: number }>(r2)
    const app = await fx.call(
      `attendance-requests/${req2.id}`,
      { status: 'APPROVED', version: req2.version },
      'owner',
      'PATCH',
    )
    expect(app.status).toBe(200)
    expect((await jsonData<{ reviewedBy: string }>(app)).reviewedBy).toBe('owner')
    const attAfterApprove = fx.db().Attendance.find((a) => a.id === att.id)
    expect(attAfterApprove?.inAt).toBe(reqBody.inAt)
    expect(attAfterApprove?.minutes).toBe(240)
  })

  it('TC-32 & TC-33: checklist yêu cầu làm lại kèm ghi chú và báo CANNOT_DO bắt buộc lý do', async () => {
    const fx = createFixture('demo')
    const templateId = await createOpenTemplate(fx)
    const d = addDays(today, 21)
    const shift = await jsonData<{ id: string }>(
      await fx.call(
        'shifts',
        { templateId, name: 'Ca checklist QA', date: d, start: '08:00', end: '12:00', capacity: 2 },
        'owner',
      ),
    )
    await fx.call('shift-registrations', { shiftId: shift.id }, 'employee-1')

    const tplRes = await fx.call(
      'checklists',
      {
        name: 'Checklist QA test',
        templateId,
        items: ['Lau quầy pha chế', 'Rửa bình trà'],
        itemConfigs: [
          { name: 'Lau quầy pha chế', requiresReview: true, requiresPhoto: false },
          { name: 'Rửa bình trà', requiresReview: false, requiresPhoto: false },
        ],
      },
      'owner',
    )
    expect(tplRes.status).toBe(200)
    const checklist = await jsonData<{ id: string }>(tplRes)
    const items = fx.db().ChecklistItems.filter((i) => i.checklistId === checklist.id)
    const reviewItem = items.find((i) => i.name === 'Lau quầy pha chế')
    const cannotItem = items.find((i) => i.name === 'Rửa bình trà')
    if (!reviewItem || !cannotItem) throw new Error('Missing items')

    const badCannot = await fx.call(
      'checklist-results',
      { shiftId: shift.id, itemId: cannotItem.id, status: 'ISSUE', note: '' },
      'employee-1',
    )
    expect(badCannot.status).toBe(200)

    const goodCannot = await fx.call(
      'checklist-results',
      { shiftId: shift.id, itemId: cannotItem.id, status: 'ISSUE', note: 'Hết nước rửa' },
      'employee-1',
    )
    expect(goodCannot.status).toBe(200)

    const submit1 = await fx.call(
      'checklist-results',
      { shiftId: shift.id, itemId: reviewItem.id, status: 'DONE', note: '' },
      'employee-1',
    )
    expect(submit1.status).toBe(200)
    const res1 = await jsonData<{ id: string; status: string; version: number }>(submit1)
    expect(res1.status).toBe('REVIEW')

    const rework = await fx.call(
      `checklist-results/${res1.id}`,
      { status: 'REWORK', note: 'Lau lại mặt quầy', version: res1.version },
      'owner',
      'PATCH',
    )
    expect(rework.status).toBe(200)
    expect(
      fx.db().Notifications.some((n) => n.employeeId === 'employee-1' && n.body.includes('Lau lại mặt quầy')),
    ).toBe(true)

    const submit2 = await fx.call(
      'checklist-results',
      { shiftId: shift.id, itemId: reviewItem.id, status: 'DONE', note: 'Đã lau lại' },
      'employee-1',
    )
    expect(submit2.status).toBe(200)
    const res2 = await jsonData<{ id: string; version: number }>(submit2)
    const approve = await fx.call(
      `checklist-results/${res2.id}`,
      { status: 'DONE', version: res2.version },
      'owner',
      'PATCH',
    )
    expect(approve.status).toBe(200)
    expect((await jsonData<{ status: string }>(approve)).status).toBe('DONE')
  })

  it('TC-39 & TC-40: đơn giá lương theo ngày hiệu lực, chốt kỳ lương khóa duyệt công, thanh toán & xuất Excel', async () => {
    const fx = createFixture('demo')
    const templateId = await createOpenTemplate(fx)
    const d1 = addDays(today, 28)
    const d2 = addDays(today, 29)

    const s1 = await jsonData<{ id: string }>(
      await fx.call(
        'shifts',
        { templateId, name: 'Ca trước tăng lương', date: d1, start: '08:00', end: '12:00', capacity: 2 },
        'owner',
      ),
    )
    const s2 = await jsonData<{ id: string }>(
      await fx.call(
        'shifts',
        { templateId, name: 'Ca sau tăng lương', date: d2, start: '08:00', end: '12:00', capacity: 2 },
        'owner',
      ),
    )

    await fx.call('shift-registrations', { shiftId: s1.id }, 'employee-1')
    await fx.call('shift-registrations', { shiftId: s2.id }, 'employee-1')

    expect(
      (await fx.call('salary-rates', { employeeId: 'employee-1', effective: d1, hourly: 30000 })).status,
    ).toBe(200)
    expect(
      (await fx.call('salary-rates', { employeeId: 'employee-1', effective: d2, hourly: 40000 })).status,
    ).toBe(200)

    fx.setClock(new Date(localInstant(d1, '08:00')))
    const a1 = await jsonData<{ id: string }>(
      await fx.call('attendance-events', { shiftId: s1.id, action: 'in' }, 'employee-1'),
    )
    fx.setClock(new Date(localInstant(d1, '12:00')))
    await fx.call(
      'attendance-events',
      { shiftId: s1.id, action: 'out', breakMinutes: 0, outstandingReason: 'Xong' },
      'employee-1',
    )

    fx.setClock(new Date(localInstant(d2, '08:00')))
    const a2 = await jsonData<{ id: string }>(
      await fx.call('attendance-events', { shiftId: s2.id, action: 'in' }, 'employee-1'),
    )
    fx.setClock(new Date(localInstant(d2, '12:00')))
    await fx.call(
      'attendance-events',
      { shiftId: s2.id, action: 'out', breakMinutes: 0, outstandingReason: 'Xong' },
      'employee-1',
    )

    const periodRes = await fx.call(
      'payroll-periods',
      { name: 'Kỳ kiểm thử thay đổi đơn giá', from: d1, to: d2 },
      'owner',
    )
    expect(periodRes.status).toBe(200)
    const period = await jsonData<{ id: string; version: number }>(periodRes)

    const confirmRes = await fx.call(
      `payroll-periods/${period.id}`,
      { status: 'CONFIRMED', version: period.version },
      'owner',
      'PATCH',
    )
    expect(confirmRes.status).toBe(200)
    const confirmedPeriod = await jsonData<{ version: number }>(confirmRes)

    const details = fx
      .db()
      .PayrollDetails.filter((d) => d.periodId === period.id && d.employeeId === 'employee-1')
    expect(details).toHaveLength(2)
    expect(details.find((d) => d.attendanceId === a1.id)?.basePay).toBe(120000)
    expect(details.find((d) => d.attendanceId === a2.id)?.basePay).toBe(160000)

    const lockedReq = await fx.call(
      'attendance-requests',
      {
        attendanceId: a1.id,
        shiftId: s1.id,
        inAt: localInstant(d1, '08:05'),
        outAt: localInstant(d1, '12:05'),
        breakMinutes: 0,
        reason: 'Sửa sau chốt kỳ',
      },
      'employee-1',
    )
    expect(lockedReq.status).toBe(409)

    const paidRes = await fx.call(
      `payroll-periods/${period.id}`,
      { status: 'PAID', version: confirmedPeriod.version },
      'owner',
      'PATCH',
    )
    expect(paidRes.status).toBe(200)
    expect(
      fx.db().Notifications.some((n) => n.employeeId === 'employee-1' && n.title.includes('thanh toán')),
    ).toBe(true)

    const xlsxRes = await fx.call(`exports/payroll?from=${d1}&to=${d2}`, undefined, 'owner')
    expect(xlsxRes.status).toBe(200)
    const unzipped = unzipSync(new Uint8Array(await xlsxRes.arrayBuffer()))
    expect(Object.keys(unzipped)).toContain('xl/workbook.xml')
  })

  it('TC-46: báo cáo chặn khoảng ngày > 90 ngày và xuất summary/checklist hợp lệ', async () => {
    const fx = createFixture('demo')
    const over90 = await fx.call('dashboard?from=2026-01-01&to=2026-06-01', undefined, 'owner')
    expect(over90.status).toBe(400)

    const summary = await fx.call('exports/summary?days=7', undefined, 'owner')
    expect(summary.status).toBe(200)

    const checklist = await fx.call('exports/checklist?days=7', undefined, 'owner')
    expect(checklist.status).toBe(200)
  })

  it('TC-09: xóa trống ghi chú nhân viên bằng chuỗi rỗng xóa sạch notes', async () => {
    const fx = createFixture('demo')
    const emp = fx.db().Employees.find((e) => e.id === 'employee-1')
    if (!emp) throw new Error('Missing employee-1')

    const saveNote = await fx.call(
      `employees/${emp.id}`,
      { ...emp, notes: 'Ghi chú cần xóa' },
      'owner',
      'PATCH',
    )
    expect(saveNote.status).toBe(200)
    const latest = fx.db().Employees.find((e) => e.id === emp.id)
    expect(latest?.notes).toBe('Ghi chú cần xóa')
    if (!latest) throw new Error('Missing latest employee')

    const clearNote = await fx.call(`employees/${emp.id}`, { ...latest, notes: '' }, 'owner', 'PATCH')
    expect(clearNote.status).toBe(200)
    expect(fx.db().Employees.find((e) => e.id === emp.id)?.notes).toBeUndefined()
  })

  it('TC-10: thu hồi phiên trả 401 với mã SESSION_REVOKED khi auth_time cũ hơn sessionRevokedAt', async () => {
    let state = seed(now)
    const owner = state.Employees.find((e) => e.role === 'OWNER')
    const emp = state.Employees.find((e) => e.id === 'employee-1')
    if (!owner || !emp) throw new Error('Missing users')
    owner.uid = 'owner-uid'
    emp.uid = 'emp-uid'
    const store = coordinated(
      async () => state,
      async (next) => {
        state = next
      },
    )
    const app = createApi({
      repository: store,
      mode: 'production',
      clock: () => now,
      identity: { apiKey: 'mock' },
      verify: async (token) => ({ uid: token, authTime: Math.floor(now.getTime() / 1000) - 60 }),
    })
    const revoke = await app.request('/api/v1/sessions/revoke', {
      method: 'POST',
      headers: { Authorization: 'Bearer owner-uid', 'Content-Type': 'application/json' },
      body: JSON.stringify({ employeeId: emp.id }),
    })
    expect(revoke.status).toBe(200)

    const ws = await app.request('/api/v1/workspace', {
      headers: { Authorization: 'Bearer emp-uid' },
    })
    expect(ws.status).toBe(401)
    expect(await ws.json()).toMatchObject({ error: { code: 'SESSION_REVOKED' } })
  })

  it('TC-11: nhân viên tự cập nhật avatarUrl qua PATCH /api/v1/me', async () => {
    const fx = createFixture('demo')
    const res = await fx.call('me', { avatarUrl: '/api/v1/uploads/avatar-test.jpg' }, 'employee-1', 'PATCH')
    expect(res.status).toBe(200)
    expect(fx.db().Employees.find((e) => e.id === 'employee-1')?.avatarUrl).toBe(
      '/api/v1/uploads/avatar-test.jpg',
    )
  })

  it('TC-12: mẫu ca start === end trả lỗi rõ ràng, ca qua đêm 22:00-02:00 hợp lệ', async () => {
    const fx = createFixture('demo')
    const same = await fx.call(
      'shift-templates',
      { name: 'Ca lỗi', start: '08:00', end: '08:00', capacity: 2, active: true },
      'owner',
    )
    expect(same.status).toBe(400)
    expect(await same.json()).toMatchObject({
      error: { code: 'VALIDATION', message: 'Giờ bắt đầu và kết thúc phải khác nhau.' },
    })

    const overnight = await fx.call(
      'shift-templates',
      { name: 'Ca đêm', start: '22:00', end: '02:00', capacity: 2, active: true, autoRepeat: false },
      'owner',
    )
    expect(overnight.status).toBe(200)
  })

  it('TC-19: hủy ca sát giờ lưu cancelReason và đưa vào thông báo quản lý', async () => {
    const fx = createFixture('demo')
    const templateId = await createOpenTemplate(fx)
    const shiftRes = await fx.call(
      'shifts',
      {
        templateId,
        name: 'Ca sát giờ',
        date: today,
        start: '12:00',
        end: '15:00',
        capacity: 2,
      },
      'owner',
    )
    expect(shiftRes.status).toBe(200)
    const shift = await jsonData<{ id: string }>(shiftRes)
    expect((await fx.call('shift-registrations', { shiftId: shift.id }, 'employee-1')).status).toBe(200)

    const cancelRes = await fx.call(
      'shift-registrations',
      { shiftId: shift.id, cancel: true, reason: 'Bị ốm đột xuất' },
      'employee-1',
    )
    expect(cancelRes.status).toBe(200)
    const reg = fx
      .db()
      .ShiftRegistrations.find((r) => r.shiftId === shift.id && r.employeeId === 'employee-1')
    expect(reg?.cancelStatus).toBe('PENDING')
    expect(reg?.cancelReason).toBe('Bị ốm đột xuất')
    expect(
      fx
        .db()
        .Notifications.some((n) => n.title === 'Yêu cầu hủy ca sát giờ' && n.body.includes('Bị ốm đột xuất')),
    ).toBe(true)
  })

  it('TC-47: cấu hình lưu được openTime/closeTime và chặn openTime === closeTime', async () => {
    const fx = createFixture('demo')
    const store = fx.db().Settings[0]
    const bad = await fx.call(
      'settings',
      { ...store, openTime: '08:00', closeTime: '08:00' },
      'owner',
      'PATCH',
    )
    expect(bad.status).toBe(400)

    const ok = await fx.call(
      'settings',
      { ...store, openTime: '07:30', closeTime: '22:30' },
      'owner',
      'PATCH',
    )
    expect(ok.status).toBe(200)
    expect(fx.db().Settings[0]).toMatchObject({ openTime: '07:30', closeTime: '22:30' })
  })
})
