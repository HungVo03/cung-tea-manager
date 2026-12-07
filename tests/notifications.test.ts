import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'
import { mutate } from '../apps/api/src/services'
import { canReceiveNotification, workspace } from '../apps/api/src/views'
import { notificationCategory } from '../apps/web/src/lib/notifications'

describe('phân loại thông báo', () => {
  it.each([
    ['Nguyên liệu cần bổ sung', 'work', 'stock'],
    ['Đã bổ sung mẻ nguyên liệu', 'work', 'stock'],
    ['Cần báo cáo nguyên liệu', 'today', 'stock'],
    ['Checklist chờ kiểm tra', 'work', 'checklist'],
    ['Còn công việc cần hoàn thành', 'today', 'checklist'],
    ['Kỳ lương đã thanh toán', 'shifts', 'payroll'],
    ['Chấm công bất thường', 'shifts', 'attendance'],
    ['Lịch làm tuần này đã mở', 'shifts', 'shift'],
    ['Nhân viên đăng ký ca', 'shifts', 'shift'],
    ['Nhân viên vào danh sách chờ', 'shifts', 'shift'],
    ['Thông báo chung', 'today', 'other'],
  ] as const)('%s → %s', (title, page, expected) => {
    expect(notificationCategory({ title, page }).key).toBe(expected)
  })
})

describe('phân quyền gửi và hiển thị thông báo', () => {
  it('chỉ gửi thông báo tài khoản chờ duyệt cho tài khoản có quyền duyệt nhân viên', async () => {
    let db = seed()
    const owner = db.Employees.find((e) => e.role === 'OWNER')
    const manager = db.Employees.find((e) => e.role === 'MANAGER')
    const staff = db.Employees.find((e) => e.role === 'EMPLOYEE')
    const lockPerm = db.Permissions.find((p) => p.role === 'MANAGER' && p.key === 'employees.lock')
    if (!owner || !manager || !staff || !lockPerm) throw new Error('Missing seed data')
    // Tắt quyền khóa/mở tài khoản của quản lý để kiểm tra chỉ chủ quán nhận
    lockPerm.enabled = false

    const repository = coordinated(
      async () => db,
      async (next) => {
        db = next
      },
    )
    const app = createApi({
      repository,
      mode: 'production',
      identity: { apiKey: 'mock' },
      verify: async (token) => token,
      provisionEmployee: async () => 'new-uid',
      signInEmployee: async () => ({ idToken: 't', refreshToken: 'r', localId: 'new-uid' }),
    })

    const res = await app.request('/api/v1/account-registration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Nhân viên mới', email: 'new@example.com', password: 'secret-password' }),
    })
    expect(res.status).toBe(202)

    const recipients = db.Notifications.filter((n) => n.title === 'Tài khoản chờ duyệt').map(
      (n) => n.employeeId,
    )
    expect(recipients).toEqual([owner.id])
    expect(recipients).not.toContain(manager.id)
    expect(recipients).not.toContain(staff.id)
  })

  it('chỉ gửi thông báo báo cáo nguyên liệu cho tài khoản có quyền công việc', () => {
    const now = new Date('2026-06-15T09:00:00+07:00')
    const db = seed(now)
    const owner = db.Employees.find((e) => e.role === 'OWNER')
    const manager = db.Employees.find((e) => e.role === 'MANAGER')
    const staff = db.Employees.find((e) => e.role === 'EMPLOYEE')
    const otherStaff = db.Employees.filter((e) => e.role === 'EMPLOYEE')[1]
    const workPerm = db.Permissions.find((p) => p.role === 'MANAGER' && p.key === 'work')
    const shift = db.Shifts.find((s) => !db.StockReports.some((r) => r.shiftId === s.id))
    if (!owner || !manager || !staff || !otherStaff || !workPerm || !shift)
      throw new Error('Missing seed data')

    // Tắt quyền work của quản lý
    workPerm.enabled = false

    // Đăng ký staff vào ca chưa có báo cáo nguyên liệu
    db.ShiftRegistrations.push({
      id: 'reg-stock-test',
      version: 1,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      shiftId: shift.id,
      employeeId: staff.id,
      status: 'CONFIRMED',
    })

    const items = db.Ingredients.filter((i) => i.active).map((i) => ({
      ingredientId: i.id,
      quantity: i.minimum + 5,
      good: true,
      note: '',
    }))
    mutate(db, {
      resource: 'stock-reports',
      method: 'POST',
      body: { shiftId: shift.id, items },
      me: staff,
      clock: now,
      mode: 'demo',
    })

    const recipients = db.Notifications.filter((n) => n.title === 'Báo cáo nguyên liệu mới').map(
      (n) => n.employeeId,
    )
    expect(recipients).toEqual([owner.id])
    expect(recipients).not.toContain(manager.id)
    expect(recipients).not.toContain(staff.id)
    expect(recipients).not.toContain(otherStaff.id)
  })

  it('gửi thông báo đăng ký ca của nhân viên cho admin và tài khoản có quyền ca làm', () => {
    const now = new Date('2026-06-15T09:00:00+07:00')
    const db = seed(now)
    const owner = db.Employees.find((e) => e.role === 'OWNER')
    const manager = db.Employees.find((e) => e.role === 'MANAGER')
    const staff = db.Employees.find((e) => e.role === 'EMPLOYEE')
    const otherStaff = db.Employees.filter((e) => e.role === 'EMPLOYEE')[1]
    const shift = db.Shifts.find(
      (s) =>
        now.toISOString() >= s.opensAt &&
        now.toISOString() < s.closesAt &&
        !db.ShiftRegistrations.some((r) => r.shiftId === s.id && r.employeeId === staff?.id),
    )
    if (!owner || !manager || !staff || !otherStaff || !shift) throw new Error('Missing seed data')

    mutate(db, {
      resource: 'shift-registrations',
      method: 'POST',
      body: { shiftId: shift.id },
      me: staff,
      clock: now,
      mode: 'demo',
    })

    const adminAlerts = db.Notifications.filter(
      (n) => n.title === 'Nhân viên đăng ký ca' || n.title === 'Nhân viên vào danh sách chờ',
    )
    const adminRecipientIds = adminAlerts.map((n) => n.employeeId)
    expect(adminRecipientIds).toContain(owner.id)
    expect(adminRecipientIds).toContain(manager.id)
    expect(adminRecipientIds).not.toContain(staff.id)
    expect(adminRecipientIds).not.toContain(otherStaff.id)
    expect(adminAlerts[0]?.body).toContain(staff.name)
    expect(adminAlerts[0]?.body).toContain(shift.name)

    // Nhân viên tự đăng ký vẫn nhận xác nhận của riêng mình
    expect(
      db.Notifications.some(
        (n) =>
          n.employeeId === staff.id &&
          (n.title === 'Đăng ký ca thành công' || n.title === 'Đã vào danh sách chờ'),
      ),
    ).toBe(true)
  })

  it('lọc bỏ thông báo vượt quyền trong workspace khi quyền bị thu hồi', () => {
    const now = new Date('2026-06-15T09:00:00+07:00')
    const db = seed(now)
    const manager = db.Employees.find((e) => e.role === 'MANAGER')
    const staff = db.Employees.find((e) => e.role === 'EMPLOYEE')
    const lockPerm = db.Permissions.find((p) => p.role === 'MANAGER' && p.key === 'employees.lock')
    if (!manager || !staff || !lockPerm) throw new Error('Missing seed data')

    const staffLeak = {
      id: 'n-staff-stock-leak',
      version: 1,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      employeeId: staff.id,
      title: 'Cảnh báo nguyên liệu',
      body: 'Test',
      page: 'work' as const,
      read: false,
    }
    db.Notifications.push(
      {
        id: 'n-emp-approve',
        version: 1,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        employeeId: manager.id,
        title: 'Tài khoản chờ duyệt',
        body: 'Test',
        page: 'employees',
        read: false,
      },
      staffLeak,
    )

    // Thu hồi quyền employees.lock của manager
    lockPerm.enabled = false

    const managerView = workspace(db, manager, now, 'demo')
    expect(managerView.notifications.some((n) => n.id === 'n-emp-approve')).toBe(false)

    const staffView = workspace(db, staff, now, 'demo')
    expect(staffView.notifications.some((n) => n.id === 'n-staff-stock-leak')).toBe(false)
    expect(canReceiveNotification(db, staff, staffLeak)).toBe(false)
    expect(
      canReceiveNotification(db, staff, {
        employeeId: staff.id,
        title: 'Đã bổ sung mẻ nguyên liệu',
        page: 'work',
      }),
    ).toBe(false)
    const owner = db.Employees.find((e) => e.role === 'OWNER')
    if (!owner) throw new Error('Missing owner')
    expect(
      canReceiveNotification(db, owner, {
        employeeId: owner.id,
        title: 'Đã bổ sung mẻ nguyên liệu',
        page: 'work',
      }),
    ).toBe(true)
  })
})
