import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'
import {
  encodeV4SettingsRow,
  encodeV4SheetRow,
  GoogleClient,
  SheetsStore,
  v4SettingsSpec,
  v4Sheets,
} from '../apps/api/src/infrastructure/google'

const now = new Date('2026-12-04T03:00:00Z')
type Cell = { userEnteredValue?: { stringValue?: string; numberValue?: number; boolValue?: boolean } }
type Update = {
  sheetId?: number
  start?: { sheetId: number; rowIndex: number; columnIndex: number }
  rows?: { values: Cell[] }[]
}

function fixture(outcome: 'reject' | 'timeout-before' | 'timeout-after') {
  const db = seed(now)
  let rows = v4Sheets.map((sheet) => [
    sheet.headers.slice() as unknown[],
    ...(sheet.format === 'v4-settings'
      ? v4SettingsSpec.map(({ key, meaning }) =>
          encodeV4SettingsRow(sheet.headers, key, db.Settings[0][key], meaning),
        )
      : db[sheet.tables[0]].map((row) => encodeV4SheetRow(sheet.tables[0], row, sheet.headers))),
  ])
  const original = structuredClone(rows)
  let pending: { id: string } | undefined
  const batches: unknown[][] = []
  const client = new GoogleClient({
    SHEETS_ID: 'fixture-v4',
    GOOGLE_CLIENT_EMAIL: 'fixture',
    GOOGLE_PRIVATE_KEY: 'fixture',
  })
  client.read = async <T>(url: string) => {
    if (!url.includes('batchGet'))
      return {
        sheets: v4Sheets.map((sheet, sheetId) => ({
          properties: { title: sheet.title, sheetId, gridProperties: { columnCount: sheet.headers.length } },
        })),
      } as T
    const requested = new URL(url).searchParams.getAll('ranges')
    return {
      valueRanges: requested.map((range) => {
        const title = range.split('!')[0].replace(/^\x27|\x27$/g, '')
        const index = v4Sheets.findIndex((sheet) => sheet.title === title)
        if (index < 0) throw new Error(`Unknown fixture range: ${range}`)
        return { values: structuredClone(rows[index]) }
      }),
    } as T
  }
  client.batch = async (requests) => {
    batches.push(structuredClone(requests))
    if (outcome === 'timeout-before') throw new Error('simulated timeout before commit')
    const next = structuredClone(rows)
    for (const entry of requests as Record<string, Update>[]) {
      const op = entry.updateCells ?? entry.appendCells
      if (!op) throw new Error('unexpected fixture request')
      const sheetId = op.start?.sheetId ?? op.sheetId
      if (sheetId === undefined || !next[sheetId] || !op.rows) throw new Error('invalid fixture request')
      const firstRow = op.start?.rowIndex ?? next[sheetId].length
      for (const [offset, row] of op.rows.entries()) {
        const values = row.values.map(
          ({ userEnteredValue }) =>
            userEnteredValue?.stringValue ??
            userEnteredValue?.numberValue ??
            userEnteredValue?.boolValue ??
            '',
        )
        next[sheetId][firstRow + offset] = values
      }
      if (outcome === 'reject') {
        expect(next).not.toEqual(rows)
        return new Response('invalid request in later subrequest', { status: 400 })
      }
    }
    rows = next
    throw new Error('simulated timeout after commit')
  }
  const sheets = new SheetsStore(client, {
    get: async () => pending,
    put: async (value) => {
      pending = value
    },
    clear: async () => {
      pending = undefined
    },
  })
  const repository = coordinated(
    () => sheets.load(),
    (next, before) => sheets.save(next, before),
  )
  const app = createApi({ repository, mode: 'demo', clock: () => now })
  const item = db.Ingredients[0]
  const body = { mode: 'add', items: [{ ingredientId: item.id, quantity: 1, note: '' }], batchNote: '' }
  const call = () =>
    app.request('/api/v1/stock-batches', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer demo-manager',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'fixture-t17',
      },
      body: JSON.stringify(body),
    })
  return { call, batches, rows: () => rows, original, pending: () => pending, sheets }
}

describe('T67 T05/T17 mocked V4 transaction boundary', () => {
  it('sends changes to multiple tables and marker in one batch; rejected batch leaves all mock rows unchanged', async () => {
    const f = fixture('reject')
    expect((await f.call()).status).toBe(503)
    expect(f.batches).toHaveLength(1)
    const text = JSON.stringify(f.batches[0])
    expect(text).toContain('commit_')
    const ids = new Set(
      (f.batches[0] as Record<string, Update>[]).map(
        (request) => request.appendCells?.sheetId ?? request.updateCells?.start?.sheetId,
      ),
    )
    expect(ids.size).toBeGreaterThanOrEqual(3)
    expect(f.rows()).toEqual(f.original)
    expect(f.pending()).toBeUndefined()
  })
  it('does not send again after a timeout before commit when outcome is unknown', async () => {
    const f = fixture('timeout-before')
    expect((await f.call()).status).toBe(503)
    expect(f.pending()).toBeDefined()
    expect(f.rows()).toEqual(f.original)
    expect((await f.call()).status).toBe(503)
    expect(f.batches).toHaveLength(1)
  })
  it('finds marker after timeout after commit and replays the same key once', async () => {
    const f = fixture('timeout-after')
    expect((await f.call()).status).toBe(200)
    expect(f.pending()).toBeUndefined()
    expect((await f.call()).status).toBe(200)
    expect(f.batches).toHaveLength(1)
    const current = await f.sheets.load()
    expect(current.Operations.filter((row) => row.action === 'POST stock-batches')).toHaveLength(1)
    expect(current.StockReports.filter((row) => row.shiftId.startsWith('batch:'))).toHaveLength(1)
  })
})
