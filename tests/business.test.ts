import { describe, expect, it } from 'vitest'
import {
  apiGroups,
  databaseSchema,
  inputs,
  tableNames,
  type Tables,
  type Workspace,
} from '../packages/contracts/src/index'
import { createApi } from '../apps/api/src/api'
import {
  addDays,
  attendanceTotals,
  basePay,
  classify,
  localInstant,
  overlap,
  shiftBounds,
} from '../apps/api/src/domain'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'
import { runJobs } from '../apps/api/src/services'
const now = new Date('2026-12-04T03:00:00.000Z')
const today = '2026-12-04'
const future = addDays(today, 1)
function fixture(mode: 'demo' | 'production' = 'demo') {
  let state = seed(now)
  let clock = now
  const store = coordinated(
    async () => state,
    async (db) => {
      state = db
    },
  )
  const app = createApi({ repository: store, mode, clock: () => clock })
  const call = (path: string, body?: unknown, role = 'owner', method = 'POST', key?: string) =>
    app.request(`/api/v1/${path}`, {
      method: body === undefined ? 'GET' : method,
      headers: {
        Authorization: `Bearer demo-${role}`,
        'Content-Type': 'application/json',
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  return {
    call,
    db: () => state,
    setClock: (next: Date) => {
      clock = next
    },
  }
}
describe('Quy tắc dùng chung', () => {
  it('có 23 bảng và dữ liệu mẫu hợp lệ', () => {
    const db = databaseSchema.parse(seed(now))
    expect(tableNames).toHaveLength(23)
    expect(db.Employees).toHaveLength(15)
    expect(db.Ingredients).toHaveLength(20)
    expect(new Set(db.Shifts.map((s) => s.date)).size).toBeGreaterThanOrEqual(14)
  })
  it('tính công, nghỉ, đi muộn và về sớm qua ngày', () => {
    const shift = shiftBounds(today, '22:00', '02:00')
    const result = attendanceTotals(shift, localInstant(today, '22:13'), localInstant(future, '01:50'), 30, 5)
    expect(result).toEqual({ minutes: 187, late: 8, early: 10 })
  })
  it('tính và làm tròn tiền lương VND', () => {
    expect(basePay(95, 25000)).toBe(39583)
    expect(basePay(0, 25000)).toBe(0)
  })
  it('phát hiện trùng ca qua nửa đêm và cho phép ca liền kề', () => {
    expect(overlap(shiftBounds(today, '22:00', '02:00'), shiftBounds(future, '01:00', '04:00'))).toBe(true)
    expect(overlap(shiftBounds(today, '08:00', '12:00'), shiftBounds(today, '12:00', '17:00'))).toBe(false)
  })
  it('phân loại đủ, sắp hết, hết và không đạt', () => {
    expect([classify(9, 2, true), classify(2, 2, true), classify(0, 2, true), classify(9, 2, false)]).toEqual(
      ['ENOUGH', 'LOW', 'OUT', 'BAD'],
    )
  })
  it('từ chối dữ liệu giờ ca và số lượng không hợp lệ', () => {
    expect(
      inputs['shift-templates'].safeParse({
        name: 'A',
        start: '24:00',
        end: '10:00',
        capacity: 0,
        active: true,
      }).success,
    ).toBe(false)
    expect(
      inputs.ingredients.safeParse({ name: 'Trà', group: 'Trà', unit: 'kg', minimum: -1, active: true })
        .success,
    ).toBe(false)
  })
  it('tác vụ lịch không tạo ca trùng khi chạy lại', () => {
    const db = seed(now)
    runJobs(db, now, true)
    expect(runJobs(db, now, true).count).toBe(0)
    expect(new Set(db.Shifts.map((x) => x.date + x.templateId)).size).toBe(db.Shifts.length)
  })
  it('dọn dẹp Operations quá 30 ngày (giữ marker commit) và ScheduledJobs quá 90 ngày', () => {
    const db = seed(now)
    const oldOpDate = new Date(now.getTime() - 31 * 86400000).toISOString()
    const recentOpDate = new Date(now.getTime() - 10 * 86400000).toISOString()
    const oldJobDate = new Date(now.getTime() - 91 * 86400000).toISOString()
    const recentJobDate = new Date(now.getTime() - 15 * 86400000).toISOString()
    db.Operations.push(
      {
        id: 'op-old',
        version: 1,
        createdAt: oldOpDate,
        updatedAt: oldOpDate,
        employeeId: 'owner',
        action: 'POST ingredients',
        request: 'h1',
        result: { ok: true },
      },
      {
        id: 'op-recent',
        version: 1,
        createdAt: recentOpDate,
        updatedAt: recentOpDate,
        employeeId: 'owner',
        action: 'POST ingredients',
        request: 'h2',
        result: { ok: true },
      },
      {
        id: 'system_sheet_commit',
        version: 1,
        createdAt: oldOpDate,
        updatedAt: oldOpDate,
        employeeId: 'system',
        action: 'Google Sheets commit',
        request: 'commit_1',
        result: null,
      },
    )
    db.ScheduledJobs.push(
      {
        id: 'job-old',
        version: 1,
        createdAt: oldJobDate,
        updatedAt: oldJobDate,
        key: 'k',
        slot: 's1',
        status: 'DONE',
      },
      {
        id: 'job-recent',
        version: 1,
        createdAt: recentJobDate,
        updatedAt: recentJobDate,
        key: 'k',
        slot: 's2',
        status: 'DONE',
      },
    )
    runJobs(db, now, false)
    expect(db.Operations.map((x) => x.id)).toEqual(['op-recent', 'system_sheet_commit'])
    expect(db.ScheduledJobs.some((x) => x.id === 'job-old')).toBe(false)
    expect(db.ScheduledJobs.some((x) => x.id === 'job-recent')).toBe(true)
  })
})
describe('REST API và xung đột ghi', () => {
  it('production không khôi phục bản sao làm đổi UID chủ quán hoặc trùng UID', async () => {
    let state = seed(now)
    const owner = state.Employees.find((e) => e.role === 'OWNER')
    if (!owner) throw new Error('Missing owner')
    owner.uid = 'owner-real-uid'
    const app = createApi({
      repository: coordinated(
        async () => state,
        async (db) => {
          state = db
        },
      ),
      mode: 'production',
      identity: { apiKey: 'test' },
      verify: async () => 'owner-real-uid',
    })
    const restore = (backup: Tables) =>
      app.request('/api/v1/restore', {
        method: 'POST',
        headers: { Authorization: 'Bearer test', 'Content-Type': 'application/json' },
        body: JSON.stringify(backup),
      })
    const changed = structuredClone(state)
    const changedOwner = changed.Employees.find((e) => e.id === owner.id)
    if (!changedOwner) throw new Error('Missing backup owner')
    changedOwner.uid = 'other-uid'
    expect((await restore(changed)).status).toBe(409)
    const duplicate = structuredClone(state)
    const other = duplicate.Employees.find((e) => e.id !== owner.id)
    if (!other) throw new Error('Missing employee')
    other.uid = owner.uid
    expect((await restore(duplicate)).status).toBe(409)
    expect((await restore(structuredClone(state))).status).toBe(200)
  })
  it('chỉ cho phép nhân viên xem lương của mình và khóa tài khoản ngay', async () => {
    const { call, db } = fixture()
    const response = await call('workspace', undefined, 'employee-1')
    const { data } = (await response.json()) as { data: Workspace }
    expect(data.employees).toHaveLength(1)
    expect(data.payroll.every((x: { employeeId: string }) => x.employeeId === 'employee-1')).toBe(true)
    expect((await call('dashboard', undefined, 'employee-1')).status).toBe(403)
    expect((await call('settings', undefined, 'manager')).status).toBe(403)
    const emp = db().Employees[3]
    expect((await call(`employees/${emp.id}`, { ...emp, active: false }, 'owner', 'PATCH')).status).toBe(200)
    expect((await call('workspace', undefined, 'employee-1')).status).toBe(403)
  })
  it('production từ chối phiên demo khi thiếu cấu hình', async () => {
    expect((await fixture('production').call('workspace')).status).toBe(503)
  })
  it('API OpenAPI mô tả đủ 19 nhóm', async () => {
    const result = (await (await fixture().call('openapi.json')).json()) as { paths: Record<string, unknown> }
    expect(apiGroups.every((key) => `/api/v1/${key}` in result.paths)).toBe(true)
  })
  it('OpenAPI mô tả đủ dữ liệu tạo ca, xét duyệt và danh sách phân trang', async () => {
    const result = await (await fixture().call('openapi.json')).json()
    expect(result).toMatchObject({
      paths: {
        '/api/v1/shifts/generate': {
          post: {
            requestBody: { content: { 'application/json': { schema: { required: ['from', 'days'] } } } },
          },
        },
        '/api/v1/attendance-requests/{id}': {
          patch: {
            requestBody: {
              content: {
                'application/json': { schema: { required: expect.arrayContaining(['status', 'version']) } },
              },
            },
          },
        },
        '/api/v1/attendance-events': {
          get: {
            responses: {
              '200': {
                content: {
                  'application/json': {
                    schema: {
                      properties: {
                        data: {
                          properties: {
                            items: {
                              items: {
                                properties: { shiftId: expect.any(Object) },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    })
    expect(result).not.toHaveProperty(['paths', '/api/v1/devices/{id}', 'get'])
  })
  it('lọc lịch sử theo ngày ca, phân trang và giữ quyền nhân viên', async () => {
    const { db, call } = fixture()
    const event = db().Attendance.find((record) => record.employeeId === 'employee-1')
    const shift = db().Shifts.find((record) => record.id === event?.shiftId)
    if (!shift || !event) throw new Error('Missing attendance fixture')
    shift.date = '2026-09-03'
    const dates = 'from=2026-09-03&to=2026-09-03'
    const response = await call(`attendance-events?${dates}&limit=1`, undefined, 'employee-1')
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ data: { items: [{ id: event.id }], total: 1, limit: 1 } })
    expect(await (await call(`shifts?${dates}`)).json()).toMatchObject({
      data: { items: [{ id: shift.id }] },
    })
    expect((await call('attendance-events?from=2026-09-03&to=2026-12-05')).status).toBe(400)
    expect((await call('attendance-events?from=2026-09-03')).status).toBe(400)
  })
  it('chỉ giữ một suất cuối cùng rồi đôn người chờ', async () => {
    const { call, db } = fixture()
    const shift = db().Shifts.find((s) => s.date === future && s.templateId === 'template-2')
    if (!shift) throw new Error('Missing seed shift')
    const occupied = db().ShiftRegistrations.filter(
      (r) => r.shiftId === shift.id && r.status === 'CONFIRMED',
    ).length
    shift.capacity = occupied + 1
    const responses = await Promise.all(
      ['employee-1', 'employee-2'].map((employeeId) =>
        call('shift-registrations', { shiftId: shift.id, employeeId }),
      ),
    )
    expect(responses.map((r) => r.status)).toEqual([200, 200])
    const records = db().ShiftRegistrations.filter((r) => r.shiftId === shift.id)
    expect(records.filter((r) => r.status === 'CONFIRMED')).toHaveLength(shift.capacity)
    const waiting = records.find((r) => r.status === 'WAITING')
    expect(waiting).toBeDefined()
    const seat = records.find((r) => r.status === 'CONFIRMED')
    expect(
      (await call('shift-registrations', { shiftId: shift.id, employeeId: seat?.employeeId, cancel: true }))
        .status,
    ).toBe(200)
    expect(db().ShiftRegistrations.find((r) => r.id === waiting?.id)?.status).toBe('CONFIRMED')
  })
  it('chấm công vào, ra và chống nhấn trùng', async () => {
    const { call, db, setClock } = fixture()
    const shiftId = `${today}-0`
    const requests = await Promise.all(
      [1, 2].map(() => call('attendance-events', { shiftId, action: 'in' }, 'employee-1', 'POST', 'ik-in')),
    )
    expect(requests.map((x) => x.status)).toEqual([200, 200])
    expect(
      db().Attendance.filter((a) => a.shiftId === shiftId && a.employeeId === 'employee-1'),
    ).toHaveLength(1)
    setClock(new Date('2026-12-04T04:00:00.000Z'))
    expect(
      (await call('attendance-events', { shiftId, action: 'out', breakMinutes: 10 }, 'employee-1')).status,
    ).toBe(200)
    expect(db().Attendance.find((a) => a.shiftId === shiftId && a.employeeId === 'employee-1')?.minutes).toBe(
      50,
    )
    expect(
      (await call('attendance-events', { shiftId, action: 'out' }, 'employee-1', 'POST', 'ik-in')).status,
    ).toBe(409)
  })
  it('xét duyệt yêu cầu, khóa kỳ và giữ chi tiết lương', async () => {
    const { call, db } = fixture()
    for (const request of db().AttendanceRequests) {
      const response = await call(
        `attendance-requests/${request.id}`,
        { version: request.version, status: 'APPROVED' },
        'manager',
        'PATCH',
      )
      expect(response.status).toBe(200)
    }
    expect(db().AuditLogs.length).toBeGreaterThan(0)
    expect(
      (await call('payroll-periods/pay-current', { version: 1, status: 'CONFIRMED' }, 'owner', 'PATCH'))
        .status,
    ).toBe(200)
    expect(db().PayrollDetails.some((x) => x.periodId === 'pay-current')).toBe(true)
    expect(
      (await call('salary-rates', { employeeId: 'employee-1', effective: today, hourly: 99000 })).status,
    ).toBe(409)
    expect(
      (await call('payroll-periods/pay-current', { version: 2, status: 'PAID' }, 'owner', 'PATCH')).status,
    ).toBe(200)
  })
  it('mỗi ca chỉ có một kết quả checklist chung và một báo cáo nguyên liệu', async () => {
    const { call, db } = fixture()
    const shiftId = `${today}-0`
    const task = { shiftId, itemId: 'item-0-1', status: 'DONE', note: '' }
    const checks = await Promise.all([1, 2].map(() => call('checklist-results', task, 'employee-1')))
    expect(checks.map((x) => x.status)).toEqual([200, 200])
    expect(
      db().ChecklistResults.filter((x) => x.shiftId === shiftId && x.itemId === task.itemId),
    ).toHaveLength(1)
    const items = db().Ingredients.map((x) => ({ ingredientId: x.id, quantity: 0, good: true, note: '' }))
    const reports = await Promise.all(
      [1, 2].map(() => call('stock-reports', { shiftId, items }, 'employee-1')),
    )
    expect(reports.map((x) => x.status).sort()).toEqual([200, 409])
    expect(db().StockReports.filter((x) => x.shiftId === shiftId)).toHaveLength(1)
  })
  it('xung đột phiên bản và ghi lỗi không làm thay đổi bản trước', async () => {
    const { call, db } = fixture()
    const sample = db().Ingredients[0]
    expect(
      (
        await call(
          `ingredients/${sample.id}`,
          { ...sample, name: 'Mới', version: sample.version },
          'manager',
          'PATCH',
        )
      ).status,
    ).toBe(200)
    expect(
      (
        await call(
          `ingredients/${sample.id}`,
          { ...sample, name: 'Cũ', version: sample.version },
          'manager',
          'PATCH',
        )
      ).status,
    ).toBe(409)
    expect(db().Ingredients[0].name).toBe('Mới')
    const state: Tables = seed(now)
    const repo = coordinated(
      async () => state,
      async () => {
        throw new Error('disconnected')
      },
    )
    await expect(
      repo.run(true, (d) => {
        d.Employees[0].active = false
      }),
    ).rejects.toThrow('disconnected')
    expect(state.Employees[0].active).toBe(true)
  })
  it('áp dụng khung giờ, GPS và IPv4 khi chấm công trong production', async () => {
    let state = seed(now)
    const emp = state.Employees.find((e) => e.id === 'employee-1')
    const shift = state.Shifts.find((s) => s.id === `${today}-0`)
    if (!emp || !shift) throw new Error('Missing production attendance fixture')
    emp.uid = 'emp-1-uid'
    state.Settings[0].gpsEnabled = true
    state.Settings[0].latitude = 10.7769
    state.Settings[0].longitude = 106.7009
    state.Settings[0].radius = 150
    state.Settings[0].networkEnabled = true
    state.Settings[0].allowedIps = ['203.0.113.10']
    let clock = new Date(Date.parse(shift.startsAt) - 90 * 60000)

    const app = createApi({
      repository: coordinated(
        async () => state,
        async (db) => {
          state = db
        },
      ),
      mode: 'production',
      clock: () => clock,
      identity: { apiKey: 'test' },
      verify: async () => 'emp-1-uid',
    })
    const postIn = (body: unknown, ip = '203.0.113.10') =>
      app.request('/api/v1/attendance-events', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok',
          'Content-Type': 'application/json',
          'CF-Connecting-IP': ip,
        },
        body: JSON.stringify(body),
      })

    // Too early (> 1h before shift start)
    expect((await postIn({ shiftId: shift.id, action: 'in' })).status).toBe(409)

    // Within time window, but wrong IP -> 403
    clock = new Date(Date.parse(shift.startsAt) - 10 * 60000)
    expect(
      (
        await postIn(
          { shiftId: shift.id, action: 'in', location: { latitude: 10.7769, longitude: 106.7009 } },
          '198.51.100.1',
        )
      ).status,
    ).toBe(403)

    // Missing GPS -> 403
    expect((await postIn({ shiftId: shift.id, action: 'in' })).status).toBe(403)

    // Outside radius -> 403
    expect(
      (await postIn({ shiftId: shift.id, action: 'in', location: { latitude: 10.79, longitude: 106.72 } }))
        .status,
    ).toBe(403)

    // Valid window + IP + GPS -> 200
    expect(
      (
        await postIn({
          shiftId: shift.id,
          action: 'in',
          location: { latitude: 10.7769, longitude: 106.7009 },
        })
      ).status,
    ).toBe(200)

    // > 12h after shift end -> 409
    clock = new Date(Date.parse(shift.endsAt) + 13 * 3600000)
    expect(
      (
        await postIn({
          shiftId: shift.id,
          action: 'out',
          location: { latitude: 10.7769, longitude: 106.7009 },
        })
      ).status,
    ).toBe(409)
  })
  it('cập nhật phân quyền quản lý, điều chỉnh lương và bảo vệ sửa ca', async () => {
    const { call, db } = fixture()
    expect((await call('roles/OWNER', { permissions: ['settings'] }, 'owner', 'PATCH')).status).toBe(409)
    expect((await call('roles/MANAGER', { permissions: ['settings'] }, 'owner', 'PATCH')).status).toBe(200)
    expect((await call('settings', undefined, 'manager')).status).toBe(200)
    expect(
      (
        await call(
          'employees',
          { name: 'Test', email: 't@cungtea.vn', phone: '', role: 'EMPLOYEE', active: true },
          'manager',
        )
      ).status,
    ).toBe(403)

    const period = db().PayrollPeriods.find((p) => p.status === 'ESTIMATED')
    if (!period) throw new Error('Missing estimated period')
    const att = db().Attendance.find((a) => {
      if (!a.outAt) return false
      const s = db().Shifts.find((x) => x.id === a.shiftId)
      return !!s && s.date >= period.from && s.date <= period.to
    })
    if (!att) throw new Error('Missing attendance in estimated period')
    expect(
      (
        await call(
          `payroll-periods/${period.id}`,
          {
            version: period.version,
            attendanceId: att.id,
            allowance: 20000,
            bonus: 10000,
            adjustment: -5000,
          },
          'owner',
          'PATCH',
        )
      ).status,
    ).toBe(200)
    const detail = db().PayrollDetails.find((d) => d.periodId === period.id && d.attendanceId === att.id)
    if (!detail) throw new Error('Missing payroll detail')
    expect(detail.total).toBe(detail.basePay + 25000)

    expect((await call('shifts/generate', { from: addDays(today, 20), days: 3 }, 'owner')).status).toBe(200)
    const attendedShift = db().Shifts.find((s) => db().Attendance.some((a) => a.shiftId === s.id))
    if (!attendedShift) throw new Error('Missing attended shift')
    expect(
      (
        await call(
          `shifts/${attendedShift.id}`,
          { templateId: attendedShift.templateId, date: attendedShift.date, version: attendedShift.version },
          'owner',
          'PATCH',
        )
      ).status,
    ).toBe(409)
  })
  it('quản lý thông báo, thiết bị, xuất Excel/backup, lọc lịch sử và bảo mật API', async () => {
    const { call, db } = fixture()
    expect((await call('notifications', { title: 'Thông báo', body: 'Nội dung' }, 'owner')).status).toBe(200)
    const ownNotif = db().Notifications.find((n) => n.employeeId === 'employee-1' && !n.read)
    if (!ownNotif) throw new Error('Missing notification')
    expect((await call(`notifications/${ownNotif.id}`, {}, 'employee-1', 'PATCH')).status).toBe(200)
    expect((await call('notifications/all', {}, 'employee-1', 'PATCH')).status).toBe(200)

    expect(
      (await call('devices', { label: 'Phone A', token: 'shared-fcm', active: true }, 'employee-1')).status,
    ).toBe(200)
    expect(
      (await call('devices', { label: 'Phone B', token: 'shared-fcm', active: true }, 'manager')).status,
    ).toBe(200)
    expect(db().Devices.find((d) => d.employeeId === 'employee-1' && d.token === 'shared-fcm')?.active).toBe(
      false,
    )
    const devRes = (await (await call('devices', undefined, 'manager')).json()) as {
      data: { id: string }[]
    }
    expect(devRes.data[0]).not.toHaveProperty('token')
    expect((await call(`devices/${devRes.data[0].id}`, { active: false }, 'manager', 'PATCH')).status).toBe(
      200,
    )

    const backupRes = await call('exports/backup', undefined, 'owner')
    expect(backupRes.status).toBe(200)
    expect(((await backupRes.json()) as Tables).Devices).toEqual([])
    expect(
      (await call('exports/attendance?days=7', undefined, 'owner')).headers.get('Content-Type'),
    ).toContain('spreadsheetml.sheet')
    expect((await call('exports/payroll?days=7', undefined, 'employee-1')).status).toBe(200)
    expect((await call('exports/stock?days=7', undefined, 'employee-1')).status).toBe(403)

    const req = db().AttendanceRequests[0]
    const reqShift = db().Shifts.find((s) =>
      db().Attendance.some((a) => a.id === req.attendanceId && a.shiftId === s.id),
    )
    if (!reqShift) throw new Error('Missing request shift')
    expect(
      (await call(`attendance-requests?from=${reqShift.date}&to=${reqShift.date}`, undefined, 'owner'))
        .status,
    ).toBe(200)
    const chk = db().ChecklistResults[0]
    const chkShift = db().Shifts.find((s) => s.id === chk.shiftId)
    if (!chkShift) throw new Error('Missing checklist shift')
    expect(
      (await call(`checklist-results?from=${chkShift.date}&to=${chkShift.date}`, undefined, 'owner')).status,
    ).toBe(200)
    const stk = db().StockReports[0]
    expect((await call(`stock-reports?from=${stk.date}&to=${stk.date}`, undefined, 'owner')).status).toBe(200)

    // Security guards: cross-origin, invalid JSON, invalid Idempotency-Key
    const state = seed(now)
    const app = createApi({
      repository: coordinated(
        async () => state,
        async () => {},
      ),
      mode: 'demo',
    })
    expect(
      (
        await app.request('http://localhost/api/v1/workspace', {
          headers: { Authorization: 'Bearer demo-owner', Origin: 'https://evil.example' },
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await app.request('/api/v1/ingredients', {
          method: 'POST',
          headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
          body: '{bad',
        })
      ).status,
    ).toBe(400)
    expect(
      (
        await app.request('/api/v1/ingredients', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer demo-owner',
            'Content-Type': 'application/json',
            'Idempotency-Key': 'bad key!',
          },
          body: '{}',
        })
      ).status,
    ).toBe(400)
  })
})
