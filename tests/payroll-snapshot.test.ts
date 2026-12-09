import { expect, it } from 'vitest'
import { entities } from '../packages/contracts/src/index.ts'
import { decodeV4SheetRow, encodeV4SheetRow, v4Sheets } from '../apps/api/src/infrastructure/google.ts'
const meta = { id: 'd', version: 1, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
it('keeps snapshot rate segments across schema parsing', () => {
  const segment = {
    start: '2026-12-01T00:00:00Z',
    end: '2026-12-01T01:00:00Z',
    month: '2026-12',
    minutes: 60,
    hourly: 30000,
    rateEffective: '2026-11-30T17:00:00Z',
    rateEmployeeId: 'e',
    payNumerator: 108000000000,
  }
  const row = {
    ...meta,
    periodId: 'p',
    employeeId: 'e',
    attendanceId: 'a',
    date: '2026-12-01',
    minutes: 60,
    hourly: 30000,
    basePay: 30000,
    allowance: 0,
    bonus: 0,
    adjustment: 0,
    total: 30000,
    rateSegments: [segment],
  }
  expect(entities.PayrollDetails.parse(row).rateSegments).toEqual([segment])
  const headers = v4Sheets.find((s) => s.tables[0] === 'PayrollDetails')!.headers
  expect(
    decodeV4SheetRow('PayrollDetails', encodeV4SheetRow('PayrollDetails', row, headers), headers),
  ).toEqual(row)
})
