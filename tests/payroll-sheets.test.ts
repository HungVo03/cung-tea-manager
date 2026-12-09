import { expect, it } from 'vitest'
import {
  decodeV4SheetRow,
  encodeV4SheetRow,
  upgradeHeaders,
  v4Sheets,
} from '../apps/api/src/infrastructure/google.ts'
const meta = { id: 'a', version: 1, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
it('roundtrips attendance approval as JSON while old columns stay readable', () => {
  const attendance = {
    ...meta,
    shiftId: 's',
    employeeId: 'e',
    inAt: '2026-12-01T00:00:00Z',
    outAt: '2026-12-01T01:00:00Z',
    breakMinutes: 0,
    minutes: 60,
    late: 0,
    early: 0,
    approval: {
      reviewedBy: 'm',
      reviewedAt: '2026-12-02T00:00:00Z',
      minutes: 60,
      intervals: [{ start: '2026-12-01T00:00:00Z', end: '2026-12-01T01:00:00Z' }],
    },
  }
  const headers = v4Sheets.find((s) => s.tables[0] === 'Attendance')!.headers
  expect(
    decodeV4SheetRow('Attendance', encodeV4SheetRow('Attendance', attendance, headers), headers),
  ).toEqual(attendance)
  const legacy = headers.filter((h) => h !== 'approval')
  const { approval: ignored, ...oldAttendance } = attendance
  expect(ignored).toBeDefined()
  expect(
    decodeV4SheetRow('Attendance', encodeV4SheetRow('Attendance', oldAttendance, legacy), legacy),
  ).toEqual(oldAttendance)
  expect(() => encodeV4SheetRow('Attendance', attendance, legacy)).toThrow()
  expect(upgradeHeaders(v4Sheets.find((s) => s.tables[0] === 'Attendance')!, legacy)).toEqual(headers)
})
