import type { Tables } from '../../../../packages/contracts/src/index'

type Notification = Pick<Tables['Notifications'][number], 'title' | 'page'>

export function notificationCategory({ title, page }: Notification) {
  if (/nguyên liệu/i.test(title)) return { key: 'stock', label: 'Nguyên liệu' }
  if (/lương/i.test(title)) return { key: 'payroll', label: 'Tiền lương' }
  if (/chấm công|giờ công/i.test(title) || page === 'history')
    return { key: 'attendance', label: 'Chấm công' }
  if (/checklist|công việc/i.test(title) || page === 'work') return { key: 'checklist', label: 'Checklist' }
  if (page === 'shifts' || /vào ca/i.test(title)) return { key: 'shift', label: 'Ca làm' }
  return { key: 'other', label: 'Khác' }
}
