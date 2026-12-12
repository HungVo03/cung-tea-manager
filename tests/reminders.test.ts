import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

describe('nhắc nhân viên theo ca', () => {
  it('chỉ gửi cho nhân viên được xác nhận và chặn nhân viên gửi nhắc', async () => {
    const now = new Date('2026-12-11T03:00:00Z')
    let db = seed(now)
    const shift = db.Shifts.find((s) =>
      db.ShiftRegistrations.some((r) => r.shiftId === s.id && r.status === 'CONFIRMED'),
    )!
    const ids = [
      ...new Set(
        db.ShiftRegistrations.filter((r) => r.shiftId === shift.id && r.status === 'CONFIRMED').map(
          (r) => r.employeeId,
        ),
      ),
    ]
    const api = createApi({
      repository: coordinated(
        async () => db,
        async (next) => {
          db = next
        },
      ),
      mode: 'demo',
      clock: () => now,
    })
    const send = (kind: string, actor = 'demo-owner', shiftId = shift.id) =>
      api.request('/api/v1/notifications', {
        method: 'POST',
        headers: { Authorization: `Bearer ${actor}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, shiftId }),
      })
    const before = db.Notifications.length
    expect((await send('checklist')).status).toBe(200)
    expect(
      db.Notifications.slice(before)
        .map((n) => n.employeeId)
        .sort(),
    ).toEqual(ids.sort())
    const after = db.Notifications.length
    expect((await send('stock-count', 'demo-employee-1')).status).toBe(403)
    expect((await send('stock-count', 'demo-owner', 'missing')).status).toBe(404)
    expect(db.Notifications).toHaveLength(after)
    expect((await send('stock-count')).status).toBe(200)
    expect(
      db.Notifications.slice(after)
        .map((n) => n.employeeId)
        .sort(),
    ).toEqual(ids.sort())
  })
})
