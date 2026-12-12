import { describe, expect, it } from 'vitest'
import { empty } from '../apps/api/src/domain'
import {
  decodeV4SheetRow,
  encodeV4SheetRow,
  GoogleClient,
  SheetsStore,
  v4Sheets,
  v25Sheets,
} from '../apps/api/src/infrastructure/google'
import { seed } from '../apps/api/src/seed'
import {
  auditV25Migration,
  auditV4Database,
  buildV4SpreadsheetRequests,
  prepareV25Migration,
  prepareV4Database,
  rollbackV25DryRun,
  verifyV4Migration,
} from '../apps/api/src/v4-migration'

describe('V4 DB migration & audit', () => {
  it('khôi phục ca xóa mềm từ Operations + AuditLogs, chuẩn hóa quantityStatus và giữ thiết bị inactive', () => {
    const base = seed(new Date('2026-12-08T03:00:00Z'))
    const deletedShift = structuredClone(base.Shifts[0])
    base.Shifts = base.Shifts.filter((s) => s.id !== deletedShift.id)
    // Xóa các bản ghi phụ thuộc không cần thiết hoặc giữ để audit FK sau khôi phục
    base.Operations.push({
      id: 'owner_del_1',
      version: 1,
      createdAt: '2026-12-08T14:58:38.624Z',
      updatedAt: '2026-12-08T14:58:38.624Z',
      employeeId: 'owner',
      action: `DELETE shifts/${deletedShift.id}`,
      request: 'hash-del',
      result: { ...deletedShift, note: '' },
    })
    base.AuditLogs.push({
      id: 'audit_del_1',
      version: 1,
      createdAt: '2026-12-08T14:58:38.624Z',
      updatedAt: '2026-12-08T14:58:38.624Z',
      employeeId: 'owner',
      action: 'shifts',
      subject: deletedShift.id,
      detail: `Xóa ca làm: ${deletedShift.name} · ${deletedShift.date}`,
    })
    base.Operations.push({
      id: 'system_sheet_commit',
      version: 1,
      createdAt: '2026-12-08T15:15:13.619Z',
      updatedAt: '2026-12-08T15:15:13.619Z',
      employeeId: 'system',
      action: 'Google Sheets commit',
      request: 'commit_1',
      result: null,
    })
    base.Devices = [
      {
        id: 'dev-1',
        version: 1,
        createdAt: '2026-12-08T01:00:00.000Z',
        updatedAt: '2026-12-08T01:00:00.000Z',
        employeeId: 'owner',
        label: 'Web',
        token: 'dup-token',
        active: false,
      },
      {
        id: 'dev-2',
        version: 1,
        createdAt: '2026-12-08T02:00:00.000Z',
        updatedAt: '2026-12-08T02:00:00.000Z',
        employeeId: 'employee-1',
        label: 'Web',
        token: 'dup-token',
        active: false,
      },
    ]

    base.ShiftTemplates[0].note = ''
    base.Shifts[0].note = '   '
    const prepared = prepareV4Database(base)
    expect(prepared.ShiftTemplates[0].note).toBeUndefined()
    expect(prepared.Shifts[0].note).toBeUndefined()
    const restored = prepared.Shifts.find((s) => s.id === deletedShift.id)
    expect(restored).toBeDefined()
    expect(restored?.deletedAt).toBe('2026-12-08T14:58:38.624Z')
    expect(restored?.note).toBeUndefined()

    const audit = auditV4Database(prepared)
    expect(audit.errors).toEqual([])
    expect(audit.softDeletedShifts).toBe(1)
    expect(audit.fkExceptions).toEqual({ 'Operations.employeeId': 1 })
    expect(audit.duplicateDeviceTokens).toHaveLength(1)
    expect(audit.warnings).toHaveLength(1)
  })

  it('phát hiện sai lệch khi đối soát V4', () => {
    const db = empty()
    const modified = structuredClone(db)
    modified.Roles.push({
      id: 'OWNER',
      version: 1,
      createdAt: '2026-12-08T00:00:00.000Z',
      updatedAt: '2026-12-08T00:00:00.000Z',
      code: 'OWNER',
      name: 'Chủ quán',
    })
    expect(() => verifyV4Migration(db, modified)).toThrow('Đối soát V4 thất bại ở bảng Roles')
  })

  it('đối soát round-trip buildV4SpreadsheetRequests -> SheetsStore (v4Sheets) đạt 100%', async () => {
    const source = prepareV4Database(seed(new Date('2026-12-08T03:00:00Z')))
    const reqs = buildV4SpreadsheetRequests(source) as Record<string, unknown>[]
    const sheetRows = new Map<string, unknown[][]>()
    for (const req of reqs) {
      if ('updateCells' in req) {
        const uc = req.updateCells as {
          start: { sheetId: number }
          rows: { values: { userEnteredValue?: Record<string, unknown> }[] }[]
        }
        const addReq = reqs.find(
          (r) =>
            'addSheet' in r &&
            (r.addSheet as { properties: { sheetId: number } }).properties.sheetId === uc.start.sheetId,
        ) as { addSheet: { properties: { title: string } } } | undefined
        if (!addReq) continue
        const title = addReq.addSheet.properties.title
        sheetRows.set(
          title,
          uc.rows.map((row) =>
            row.values.map((v) => {
              const u = v.userEnteredValue
              if (!u) return ''
              if ('numberValue' in u) return u.numberValue
              if ('boolValue' in u) return u.boolValue
              if ('stringValue' in u) return u.stringValue
              return ''
            }),
          ),
        )
      }
    }

    const client = new GoogleClient({ SHEETS_ID: 'v4-rt', GOOGLE_CLIENT_EMAIL: 'e', GOOGLE_PRIVATE_KEY: 'k' })
    client.read = async <T>(url: string) => {
      if (!url.includes('batchGet')) {
        return {
          sheets: [
            { properties: { title: 'HUONG_DAN', sheetId: 1, gridProperties: { columnCount: 3 } } },
            { properties: { title: 'TU_DIEN', sheetId: 2, gridProperties: { columnCount: 4 } } },
            ...v4Sheets.map((s, idx) => ({
              properties: {
                title: s.title,
                sheetId: idx + 10,
                gridProperties: { columnCount: s.headers.length },
              },
            })),
          ],
        } as T
      }
      return {
        valueRanges: v4Sheets.map((s) => ({ values: sheetRows.get(s.title) ?? [s.headers] })),
      } as T
    }

    const store = new SheetsStore(client, {
      get: async () => undefined,
      put: async () => {},
      clear: async () => {},
    })
    const actual = await store.load()
    verifyV4Migration(source, actual)
  })

  it('T68: dry-run V2.5 giữ 100% ID/FK, không suy diễn tồn/giá/mẻ/phiếu nhập, bác lỗi và rollback sạch', () => {
    const emptyDb = empty()
    const emptyRes = prepareV25Migration(emptyDb)
    expect(auditV25Migration(emptyDb, emptyRes.migrated).ok).toBe(true)

    const source = seed(new Date('2026-12-08T03:00:00Z'))
    source.Shifts.reverse()
    if (source.StockReportDetails[0]) {
      source.StockReportDetails[0].quantity = 0
    }
    const { migrated, backup } = prepareV25Migration(source)
    const report = auditV25Migration(source, migrated)
    expect(report.ok).toBe(true)
    expect(migrated.InventoryDocuments).toHaveLength(0)
    expect(migrated.InventoryBatches).toHaveLength(0)
    expect(migrated.InventoryMovements).toHaveLength(0)
    for (const ing of migrated.Ingredients) {
      expect(ing.onHandQty).toBeNull()
      expect(ing.availableQty).toBeNull()
      expect(ing.averageUnitCost).toBeNull()
      expect(ing.costStatus).toBe('UNKNOWN')
    }
    expect(migrated.StockReportDetails[0]?.quantity).toBe(0)

    const rolledBack = rollbackV25DryRun(backup, migrated)
    expect(rolledBack).toEqual(source)

    const brokenFk = structuredClone(source)
    brokenFk.StockReportDetails[0].ingredientId = 'missing-ing-id'
    expect(() => prepareV25Migration(brokenFk)).toThrow()

    const dupId = structuredClone(source)
    dupId.Ingredients.push(structuredClone(dupId.Ingredients[0]))
    expect(() => prepareV25Migration(dupId)).toThrow()
  })
})

it('bảng thử V2.5 giữ phạm vi checklist và số duyệt kiểm kê qua round-trip', () => {
  const db = seed(new Date('2026-12-11T03:00:00Z'))
  const report = {
    ...db.StockReports[0],
    reviewMode: 'REPORT' as const,
    reportStatus: 'RECONCILED' as const,
    assignedIngredientIds: [db.Ingredients[0].id],
  }
  const detail = { ...db.StockReportDetails[0], confirmedQuantity: 0, reconcileStatus: 'APPROVED' as const }
  const template = {
    ...db.ChecklistTemplates[0],
    applyFrom: report.date,
    applyTo: report.date,
    assignedEmployeeId: report.employeeId,
  }
  const item = { ...db.ChecklistItems[0], instructions: 'Lau khô trước khi cất.' }
  const rows = {
    StockReports: report,
    StockReportDetails: detail,
    ChecklistTemplates: template,
    ChecklistItems: item,
  }
  for (const table of [
    'StockReports',
    'StockReportDetails',
    'ChecklistTemplates',
    'ChecklistItems',
  ] as const) {
    const sheet = v25Sheets.find((entry) => entry.title === table)
    if (!sheet) throw new Error('Thiếu header V2.5.')
    const encoded = encodeV4SheetRow(table, rows[table], sheet.headers)
    expect(decodeV4SheetRow(table, encoded, sheet.headers)).toMatchObject(rows[table])
  }
  const requests = buildV4SpreadsheetRequests(db, { v25: true, includeDocs: false })
  expect(requests.some((request) => JSON.stringify(request).includes('confirmedQuantity'))).toBeTruthy()
})
