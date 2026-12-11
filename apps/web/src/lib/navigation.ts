import type { Workspace } from '../../../../packages/contracts/src/index'
import { can, isStaff } from './client'

export type NavId =
  | 'overview'
  | 'employees'
  | 'shifts'
  | 'work'
  | 'stock'
  | 'more'
  | 'today'
  | 'history'
  | 'profile'

const adminNavIds: NavId[] = ['overview', 'employees', 'shifts', 'work', 'stock', 'more']
const staffNavIds: NavId[] = ['today', 'shifts', 'history', 'profile']

export function visibleNavIds(data: Workspace): NavId[] {
  if (isStaff(data)) return staffNavIds
  return adminNavIds.filter((id) => {
    if (id === 'overview') return can(data, 'reports')
    if (id === 'employees') return can(data, 'employees')
    if (id === 'work' || id === 'stock') return can(data, 'work')
    return true
  })
}

export function defaultRoute(data: Workspace): string {
  return visibleNavIds(data)[0] ?? (isStaff(data) ? 'today' : 'shifts')
}

export function resolveAuthorizedRoute(data: Workspace, rawHash: string): string {
  const cleaned = rawHash.replace(/^#/, '').trim()
  if (!cleaned || cleaned === 'login') return defaultRoute(data)

  const [rawBase, rawSub] = cleaned.split('/')
  const staff = isStaff(data)

  if (staff) {
    if (!staffNavIds.includes(rawBase as NavId)) return 'today'
    if (rawBase === 'shifts' && rawSub) {
      if (['mine', 'register', 'payroll'].includes(rawSub)) return `shifts/${rawSub}`
      return 'shifts'
    }
    if (rawBase === 'history' && rawSub === 'waste') return 'history/waste'
    return rawBase
  }

  let base = rawBase
  let sub: string | undefined = rawSub
  if (base === 'today') {
    base = 'shifts'
    sub = 'mine'
  } else if (base === 'history') {
    base = 'shifts'
    sub = undefined
  } else if (base === 'profile') {
    base = 'more'
    sub = 'account'
  }

  const allowed = visibleNavIds(data)
  if (!allowed.includes(base as NavId)) return defaultRoute(data)

  if (base === 'shifts' && sub) {
    if (sub === 'requests')
      return can(data, 'attendance') || can(data, 'shifts.assign') ? 'shifts/requests' : 'shifts'
    if (sub === 'payroll' || sub === 'mine' || sub === 'attendance') return `shifts/${sub}`
    return 'shifts'
  }

  if (base === 'employees' && sub === 'working') return 'employees/working'

  if (base === 'work' && sub) {
    return sub === 'stock' ? 'work/stock' : 'work'
  }

  if (base === 'stock' && sub)
    return ['raw', 'prepared', 'history', 'waste'].includes(sub) ? `stock/${sub}` : 'stock'

  if (base === 'more' && sub) {
    if (sub === 'production') return can(data, 'ingredients.edit') ? 'more/production' : 'more'
    if (sub === 'account') return 'more/account'
    if (sub === 'reports' || sub === 'reports-v25') return can(data, 'reports') ? `more/${sub}` : 'more'
    if (sub === 'settings' || sub === 'notifications') return data.settings ? `more/${sub}` : 'more'
    if (sub === 'data') return can(data, 'settings.backup') ? 'more/data' : 'more'
    if (sub === 'security') return can(data, 'settings.roles') ? 'more/security' : 'more'
    return 'more'
  }

  return base
}

export function resolveNotificationRoute(data: Workspace, n: Workspace['notifications'][number]): string {
  const title = n.title.toLowerCase()
  const staff = isStaff(data)
  let target: string = n.page
  if (n.page === 'shifts') {
    if (title.includes('lương')) target = 'shifts/payroll'
    else if (staff && /mở đăng ký|suất trống/.test(title)) target = 'shifts/register'
    else if (staff && /lịch làm|ca làm đã bị hủy/.test(title)) target = 'shifts/mine'
    else if (!staff && /điều chỉnh|hủy ca sát giờ/.test(title)) target = 'shifts/requests'
  } else if (n.page === 'work' && !staff && title.includes('nguyên liệu')) {
    target = 'work/stock'
  }
  return resolveAuthorizedRoute(data, target)
}
