import { isDeepStrictEqual } from 'node:util'
import {
  entities,
  isStockBatchShiftId,
  tableNames,
  type Table,
  type Tables,
} from '../../../packages/contracts/src/index.ts'
import { classify, isCommitMarker, stockStatusFromQuantity } from './domain.ts'
import {
  encodeV4SettingsRow,
  encodeV4SheetRow,
  v4SettingsSpec,
  v4Sheets,
  v25Sheets,
} from './infrastructure/google.ts'

export type V4AuditReport = {
  totalRecords: number
  tableCounts: Record<Table, number>
  activeShifts: number
  softDeletedShifts: number
  fkChecked: number
  fkExceptions: Record<string, number>
  fkMismatches: string[]
  duplicateDeviceTokens: { token: string; deviceIds: string[]; employeeIds: string[]; activeCount: number }[]
  warnings: string[]
  errors: string[]
}

export function prepareV4Database(sourceDb: Tables): Tables {
  const db = structuredClone(sourceDb)
  const existingShiftIds = new Set(db.Shifts.map((s) => s.id))

  for (const op of db.Operations) {
    if (!op.action.startsWith('DELETE shifts/')) continue
    const shiftId = op.action.slice('DELETE shifts/'.length)
    if (!shiftId || existingShiftIds.has(shiftId)) continue
    const snapshot = op.result
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) continue
    const raw = snapshot as Record<string, unknown>
    if (raw.id !== shiftId) continue

    const audit = db.AuditLogs.find(
      (a) => a.action === 'shifts' && a.subject === shiftId && a.detail.startsWith('Xóa ca làm:'),
    )
    const deletedAt = audit?.createdAt ?? op.createdAt
    const rawNote = typeof raw.note === 'string' ? raw.note.trim() : ''
    const restored = entities.Shifts.parse({
      id: raw.id,
      version: raw.version,
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
      templateId: raw.templateId,
      name: raw.name,
      date: raw.date,
      startsAt: raw.startsAt,
      endsAt: raw.endsAt,
      opensAt: raw.opensAt,
      closesAt: raw.closesAt,
      capacity: raw.capacity,
      ...(rawNote ? { note: rawNote } : {}),
      deletedAt,
    })
    db.Shifts.push(restored)
    existingShiftIds.add(shiftId)
  }

  for (const tpl of db.ShiftTemplates) {
    if (tpl.note !== undefined && tpl.note.trim() === '') delete tpl.note
  }
  for (const shift of db.Shifts) {
    if (shift.note !== undefined && shift.note.trim() === '') delete shift.note
  }

  db.Shifts.sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id),
  )

  const ingredientsById = new Map(db.Ingredients.map((i) => [i.id, i]))
  for (const detail of db.StockReportDetails) {
    const ingredient = ingredientsById.get(detail.ingredientId)
    if (ingredient) {
      const qtyStatus = classify(detail.quantity, ingredient.minimum, true) as 'ENOUGH' | 'LOW' | 'OUT'
      detail.quantityStatus = qtyStatus
      detail.status = stockStatusFromQuantity(detail.good, qtyStatus)
    } else if (detail.quantityStatus) {
      detail.status = stockStatusFromQuantity(detail.good, detail.quantityStatus)
    }
  }

  return db
}

export function auditV4Database(db: Tables): V4AuditReport {
  const errors: string[] = []
  const warnings: string[] = []
  const tableCounts = {} as Record<Table, number>
  let totalRecords = 0

  for (const table of tableNames) {
    const rows = db[table]
    tableCounts[table] = rows.length
    totalRecords += rows.length
    const seen = new Set<string>()
    for (const row of rows) {
      if (!row.id) errors.push(`${table}: thiếu khóa chính id`)
      else if (seen.has(row.id)) errors.push(`${table}: trùng khóa chính id=${row.id}`)
      seen.add(row.id)
    }
  }

  const empCodes = new Set<string>()
  for (const emp of db.Employees) {
    if (!emp.code) continue
    if (empCodes.has(emp.code)) errors.push(`Employees: trùng code=${emp.code}`)
    empCodes.add(emp.code)
  }

  const roleKeys = new Set<string>()
  for (const perm of db.Permissions) {
    const composite = `${perm.role}::${perm.key}`
    if (roleKeys.has(composite)) errors.push(`Permissions: trùng (role,key)=${composite}`)
    roleKeys.add(composite)
  }

  const stockPairs = new Set<string>()
  for (const detail of db.StockReportDetails) {
    const composite = `${detail.reportId}::${detail.ingredientId}`
    if (stockPairs.has(composite))
      errors.push(`StockReportDetails: trùng (reportId,ingredientId)=${composite}`)
    stockPairs.add(composite)
  }

  const roleCodes = new Set(db.Roles.map((r) => r.code))
  const empIds = new Set(db.Employees.map((e) => e.id))
  const tplIds = new Set(db.ShiftTemplates.map((t) => t.id))
  const shiftIds = new Set(db.Shifts.map((s) => s.id))
  const attIds = new Set(db.Attendance.map((a) => a.id))
  const periodIds = new Set(db.PayrollPeriods.map((p) => p.id))
  const reportIds = new Set(db.StockReports.map((r) => r.id))
  const ingIds = new Set(db.Ingredients.map((i) => i.id))
  const chkTplIds = new Set(db.ChecklistTemplates.map((c) => c.id))
  const chkItemIds = new Set(db.ChecklistItems.map((i) => i.id))

  let fkChecked = 0
  const fkMismatches: string[] = []
  const fkExceptions: Record<string, number> = {}
  const checkFk = (
    table: Table,
    column: string,
    value: string | undefined,
    validSet: Set<string>,
    allow?: (val: string) => boolean,
  ) => {
    if (value === undefined || value === '') return
    fkChecked++
    if (validSet.has(value)) return
    if (allow?.(value)) {
      const key = `${table}.${column}`
      fkExceptions[key] = (fkExceptions[key] ?? 0) + 1
      return
    }
    const msg = `${table}.${column}=${value} không tồn tại`
    fkMismatches.push(msg)
    errors.push(msg)
  }

  for (const row of db.Employees) checkFk('Employees', 'role', row.role, roleCodes)
  for (const row of db.Permissions) checkFk('Permissions', 'role', row.role, roleCodes)
  for (const row of db.Shifts) checkFk('Shifts', 'templateId', row.templateId, tplIds)
  for (const row of db.ShiftRegistrations) {
    checkFk('ShiftRegistrations', 'shiftId', row.shiftId, shiftIds)
    checkFk('ShiftRegistrations', 'employeeId', row.employeeId, empIds)
    checkFk('ShiftRegistrations', 'cancelReviewedBy', row.cancelReviewedBy, empIds)
  }
  for (const row of db.Attendance) {
    checkFk('Attendance', 'shiftId', row.shiftId, shiftIds)
    checkFk('Attendance', 'employeeId', row.employeeId, empIds)
  }
  for (const row of db.AttendanceRequests) {
    checkFk('AttendanceRequests', 'attendanceId', row.attendanceId, attIds)
    checkFk('AttendanceRequests', 'shiftId', row.shiftId, shiftIds)
    checkFk('AttendanceRequests', 'employeeId', row.employeeId, empIds)
    checkFk('AttendanceRequests', 'reviewedBy', row.reviewedBy, empIds)
  }
  for (const row of db.SalaryRates) checkFk('SalaryRates', 'employeeId', row.employeeId, empIds)
  for (const row of db.PayrollDetails) {
    checkFk('PayrollDetails', 'periodId', row.periodId, periodIds)
    checkFk('PayrollDetails', 'employeeId', row.employeeId, empIds)
    checkFk('PayrollDetails', 'attendanceId', row.attendanceId, attIds)
  }
  for (const row of db.StockReports) {
    checkFk('StockReports', 'shiftId', row.shiftId, shiftIds, isStockBatchShiftId)
    checkFk('StockReports', 'employeeId', row.employeeId, empIds, (value) => value === 'system')
  }
  for (const row of db.StockReportDetails) {
    checkFk('StockReportDetails', 'reportId', row.reportId, reportIds)
    checkFk('StockReportDetails', 'ingredientId', row.ingredientId, ingIds)
  }
  for (const row of db.ChecklistTemplates) checkFk('ChecklistTemplates', 'templateId', row.templateId, tplIds)
  for (const row of db.ChecklistItems) checkFk('ChecklistItems', 'checklistId', row.checklistId, chkTplIds)
  for (const row of db.ChecklistResults) {
    checkFk('ChecklistResults', 'shiftId', row.shiftId, shiftIds)
    checkFk('ChecklistResults', 'itemId', row.itemId, chkItemIds)
    checkFk('ChecklistResults', 'employeeId', row.employeeId, empIds)
  }
  for (const row of db.Notifications) checkFk('Notifications', 'employeeId', row.employeeId, empIds)
  for (const row of db.Devices) checkFk('Devices', 'employeeId', row.employeeId, empIds)
  for (const row of db.AuditLogs) checkFk('AuditLogs', 'employeeId', row.employeeId, empIds)
  for (const row of db.Operations)
    checkFk('Operations', 'employeeId', row.employeeId, empIds, (v) => v === 'system')

  const byToken = new Map<string, Tables['Devices']>()
  for (const device of db.Devices) {
    const list = byToken.get(device.token) ?? []
    list.push(device)
    byToken.set(device.token, list)
  }
  const duplicateDeviceTokens: V4AuditReport['duplicateDeviceTokens'] = []
  for (const [token, devices] of byToken.entries()) {
    if (devices.length > 1) {
      const activeCount = devices.filter((d) => d.active).length
      duplicateDeviceTokens.push({
        token,
        deviceIds: devices.map((d) => d.id),
        employeeIds: devices.map((d) => d.employeeId),
        activeCount,
      })
      warnings.push(
        `Devices: token trùng ở ${devices.length} thiết bị (${devices.map((d) => d.employeeId).join(', ')}, active=${activeCount})`,
      )
      if (activeCount > 1) errors.push(`Devices: có ${activeCount} thiết bị active dùng chung 1 token`)
    }
  }

  return {
    totalRecords,
    tableCounts,
    activeShifts: db.Shifts.filter((s) => !s.deletedAt).length,
    softDeletedShifts: db.Shifts.filter((s) => !!s.deletedAt).length,
    fkChecked,
    fkExceptions,
    fkMismatches,
    duplicateDeviceTokens,
    warnings,
    errors,
  }
}

export function verifyV4Migration(expectedDb: Tables, actualDb: Tables) {
  const normalizeRows = (table: Table, rows: Tables[Table]) => {
    const filtered =
      table === 'Operations' ? (rows as Tables['Operations']).filter((op) => !isCommitMarker(op)) : rows
    return JSON.parse(JSON.stringify([...filtered].sort((a, b) => a.id.localeCompare(b.id))))
  }
  for (const table of tableNames) {
    const expected = normalizeRows(table, expectedDb[table])
    const actual = normalizeRows(table, actualDb[table])
    if (!isDeepStrictEqual(actual, expected))
      throw new Error(
        `Đối soát V4 thất bại ở bảng ${table} (expected=${expected.length}, actual=${actual.length}).`,
      )
  }
}

const rawCell = (value: string | boolean | number) =>
  typeof value === 'number'
    ? { userEnteredValue: { numberValue: value } }
    : typeof value === 'boolean'
      ? { userEnteredValue: { boolValue: value } }
      : value !== ''
        ? { userEnteredValue: { stringValue: value } }
        : {}

export function buildV4SpreadsheetRequests(
  db: Tables,
  options: { startSheetId?: number; includeDocs?: boolean; deleteSheetIdZero?: boolean; v25?: boolean } = {},
) {
  const layout = options.v25 ? v25Sheets : v4Sheets
  let nextSheetId = options.startSheetId ?? 1001
  const includeDocs = options.includeDocs ?? true
  const requests: unknown[] = []
  const audit = auditV4Database(db)

  const addTab = (title: string, headers: string[], rows: (string | boolean | number)[][], filter = true) => {
    const sheetId = nextSheetId++
    requests.push({
      addSheet: {
        properties: {
          title,
          sheetId,
          gridProperties: {
            frozenRowCount: 1,
            columnCount: headers.length,
            rowCount: Math.max(rows.length + 1, 20),
          },
        },
      },
    })
    requests.push({
      updateCells: {
        start: { sheetId, rowIndex: 0, columnIndex: 0 },
        rows: [
          {
            values: headers.map((stringValue) => ({
              userEnteredValue: { stringValue },
              userEnteredFormat: {
                backgroundColor: { red: 0.89, green: 0.94, blue: 0.9 },
                textFormat: { bold: true },
              },
            })),
          },
          ...rows.map((row) => ({ values: row.map(rawCell) })),
        ],
        fields: 'userEnteredValue,userEnteredFormat',
      },
    })
    if (filter) {
      requests.push({
        setBasicFilter: {
          filter: {
            range: { sheetId, startRowIndex: 0, startColumnIndex: 0, endColumnIndex: headers.length },
          },
        },
      })
    }
    requests.push({
      updateDimensionProperties: {
        range: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: headers.length },
        properties: { pixelSize: 150 },
        fields: 'pixelSize',
      },
    })
  }

  if (includeDocs) {
    addTab(
      'HUONG_DAN',
      ['Mục', 'Giá trị', 'Ghi chú'],
      [
        ['Phiên bản DB', 'Cưng Tea V4', '23 bảng dữ liệu tách riêng + 2 tab tài liệu'],
        [
          'Tổng bản ghi',
          audit.totalRecords,
          `Ca hoạt động: ${audit.activeShifts}; Ca xóa mềm: ${audit.softDeletedShifts}`,
        ],
        [
          'Khóa ngoại đã kiểm tra',
          audit.fkChecked,
          `Ngoại lệ hệ thống: ${JSON.stringify(audit.fkExceptions)}`,
        ],
        [
          'Quy tắc sửa dữ liệu',
          'Qua ứng dụng',
          'Không sửa ID, tên cột, thứ tự dòng hoặc xóa trực tiếp khi backend đang ghi',
        ],
        ['Timestamp & ID', 'RAW ISO 8601 UTC', 'Giữ nguyên ký tự T, mili giây và toàn bộ UUID/ID hệ thống'],
      ],
      false,
    )
    addTab(
      'TU_DIEN',
      ['Bảng', 'Cột', 'Bắt buộc', 'Ghi chú'],
      layout.flatMap((sheet) =>
        sheet.headers.map((col) => [
          sheet.title,
          col,
          ['id', 'version', 'createdAt', 'updatedAt', 'key'].includes(col) ? 'Có' : 'Theo nghiệp vụ',
          sheet.title === 'StockReportDetails' && col === 'quantityStatus'
            ? 'Thay cho status trùng; kết hợp good để xác định BAD'
            : sheet.title === 'Shifts' && col === 'deletedAt'
              ? 'UTC ISO 8601 khi xóa mềm; trống = ca đang hoạt động'
              : '',
        ]),
      ),
    )
  }

  for (const sheet of layout) {
    if (sheet.format === 'v4-settings') {
      const current = db.Settings[0]
      const rows = current
        ? v4SettingsSpec.map((spec) =>
            encodeV4SettingsRow(
              sheet.headers,
              spec.key as string,
              Reflect.get(current, spec.key),
              spec.meaning,
            ),
          )
        : []
      addTab(sheet.title, sheet.headers, rows)
    } else {
      const table = sheet.tables[0]
      const rows = db[table].map((row) => encodeV4SheetRow(table, row, sheet.headers))
      addTab(sheet.title, sheet.headers, rows)
    }
  }

  if (options.deleteSheetIdZero) requests.push({ deleteSheet: { sheetId: 0 } })
  return requests
}

export function prepareV25Migration(sourceDb: Tables): {
  migrated: Tables
  audit: V4AuditReport
  backup: Tables
} {
  const backup = structuredClone(sourceDb)
  const auditBefore = auditV4Database(backup)
  if (auditBefore.errors.length > 0) {
    throw new Error(`Dữ liệu nguồn không hợp lệ: ${auditBefore.errors.join('; ')}`)
  }
  const migrated = prepareV4Database(backup)
  // Explicitly preserve unknown stock/cost/expiry: never infer onHandQty, availableQty, averageUnitCost, or STOCK_IN from old StockReports.
  for (const ing of migrated.Ingredients) {
    if (ing.itemType === undefined) ing.itemType = 'RAW_MATERIAL'
    if (ing.onHandQty === undefined) ing.onHandQty = null
    if (ing.availableQty === undefined) ing.availableQty = null
    if (ing.averageUnitCost === undefined) ing.averageUnitCost = null
    if (ing.costStatus === undefined) ing.costStatus = 'UNKNOWN'
    if (ing.replenishMethod === undefined) ing.replenishMethod = 'PURCHASE'
    if (ing.staffCountEnabled === undefined) ing.staffCountEnabled = true
    if (ing.staffWasteAllowed === undefined) ing.staffWasteAllowed = false
    if (ing.trackBatch === undefined) ing.trackBatch = false
  }
  const auditAfter = auditV4Database(migrated)
  if (auditAfter.errors.length > 0) {
    throw new Error(`Kiểm tra sau chuẩn bị V2.5 thất bại: ${auditAfter.errors.join('; ')}`)
  }
  return { migrated, audit: auditAfter, backup }
}

export function auditV25Migration(
  before: Tables,
  after: Tables,
): {
  ok: boolean
  errors: string[]
  preservedTables: number
} {
  const errors: string[] = []
  let preservedTables = 0
  for (const table of tableNames) {
    const beforeIds = before[table].map((r) => r.id).sort()
    const afterIds = after[table].map((r) => r.id).sort()
    if (beforeIds.length !== afterIds.length || beforeIds.some((id, i) => id !== afterIds[i])) {
      errors.push(`Bảng ${table} lệch ID hoặc số lượng bản ghi (${beforeIds.length} -> ${afterIds.length}).`)
    } else {
      preservedTables++
    }
  }
  if (
    after.InventoryDocuments.some((d) => d.docType === 'STOCK_IN') &&
    before.InventoryDocuments.length === 0
  ) {
    errors.push('Không được tự suy diễn phiếu nhập từ báo cáo cũ.')
  }
  for (const ing of after.Ingredients) {
    const prev = before.Ingredients.find((x) => x.id === ing.id)
    if (prev && prev.onHandQty === undefined && ing.onHandQty !== null) {
      errors.push(`Nguyên liệu ${ing.id} bị tự suy diễn tồn đầu kỳ (${String(ing.onHandQty)}).`)
    }
    if (prev && prev.averageUnitCost === undefined && ing.averageUnitCost !== null) {
      errors.push(`Nguyên liệu ${ing.id} bị tự suy diễn giá vốn (${String(ing.averageUnitCost)}).`)
    }
  }
  const audit = auditV4Database(after)
  errors.push(...audit.errors)
  return { ok: errors.length === 0, errors, preservedTables }
}

export function rollbackV25DryRun(backup: Tables, _mutated: Tables): Tables {
  const restored = structuredClone(backup)
  const audit = auditV4Database(restored)
  if (audit.errors.length > 0) {
    throw new Error(`Rollback V2.5 phát hiện lỗi toàn vẹn: ${audit.errors.join('; ')}`)
  }
  for (const table of tableNames) {
    if (!isDeepStrictEqual(restored[table], backup[table])) {
      throw new Error(`Rollback V2.5 không khớp bảng ${table}.`)
    }
  }
  return restored
}
