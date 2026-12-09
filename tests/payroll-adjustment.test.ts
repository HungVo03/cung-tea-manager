import { expect, it } from 'vitest'
import { empty } from '../apps/api/src/domain.ts'
import { mutate } from '../apps/api/src/services.ts'
const meta = { id: 'a', version: 1, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
it('invalidates old approval when an approved adjustment changes work', () => {
  const db = empty()
  db.Shifts.push({
    ...meta,
    id: 's',
    date: '2026-12-01',
    startsAt: '2026-12-01T00:00:00Z',
    endsAt: '2026-12-01T02:00:00Z',
  } as never)
  const approval = {
    reviewedBy: 'm',
    reviewedAt: '2026-12-02T00:00:00Z',
    minutes: 120,
    intervals: [{ start: '2026-12-01T00:00:00Z', end: '2026-12-01T02:00:00Z' }],
  }
  db.Attendance.push({
    ...meta,
    shiftId: 's',
    employeeId: 'e',
    inAt: '2026-12-01T00:00:00Z',
    outAt: '2026-12-01T02:00:00Z',
    breakMinutes: 0,
    minutes: 120,
    late: 0,
    early: 0,
    approval,
  })
  db.AttendanceRequests.push({
    ...meta,
    id: 'r',
    attendanceId: 'a',
    shiftId: 's',
    employeeId: 'e',
    inAt: '2026-12-01T00:00:00Z',
    outAt: '2026-12-01T01:00:00Z',
    breakMinutes: 0,
    reason: 'Điều chỉnh',
    status: 'PENDING',
  })
  mutate(db, {
    method: 'PATCH',
    resource: 'attendance-requests',
    id: 'r',
    body: { status: 'APPROVED', version: 1 },
    me: { id: 'm', name: 'M', email: 'm@example.com', role: 'OWNER' },
    clock: new Date('2026-12-02T00:00:00Z'),
    mode: 'demo',
  })
  expect(db.Attendance[0].approval).toBeUndefined()
})
