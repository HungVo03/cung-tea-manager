import { describe, expect, it } from 'vitest'
import { operationMessage } from '../apps/web/src/lib/operation-message'

describe('nội dung thông báo thao tác', () => {
  it('nêu đúng ca giải trình và nội dung nhắc kiểm kê', () => {
    expect(
      operationMessage('attendance-requests', 'POST', { shiftId: 's1' }, [
        { id: 's1', name: 'Ca sáng', date: '2026-12-11' },
      ]).message,
    ).toContain('ca sáng 11/12')
    expect(operationMessage('notifications', 'POST', { kind: 'stock-count' }).message).toContain('kiểm kê')
    expect(operationMessage('checklists/id', 'DELETE', {}).message).toBe('Đã xóa mẫu checklist.')
    expect(operationMessage('checklists', 'POST', { daily: true }).message).toBe('Đã lưu việc riêng ngày.')
    expect(operationMessage('checklists/daily-1', 'PATCH', {}).message).toBe('Đã cập nhật việc riêng ngày.')
    expect(operationMessage('checklists/daily-1', 'DELETE', {}).message).toBe('Đã xóa việc riêng ngày.')
  })
})
