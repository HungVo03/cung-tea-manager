import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import {
  apiGroups,
  databaseSchema,
  inputs,
  isDailyChecklist,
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
  ipAllowed,
  ipMatchesEntry,
  localInstant,
  normalizeIp,
  overlap,
  shiftBounds,
  suggestAllowedIp,
  tasksFor,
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
  it('cho sửa giờ kết thúc ca đã chấm công và tính lại về sớm', async () => {
    const { call, db } = fixture()
    const shift = db().Shifts.find((s) => !db().PayrollPeriods.some((p) => (p.status === 'CONFIRMED' || p.status === 'PAID') && p.from <= s.date && p.to >= s.date) && db().Attendance.some((a) => a.shiftId === s.id && a.outAt))
    if (!shift) throw new Error('Thiếu ca có chấm công')
    const event = db().Attendance.find((a) => a.shiftId === shift.id && a.outAt)!
    const localTime = (instant: string) => new Date(Date.parse(instant) + 7 * 3600000).toISOString().slice(11, 16)
    const changedEnd = new Date(Date.parse(shift.endsAt) + 15 * 60000).toISOString()
    const body = { templateId: shift.templateId, date: shift.date, name: shift.name, capacity: shift.capacity, note: shift.note, start: localTime(shift.startsAt), end: localTime(changedEnd), version: shift.version }
    const originalIn = event.inAt, originalOut = event.outAt, originalMinutes = event.minutes
    const res = await call(`shifts/${shift.id}`, body, 'owner', 'PATCH')
    expect(res.status, await res.clone().text()).toBe(200)
    const updated = db().Attendance.find((a) => a.id === event.id)!
    expect(updated.inAt).toBe(originalIn)
    expect(updated.outAt).toBe(originalOut)
    expect(updated.minutes).toBe(originalMinutes)
    expect(updated.early).toBe(attendanceTotals({ startsAt: shift.startsAt, endsAt: changedEnd }, originalIn, originalOut, event.breakMinutes, db().Settings[0]?.lateGrace ?? 0).early)
    const current = db().Shifts.find((s) => s.id === shift.id)!
    expect((await call(`shifts/${shift.id}`, { ...body, name: 'Tên khác', version: current.version }, 'owner', 'PATCH')).status).toBe(409)
  })

  it('T67 từ chối phát lại thao tác kho sau khi quyền bị thu hồi', async () => {
    const { call, db } = fixture()
    const item = db().Ingredients[0]
    const body = { mode: 'add', items: [{ ingredientId: item.id, quantity: 1, note: '' }], batchNote: '' }
    const permission = db().Permissions.find((p) => p.role === 'MANAGER' && p.key === 'ingredients.edit')
    const parent = db().Permissions.find((p) => p.role === 'MANAGER' && p.key === 'work')
    if (!permission || !parent) throw new Error('Thiếu quyền thử nghiệm')
    permission.enabled = true
    parent.enabled = true
    expect((await call('stock-batches', body, 'manager', 'POST', 't67-revoked')).status).toBe(200)
    for (const p of db().Permissions.filter(
      (p) => p.role === 'MANAGER' && ['ingredients', 'work'].includes(p.key),
    ))
      p.enabled = false
    expect((await call('stock-batches', body, 'manager', 'POST', 't67-revoked')).status).toBe(403)
  })
  it('T67 từ chối phát lại lương sau khi thu hồi quyền', async () => {
    const { call, db } = fixture()
    const body = { employeeId: 'employee-1', effective: '2030-01-01', hourly: 32000 }
    const parent = db().Permissions.find((p) => p.role === 'MANAGER' && p.key === 'payroll')
    const edit = db().Permissions.find((p) => p.role === 'MANAGER' && p.key === 'payroll.edit')
    if (!parent || !edit) throw new Error('Thiếu quyền thử nghiệm')
    parent.enabled = true
    edit.enabled = true
    expect((await call('salary-rates', body, 'manager', 'POST', 't67-payroll-revoked')).status).toBe(200)
    const currentParent = db().Permissions.find((p) => p.role === 'MANAGER' && p.key === 'payroll')
    if (!currentParent) throw new Error('Thiếu quyền thử nghiệm')
    currentParent.enabled = false
    expect((await call('salary-rates', body, 'manager', 'POST', 't67-payroll-revoked')).status).toBe(403)
  })
  it('T67 giữ khóa thao tác kho và lương sau tác vụ dọn dữ liệu', async () => {
    const { call, db } = fixture()
    const body = { employeeId: 'employee-1', effective: '2030-01-01', hourly: 32000 }
    expect((await call('salary-rates', body, 'manager', 'POST', 't67-payroll-retention')).status).toBe(200)
    runJobs(db(), new Date('2027-03-01T00:00:00Z'), true)
    expect(
      db().Operations.some((op) => op.action === 'POST salary-rates' && op.employeeId === 'manager'),
    ).toBe(true)
    expect((await call('salary-rates', body, 'manager', 'POST', 't67-payroll-retention')).status).toBe(200)
    expect(db().SalaryRates.filter((rate) => rate.effective === body.effective)).toHaveLength(1)
  })
  it('T67 giữ khóa báo cáo kho sau tác vụ dọn dữ liệu', async () => {
    const { call, db } = fixture()
    const shiftId = `${today}-0`
    const items = db().Ingredients.map((x) => ({ ingredientId: x.id, quantity: 1, good: true, note: '' }))
    expect(
      (await call('stock-reports', { shiftId, items }, 'employee-1', 'POST', 't67-retain-report')).status,
    ).toBe(200)
    runJobs(db(), new Date('2027-03-01T00:00:00Z'), true)
    expect(db().Operations.some((row) => row.action === 'POST stock-reports')).toBe(true)
  })
  it('T67 từ chối phát lại báo cáo kho khi đã thu hồi phân ca', async () => {
    const { call, db } = fixture()
    const shiftId = `${today}-0`
    const items = db().Ingredients.map((x) => ({ ingredientId: x.id, quantity: 1, good: true, note: '' }))
    const body = { shiftId, items }
    expect((await call('stock-reports', body, 'employee-1', 'POST', 't67-stock-report')).status).toBe(200)
    const registration = db().ShiftRegistrations.find(
      (r) => r.shiftId === shiftId && r.employeeId === 'employee-1',
    )
    if (!registration) throw new Error('Thiếu phân ca')
    registration.status = 'CANCELLED'
    expect((await call('stock-reports', body, 'employee-1', 'POST', 't67-stock-report')).status).toBe(403)
  })
  it('T67 tuần tự các yêu cầu cùng key và từ chối nội dung khác', async () => {
    const { call, db } = fixture()
    const item = db().Ingredients[0]
    const body = { mode: 'add', items: [{ ingredientId: item.id, quantity: 1, note: '' }], batchNote: '' }
    const results = await Promise.all(
      [1, 2].map(() => call('stock-batches', body, 'manager', 'POST', 't67-concurrent')),
    )
    expect(results.map((result) => result.status)).toEqual([200, 200])
    expect(db().StockReports.filter((report) => report.shiftId.startsWith('batch:'))).toHaveLength(1)
    const different = { ...body, batchNote: 'khác' }
    expect((await call('stock-batches', different, 'manager', 'POST', 't67-concurrent')).status).toBe(409)
  })
  it('T67 không nhầm khóa của hai nhân viên có dấu gạch dưới', async () => {
    let state = seed(now)
    const manager = state.Employees.find((employee) => employee.id === 'manager')
    if (!manager) throw new Error('Thiếu quản lý')
    manager.uid = 'manager'
    state.Employees.push({ ...manager, id: 'manager_a', uid: 'manager_a' })
    const repository = coordinated(
      async () => state,
      async (db) => {
        state = db
      },
    )
    const app = createApi({
      repository,
      mode: 'production',
      identity: { apiKey: 'fixture' },
      verify: async (token) => token,
      clock: () => now,
    })
    const call = (path: string, body: unknown, actor: string, method: string, key: string) =>
      app.request(`/api/v1/${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${actor}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
        },
        body: JSON.stringify(body),
      })
    const item = state.Ingredients[0]
    const body = { mode: 'add', items: [{ ingredientId: item.id, quantity: 1, note: '' }], batchNote: '' }
    expect((await call('stock-batches', body, 'manager', 'POST', 'a_b')).status).toBe(200)
    expect((await call('stock-batches', body, 'manager_a', 'POST', 'b')).status).toBe(200)
    expect(state.Operations.filter((operation) => operation.action === 'POST stock-batches')).toHaveLength(2)
  })
  it('T67 vẫn nhận khóa cũ thuộc đúng nhân viên', async () => {
    const { call, db } = fixture()
    const item = db().Ingredients[0]
    const body = { mode: 'add', items: [{ ingredientId: item.id, quantity: 1, note: '' }], batchNote: '' }
    expect((await call('stock-batches', body, 'manager', 'POST', 'legacy-key')).status).toBe(200)
    const operation = db().Operations.find((row) => row.action === 'POST stock-batches')
    if (!operation) throw new Error('Thiếu thao tác')
    operation.id = 'manager_legacy-key'
    operation.request = Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(body)))),
    )
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('')
    expect((await call('stock-batches', body, 'manager', 'POST', 'legacy-key')).status).toBe(200)
    expect(db().Operations.filter((row) => row.action === 'POST stock-batches')).toHaveLength(1)
  })
  it('T67 phát lại payload có cùng giá trị khi thứ tự thuộc tính khác nhau', async () => {
    const { call, db } = fixture()
    const item = db().Ingredients[0]
    const first = { mode: 'add', items: [{ ingredientId: item.id, quantity: 1, note: '' }], batchNote: '' }
    const same = { batchNote: '', items: [{ note: '', quantity: 1, ingredientId: item.id }], mode: 'add' }
    expect((await call('stock-batches', first, 'manager', 'POST', 't67-reordered')).status).toBe(200)
    expect((await call('stock-batches', same, 'manager', 'POST', 't67-reordered')).status).toBe(200)
    expect(db().Operations.filter((row) => row.action === 'POST stock-batches')).toHaveLength(1)
  })
  it('có 28 bảng (23 bảng V4 + 5 bảng V2.5) và dữ liệu mẫu hợp lệ', () => {
    const db = databaseSchema.parse(seed(now))
    expect(tableNames).toHaveLength(28)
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
      ['ENOUGH', 'ENOUGH', 'OUT', 'BAD'],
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
        action: 'POST shifts',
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
describe('Sao chép lịch tuần trước', () => {
  it('sao chép nội dung ca, bỏ qua ca đã có và không sao chép đăng ký', async () => {
    const { call, db } = fixture()
    const from = '2026-12-22'
    const sourceDate = addDays(from, -7)
    const source = db().Shifts.find((row) => row.date === sourceDate && row.templateId === 'template-0')
    const schedule = { from, days: 7, copyPreviousWeek: true }
    if (!source) throw new Error('Missing source shift')
    source.name = 'Ca đã chỉnh'
    source.note = 'Chuẩn bị nguyên liệu'
    source.capacity = 6
    source.startsAt = localInstant(sourceDate, '07:15')
    expect((await call('shifts/generate', schedule, 'employee-1')).status).toBe(403)
    expect((await call('shifts/generate', schedule)).status).toBe(200)
    const copied = db().Shifts.find((row) => row.date === from && row.templateId === source.templateId)
    expect(copied).toMatchObject({
      name: source.name,
      note: source.note,
      capacity: 6,
      startsAt: localInstant(from, '07:15'),
    })
    expect(db().ShiftRegistrations.some((row) => row.shiftId === copied?.id)).toBe(false)
    expect(await (await call('shifts/generate', schedule)).json()).toMatchObject({ data: { created: 0 } })
  })
})

describe('REST API và xung đột ghi', () => {
  it('báo cáo lọc theo khoảng ngày, nhân viên và ca; từ chối khoảng không hợp lệ', async () => {
    const { call, db } = fixture()
    const record = db().Attendance.find((x) => x.outAt && x.employeeId === 'employee-1')
    const shift = db().Shifts.find((x) => x.id === record?.shiftId)
    if (!record || !shift) throw new Error('Missing report fixture')
    const query = `from=${shift.date}&to=${shift.date}&employee=${record.employeeId}&shiftId=${shift.id}`
    const response = await call(`dashboard?${query}`)
    expect(response.status).toBe(200)
    const result = (await response.json()) as { data: { hours: number; chart: { date: string }[] } }
    expect(result.data.chart.map((x) => x.date)).toEqual([shift.date])
    expect(result.data.hours).toBe(Math.round(record.minutes / 6) / 10)
    expect((await call('dashboard?from=2026-12-01')).status).toBe(400)
    expect((await call('exports/attendance?from=2026-12-03&to=2026-12-01')).status).toBe(400)
    const exported = await call(`exports/attendance?${query}`)
    expect(exported.status).toBe(200)
    const sheet = strFromU8(
      unzipSync(new Uint8Array(await exported.arrayBuffer()))['xl/worksheets/sheet1.xml'],
    )
    expect(sheet).toContain(record.id)
    const other = db().Attendance.find((x) => x.id !== record.id && x.employeeId !== record.employeeId)
    if (other) expect(sheet).not.toContain(other.id)
  })
  it('dashboard phân biệt chỉ số hôm nay và số ca chưa gửi báo cáo', async () => {
    const { call, db } = fixture()
    const view = (await (await call('workspace')).json()) as { data: Workspace }
    expect(view.data.dashboard?.todayHours).toBeDefined()
    expect(view.data.dashboard?.missingStockReports).toBe(
      db().Shifts.filter(
        (s) =>
          s.date === today &&
          s.startsAt <= now.toISOString() &&
          !db().StockReports.some((r) => r.shiftId === s.id),
      ).length,
    )
    expect(view.data.dashboard?.tasksDone).toBeLessThanOrEqual(view.data.dashboard?.tasksTotal ?? 0)
  })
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
  it('mặc định hủy trong 2 giờ cần duyệt, hủy sớm hơn không cần duyệt', async () => {
    for (const [minutes, expected] of [
      [60, 'PENDING'],
      [180, undefined],
    ] as const) {
      const { call, db, setClock } = fixture()
      const shift = db().Shifts.find((s) => s.id === `${today}-0`)
      const reg = db().ShiftRegistrations.find(
        (r) => r.shiftId === shift?.id && r.employeeId === 'employee-1',
      )
      if (!shift || !reg) throw new Error('Missing registration')
      db().Settings[0].lateCancelHours = undefined
      setClock(new Date(Date.parse(shift.startsAt) - minutes * 60000))
      expect(
        (await call('shift-registrations', { shiftId: shift.id, cancel: true }, 'employee-1')).status,
      ).toBe(200)
      expect(db().ShiftRegistrations.find((x) => x.id === reg.id)?.cancelStatus).toBe(expected)
    }
  })
  it('hủy ca sát giờ cần duyệt và chỉ đôn danh sách chờ sau khi duyệt', async () => {
    const { call, db, setClock } = fixture()
    const shiftId = `${today}-0`
    const shift = db().Shifts.find((x) => x.id === shiftId)
    const registration = db().ShiftRegistrations.find(
      (x) => x.shiftId === shiftId && x.employeeId === 'employee-1',
    )
    if (!shift || !registration) throw new Error('Missing registration')
    db().Settings[0].lateCancelHours = 24
    db().ShiftRegistrations = db().ShiftRegistrations.filter(
      (r) =>
        r.employeeId !== 'employee-12' ||
        !db().Shifts.some((other) => other.id === r.shiftId && overlap(other, shift)),
    )
    db().ShiftRegistrations.push({
      ...registration,
      id: 'waiting-for-cancel',
      employeeId: 'employee-12',
      status: 'WAITING',
    })
    setClock(new Date(Date.parse(shift.startsAt) - 60 * 60000))
    expect((await call('shift-registrations', { shiftId, cancel: true }, 'employee-1')).status).toBe(200)
    const requested = db().ShiftRegistrations.find((x) => x.id === registration.id)
    expect(requested).toMatchObject({ status: 'CONFIRMED', cancelStatus: 'PENDING' })
    expect(db().ShiftRegistrations.find((r) => r.id === 'waiting-for-cancel')?.status).toBe('WAITING')
    if (!requested) throw new Error('Missing cancellation request')
    expect(
      (
        await call(
          `shift-registrations/${requested.id}`,
          { version: requested.version, status: 'APPROVED' },
          'employee-1',
          'PATCH',
        )
      ).status,
    ).toBe(403)
    expect(
      (
        await call(
          `shift-registrations/${requested.id}`,
          { version: requested.version, status: 'APPROVED' },
          'manager',
          'PATCH',
        )
      ).status,
    ).toBe(200)
    expect(db().ShiftRegistrations.find((x) => x.id === registration.id)).toMatchObject({
      status: 'CANCELLED',
      cancelStatus: 'APPROVED',
    })
    expect(db().ShiftRegistrations.find((r) => r.id === 'waiting-for-cancel')?.status).toBe('CONFIRMED')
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
  it('tạo lịch theo ngày áp dụng và cửa sổ đăng ký riêng của mẫu ca', async () => {
    const { call, db } = fixture()
    const template = db().ShiftTemplates.find((x) => x.id === 'template-0')
    if (!template) throw new Error('Missing template')
    expect(
      (
        await call(
          `shift-templates/${template.id}`,
          { ...template, weekdays: [1, 3], registrationDays: 3, closeBeforeMinutes: 60 },
          'owner',
          'PATCH',
        )
      ).status,
    ).toBe(200)
    expect((await call('shifts/generate', { from: '2026-12-21', days: 7 }, 'owner')).status).toBe(200)
    const shifts = db().Shifts.filter((x) => x.templateId === template.id && x.date >= '2026-12-21')
    expect(shifts.map((x) => x.date)).toEqual(['2026-12-21', '2026-12-23'])
    expect(shifts[0].opensAt).toBe(localInstant('2026-12-18', '00:00'))
    expect(Date.parse(shifts[0].startsAt) - Date.parse(shifts[0].closesAt)).toBe(3600000)
  })
  it('đăng ký nhiều ca trong một yêu cầu và không ghi dở nếu có ca lỗi', async () => {
    const { call, db } = fixture()
    const first = `${future}-0`,
      second = `${future}-1`
    db().ShiftRegistrations = db().ShiftRegistrations.filter(
      (r) => r.employeeId !== 'employee-1' || ![first, second].includes(r.shiftId),
    )
    expect(
      (await call('shift-registrations/bulk', { shiftIds: [first, 'unknown'] }, 'employee-1')).status,
    ).toBe(404)
    expect(db().ShiftRegistrations.some((r) => r.employeeId === 'employee-1' && r.shiftId === first)).toBe(
      false,
    )
    expect((await call('shift-registrations/bulk', { shiftIds: [first, second] }, 'employee-1')).status).toBe(
      200,
    )
    expect(
      db().ShiftRegistrations.filter(
        (r) =>
          r.employeeId === 'employee-1' && [first, second].includes(r.shiftId) && r.status === 'CONFIRMED',
      ),
    ).toHaveLength(2)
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
  it('cho gửi và duyệt yêu cầu khi quên chấm công vào hoặc ra', async () => {
    const { call, db } = fixture()
    const shiftId = `${today}-0`
    db().Attendance = db().Attendance.filter((a) => !(a.shiftId === shiftId && a.employeeId === 'employee-1'))
    const request = {
      shiftId,
      inAt: '2026-12-04T01:00:00.000Z',
      outAt: '2026-12-04T03:00:00.000Z',
      breakMinutes: 0,
      reason: 'Quên chấm công',
    }
    expect((await call('attendance-requests', request, 'employee-1')).status).toBe(200)
    const row = db().AttendanceRequests.find((x) => x.shiftId === shiftId && x.employeeId === 'employee-1')
    if (!row) throw new Error('Missing request')
    expect(
      (
        await call(
          `attendance-requests/${row.id}`,
          { version: row.version, status: 'APPROVED' },
          'manager',
          'PATCH',
        )
      ).status,
    ).toBe(200)
    expect(db().Attendance.find((x) => x.shiftId === shiftId && x.employeeId === 'employee-1')?.minutes).toBe(
      120,
    )
  })
  it('yêu cầu nhân viên cuối ca ghi lý do khi còn checklist và báo quản lý', async () => {
    const { call, db, setClock } = fixture()
    const shiftId = `${today}-0`
    db().Attendance = db().Attendance.filter((a) => a.shiftId !== shiftId)
    db().ChecklistResults = db().ChecklistResults.filter((r) => r.shiftId !== shiftId)
    expect((await call('attendance-events', { shiftId, action: 'in' }, 'employee-1')).status).toBe(200)
    setClock(new Date('2026-12-04T04:00:00.000Z'))
    expect((await call('attendance-events', { shiftId, action: 'out' }, 'employee-1')).status).toBe(409)
    expect(
      (
        await call(
          'attendance-events',
          { shiftId, action: 'out', outstandingReason: 'Thiếu dụng cụ' },
          'employee-1',
        )
      ).status,
    ).toBe(200)
    expect(db().Attendance.find((a) => a.shiftId === shiftId)?.outstandingReason).toBe('Thiếu dụng cụ')
    expect(
      db().Notifications.some((n) => n.title === 'Công việc tồn đọng' && n.body.includes('Thiếu dụng cụ')),
    ).toBe(true)
  })
  it('kỳ lương chờ xác nhận vẫn tính lại và chỉ khóa sau khi được xác nhận', async () => {
    const { call, db } = fixture()
    const period = db().PayrollPeriods.find((x) => x.status === 'ESTIMATED')
    if (!period) throw new Error('Missing period')
    expect(
      (
        await call(
          `payroll-periods/${period.id}`,
          { version: period.version, status: 'PENDING' },
          'owner',
          'PATCH',
        )
      ).status,
    ).toBe(200)
    expect(db().PayrollPeriods.find((x) => x.id === period.id)?.status).toBe('PENDING')
    const view = (await (await call('workspace')).json()) as { data: Workspace }
    expect(view.data.payroll.some((x: { periodId: string }) => x.periodId === period.id)).toBe(true)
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
  it('báo việc checklist quá hạn theo giờ đặt riêng và không nhắc lặp', () => {
    const db = seed(now)
    const shift = db.Shifts.find((x) => x.id === `${today}-0`)
    const item = db.ChecklistItems.find((x) => x.id === 'item-0-1')
    if (!shift || !item) throw new Error('Missing shift or checklist')
    item.dueTime = '09:00'
    db.ChecklistResults = db.ChecklistResults.filter((x) => x.shiftId !== shift.id || x.itemId !== item.id)
    runJobs(db, now)
    const reminders = db.Notifications.filter(
      (x) => x.title === 'Công việc quá hạn' && x.body.includes(item.name),
    ).length
    expect(reminders).toBeGreaterThan(0)
    runJobs(db, now)
    expect(
      db.Notifications.filter((x) => x.title === 'Công việc quá hạn' && x.body.includes(item.name)),
    ).toHaveLength(reminders)
  })
  it('cấu hình kiểm duyệt riêng từng công việc checklist', async () => {
    const { call, db } = fixture()
    const template = db().ChecklistTemplates.find((x) => x.id === 'check-0')
    if (!template) throw new Error('Missing checklist')
    const items = db().ChecklistItems.filter((x) => x.checklistId === template.id)
    expect(
      (
        await call(
          `checklists/${template.id}`,
          {
            name: template.name,
            templateId: template.templateId,
            version: template.version,
            items: items.map((x) => x.name),
            reviewItems: [items[1].name],
            dueItems: [{ name: items[1].name, dueTime: '10:00' }],
          },
          'owner',
          'PATCH',
        )
      ).status,
    ).toBe(200)
    expect(db().ChecklistItems.find((x) => x.id === items[1].id)?.requiresReview).toBe(true)
    expect(db().ChecklistItems.find((x) => x.id === items[0].id)?.requiresReview).toBe(false)
    expect(db().ChecklistItems.find((x) => x.id === items[1].id)?.dueTime).toBe('10:00')
    expect(
      (
        await call(
          'checklist-results',
          { shiftId: `${today}-0`, itemId: items[1].id, status: 'DONE', note: '' },
          'employee-1',
        )
      ).status,
    ).toBe(200)
    expect(
      db().ChecklistResults.find((x) => x.shiftId === `${today}-0` && x.itemId === items[1].id)?.status,
    ).toBe('REVIEW')
  })
  it('chỉ quản lý mới duyệt checklist cần kiểm tra và có thể yêu cầu làm lại', async () => {
    const { call, db } = fixture()
    const shiftId = `${today}-0`
    const itemId = 'item-0-1'
    const template = db().ChecklistTemplates.find((x) => x.id === 'check-0')
    if (!template) throw new Error('Missing checklist')
    template.requiresReview = true
    db().ChecklistResults = db().ChecklistResults.filter((x) => x.shiftId !== shiftId || x.itemId !== itemId)
    expect(
      (await call('checklist-results', { shiftId, itemId, status: 'DONE', note: '' }, 'employee-1')).status,
    ).toBe(200)
    let result = db().ChecklistResults.find((x) => x.shiftId === shiftId && x.itemId === itemId)
    if (!result) throw new Error('Missing checklist result')
    expect(result.status).toBe('REVIEW')
    expect(
      (
        await call(
          `checklist-results/${result.id}`,
          { version: result.version, status: 'DONE' },
          'employee-1',
          'PATCH',
        )
      ).status,
    ).toBe(403)
    expect(
      (
        await call(
          `checklist-results/${result.id}`,
          { version: result.version, status: 'REWORK' },
          'manager',
          'PATCH',
        )
      ).status,
    ).toBe(200)
    expect(
      (await call('checklist-results', { shiftId, itemId, status: 'DONE', note: '' }, 'employee-1')).status,
    ).toBe(200)
    result = db().ChecklistResults.find((x) => x.shiftId === shiftId && x.itemId === itemId)
    if (!result) throw new Error('Missing checklist result')
    expect(result.status).toBe('REVIEW')
    expect(
      (
        await call(
          `checklist-results/${result.id}`,
          { version: result.version, status: 'DONE' },
          'manager',
          'PATCH',
        )
      ).status,
    ).toBe(200)
    expect(db().ChecklistResults.find((x) => x.id === result.id)?.status).toBe('DONE')
  })
  it('danh mục nguyên liệu được sắp theo thứ tự quản lý thiết lập', async () => {
    const { call, db } = fixture()
    const first = db().Ingredients[0]
    const second = db().Ingredients[1]
    expect((await call(`ingredients/${first.id}`, { ...first, order: 20 }, 'owner', 'PATCH')).status).toBe(
      200,
    )
    expect((await call(`ingredients/${second.id}`, { ...second, order: 1 }, 'owner', 'PATCH')).status).toBe(
      200,
    )
    const view = (await (await call('workspace')).json()) as { data: Workspace }
    const items = view.data.ingredients as { id: string }[]
    expect(items.findIndex((x) => x.id === second.id)).toBeLessThan(items.findIndex((x) => x.id === first.id))
  })
  it('lưu trạng thái số lượng và chất lượng nguyên liệu độc lập', async () => {
    const { call, db } = fixture()
    const shiftId = `${today}-0`
    const items = db().Ingredients.map((x, i) => ({
      ingredientId: x.id,
      quantity: i === 0 ? 0 : 9,
      good: i !== 0,
      note: '',
    }))
    expect((await call('stock-reports', { shiftId, items }, 'employee-1')).status).toBe(200)
    const report = db().StockReports.find((x) => x.shiftId === shiftId)
    const detail = db().StockReportDetails.find(
      (x) => x.reportId === report?.id && x.ingredientId === items[0].ingredientId,
    )
    expect(detail).toMatchObject({ quantityStatus: 'OUT', good: false })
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

    // GPS accuracy must be available and within the configured limit.
    state.Settings[0].gpsAccuracy = 40
    expect(
      (
        await postIn({
          shiftId: shift.id,
          action: 'in',
          location: { latitude: 10.7769, longitude: 106.7009 },
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await postIn({
          shiftId: shift.id,
          action: 'in',
          location: { latitude: 10.7769, longitude: 106.7009, accuracy: 41 },
        })
      ).status,
    ).toBe(403)

    // Valid window + IP + GPS -> 200
    expect(
      (
        await postIn({
          shiftId: shift.id,
          action: 'in',
          location: { latitude: 10.7769, longitude: 106.7009, accuracy: 40 },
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
  it('lưu hồ sơ và trạng thái nghỉ việc đồng thời giữ lịch sử', async () => {
    const { call, db } = fixture()
    const emp = db().Employees.find((e) => e.id === 'employee-1')
    if (!emp) throw new Error('Missing employee')
    const previous = db().Attendance.filter((a) => a.employeeId === emp.id).length
    expect(
      (
        await call(
          `employees/${emp.id}`,
          { ...emp, active: false, employmentStatus: 'LEFT', startedOn: '2025-01-02', notes: 'Nghỉ việc' },
          'owner',
          'PATCH',
        )
      ).status,
    ).toBe(200)
    expect(db().Employees.find((e) => e.id === emp.id)).toMatchObject({
      active: false,
      employmentStatus: 'LEFT',
      startedOn: '2025-01-02',
      notes: 'Nghỉ việc',
    })
    expect(db().Attendance.filter((a) => a.employeeId === emp.id)).toHaveLength(previous)
    expect((await call('workspace', undefined, 'employee-1')).status).toBe(403)
  })
  it('chủ quán tạo chức vụ tùy chỉnh và phân quyền, quản lý không được tự nâng quyền', async () => {
    const { call, db } = fixture()
    expect(
      (
        await call(
          'roles',
          { code: 'SHIFT_LEAD', name: 'Ca trưởng', permissions: ['work', 'work.review'] },
          'manager',
        )
      ).status,
    ).toBe(403)
    expect(
      (
        await call(
          'roles',
          { code: 'SHIFT_LEAD', name: 'Ca trưởng', permissions: ['work', 'work.review'] },
          'owner',
        )
      ).status,
    ).toBe(200)
    const emp = db().Employees.find((e) => e.id === 'employee-1')
    if (!emp) throw new Error('Missing employee')
    expect(
      (await call(`employees/${emp.id}`, { ...emp, role: 'SHIFT_LEAD' }, 'manager', 'PATCH')).status,
    ).toBe(403)
    expect((await call(`employees/${emp.id}`, { ...emp, role: 'SHIFT_LEAD' }, 'owner', 'PATCH')).status).toBe(
      200,
    )
    expect(
      (
        await call(
          'ingredients',
          { name: 'Trà', group: 'Trà', unit: 'kg', minimum: 1, active: true },
          'employee-1',
        )
      ).status,
    ).toBe(403)
    expect((await call('workspace', undefined, 'employee-1')).status).toBe(200)
  })
  it('phân biệt quyền xem và sửa nhân viên tại backend', async () => {
    const { call, db } = fixture()
    expect((await call('roles/MANAGER', { permissions: ['employees'] }, 'owner', 'PATCH')).status).toBe(200)
    expect((await call('employees', undefined, 'manager')).status).toBe(200)
    expect(
      (
        await call(
          'employees',
          { name: 'Thử', email: 'test@example.com', phone: '', role: 'EMPLOYEE', active: true },
          'manager',
        )
      ).status,
    ).toBe(403)
    expect(
      (await call('roles/MANAGER', { permissions: ['employees', 'employees.create'] }, 'owner', 'PATCH'))
        .status,
    ).toBe(200)
    expect(
      (
        await call(
          'employees',
          { name: 'Thử', email: 'test@example.com', phone: '', role: 'EMPLOYEE', active: true },
          'manager',
        )
      ).status,
    ).toBe(200)
    expect(db().Employees.some((x) => x.email === 'test@example.com')).toBe(true)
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

  it('mặc định GPS 50m, thông báo bất thường, REVIEW không chặn check-out và ngưỡng check-in cấu hình', async () => {
    const { call, db, setClock } = fixture()
    expect(db().Settings[0]?.radius).toBe(50)

    const shiftId = `${today}-0`
    const shift = db().Shifts.find((s) => s.id === shiftId)
    if (!shift) throw new Error('Missing shift')
    db().Attendance = db().Attendance.filter((a) => a.shiftId !== shiftId)
    db().ChecklistResults = []
    for (const item of db().ChecklistItems.filter((i) => i.checklistId === 'check-0')) {
      db().ChecklistResults.push({
        id: `rev_${item.id}`,
        version: 1,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        shiftId,
        itemId: item.id,
        employeeId: 'employee-1',
        status: 'REVIEW',
        note: '',
      })
    }
    setClock(new Date(Date.parse(shift.startsAt) + 20 * 60000))
    expect((await call('attendance-events', { shiftId, action: 'in' }, 'employee-1')).status).toBe(200)
    expect(
      db().Notifications.some((n) => n.employeeId === 'employee-1' && n.title === 'Chấm công muộn'),
    ).toBe(true)
    expect(
      db().Notifications.some((n) => n.employeeId === 'manager' && n.title === 'Chấm công bất thường'),
    ).toBe(true)
    // REVIEW items count as submitted, so last employee can check out without outstandingReason
    setClock(new Date(Date.parse(shift.endsAt) - 10 * 60000))
    expect((await call('attendance-events', { shiftId, action: 'out' }, 'employee-1')).status).toBe(200)
    expect(
      db().Notifications.some((n) => n.employeeId === 'employee-1' && n.title === 'Chấm công về sớm'),
    ).toBe(true)
  })

  it('phân quyền settings.roles không tự nâng quyền, settings.backup, mã NV tự động và thu hồi phiên', async () => {
    const { call, db } = fixture()
    expect(db().Employees[0]?.code).toBe('NV001')
    expect(
      (
        await call(
          'roles/MANAGER',
          {
            permissions: [
              'employees',
              'employees.create',
              'employees.lock',
              'settings',
              'settings.roles',
              'work',
            ],
          },
          'owner',
          'PATCH',
        )
      ).status,
    ).toBe(200)
    // Manager with settings.roles can create a role with subset of their own permissions, but not payroll!
    expect(
      (await call('roles', { code: 'CASHIER', name: 'Thu ngân', permissions: ['work'] }, 'manager')).status,
    ).toBe(200)
    expect(
      (await call('roles', { code: 'SUPER', name: 'Siêu quản lý', permissions: ['payroll'] }, 'manager'))
        .status,
    ).toBe(403)
    expect((await call('roles/MANAGER', { permissions: ['work'] }, 'manager', 'PATCH')).status).toBe(403)

    // Auto employee code & lock triggers sessionRevokedAt + deactivates devices
    const created = await call(
      'employees',
      { name: 'Nhân viên mới', email: 'newstaff@cungtea.vn', phone: '0909', role: 'EMPLOYEE', active: true },
      'manager',
    )
    expect(created.status).toBe(200)
    const createdJson = (await created.json()) as { data: Tables['Employees'][number] }
    expect(createdJson.data.code).toBe('NV016')

    expect(
      (await call('devices', { label: 'iPhone', token: 'tok-emp1', active: true }, 'employee-1')).status,
    ).toBe(200)
    expect((await call('sessions/revoke', { employeeId: 'employee-1' }, 'manager')).status).toBe(200)
    expect(db().Employees.find((e) => e.id === 'employee-1')?.sessionRevokedAt).toBeDefined()
    expect(db().Devices.find((d) => d.employeeId === 'employee-1')?.active).toBe(false)

    // Backup permission
    expect((await call('exports/backup', undefined, 'manager')).status).toBe(403)
    expect(
      (await call('roles/MANAGER', { permissions: ['settings', 'settings.backup'] }, 'owner', 'PATCH'))
        .status,
    ).toBe(200)
    expect((await call('exports/backup', undefined, 'manager')).status).toBe(200)
  })

  it('uploads ảnh minh chứng, checklist requiresPhoto/order, ca allowedRoles, báo cáo M10 và Excel', async () => {
    const { call, db } = fixture()
    const uploadRes = await call(
      'uploads',
      { filename: 'proof.png', contentType: 'image/png', data: 'iVBORw0KGgo=' },
      'employee-1',
    )
    expect(uploadRes.status).toBe(200)
    const uploaded = (await uploadRes.json()) as { data: { id: string; url: string } }
    expect(uploaded.data.url).toMatch(/^\/api\/v1\/uploads\//)
    expect((await call(`uploads/${uploaded.data.id}`)).status).toBe(200)

    const tpl = db().ChecklistTemplates[0]
    expect(
      (
        await call(
          `checklists/${tpl.id}`,
          {
            name: tpl.name,
            templateId: tpl.templateId,
            version: tpl.version,
            items: ['Bước 2', 'Bước 1'],
            itemConfigs: [
              { name: 'Bước 2', requiresPhoto: true, requiresReview: true, dueTime: '09:00' },
              { name: 'Bước 1', requiresPhoto: false },
            ],
          },
          'owner',
          'PATCH',
        )
      ).status,
    ).toBe(200)
    const step2 = db().ChecklistItems.find((x) => x.checklistId === tpl.id && x.name === 'Bước 2')
    expect(step2?.order).toBe(1)
    expect(
      (
        await call(
          'checklist-results',
          { shiftId: `${today}-0`, itemId: step2?.id, status: 'DONE', note: '' },
          'employee-1',
        )
      ).status,
    ).toBe(409)
    expect(
      (
        await call(
          'checklist-results',
          {
            shiftId: `${today}-0`,
            itemId: step2?.id,
            status: 'DONE',
            note: '',
            evidenceUrl: uploaded.data.url,
          },
          'employee-1',
        )
      ).status,
    ).toBe(200)

    // Template registration window validation & allowedRoles
    expect(
      (
        await call(
          'shift-templates',
          {
            name: 'Ca lỗi',
            start: '08:00',
            end: '12:00',
            capacity: 2,
            active: true,
            registrationDays: 1,
            closeBeforeMinutes: 3000,
          },
          'owner',
        )
      ).status,
    ).toBe(409)

    const mgrShiftTpl = db().ShiftTemplates[2]
    expect(
      (
        await call(
          `shift-templates/${mgrShiftTpl.id}`,
          { ...mgrShiftTpl, allowedRoles: ['MANAGER'] },
          'owner',
          'PATCH',
        )
      ).status,
    ).toBe(200)
    const restrictedShift = db().Shifts.find((s) => s.date === future && s.templateId === mgrShiftTpl.id)
    expect((await call('shift-registrations', { shiftId: restrictedShift?.id }, 'employee-1')).status).toBe(
      403,
    )

    // Dashboard M10 analytics & Excel checklist/summary exports
    const dashRes = (await (await call('dashboard?days=7', undefined, 'owner')).json()) as {
      data: {
        analytics?: {
          employees: unknown
          shifts: unknown
          attendance: unknown
          payroll: unknown
          checklist: unknown
          stock: unknown
        }
      }
    }
    expect(dashRes.data.analytics).toMatchObject({
      employees: expect.any(Object),
      shifts: expect.any(Object),
      attendance: expect.any(Object),
      payroll: expect.any(Object),
      checklist: expect.any(Object),
      stock: expect.any(Object),
    })
    expect(
      (await call('exports/checklist?days=7', undefined, 'owner')).headers.get('Content-Type'),
    ).toContain('spreadsheetml.sheet')
    expect((await call('exports/summary?days=7', undefined, 'owner')).headers.get('Content-Type')).toContain(
      'spreadsheetml.sheet',
    )
  })

  it('thêm, sửa, xóa mềm và khôi phục mẫu checklist với kiểm tra quyền và version', async () => {
    const { call, db } = fixture()
    const shift = db().Shifts.find((s) => s.date === today && s.templateId === 'template-0')
    if (!shift) throw new Error('Missing shift')

    const createdRes = await call(
      'checklists',
      {
        name: 'Checklist mở ca test',
        templateId: 'template-0',
        items: ['Kiểm tra máy pha', 'Lau quầy thu ngân'],
      },
      'owner',
    )
    expect(createdRes.status).toBe(200)
    const created = ((await createdRes.json()) as { data: { id: string; version: number } }).data
    expect(
      db().AuditLogs.some((log) => log.subject === created.id && log.detail.includes('Tạo mẫu checklist')),
    ).toBe(true)

    const updatedRes = await call(
      `checklists/${created.id}`,
      {
        name: 'Checklist mở ca đã sửa',
        templateId: 'template-0',
        version: created.version,
        items: ['Kiểm tra máy pha'],
      },
      'owner',
      'PATCH',
    )
    expect(updatedRes.status).toBe(200)
    const updated = ((await updatedRes.json()) as { data: { id: string; version: number } }).data
    expect(db().ChecklistItems.filter((i) => i.checklistId === created.id && i.active).length).toBe(1)

    const taskItem = db().ChecklistItems.find((i) => i.checklistId === created.id && i.active)
    if (!taskItem) throw new Error('Missing checklist item')
    expect(
      (
        await call(
          'checklist-results',
          { shiftId: shift.id, itemId: taskItem.id, status: 'DONE', note: 'Đã xong' },
          'employee-1',
        )
      ).status,
    ).toBe(200)

    expect(
      (await call(`checklists/${created.id}`, { version: updated.version }, 'employee-1', 'DELETE')).status,
    ).toBe(403)
    expect((await call(`checklists/${created.id}`, { version: 999 }, 'owner', 'DELETE')).status).toBe(409)

    const delRes = await call(`checklists/${created.id}`, { version: updated.version }, 'owner', 'DELETE')
    expect(delRes.status).toBe(200)
    const deleted = ((await delRes.json()) as { data: { id: string; version: number; active: boolean } }).data
    expect(deleted.active).toBe(false)
    expect(tasksFor(db(), shift).some((i) => i.checklistId === created.id)).toBe(false)
    expect(db().ChecklistResults.some((r) => r.shiftId === shift.id && r.itemId === taskItem.id)).toBe(true)
    expect(
      db().AuditLogs.some((log) => log.subject === created.id && log.detail.includes('Xóa mẫu checklist')),
    ).toBe(true)

    const restoreRes = await call(
      `checklists/${created.id}`,
      { version: deleted.version, active: true },
      'owner',
      'PATCH',
    )
    expect(restoreRes.status).toBe(200)
    expect(tasksFor(db(), shift).some((i) => i.checklistId === created.id)).toBe(true)
    expect(
      db().AuditLogs.some(
        (log) => log.subject === created.id && log.detail.includes('Khôi phục mẫu checklist'),
      ),
    ).toBe(true)
  })

  it('cho phép tạo, sửa, xóa việc riêng theo một ngày cụ thể mà không áp dụng sang ngày khác', async () => {
    const { call, db } = fixture()
    const todayShift = db().Shifts.find((s) => s.date === today && s.templateId === 'template-0')
    const tomorrow = addDays(today, 1)
    const tomorrowShift = db().Shifts.find((s) => s.date === tomorrow && s.templateId === 'template-0')
    if (!todayShift || !tomorrowShift) throw new Error('Missing seeded shifts')

    // Việc riêng ngày bắt buộc phải có đúng một ngày áp dụng (applyFrom === applyTo)
    expect(
      (
        await call(
          'checklists',
          {
            name: 'Việc thiếu ngày',
            templateId: 'template-0',
            daily: true,
            items: ['Việc thiếu ngày'],
          },
          'owner',
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await call(
          'checklists',
          {
            name: 'Việc nhiều ngày',
            templateId: 'template-0',
            daily: true,
            applyFrom: today,
            applyTo: tomorrow,
            items: ['Việc nhiều ngày'],
          },
          'owner',
        )
      ).status,
    ).toBe(400)

    const createRes = await call(
      'checklists',
      {
        name: 'Lau tủ bánh riêng hôm nay',
        templateId: 'template-0',
        daily: true,
        applyFrom: today,
        applyTo: today,
        assignedEmployeeId: 'employee-1',
        requiresReview: true,
        items: ['Lau tủ bánh riêng hôm nay'],
        itemConfigs: [
          {
            name: 'Lau tủ bánh riêng hôm nay',
            dueTime: '10:30',
            instructions: 'Dùng khăn sạch lau kỹ 2 tầng kính',
            requiresReview: true,
          },
        ],
      },
      'owner',
    )
    expect(createRes.status).toBe(200)
    const daily = ((await createRes.json()) as { data: Tables['ChecklistTemplates'][number] }).data
    expect(isDailyChecklist(daily)).toBe(true)
    expect(daily.applyFrom).toBe(today)
    expect(daily.applyTo).toBe(today)
    expect(
      db().AuditLogs.some((log) => log.subject === daily.id && log.detail.includes('Tạo việc riêng ngày')),
    ).toBe(true)

    // Chỉ áp dụng cho đúng ngày hôm đó và đúng nhân viên được giao, không áp dụng sang ngày khác
    expect(tasksFor(db(), todayShift, 'employee-1').some((i) => i.checklistId === daily.id)).toBe(true)
    expect(tasksFor(db(), todayShift, 'employee-2').some((i) => i.checklistId === daily.id)).toBe(false)
    expect(tasksFor(db(), tomorrowShift, 'employee-1').some((i) => i.checklistId === daily.id)).toBe(false)
    // Mẫu checklist chung vẫn hoạt động bình thường ở cả hai ngày
    expect(tasksFor(db(), tomorrowShift).some((i) => i.checklistId === 'check-0')).toBe(true)

    const dailyItem = db().ChecklistItems.find((i) => i.checklistId === daily.id && i.active)
    if (!dailyItem) throw new Error('Missing daily checklist item')

    // Nhân viên được giao có thể hoàn thành việc riêng ngày
    const doneRes = await call(
      'checklist-results',
      { shiftId: todayShift.id, itemId: dailyItem.id, status: 'DONE', note: 'Đã lau sạch' },
      'employee-1',
    )
    expect(doneRes.status).toBe(200)

    // Sửa việc riêng ngày vẫn bị chặn nếu mở rộng sang nhiều ngày
    expect(
      (
        await call(
          `checklists/${daily.id}`,
          {
            name: 'Lau tủ bánh',
            templateId: 'template-0',
            applyFrom: today,
            applyTo: tomorrow,
            items: ['Lau tủ bánh'],
            version: daily.version,
          },
          'owner',
          'PATCH',
        )
      ).status,
    ).toBe(400)

    const patchRes = await call(
      `checklists/${daily.id}`,
      {
        name: 'Lau tủ bánh & quầy lạnh',
        templateId: 'template-0',
        applyFrom: today,
        applyTo: today,
        items: ['Lau tủ bánh & quầy lạnh'],
        version: daily.version,
      },
      'owner',
      'PATCH',
    )
    expect(patchRes.status).toBe(200)
    const patched = ((await patchRes.json()) as { data: Tables['ChecklistTemplates'][number] }).data

    const delRes = await call(`checklists/${daily.id}`, { version: patched.version }, 'owner', 'DELETE')
    expect(delRes.status).toBe(200)
    expect(tasksFor(db(), todayShift).some((i) => i.checklistId === daily.id)).toBe(false)
    expect(
      db().AuditLogs.some((log) => log.subject === daily.id && log.detail.includes('Xóa việc riêng ngày')),
    ).toBe(true)
  })

  it('tự động lặp lịch tuần cuốn chiếu, cho phép quản lý sửa nội dung ca và xóa ca không bị tạo lại', async () => {
    const { call, db } = fixture()
    const targetDate = addDays(today, 18)
    expect(db().Shifts.some((s) => s.date === targetDate)).toBe(false)

    // Chạy runJobs trên ngày không phải thứ Hai vẫn tự động sinh lịch cuốn chiếu 21 ngày tới
    runJobs(db(), now, false)
    expect(db().Shifts.some((s) => s.date === targetDate)).toBe(true)
    expect(runJobs(db(), now, false).count).toBe(0)

    const targetShift = db().Shifts.find((s) => s.date === targetDate && s.templateId === 'template-0')
    if (!targetShift) throw new Error('Missing generated shift')

    // Nhân viên không được sửa hoặc xóa ca
    expect(
      (
        await call(
          `shifts/${targetShift.id}`,
          {
            templateId: targetShift.templateId,
            date: targetShift.date,
            name: 'Ca hack',
            start: '09:00',
            end: '13:00',
            capacity: 5,
            version: targetShift.version,
          },
          'employee-1',
          'PATCH',
        )
      ).status,
    ).toBe(403)

    // Quản lý sửa tên, giờ, số người và ghi chú riêng của ca
    const patchRes = await call(
      `shifts/${targetShift.id}`,
      {
        templateId: targetShift.templateId,
        date: targetShift.date,
        name: 'Ca sáng tăng cường',
        start: '07:30',
        end: '12:30',
        capacity: 6,
        note: 'Đông khách cuối tuần',
        version: targetShift.version,
      },
      'manager',
      'PATCH',
    )
    expect(patchRes.status).toBe(200)
    const patched = ((await patchRes.json()) as { data: Tables['Shifts'][number] }).data
    expect(patched.name).toBe('Ca sáng tăng cường')
    expect(patched.capacity).toBe(6)
    expect(patched.note).toBe('Đông khách cuối tuần')
    expect(patched.startsAt).toBe(localInstant(targetDate, '07:30'))
    expect(patched.endsAt).toBe(localInstant(targetDate, '12:30'))

    // Chạy lại runJobs không ghi đè ca đã tùy chỉnh
    runJobs(db(), now, true)
    expect(db().Shifts.find((s) => s.id === targetShift.id)?.name).toBe('Ca sáng tăng cường')

    // Tạo mẫu ca lặp mới tự động sinh sẵn 14 ngày tới
    const tplRes = await call(
      'shift-templates',
      {
        name: 'Ca gãy chiều',
        start: '14:00',
        end: '18:00',
        capacity: 2,
        active: true,
        autoRepeat: true,
      },
      'owner',
    )
    expect(tplRes.status).toBe(200)
    const newTpl = ((await tplRes.json()) as { data: { id: string } }).data
    expect(db().Shifts.some((s) => s.templateId === newTpl.id && s.date === addDays(today, 10))).toBe(true)

    // Xóa ca đơn lẻ: hủy đăng ký + gửi thông báo + không bị auto-schedule tạo lại
    expect(
      (await call('shift-registrations', { shiftId: targetShift.id, employeeId: 'employee-1' }, 'owner'))
        .status,
    ).toBe(200)
    const delRes = await call(`shifts/${targetShift.id}`, { version: patched.version }, 'manager', 'DELETE')
    expect(delRes.status).toBe(200)
    const deletedRow = db().Shifts.find((s) => s.id === targetShift.id)
    expect(deletedRow?.deletedAt).toBeTruthy()
    expect(
      db().Notifications.some((n) => n.employeeId === 'employee-1' && n.title === 'Ca làm đã bị hủy'),
    ).toBe(true)
    runJobs(db(), now, true)
    expect(
      db().Shifts.filter(
        (s) => !s.deletedAt && s.date === targetShift.date && s.templateId === targetShift.templateId,
      ),
    ).toHaveLength(0)

    // Ca đã có dữ liệu chấm công không thể xóa
    const attendedShift = db().Shifts.find((s) => db().Attendance.some((a) => a.shiftId === s.id))
    if (!attendedShift) throw new Error('Missing attended shift')
    expect(
      (await call(`shifts/${attendedShift.id}`, { version: attendedShift.version }, 'owner', 'DELETE'))
        .status,
    ).toBe(409)
  })

  it('kiểm toán phân quyền V2.0: manager mặc định đồng bộ, ẩn lương khi không có quyền payroll, và chặn nhân viên', async () => {
    const { call, db } = fixture()

    // 1. Seeded MANAGER có settings, settings.roles, settings.backup đều false
    for (const key of ['settings', 'settings.roles', 'settings.backup'] as const) {
      const perm = db().Permissions.find((p) => p.role === 'MANAGER' && p.key === key)
      expect(perm?.enabled).toBe(false)
    }

    // 2. Role có reports=true nhưng payroll=false không được thấy lương trong dashboard, workspace và exports/summary
    const payrollPerm = db().Permissions.find((p) => p.role === 'MANAGER' && p.key === 'payroll')
    if (!payrollPerm) throw new Error('Missing manager payroll permission')
    payrollPerm.enabled = false

    const wsRes = await call('workspace', undefined, 'manager')
    expect(wsRes.status).toBe(200)
    const ws = ((await wsRes.json()) as { data: Workspace }).data
    expect(ws.dashboard).toBeDefined()
    expect(ws.dashboard?.payroll).toBe(0)
    expect(ws.dashboard?.todayPayroll).toBe(0)
    expect(ws.dashboard?.analytics?.payroll.total).toBe(0)
    expect(ws.dashboard?.analytics?.payroll.byEmployee).toEqual([])

    const dashRes = await call('dashboard?days=7', undefined, 'manager')
    expect(dashRes.status).toBe(200)
    const dash = ((await dashRes.json()) as { data: NonNullable<Workspace['dashboard']> }).data
    expect(dash.payroll).toBe(0)
    expect(dash.todayPayroll).toBe(0)
    expect(dash.analytics?.payroll.byEmployee).toEqual([])

    const summaryRes = await call('exports/summary?days=7', undefined, 'manager')
    expect(summaryRes.status).toBe(200)
    const summaryFiles = unzipSync(new Uint8Array(await summaryRes.arrayBuffer()))
    const workbookXml = strFromU8(summaryFiles['xl/workbook.xml'])
    const stringsXml = strFromU8(summaryFiles['xl/sharedStrings.xml'])
    expect(workbookXml).not.toContain('Tiền lương')
    expect(stringsXml).not.toContain('Lương cơ bản ước tính')

    // 3. Manager được cấp settings + settings.roles có thể đọc toàn bộ permissions qua GET /api/v1/roles
    for (const key of ['settings', 'settings.roles'] as const) {
      const perm = db().Permissions.find((p) => p.role === 'MANAGER' && p.key === key)
      if (perm) perm.enabled = true
    }
    const rolesRes = await call('roles', undefined, 'manager')
    expect(rolesRes.status).toBe(200)
    const rolesData = ((await rolesRes.json()) as { data: { permissions: Tables['Permissions'] } }).data
    expect(rolesData.permissions.length).toBeGreaterThanOrEqual(db().Permissions.length)

    // 4. EMPLOYEE chỉ thấy hồ sơ chính mình ở /employees và bị chặn (403) ở các endpoint quản trị
    const empListRes = await call('employees', undefined, 'employee-1')
    expect(empListRes.status).toBe(200)
    const empListData = ((await empListRes.json()) as { data: { items: Tables['Employees'] } }).data
    expect(empListData.items.map((e) => e.id)).toEqual(['employee-1'])

    for (const ep of ['dashboard', 'settings', 'exports/backup', 'exports/summary', 'pending']) {
      expect((await call(ep, undefined, 'employee-1')).status).toBe(403)
    }
    expect(
      (
        await call(
          'shift-templates',
          { name: 'Ca lậu', start: '08:00', end: '12:00', capacity: 2, active: true },
          'employee-1',
        )
      ).status,
    ).toBe(403)
    expect((await call('roles', { code: 'HACK', name: 'Hack', permissions: [] }, 'employee-1')).status).toBe(
      403,
    )
    expect((await call('jobs', {}, 'employee-1')).status).toBe(403)
  })

  it('hỗ trợ IPv4, IPv6, CIDR, kiểm tra rỗng IP khi bật mạng và chẩn đoán /api/v1/me', async () => {
    expect(normalizeIp(' ::FFFF:203.0.113.10 ')).toBe('203.0.113.10')
    expect(suggestAllowedIp('203.0.113.10')).toBe('203.0.113.10')
    expect(suggestAllowedIp('2402:0800:6105:abcd:0000:0000:0000:0001')).toBe('2402:800:6105:abcd::/64')
    expect(suggestAllowedIp('::1')).toBe('::1')
    expect(ipMatchesEntry('203.0.113.42', '203.0.113.0/24')).toBe(true)
    expect(ipMatchesEntry('::ffff:203.0.113.10', '203.0.113.10')).toBe(true)
    expect(ipMatchesEntry('2402:800:6105:abcd:1234::9', '2402:800:6105:abcd::/64')).toBe(true)
    expect(ipMatchesEntry('2402:800:6105:abce::1', '2402:800:6105:abcd::/64')).toBe(false)
    expect(ipAllowed('2402:0800:6105:abcd::5', ['2402:800:6105:abcd::/64'])).toBe(true)

    // Demo mode: /api/v1/me trả clientIp cho OWNER, ẩn với EMPLOYEE, và hỗ trợ networkEnabled với 127.0.0.1
    const { call, db } = fixture()
    const ownerMe = (await (await call('me', undefined, 'owner')).json()) as {
      data: { clientIp?: string; suggestedIp?: string; needsNetwork?: boolean }
    }
    expect(ownerMe.data.clientIp).toBe('127.0.0.1')
    expect(ownerMe.data.suggestedIp).toBe('127.0.0.1')

    const empMe = (await (await call('me', undefined, 'employee-1')).json()) as {
      data: { clientIp?: string; suggestedIp?: string }
    }
    expect(empMe.data.clientIp).toBeUndefined()
    expect(empMe.data.suggestedIp).toBeUndefined()

    const currentSettings = db().Settings[0]
    expect(
      (await call('settings', { ...currentSettings, networkEnabled: true, allowedIps: [] }, 'owner', 'PATCH'))
        .status,
    ).toBe(400)

    const savedSettings = await call(
      'settings',
      {
        ...currentSettings,
        networkEnabled: true,
        allowedIps: ['127.0.0.1', '2402:0800:6105:abcd::/64', '127.0.0.1'],
      },
      'owner',
      'PATCH',
    )
    expect(savedSettings.status).toBe(200)
    expect(db().Settings[0].allowedIps).toEqual(['127.0.0.1', '2402:0800:6105:abcd::/64'])

    const shiftId = `${today}-0`
    expect((await call('attendance-events', { shiftId, action: 'in' }, 'employee-1')).status).toBe(200)

    // Production mode: kiểm tra IPv6 CIDR, ::ffff:ipv4 và thông báo mét trong lỗi GPS
    let state = seed(now)
    const emp = state.Employees.find((e) => e.id === 'employee-1')
    const shift = state.Shifts.find((s) => s.id === shiftId)
    if (!emp || !shift) throw new Error('Missing fixture')
    emp.uid = 'emp-1-uid'
    state.Settings[0].gpsEnabled = true
    state.Settings[0].latitude = 10.7769
    state.Settings[0].longitude = 106.7009
    state.Settings[0].radius = 50
    state.Settings[0].gpsAccuracy = 30
    state.Settings[0].networkEnabled = true
    state.Settings[0].allowedIps = ['203.0.113.10', '2402:800:6105:abcd::/64']

    const prodApp = createApi({
      repository: coordinated(
        async () => state,
        async (next) => {
          state = next
        },
      ),
      mode: 'production',
      clock: () => new Date(Date.parse(shift.startsAt) + 60_000),
      identity: { apiKey: 'test' },
      verify: async () => 'emp-1-uid',
    })
    const prodIn = (body: unknown, ip: string) =>
      prodApp.request('/api/v1/attendance-events', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok',
          'Content-Type': 'application/json',
          'CF-Connecting-IP': ip,
        },
        body: JSON.stringify(body),
      })

    const badDist = await prodIn(
      { shiftId: shift.id, action: 'in', location: { latitude: 10.78, longitude: 106.705, accuracy: 10 } },
      '2402:800:6105:abcd::99',
    )
    expect(badDist.status).toBe(403)
    expect(((await badDist.json()) as { error: { message: string } }).error.message).toContain(
      'cho phép 50 m',
    )

    const badAcc = await prodIn(
      { shiftId: shift.id, action: 'in', location: { latitude: 10.7769, longitude: 106.7009, accuracy: 45 } },
      '2402:800:6105:abcd::99',
    )
    expect(badAcc.status).toBe(403)
    expect(((await badAcc.json()) as { error: { message: string } }).error.message).toContain('tối đa 30 m')

    const wrongV6 = await prodIn(
      { shiftId: shift.id, action: 'in', location: { latitude: 10.7769, longitude: 106.7009, accuracy: 10 } },
      '2402:800:6105:abce::99',
    )
    expect(wrongV6.status).toBe(403)

    const validV6 = await prodIn(
      { shiftId: shift.id, action: 'in', location: { latitude: 10.7769, longitude: 106.7009, accuracy: 10 } },
      '2402:800:6105:abcd:1234::5',
    )
    expect(validV6.status).toBe(200)
  })

  it('nhập mẻ nguyên liệu mới cho Admin tự động cập nhật tồn kho, cảnh báo và dashboard', async () => {
    const { call } = fixture('demo')
    const read = async (role = 'owner') =>
      ((await (await call('workspace', undefined, role)).json()) as { data: Workspace }).data
    const before = await read()
    const lowOrOut = before.stock.filter((d) => d.status === 'OUT' || d.status === 'LOW')
    expect(lowOrOut.length).toBeGreaterThan(0)
    const warningsBefore = before.dashboard?.warnings ?? 0
    expect(warningsBefore).toBeGreaterThan(0)

    // 1. Nhân viên thường bị từ chối 403
    const staffRes = await call(
      'stock-batches',
      {
        mode: 'add',
        items: [{ ingredientId: lowOrOut[0].ingredientId, quantity: 10, note: '' }],
        batchNote: '',
      },
      'employee-1',
    )
    expect(staffRes.status).toBe(403)

    // 2. mode add với quantity = 0 bị từ chối 400
    const zeroRes = await call('stock-batches', {
      mode: 'add',
      items: [{ ingredientId: lowOrOut[0].ingredientId, quantity: 0, note: '' }],
      batchNote: '',
    })
    expect(zeroRes.status).toBe(400)

    // 3. Chủ quán nhập mẻ mới bổ sung đủ cho toàn bộ mặt hàng đang thiếu/hết
    const restockItems = Array.from(new Set(lowOrOut.map((d) => d.ingredientId))).map((ingredientId) => {
      const ing = before.ingredients.find((i) => i.id === ingredientId)
      const latest = before.stock.find((d) => d.ingredientId === ingredientId)
      if (!ing || !latest) throw new Error('Missing seed ingredient or stock detail')
      return {
        ingredientId,
        quantity: Math.max(1, ing.minimum - latest.quantity + 2),
        note: 'Mẻ nấu sáng',
      }
    })
    const batchRes = await call('stock-batches', {
      mode: 'add',
      items: restockItems,
      batchNote: 'Nhập mẻ mới quầy pha chế',
    })
    expect(batchRes.status).toBe(200)
    const batchJson = (await batchRes.json()) as {
      data: { alerts: number; resolvedCount: number; updated: { status: string }[] }
    }
    expect(batchJson.data.resolvedCount).toBeGreaterThan(0)
    expect(batchJson.data.updated.every((u) => u.status === 'ENOUGH')).toBe(true)

    const after = await read()
    expect(after.dashboard?.warnings ?? 0).toBeLessThan(warningsBefore)

    // 4. Kiểm tra mode set về 0 tạo trạng thái OUT và cảnh báo cho quản lý
    const targetIng = before.ingredients.find((i) => i.active)
    if (!targetIng) throw new Error('Missing active ingredient')
    const setZeroRes = await call('stock-batches', {
      mode: 'set',
      items: [{ ingredientId: targetIng.id, quantity: 0, note: 'Hết hàng thực tế' }],
      batchNote: '',
    })
    expect(setZeroRes.status).toBe(200)
    const setZeroJson = (await setZeroRes.json()) as { data: { alerts: number } }
    expect(setZeroJson.data.alerts).toBeGreaterThan(0)
    const managerView = await read('manager')
    expect(managerView.notifications.some((n) => n.title === 'Cảnh báo nguyên liệu')).toBe(true)
  })

  it('nhập mẻ nguyên liệu mới tự tạo báo cáo gắn ca trong ngày khi hôm nay chưa có báo cáo', async () => {
    const db = seed(now)
    db.StockReports = []
    db.StockReportDetails = []
    let state = db
    const app = createApi({
      repository: coordinated(
        async () => state,
        async (next) => {
          state = next
        },
      ),
      mode: 'demo',
      clock: () => now,
    })
    const ing = state.Ingredients.find((x) => x.active)
    if (!ing) throw new Error('Missing active ingredient')
    const res = await app.request('/api/v1/stock-batches', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'add',
        items: [{ ingredientId: ing.id, quantity: ing.minimum + 5, note: '' }],
        batchNote: 'Mẻ đầu ngày',
      }),
    })
    expect(res.status).toBe(200)
    expect(state.StockReports.length).toBe(1)
    expect(state.StockReportDetails.length).toBe(state.Ingredients.filter((x) => x.active).length)
    const updated = state.StockReportDetails.find((d) => d.ingredientId === ing.id)
    expect(updated?.status).toBe('ENOUGH')
    expect(updated?.quantity).toBe(ing.minimum + 5)
  })

  it('chủ quán nhập mẻ mới không khóa báo cáo ca nhân viên và hôm sau nhân viên phải kiểm lại checklist & nguyên liệu', async () => {
    const day1 = new Date('2026-07-10T02:00:00Z') // 09:00 giờ VN ngày 2026-07-10
    const day2 = new Date('2026-07-11T02:00:00Z') // 09:00 giờ VN ngày 2026-07-11
    let currentTime = day1
    let state = seed(day1)
    state.StockReports = []
    state.StockReportDetails = []
    state.ChecklistResults = []
    const app = createApi({
      repository: coordinated(
        async () => state,
        async (next) => {
          state = next
        },
      ),
      mode: 'demo',
      clock: () => currentTime,
    })
    const req = (path: string, role = 'owner', body?: unknown) =>
      app.request(`/api/v1/${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer demo-${role}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      })

    const activeIngredients = state.Ingredients.filter((x) => x.active)
    const todayStr = '2026-07-10'
    const tomorrowStr = '2026-07-11'
    const day1Shift = state.Shifts.find(
      (s) =>
        s.date === todayStr &&
        state.ShiftRegistrations.some(
          (r) => r.shiftId === s.id && r.employeeId === 'employee-1' && r.status === 'CONFIRMED',
        ),
    )
    const day2Shift = state.Shifts.find(
      (s) => s.date === tomorrowStr && s.templateId === day1Shift?.templateId,
    )
    if (!day1Shift || !day2Shift) throw new Error('Missing day1/day2 shifts in seed')
    if (
      !state.ShiftRegistrations.some(
        (r) => r.shiftId === day2Shift.id && r.employeeId === 'employee-1' && r.status === 'CONFIRMED',
      )
    ) {
      state.ShiftRegistrations.push({
        id: 'reg-day2-emp1',
        version: 1,
        createdAt: day1.toISOString(),
        updatedAt: day1.toISOString(),
        shiftId: day2Shift.id,
        employeeId: 'employee-1',
        status: 'CONFIRMED',
      })
    }

    // 1. Chủ quán nhập mẻ đầu ngày TRƯỚC khi nhân viên vào kiểm kho
    const earlyBatch = await req('stock-batches', 'owner', {
      mode: 'set',
      items: [
        { ingredientId: activeIngredients[0].id, quantity: activeIngredients[0].minimum + 3, note: '' },
      ],
      batchNote: 'Chuẩn bị đầu ngày 1',
    })
    expect(earlyBatch.status).toBe(200)

    // Nhân viên vẫn thấy ca hôm nay CHƯA có báo cáo nguyên liệu và gửi báo cáo được bình thường
    const staffDay1Before = ((await (await req('workspace', 'employee-1')).json()) as { data: Workspace })
      .data
    expect(staffDay1Before.reports.some((r) => r.shiftId === day1Shift.id)).toBe(false)

    const day1ReportRes = await req('stock-reports', 'employee-1', {
      shiftId: day1Shift.id,
      items: activeIngredients.map((ing, idx) => ({
        ingredientId: ing.id,
        quantity: idx === 0 ? 0 : ing.minimum + 1,
        good: true,
        note: '',
      })),
    })
    expect(day1ReportRes.status).toBe(200)

    // Nhân viên hoàn thành 1 mục checklist ngày 1
    const day1Task = staffDay1Before.items.find(
      (i) =>
        i.active &&
        !i.requiresPhoto &&
        staffDay1Before.checklists.some(
          (c) =>
            c.active && c.id === i.checklistId && c.templateId === day1Shift.templateId && !c.requiresPhoto,
        ),
    )
    if (!day1Task) throw new Error('Missing checklist task for day1Shift')
    const day1ChecklistRes = await req('checklist-results', 'employee-1', {
      shiftId: day1Shift.id,
      itemId: day1Task.id,
      status: 'DONE',
      note: '',
    })
    expect(day1ChecklistRes.status).toBe(200)

    // 2. Sau báo cáo ngày 1, chủ quán chuẩn bị nguyên liệu mới và cập nhật số lượng
    currentTime = new Date('2026-07-10T04:00:00Z')
    const restockDay1 = await req('stock-batches', 'owner', {
      mode: 'add',
      items: [
        {
          ingredientId: activeIngredients[0].id,
          quantity: activeIngredients[0].minimum + 4,
          note: 'Đã nhập mới',
        },
      ],
      batchNote: 'Bổ sung sau báo cáo sáng',
    })
    expect(restockDay1.status).toBe(200)
    const ownerDay1After = ((await (await req('workspace', 'owner')).json()) as { data: Workspace }).data
    expect(ownerDay1After.dashboard?.warnings).toBe(0)
    // Báo cáo gốc của nhân viên ca ngày 1 vẫn được giữ nguyên
    const originalStaffReport = ownerDay1After.reports.find((r) => r.shiftId === day1Shift.id)
    expect(originalStaffReport).toBeDefined()
    const originalDetail = ownerDay1After.stock.find(
      (d) => d.reportId === originalStaffReport?.id && d.ingredientId === activeIngredients[0].id,
    )
    expect(originalDetail?.quantity).toBe(0)

    // 3. Hôm sau (ngày 2): dù chủ quán có cập nhật thêm mẻ sáng sớm, nhân viên vào ca mới vẫn phải kiểm lại toàn bộ checklist & nguyên liệu
    currentTime = day2
    const restockDay2Morning = await req('stock-batches', 'owner', {
      mode: 'set',
      items: [
        { ingredientId: activeIngredients[0].id, quantity: activeIngredients[0].minimum + 5, note: '' },
      ],
      batchNote: 'Chuẩn bị sáng ngày 2',
    })
    expect(restockDay2Morning.status).toBe(200)

    const staffDay2 = ((await (await req('workspace', 'employee-1')).json()) as { data: Workspace }).data
    expect(staffDay2.today).toBe(tomorrowStr)
    expect(staffDay2.reports.some((r) => r.shiftId === day2Shift.id)).toBe(false)
    expect(staffDay2.results.some((r) => r.shiftId === day2Shift.id)).toBe(false)

    // Nhân viên gửi lại báo cáo nguyên liệu & checklist ngày 2 thành công
    const day2ReportRes = await req('stock-reports', 'employee-1', {
      shiftId: day2Shift.id,
      items: activeIngredients.map((ing) => ({
        ingredientId: ing.id,
        quantity: ing.minimum + 2,
        good: true,
        note: '',
      })),
    })
    expect(day2ReportRes.status).toBe(200)
    const day2ChecklistRes = await req('checklist-results', 'employee-1', {
      shiftId: day2Shift.id,
      itemId: day1Task.id,
      status: 'DONE',
      note: '',
    })
    expect(day2ChecklistRes.status).toBe(200)
  })
})

describe('T62 — Đăng ký ca, danh sách chờ và điều phối ca', () => {
  it('xóa ca hủy cả đăng ký CONFIRMED và WAITING, xóa sạch cancelStatus/cancelReason và gửi thông báo', async () => {
    const { call, db } = fixture()
    const targetDate = addDays(today, 3)
    const shift = db().Shifts.find((s) => s.date === targetDate)
    if (!shift) throw new Error('Missing target shift')

    // Đưa employee-1 (CONFIRMED có cancelStatus PENDING) và employee-12 (WAITING) vào ca
    db().ShiftRegistrations = db().ShiftRegistrations.filter((r) => r.shiftId !== shift.id)
    shift.capacity = 1
    const regConfirmed = (
      (await (
        await call('shift-registrations', { shiftId: shift.id, employeeId: 'employee-1' }, 'owner')
      ).json()) as { data: Tables['ShiftRegistrations'][number] }
    ).data
    const confirmedRow = db().ShiftRegistrations.find((r) => r.id === regConfirmed.id)
    if (!confirmedRow) throw new Error('Missing confirmed registration')
    confirmedRow.cancelStatus = 'PENDING'
    confirmedRow.cancelReason = 'Bận việc'

    const regWaiting = (
      (await (
        await call('shift-registrations', { shiftId: shift.id, employeeId: 'employee-12' }, 'owner')
      ).json()) as { data: Tables['ShiftRegistrations'][number] }
    ).data
    expect(regWaiting.status).toBe('WAITING')

    const delRes = await call(`shifts/${shift.id}`, { version: shift.version }, 'owner', 'DELETE')
    expect(delRes.status).toBe(200)

    const afterConfirmed = db().ShiftRegistrations.find((r) => r.id === regConfirmed.id)
    const afterWaiting = db().ShiftRegistrations.find((r) => r.id === regWaiting.id)
    expect(afterConfirmed?.status).toBe('CANCELLED')
    expect(afterConfirmed?.cancelStatus).toBeUndefined()
    expect(afterConfirmed?.cancelReason).toBeUndefined()
    expect(afterWaiting?.status).toBe('CANCELLED')
    expect(
      db().Notifications.some((n) => n.employeeId === 'employee-12' && n.title === 'Ca làm đã bị hủy'),
    ).toBe(true)
  })

  it('tăng capacity ca qua PATCH /shifts/:id tự động đôn nhân viên WAITING hợp lệ theo thứ tự FIFO', async () => {
    const { call, db, setClock } = fixture()
    const targetDate = addDays(today, 4)
    const shift = db().Shifts.find((s) => s.date === targetDate)
    if (!shift) throw new Error('Missing target shift')

    db().ShiftRegistrations = db().ShiftRegistrations.filter((r) => r.shiftId !== shift.id)
    shift.capacity = 1

    expect(
      (await call('shift-registrations', { shiftId: shift.id, employeeId: 'employee-1' }, 'owner')).status,
    ).toBe(200)
    setClock(new Date(Date.parse(now.toISOString()) + 60000))
    const w1 = (
      (await (
        await call('shift-registrations', { shiftId: shift.id, employeeId: 'employee-2' }, 'owner')
      ).json()) as { data: Tables['ShiftRegistrations'][number] }
    ).data
    setClock(new Date(Date.parse(now.toISOString()) + 120000))
    const w2 = (
      (await (
        await call('shift-registrations', { shiftId: shift.id, employeeId: 'employee-3' }, 'owner')
      ).json()) as { data: Tables['ShiftRegistrations'][number] }
    ).data
    expect(w1.status).toBe('WAITING')
    expect(w2.status).toBe('WAITING')

    const patchRes = await call(
      `shifts/${shift.id}`,
      {
        templateId: shift.templateId,
        date: shift.date,
        name: shift.name,
        start: '08:00',
        end: '12:00',
        capacity: 2,
        version: shift.version,
      },
      'owner',
      'PATCH',
    )
    expect(patchRes.status).toBe(200)
    expect(db().ShiftRegistrations.find((r) => r.id === w1.id)?.status).toBe('CONFIRMED')
    expect(db().ShiftRegistrations.find((r) => r.id === w2.id)?.status).toBe('WAITING')
    expect(
      db().Notifications.some((n) => n.employeeId === 'employee-2' && n.title === 'Đã có suất trống'),
    ).toBe(true)
  })

  it('điều phối nhân viên đang WAITING khi ca còn chỗ sẽ đôn lên CONFIRMED', async () => {
    const { call, db } = fixture()
    const targetDate = addDays(today, 5)
    const shift = db().Shifts.find((s) => s.date === targetDate)
    if (!shift) throw new Error('Missing target shift')

    db().ShiftRegistrations = db().ShiftRegistrations.filter((r) => r.shiftId !== shift.id)
    shift.capacity = 1
    await call('shift-registrations', { shiftId: shift.id, employeeId: 'employee-1' }, 'owner')
    const waitingRes = await call(
      'shift-registrations',
      { shiftId: shift.id, employeeId: 'employee-2' },
      'owner',
    )
    const waiting = ((await waitingRes.json()) as { data: Tables['ShiftRegistrations'][number] }).data
    expect(waiting.status).toBe('WAITING')

    // Tăng capacity trực tiếp trên state mới nhất để tạo tình huống ca còn suất nhưng employee-2 vẫn WAITING
    const latestShift = db().Shifts.find((s) => s.id === shift.id)
    if (!latestShift) throw new Error('Missing latest shift')
    latestShift.capacity = 2
    const dispatchRes = await call(
      'shift-registrations',
      { shiftId: shift.id, employeeId: 'employee-2', cancel: false },
      'owner',
    )
    expect(dispatchRes.status).toBe(200)
    const dispatched = ((await dispatchRes.json()) as { data: Tables['ShiftRegistrations'][number] }).data
    expect(dispatched.status).toBe('CONFIRMED')
  })

  it('xóa ca ngày 1, tạo lại ca ngày 1 và điều phối NV vào vẫn giữ nguyên các ca ngày 2 trở đi', async () => {
    const { call, db } = fixture()
    const day1 = addDays(today, 1)
    const day2 = addDays(today, 2)
    const templateId = db().ShiftTemplates[0].id

    db().ShiftRegistrations = db().ShiftRegistrations.filter((r) => r.employeeId !== 'employee-1')
    const shiftDay1 = db().Shifts.find((s) => s.date === day1 && s.templateId === templateId)
    const shiftDay2 = db().Shifts.find((s) => s.date === day2 && s.templateId === templateId)
    if (!shiftDay1 || !shiftDay2) throw new Error('Missing seed shifts')

    await call('shift-registrations/bulk', { shiftIds: [shiftDay1.id, shiftDay2.id] }, 'employee-1')
    expect(
      (await call(`shifts/${shiftDay1.id}`, { version: shiftDay1.version }, 'owner', 'DELETE')).status,
    ).toBe(200)
    const recreateRes = await call(
      'shifts',
      { templateId, date: day1, name: shiftDay1.name, start: '07:00', end: '12:00', capacity: 2 },
      'owner',
    )
    expect(recreateRes.status).toBe(200)
    const newDay1 = ((await recreateRes.json()) as { data: Tables['Shifts'][number] }).data

    const assignRes = await call(
      'shift-registrations',
      { shiftId: newDay1.id, employeeId: 'employee-1', cancel: false },
      'owner',
    )
    expect(assignRes.status).toBe(200)
    const wsRes = await call('workspace', undefined, 'employee-1')
    const ws = ((await wsRes.json()) as { data: Workspace }).data
    expect(ws.shifts.find((s) => s.id === newDay1.id)?.mine).toBe('CONFIRMED')
    expect(ws.shifts.find((s) => s.id === shiftDay2.id)?.mine).toBe('CONFIRMED')
  })

  it('soft delete Shifts.deletedAt chặn thao tác trên ca đã xóa và cho phép tạo ca mới cùng ngày', async () => {
    const { call, db } = fixture()
    const targetDay = addDays(today, 3)
    const tpl = db().ShiftTemplates[0]
    const shift = db().Shifts.find((s) => s.date === targetDay && s.templateId === tpl.id)
    if (!shift) throw new Error('Missing shift')

    expect((await call(`shifts/${shift.id}`, { version: shift.version }, 'owner', 'DELETE')).status).toBe(200)
    expect((await call(`shifts/${shift.id}`, { version: shift.version }, 'owner', 'DELETE')).status).toBe(404)
    expect(
      (
        await call(
          `shifts/${shift.id}`,
          { version: shift.version, templateId: tpl.id, date: targetDay, name: 'Sửa' },
          'owner',
          'PATCH',
        )
      ).status,
    ).toBe(404)
    expect((await call('shift-registrations', { shiftId: shift.id }, 'employee-1')).status).toBe(404)
    expect(
      (await call('attendance-events', { shiftId: shift.id, action: 'in', breakMinutes: 0 }, 'employee-1'))
        .status,
    ).toBe(404)

    const ws = ((await (await call('workspace', undefined, 'owner')).json()) as { data: Workspace }).data
    expect(ws.shifts.some((s) => s.id === shift.id)).toBe(false)

    const created = await call('shifts', { templateId: tpl.id, date: targetDay, capacity: 2 }, 'owner')
    expect(created.status).toBe(200)
  })

  it('PATCH /devices/:id active=true tự tắt thiết bị khác cùng token và đăng ký đồng thời chỉ nhận 1 CONFIRMED', async () => {
    const { call, db } = fixture()
    const sharedToken = 'fcm-shared-token-123'
    await call('devices', { label: 'Web Owner', token: sharedToken, active: true }, 'owner')
    await call('devices', { label: 'Web NV', token: sharedToken, active: true }, 'employee-1')
    const ownerDev = db().Devices.find((d) => d.employeeId === 'owner' && d.token === sharedToken)
    const empDev = db().Devices.find((d) => d.employeeId === 'employee-1' && d.token === sharedToken)
    if (!ownerDev || !empDev) throw new Error('Missing devices')
    expect(ownerDev.active).toBe(false)
    expect(empDev.active).toBe(true)

    const reactivate = await call(`devices/${ownerDev.id}`, { active: true }, 'owner', 'PATCH')
    expect(reactivate.status).toBe(200)
    expect(db().Devices.find((d) => d.id === ownerDev.id)?.active).toBe(true)
    expect(db().Devices.find((d) => d.id === empDev.id)?.active).toBe(false)

    const targetDay = addDays(today, 4)
    const tpl = db().ShiftTemplates[0]
    const shift = db().Shifts.find((s) => s.date === targetDay && s.templateId === tpl.id)
    if (!shift) throw new Error('Missing shift')
    db().ShiftRegistrations = db().ShiftRegistrations.filter((r) => r.shiftId !== shift.id)
    shift.capacity = 1

    const [r1, r2] = await Promise.all([
      call('shift-registrations', { shiftId: shift.id }, 'employee-1'),
      call('shift-registrations', { shiftId: shift.id, employeeId: 'employee-2' }, 'owner'),
    ])
    expect(r1.status).toBe(200)
    expect(r2.status).toBe(200)
    const regs = db().ShiftRegistrations.filter((r) => r.shiftId === shift.id)
    expect(regs.filter((r) => r.status === 'CONFIRMED')).toHaveLength(1)
    expect(regs.filter((r) => r.status === 'WAITING')).toHaveLength(1)
  })

  it('POST /restore tự tính lại quantityStatus khi bản backup cũ thiếu trường này', async () => {
    const { call, db } = fixture()
    const backup = structuredClone(db())
    backup.StockReportDetails[0].quantity = 0
    backup.StockReportDetails[0].good = false
    backup.StockReportDetails[0].status = 'BAD'
    delete backup.StockReportDetails[0].quantityStatus

    const res = await call('restore', backup, 'owner')
    expect(res.status).toBe(200)
    expect(db().StockReportDetails[0].quantityStatus).toBe('OUT')
    expect(db().StockReportDetails[0].status).toBe('BAD')
  })

  it('tự động hóa chỉ chạy tác vụ cốt lõi và các quy tắc thông báo đang bật', async () => {
    const { call, db } = fixture()
    const base = db()
    base.Notifications = []
    base.ScheduledJobs = []
    base.Settings[0].autoSchedule = false
    base.Settings[0].registrationNotifyEnabled = false
    base.Settings[0].automationRules = []

    const emptyRes = runJobs(base, now, true)
    expect(emptyRes.count).toBe(0)
    expect(base.Notifications).toHaveLength(0)

    const rules = [
      {
        id: 'rule-daily-on',
        name: 'Nhắc kiểm tra đầu ngày',
        enabled: true,
        trigger: 'DAILY_TIME' as const,
        timeOfDay: '08:00',
        target: 'MANAGERS' as const,
        title: 'Kiểm tra mở quán',
        body: 'Kiểm tra quầy pha chế',
      },
      {
        id: 'rule-daily-off',
        name: 'Nhắc đã tắt',
        enabled: false,
        trigger: 'DAILY_TIME' as const,
        timeOfDay: '08:00',
        target: 'ALL_STAFF' as const,
        title: 'Thông báo không được gửi',
        body: 'Không được gửi',
      },
    ]
    const patchRes = await call(
      'settings',
      {
        ...base.Settings[0],
        registrationNotifyEnabled: false,
        automationRules: rules,
      },
      'owner',
      'PATCH',
    )
    expect(patchRes.status).toBe(200)

    const afterRun = runJobs(db(), now, true)
    expect(afterRun.count).toBe(1)
    expect(db().Notifications.some((n) => n.title === 'Kiểm tra mở quán')).toBe(true)
    expect(db().Notifications.some((n) => n.title === 'Thông báo không được gửi')).toBe(false)
    expect(runJobs(db(), now, true).count).toBe(0)

    // Cập nhật trường khác không làm mất automationRules và registrationNotifyEnabled
    const keepRes = await call(
      'settings',
      {
        ...db().Settings[0],
        name: 'Cưng Tea Đổi Tên',
        registrationNotifyEnabled: undefined,
        automationRules: undefined,
      },
      'owner',
      'PATCH',
    )
    expect(keepRes.status).toBe(200)
    expect(db().Settings[0].registrationNotifyEnabled).toBe(false)
    expect(db().Settings[0].automationRules).toHaveLength(2)
  })
})

