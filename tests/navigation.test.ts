import { describe, expect, it } from 'vitest'
import type { Workspace } from '../packages/contracts/src/index'
import { seed } from '../apps/api/src/seed'
import { workspace } from '../apps/api/src/views'
import {
  defaultRoute,
  resolveAuthorizedRoute,
  resolveNotificationRoute,
  visibleNavIds,
} from '../apps/web/src/lib/navigation'

const now = new Date('2026-12-04T03:00:00.000Z')

function makeWorkspace(role: string, permissionOverrides?: Record<string, boolean>): Workspace {
  const db = seed(now)
  if (role !== 'OWNER' && role !== 'MANAGER' && role !== 'EMPLOYEE') {
    db.Roles.push({
      id: role,
      version: 1,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      code: role,
      name: role,
    })
  }
  if (permissionOverrides) {
    for (const [key, enabled] of Object.entries(permissionOverrides)) {
      const existing = db.Permissions.find((p) => p.role === role && p.key === key)
      if (existing) existing.enabled = enabled
      else {
        db.Permissions.push({
          id: `${role}_${key}`,
          version: 1,
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
          role,
          key: key as Workspace['permissions'][number]['key'],
          enabled,
        })
      }
    }
  }
  const actor = {
    id: role === 'OWNER' ? 'owner' : role === 'MANAGER' ? 'manager' : 'employee-1',
    name: 'Test User',
    email: 'test@cungtea.example',
    role,
  }
  return workspace(db, actor, now, 'demo')
}

describe('Điều hướng và phân quyền theo vai trò', () => {
  it('EMPLOYEE chỉ có 4 mục và bị chuyển hướng khỏi toàn bộ trang quản trị', () => {
    const ws = makeWorkspace('EMPLOYEE')
    expect(visibleNavIds(ws)).toEqual(['today', 'shifts', 'history', 'profile'])
    expect(defaultRoute(ws)).toBe('today')
    expect(resolveAuthorizedRoute(ws, '')).toBe('today')
    expect(resolveAuthorizedRoute(ws, 'login')).toBe('today')
    expect(resolveAuthorizedRoute(ws, 'overview')).toBe('today')
    expect(resolveAuthorizedRoute(ws, 'employees')).toBe('today')
    expect(resolveAuthorizedRoute(ws, 'work')).toBe('today')
    expect(resolveAuthorizedRoute(ws, 'work/stock')).toBe('today')
    expect(resolveAuthorizedRoute(ws, 'more/security')).toBe('today')
    expect(resolveAuthorizedRoute(ws, 'shifts/requests')).toBe('shifts')
    expect(resolveAuthorizedRoute(ws, 'shifts/register')).toBe('shifts/register')
    expect(resolveAuthorizedRoute(ws, 'shifts/payroll')).toBe('shifts/payroll')
    expect(resolveAuthorizedRoute(ws, 'shifts/mine')).toBe('shifts/mine')
  })

  it('OWNER có mục Kho quản trị và truy cập mọi nhánh hợp lệ', () => {
    const ws = makeWorkspace('OWNER')
    expect(visibleNavIds(ws)).toEqual(['overview', 'employees', 'shifts', 'work', 'stock', 'more'])
    expect(defaultRoute(ws)).toBe('overview')
    expect(resolveAuthorizedRoute(ws, 'today')).toBe('shifts/mine')
    expect(resolveAuthorizedRoute(ws, 'profile')).toBe('more/account')
    expect(resolveAuthorizedRoute(ws, 'more/security')).toBe('more/security')
    expect(resolveAuthorizedRoute(ws, 'more/data')).toBe('more/data')
    expect(resolveAuthorizedRoute(ws, 'shifts/requests')).toBe('shifts/requests')
    expect(resolveAuthorizedRoute(ws, 'work/stock')).toBe('work/stock')
  })

  it('MANAGER mặc định ẩn Cấu hình/Dữ liệu/Bảo mật và bị chặn khi tắt quyền nhóm', () => {
    const defaultMgr = makeWorkspace('MANAGER')
    expect(visibleNavIds(defaultMgr)).toEqual(['overview', 'employees', 'shifts', 'work', 'stock', 'more'])
    expect(resolveAuthorizedRoute(defaultMgr, 'more/security')).toBe('more')
    expect(resolveAuthorizedRoute(defaultMgr, 'more/data')).toBe('more')
    expect(resolveAuthorizedRoute(defaultMgr, 'more/settings')).toBe('more')
    expect(resolveAuthorizedRoute(defaultMgr, 'more/reports')).toBe('more/reports')
    expect(resolveAuthorizedRoute(makeWorkspace('MANAGER', { attendance: false }), 'shifts/requests')).toBe(
      'shifts/requests',
    )

    const restrictedMgr = makeWorkspace('MANAGER', {
      reports: false,
      employees: false,
      work: false,
      attendance: false,
      'shifts.assign': false,
    })
    expect(visibleNavIds(restrictedMgr)).toEqual(['shifts', 'more'])
    expect(defaultRoute(restrictedMgr)).toBe('shifts')
    expect(resolveAuthorizedRoute(restrictedMgr, 'overview')).toBe('shifts')
    expect(resolveAuthorizedRoute(restrictedMgr, 'employees')).toBe('shifts')
    expect(resolveAuthorizedRoute(restrictedMgr, 'work')).toBe('shifts')
    expect(resolveAuthorizedRoute(restrictedMgr, 'shifts/requests')).toBe('shifts')
    expect(resolveAuthorizedRoute(restrictedMgr, 'more/reports')).toBe('more')
  })

  it('Chức vụ tùy chỉnh không có quyền được coi là giao diện nhân viên, có quyền work sẽ mở thêm Kho', () => {
    const noPermCustom = makeWorkspace('BARISTA')
    expect(visibleNavIds(noPermCustom)).toEqual(['today', 'shifts', 'history', 'profile'])
    expect(resolveAuthorizedRoute(noPermCustom, 'employees')).toBe('today')

    const shiftLead = makeWorkspace('SHIFT_LEAD', { work: true, 'work.review': true })
    expect(visibleNavIds(shiftLead)).toEqual(['shifts', 'work', 'stock', 'more'])
    expect(defaultRoute(shiftLead)).toBe('shifts')
    expect(resolveAuthorizedRoute(shiftLead, 'work')).toBe('work')
    expect(resolveAuthorizedRoute(shiftLead, 'overview')).toBe('shifts')
  })

  it('Điều hướng thông báo luôn qua bộ kiểm tra quyền', () => {
    const emp = makeWorkspace('EMPLOYEE')
    expect(
      resolveNotificationRoute(emp, {
        id: 'n1',
        version: 1,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        employeeId: 'employee-1',
        title: 'Nguyên liệu cần bổ sung',
        body: 'Hết trân châu',
        page: 'work',
        read: false,
      }),
    ).toBe('today')
    expect(
      resolveNotificationRoute(emp, {
        id: 'n2',
        version: 1,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        employeeId: 'employee-1',
        title: 'Đã mở đăng ký ca',
        body: 'Ca sáng',
        page: 'shifts',
        read: false,
      }),
    ).toBe('shifts/register')

    const owner = makeWorkspace('OWNER')
    expect(
      resolveNotificationRoute(owner, {
        id: 'n3',
        version: 1,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        employeeId: 'owner',
        title: 'Yêu cầu điều chỉnh chấm công',
        body: 'An',
        page: 'shifts',
        read: false,
      }),
    ).toBe('shifts/requests')
  })
  it('Đưa thông báo đến đúng mục theo loại và vai trò', () => {
    const owner = makeWorkspace('OWNER')
    const employee = makeWorkspace('EMPLOYEE')
    const n = {
      id: 'n',
      version: 1,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      employeeId: 'x',
      body: '',
      read: false,
      page: 'shifts' as const,
      title: '',
    }
    expect(resolveNotificationRoute(employee, { ...n, title: 'Đã có suất trống' })).toBe('shifts/register')
    expect(resolveNotificationRoute(employee, { ...n, title: 'Lịch làm đã thay đổi' })).toBe('shifts/mine')
    expect(resolveNotificationRoute(owner, { ...n, title: 'Kỳ lương cần xác nhận' })).toBe('shifts/payroll')
    expect(resolveNotificationRoute(owner, { ...n, title: 'Cảnh báo nguyên liệu', page: 'work' })).toBe(
      'work/stock',
    )
    expect(resolveNotificationRoute(owner, { ...n, title: 'Đã bổ sung mẻ nguyên liệu', page: 'work' })).toBe(
      'work/stock',
    )
    expect(
      resolveNotificationRoute(employee, { ...n, title: 'Checklist đã được kiểm tra', page: 'today' }),
    ).toBe('today')
  })
})
