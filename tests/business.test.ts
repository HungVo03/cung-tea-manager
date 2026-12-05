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
})
