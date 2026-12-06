import { describe, expect, it } from 'vitest'
import { notificationCategory } from '../apps/web/src/lib/notifications'

describe('phân loại thông báo', () => {
  it.each([
    ['Nguyên liệu cần bổ sung', 'work', 'stock'],
    ['Cần báo cáo nguyên liệu', 'today', 'stock'],
    ['Checklist chờ kiểm tra', 'work', 'checklist'],
    ['Còn công việc cần hoàn thành', 'today', 'checklist'],
    ['Kỳ lương đã thanh toán', 'shifts', 'payroll'],
    ['Chấm công bất thường', 'shifts', 'attendance'],
    ['Lịch làm tuần này đã mở', 'shifts', 'shift'],
    ['Thông báo chung', 'today', 'other'],
  ] as const)('%s → %s', (title, page, expected) => {
    expect(notificationCategory({ title, page }).key).toBe(expected)
  })
})
