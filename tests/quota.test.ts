import { describe, expect, it, vi } from 'vitest'
import { empty } from '../apps/api/src/domain'
import {
  GoogleClient,
  readableSheets,
  SheetsStore,
  v4Sheets,
  v4SettingsSpec,
  encodeV4SheetRow,
  endColumn,
  encodeV4SettingsRow,
} from '../apps/api/src/infrastructure/google'
import { seed } from '../apps/api/src/seed'
import type { Tables } from '../packages/contracts/src/index'

function build90DayDataset(): Tables {
  const base = seed(new Date('2026-12-04T03:00:00Z'))
  const db = empty()
  db.Employees = base.Employees
  db.Roles = base.Roles
  db.Permissions = base.Permissions
  db.ShiftTemplates = base.ShiftTemplates
  db.SalaryRates = base.SalaryRates
  db.ChecklistTemplates = base.ChecklistTemplates
  db.ChecklistItems = base.ChecklistItems
  db.Ingredients = base.Ingredients
  db.Settings = base.Settings

  const startDay = new Date('2026-09-06T00:00:00.000Z')
  const staff = db.Employees.filter((e) => e.active)
  const templates = db.ShiftTemplates.slice(0, 3)
  const checklistItems = db.ChecklistItems.slice(0, 6)
  const ingredients = db.Ingredients.slice(0, 20)

  const isoDay = (offset: number) => {
    const d = new Date(startDay.getTime() + offset * 86_400_000)
    return d.toISOString().slice(0, 10)
  }

  for (let dayIdx = 0; dayIdx < 90; dayIdx++) {
    const date = isoDay(dayIdx)
    const createdAt = `${date}T01:00:00.000Z`

    for (let t = 0; t < 3; t++) {
      const tpl = templates[t % templates.length]
      const shiftId = `shift-d${dayIdx}-t${t}`
      const startsAt = `${date}T${String(6 + t * 4).padStart(2, '0')}:00:00.000Z`
      const endsAt = `${date}T${String(10 + t * 4).padStart(2, '0')}:00:00.000Z`

      db.Shifts.push({
        id: shiftId,
        version: 1,
        createdAt,
        updatedAt: createdAt,
        templateId: tpl.id,
        name: tpl.name,
        date,
        startsAt,
        endsAt,
        opensAt: createdAt,
        closesAt: startsAt,
        capacity: 2,
      })

      for (let s = 0; s < 2; s++) {
        const emp = staff[(dayIdx * 3 + t * 2 + s) % staff.length]
        db.ShiftRegistrations.push({
          id: `reg-${shiftId}-${s}`,
          version: 1,
          createdAt,
          updatedAt: createdAt,
          shiftId,
          employeeId: emp.id,
          status: 'CONFIRMED',
        })

        const attId = `att-${shiftId}-${s}`
        db.Attendance.push({
          id: attId,
          version: 1,
          createdAt,
          updatedAt: endsAt,
          shiftId,
          employeeId: emp.id,
          inAt: startsAt,
          outAt: endsAt,
          breakMinutes: 0,
          minutes: 240,
          late: 0,
          early: 0,
        })

        for (let c = 0; c < 3; c++) {
          const item = checklistItems[(s * 3 + c) % checklistItems.length]
          db.ChecklistResults.push({
            id: `chk-${shiftId}-${s}-${c}`,
            version: 1,
            createdAt: endsAt,
            updatedAt: endsAt,
            shiftId,
            itemId: item.id,
            employeeId: emp.id,
            status: 'DONE',
            note: '',
          })
        }
      }

      const reportId = `sr-${shiftId}`
      const reporter = staff[(dayIdx + t) % staff.length]
      db.StockReports.push({
        id: reportId,
        version: 1,
        createdAt: endsAt,
        updatedAt: endsAt,
        shiftId,
        employeeId: reporter.id,
        date,
      })

      for (let k = 0; k < 20; k++) {
        const ing = ingredients[k % ingredients.length]
        db.StockReportDetails.push({
          id: `srd-${shiftId}-${k}`,
          version: 1,
          createdAt: endsAt,
          updatedAt: endsAt,
          reportId,
          ingredientId: ing?.id ?? `ing-${k}`,
          quantity: 10,
          good: true,
          note: '',
          status: 'ENOUGH',
        })
      }
    }

    for (let n = 0; n < 3; n++) {
      const emp = staff[(dayIdx + n) % staff.length]
      db.Notifications.push({
        id: `notif-${dayIdx}-${n}`,
        version: 1,
        createdAt,
        updatedAt: createdAt,
        employeeId: emp.id,
        title: 'Lịch ca làm việc',
        body: `Nhắc ca ngày ${date}`,
        page: 'shifts',
        read: dayIdx < 85,
      })
      db.AuditLogs.push({
        id: `audit-${dayIdx}-${n}`,
        version: 1,
        createdAt,
        updatedAt: createdAt,
        employeeId: emp.id,
        action: 'Chấm công',
        subject: `shift-d${dayIdx}-t${n}`,
        detail: `Hoàn tất ca ngày ${date}`,
      })
    }
  }

  for (let m = 0; m < 3; m++) {
    const from = isoDay(m * 30)
    const to = isoDay(m * 30 + 29)
    const periodId = `pay-${m + 1}`
    db.PayrollPeriods.push({
      id: periodId,
      version: 1,
      createdAt: `${to}T15:00:00.000Z`,
      updatedAt: `${to}T15:00:00.000Z`,
      name: `Kỳ lương ${m + 1}`,
      from,
      to,
      status: m < 2 ? 'PAID' : 'ESTIMATED',
    })
  }

  for (const [idx, att] of db.Attendance.entries()) {
    const periodIdx = Math.min(2, Math.floor(idx / 180))
    db.PayrollDetails.push({
      id: `pd-${att.id}`,
      version: 1,
      createdAt: att.updatedAt,
      updatedAt: att.updatedAt,
      periodId: `pay-${periodIdx + 1}`,
      employeeId: att.employeeId,
      attendanceId: att.id,
      date: att.inAt.slice(0, 10),
      minutes: att.minutes,
      hourly: 28000,
      basePay: 112000,
      allowance: 0,
      bonus: 0,
      adjustment: 0,
      total: 112000,
    })
  }

  return db
}

function encodeReadableValueRanges(db: Tables) {
  return readableSheets.map((sheet) => {
    const rows = sheet.tables.flatMap((table) =>
      (db[table] as Record<string, unknown>[]).map((row) => {
        if (sheet.format === 'system') {
          const { id, ...rest } = row
          return [table, id, JSON.stringify(rest)]
        }
        return sheet.headers.map((col) => {
          if (col === 'type') return table
          const value = row[col]
          if (col === 'allowedIps' || (col === 'uid' && value === '')) return JSON.stringify(value)
          return value ?? ''
        })
      }),
    )
    return { values: [sheet.headers, ...rows] }
  })
}

describe('T67 cache 35 items and 90 days', () => {
  it.each(['readable', 'v4', 'v4-unconfirmed'] as const)(
    'measures %s mock Sheets requests and latency after each write',
    async (layout) => {
      const db = build90DayDataset()
      for (let i = db.Ingredients.length; i < 35; i++) {
        db.Ingredients.push({ ...db.Ingredients[0], id: `fixture-item-${i}`, name: `Mặt hàng giả ${i}` })
      }
      for (const report of db.StockReports) {
        for (let i = 20; i < 35; i++) {
          const original = db.StockReportDetails.find((row) => row.reportId === report.id)
          if (!original) throw new Error('Thiếu dữ liệu giả')
          db.StockReportDetails.push({
            ...original,
            id: `fixture-detail-${report.id}-${i}`,
            ingredientId: db.Ingredients[i].id,
          })
        }
      }
      const sheets = layout === 'readable' ? readableSheets : v4Sheets
      const encoded =
        layout === 'readable'
          ? encodeReadableValueRanges(db)
          : v4Sheets.map((sheet) => ({
              values: [
                sheet.headers,
                ...(sheet.format === 'v4-settings'
                  ? v4SettingsSpec.map(({ key, meaning }) =>
                      encodeV4SettingsRow(sheet.headers, key, db.Settings[0][key], meaning),
                    )
                  : db[sheet.tables[0]].map((row) => encodeV4SheetRow(sheet.tables[0], row, sheet.headers))),
              ],
            }))
      let reads = 0
      let metadata = 0
      let writes = 0
      let rateLimited = 0
      const ranges: string[] = []
      const client = new GoogleClient({
        SHEETS_ID: 'fixture',
        GOOGLE_CLIENT_EMAIL: 'e',
        GOOGLE_PRIVATE_KEY: 'k',
      })
      client.read = async <T>(url: string) => {
        if (!url.includes('batchGet')) {
          metadata++
          return {
            sheets: sheets.map((s, sheetId) => ({
              properties: { title: s.title, sheetId, gridProperties: { columnCount: s.headers.length } },
            })),
          } as T
        }
        reads++
        ranges.push(...new URL(url).searchParams.getAll('ranges'))
        return { valueRanges: encoded } as T
      }
      let markerAppends = 0
      client.batch = async (requests, responseRanges) => {
        writes++
        if (layout === 'readable') {
          expect(responseRanges).toEqual([])
          return new Response('{}', { status: 200 })
        }
        const sheetId = sheets.findIndex((sheet) => sheet.title === 'Operations')
        const append = requests.find(
          (request): request is { appendCells: { sheetId: number; rows: unknown[] } } =>
            typeof request === 'object' &&
            request !== null &&
            'appendCells' in request &&
            (request.appendCells as { sheetId: number }).sheetId === sheetId,
        )
        if (!append) return new Response('{}', { status: 200 })
        markerAppends++
        const idColumn = sheets[sheetId].headers.indexOf('id')
        const firstCell = endColumn(idColumn + 1) + (encoded[sheetId].values.length + 1)
        expect(responseRanges).toEqual([`Operations!${firstCell}:${firstCell}`])
        if (layout === 'v4-unconfirmed') return Response.json({})
        return Response.json({
          updatedSpreadsheet: {
            sheets: [
              {
                properties: { sheetId },
                data: [
                  {
                    startRow: encoded[sheetId].values.length,
                    startColumn: idColumn,
                    rowData: [{ values: [{ userEnteredValue: { stringValue: 'system_sheet_commit' } }] }],
                  },
                ],
              },
            ],
          },
        })
      }
      const store = new SheetsStore(client, {
        get: async () => undefined,
        put: async () => {},
        clear: async () => {},
      })
      const durations: number[] = []
      for (let i = 0; i < 10; i++) {
        const start = performance.now()
        const before = await store.load()
        const after = structuredClone(before)
        after.Ingredients[0].name = `Tên giả ${i}`
        try {
          await store.save(after, before)
        } catch (error) {
          if (String(error).includes('429')) rateLimited++
          throw error
        }
        durations.push(performance.now() - start)
      }
      durations.sort((a, b) => a - b)
      expect(db.Ingredients).toHaveLength(35)
      expect(db.StockReportDetails).toHaveLength(9450)
      expect(reads).toBe(layout === 'v4' ? 1 : 10)
      if (layout === 'v4') expect(markerAppends).toBe(1)
      expect(writes).toBe(10)
      process.stdout.write(
        `[t67-cache] layout=${layout} items=35 days=90 operations=10 metadata=${metadata} batchGet=${reads} batchUpdate=${writes} 429=${rateLimited} p95MockMs=${durations[9].toFixed(1)} rangesPerRead=${ranges.length / reads} sample=${ranges[0]}\n`,
      )
    },
    30000,
  )
})

describe('90-day Tea Shop Scale & Quota Benchmark', () => {
  it('stays well below 10M cells, keeps incremental write < 50 KB in 1 batchUpdate, and minimizes burst reads', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-04T03:00:00Z'))
    try {
      const db = build90DayDataset()
      expect(db.Employees).toHaveLength(15)
      expect(db.Shifts).toHaveLength(270)
      expect(db.ShiftRegistrations).toHaveLength(540)
      expect(db.Attendance).toHaveLength(540)
      expect(db.ChecklistResults).toHaveLength(1620)
      expect(db.StockReports).toHaveLength(270)
      expect(db.StockReportDetails).toHaveLength(5400)
      expect(db.PayrollPeriods).toHaveLength(3)
      expect(db.PayrollDetails).toHaveLength(540)

      let totalDataRows = 0
      let totalCells = 0
      for (const sheet of readableSheets) {
        const rows = sheet.tables.reduce((sum, table) => sum + db[table].length, 0)
        totalDataRows += rows
        totalCells += (rows + 1) * sheet.headers.length
      }
      // Google Sheets limit is 10,000,000 cells; 90-day tea shop is < 2% of limit
      expect(totalDataRows).toBeGreaterThan(9500)
      expect(totalCells).toBeLessThan(500_000)

      const encoded = encodeReadableValueRanges(db)
      let metaCalls = 0
      let batchGetCalls = 0
      const batchPayloads: string[] = []

      const client = new GoogleClient({
        SHEETS_ID: 'bench',
        GOOGLE_CLIENT_EMAIL: 'e',
        GOOGLE_PRIVATE_KEY: 'k',
      })
      client.read = async <T>(url: string) => {
        if (!url.includes('batchGet')) {
          metaCalls++
          return {
            sheets: readableSheets.map((s, sheetId) => ({
              properties: { title: s.title, sheetId, gridProperties: { columnCount: s.headers.length } },
            })),
          } as T
        }
        batchGetCalls++
        return { valueRanges: encoded } as T
      }
      client.batch = async (requests) => {
        batchPayloads.push(JSON.stringify(requests))
        return new Response('{}', { status: 200 })
      }

      const store = new SheetsStore(client, {
        get: async () => undefined,
        put: async () => {},
        clear: async () => {},
      })

      // Burst of 20 reads within 20s read cache window
      for (let i = 0; i < 20; i++) {
        await store.load()
        vi.advanceTimersByTime(500)
      }
      expect(metaCalls).toBe(1)
      expect(batchGetCalls).toBe(1)

      // Advance past 20s read cache, still within 10-minute metadata cache -> 10 more reads
      vi.advanceTimersByTime(15_000)
      for (let i = 0; i < 10; i++) {
        await store.load()
        vi.advanceTimersByTime(500)
      }
      expect(metaCalls).toBe(1)
      expect(batchGetCalls).toBe(2)

      // Incremental write (check-in + audit log) triggers 1 batchUpdate under 50 KB
      const before = await store.load()
      const next = structuredClone(before)
      next.Attendance.push({
        id: 'att-new-checkin',
        version: 1,
        createdAt: '2026-12-04T03:05:00.000Z',
        updatedAt: '2026-12-04T03:05:00.000Z',
        shiftId: next.Shifts[0].id,
        employeeId: next.Employees[0].id,
        inAt: '2026-12-04T03:05:00.000Z',
        outAt: null,
        breakMinutes: 0,
        minutes: 0,
        late: 0,
        early: 0,
      })
      next.AuditLogs.push({
        id: 'audit-new-checkin',
        version: 1,
        createdAt: '2026-12-04T03:05:00.000Z',
        updatedAt: '2026-12-04T03:05:00.000Z',
        employeeId: next.Employees[0].id,
        action: 'Check-in',
        subject: 'att-new-checkin',
        detail: 'Nhân viên vào ca',
      })
      await store.save(next, before)

      expect(batchPayloads).toHaveLength(1)
      const writeBytes = Buffer.byteLength(batchPayloads[0], 'utf8')
      expect(writeBytes).toBeLessThan(50 * 1024)
      expect(writeBytes).toBeLessThan(1_800_000)

      console.info(
        `[quota-benchmark] rows=${totalDataRows} cells=${totalCells} writeBytes=${writeBytes} metaCalls=${metaCalls} batchGetCalls=${batchGetCalls}`,
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it('v4Sheets 90-day scale stays well below 500k cells', () => {
    const db = build90DayDataset()
    let totalCells = 0
    for (const sheet of v4Sheets) {
      const rows = sheet.format === 'v4-settings' ? 26 : db[sheet.tables[0]].length
      totalCells += (rows + 1) * sheet.headers.length
    }
    expect(totalCells).toBeLessThan(500_000)
  })
})
