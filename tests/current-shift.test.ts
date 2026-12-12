import { describe, expect, it } from 'vitest'
import { reminderShift } from '../apps/web/src/lib/current-shift'

describe('ca nhận nhắc kiểm kê', () => {
  const shifts = [
    { id: 'morning', date: '2026-12-12', startsAt: '2026-12-12T01:00:00Z', endsAt: '2026-12-12T05:00:00Z' },
    { id: 'afternoon', date: '2026-12-12', startsAt: '2026-12-12T05:00:00Z', endsAt: '2026-12-12T10:00:00Z' },
  ]
  it('mặc định ca đang diễn ra, hoặc dùng ca được chọn', () => {
    const now = '2026-12-12T03:00:00Z'
    expect(reminderShift(shifts, '', '2026-12-12', '2026-12-12', now)?.id).toBe('morning')
    expect(reminderShift(shifts, 'afternoon', '2026-12-12', '2026-12-12', now)?.id).toBe('afternoon')
    expect(reminderShift(shifts, '', '2026-12-11', '2026-12-12', now)).toBeUndefined()
    expect(reminderShift(shifts, '', '2026-12-12', '2026-12-12', '2026-12-12T10:00:00Z')).toBeUndefined()
    expect(
      reminderShift([...shifts, { ...shifts[0], id: 'overlap' }], '', '2026-12-12', '2026-12-12', now),
    ).toBeUndefined()
  })
})
