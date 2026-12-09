import { expect, it } from 'vitest'
import { empty } from '../apps/api/src/domain.ts'
import { mutate } from '../apps/api/src/services.ts'
const meta = { id: 'a', version: 1, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
const event = {
  ...meta,
  shiftId: 's',
  employeeId: 'e',
  inAt: '2026-12-31T16:00:00Z',
  outAt: '2026-12-31T18:00:00Z',
  breakMinutes: 0,
  minutes: 120,
  late: 0,
  early: 0,
}
const body = { version: 1, minutes: 120, intervals: [{ start: event.inAt, end: event.outAt }] }
const clock = new Date('2027-01-02T00:00:00Z')
const owner = { id: 'm', name: 'M', email: 'm@example.com', role: 'OWNER' }
it('requires manager authorization and records the explicit approval with version control', () => {
  const db = empty()
  db.Attendance.push({ ...event })
  const call = (actor = owner) =>
    mutate(db, {
      method: 'PATCH',
      resource: 'attendance-approvals',
      id: 'a',
      body,
      me: actor,
      clock,
      mode: 'demo',
    })
  expect(() => call({ ...owner, role: 'EMPLOYEE' })).toThrow()
  call()
  expect(db.Attendance[0].approval).toEqual({
    reviewedBy: 'm',
    reviewedAt: clock.toISOString(),
    minutes: 120,
    intervals: body.intervals,
  })
  expect(() => call()).toThrow()
})
it('approves zero minutes without intervals', () => {
  const db = empty()
  db.Attendance.push({
    ...event,
    inAt: '2026-12-31T16:00:15.321Z',
    outAt: '2026-12-31T16:00:40.321Z',
    minutes: 0,
  })
  mutate(db, {
    method: 'PATCH',
    resource: 'attendance-approvals',
    id: 'a',
    body: { version: 1, minutes: 0, intervals: [] },
    me: owner,
    clock,
    mode: 'demo',
  })
  expect(db.Attendance[0].approval?.intervals).toEqual([])
})
it('accepts paid intervals with seconds and milliseconds', () => {
  const db = empty()
  db.Attendance.push({
    ...event,
    inAt: '2026-12-31T16:00:15.321Z',
    outAt: '2026-12-31T16:01:45.321Z',
    minutes: 1,
  })
  const intervals = [{ start: '2026-12-31T16:00:15.321Z', end: '2026-12-31T16:01:15.321Z' }]
  mutate(db, {
    method: 'PATCH',
    resource: 'attendance-approvals',
    id: 'a',
    body: { version: 1, minutes: 1, intervals },
    me: owner,
    clock,
    mode: 'demo',
  })
  expect(db.Attendance[0].approval?.intervals).toEqual(intervals)
})
