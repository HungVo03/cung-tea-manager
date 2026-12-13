import { importPKCS8, SignJWT } from 'jose'
import { entities, tableNames, type Table, type Tables } from '../../../../packages/contracts/src/index.ts'
import { empty, isCommitMarker, metadata, stockStatusFromQuantity } from '../domain.ts'
export { isCommitMarker }
import { Problem } from '../services.ts'
export type GoogleConfig = {
  GOOGLE_CLIENT_EMAIL: string
  GOOGLE_PRIVATE_KEY: string
  SHEETS_ID: string
  DRIVE_FOLDER_ID?: string
}
export const headersFor = (table: Table) => Object.keys(entities[table].shape)
const parseCell = (value: unknown) =>
  typeof value === 'string' && value !== '' ? JSON.parse(value) : undefined
const backoff = (attempt: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, 300 * 2 ** attempt + Math.random() * 100))
const unavailable = (message: string) => new Problem(503, 'GOOGLE', message)
type Row = { index: number; cells: unknown[] }
export type SheetFormat = 'legacy' | 'rows' | 'system' | 'v4' | 'v4-settings'
export type Sheet = {
  title: string
  tables: readonly Table[]
  headers: string[]
  format: SheetFormat
}
const mergedTables = {
  Access: ['Roles', 'Permissions'],
  ShiftSchedule: ['ShiftTemplates', 'Shifts'],
  Timekeeping: ['Attendance', 'AttendanceRequests'],
  InventoryReports: ['StockReports', 'StockReportDetails'],
  Checklists: ['ChecklistTemplates', 'ChecklistItems'],
  System: ['Devices', 'AuditLogs', 'Operations', 'ScheduledJobs'],
} satisfies Record<string, Table[]>
const merged = new Set<Table>(Object.values(mergedTables).flat())
export const v25OnlyTables = new Set<Table>([
  'InventoryMovements',
  'InventoryDocuments',
  'InventoryBatches',
  'Recipes',
  'PayrollTransactions',
])
const v20TableNames = tableNames.filter((t) => !v25OnlyTables.has(t))
const v20IngredientExtra = new Set([
  'defaultSupplier',
  'code',
  'itemType',
  'imageUrl',
  'displayUnit',
  'conversionFactor',
  'onHandQty',
  'availableQty',
  'targetQty',
  'replenishMethod',
  'staffCountEnabled',
  'staffWasteAllowed',
  'trackBatch',
  'defaultShelfLifeHours',
  'averageUnitCost',
  'costStatus',
  'storageNote',
  'abnormalDropPercent',
])
const v20SettingsExtra = new Set([
  'payslipTemplate',
  'registrationNotifyEnabled',
  'automationRules',
  'stockCountTemplates',
  'staffWasteEnabled',
  'abnormalDropPercent',
  'aiAssistantEnabled',
  'aiMonthlyBudgetVnd',
  'aiDailyLimit',
  'overtimeMultiplier',
  'nightShiftMultiplier',
])
const v20StockExtra = new Set([
  'reportStatus',
  'assignedIngredientIds',
  'templateId',
  'templateName',
  'countedAt',
  'reviewedBy',
  'reviewedAt',
  'referenceQty',
  'referenceVersion',
  'deltaQty',
  'reconcileStatus',
  'reviewMode',
  'confirmedQuantity',
  'movementId',
])
const v25ChecklistExtra = new Set(['applyFrom', 'applyTo', 'assignedEmployeeId', 'instructions'])
const v20PayrollPeriodExtra = new Set(['paymentStatus', 'confirmedAt', 'confirmedBy'])
export const legacySheets: Sheet[] = v20TableNames.map((table) => ({
  title: table,
  tables: [table],
  headers:
    table === 'Settings'
      ? headersFor(table).filter((h) => !v20SettingsExtra.has(h))
      : table === 'Ingredients'
        ? headersFor(table).filter((h) => !v20IngredientExtra.has(h))
        : table === 'StockReports' || table === 'StockReportDetails'
          ? headersFor(table).filter((h) => !v20StockExtra.has(h))
          : table === 'PayrollPeriods'
            ? headersFor(table).filter((h) => !v20PayrollPeriodExtra.has(h))
            : table === 'ChecklistTemplates' || table === 'ChecklistItems'
              ? headersFor(table).filter((h) => !v25ChecklistExtra.has(h))
              : headersFor(table),
  format: 'legacy',
}))
export const readableSheets: Sheet[] = [
  ...legacySheets
    .filter((sheet) => !merged.has(sheet.tables[0]))
    .map(
      (sheet): Sheet => ({
        ...sheet,
        format: 'rows',
      }),
    ),
  ...Object.entries(mergedTables).map(
    ([title, tables]): Sheet => ({
      title,
      tables,
      format: title === 'System' ? 'system' : 'rows',
      headers:
        title === 'System'
          ? ['type', 'id', 'data']
          : [
              'type',
              ...new Set(
                tables
                  .flatMap(headersFor)
                  .filter(
                    (field) =>
                      !(title === 'ShiftSchedule' && (field === 'note' || field === 'deletedAt')) &&
                      !(title === 'InventoryReports' && v20StockExtra.has(field)) &&
                      !(title === 'Checklists' && v25ChecklistExtra.has(field)) &&
                      ![
                        'outstandingReason',
                        'approval',
                        'requiresReview',
                        'dueTime',
                        'requiresPhoto',
                        'order',
                        'weekdays',
                        'registrationDays',
                        'closeBeforeMinutes',
                        'allowedRoles',
                        'autoRepeat',
                      ].includes(field),
                  ),
              ),
              ...(title === 'Timekeeping' ? ['outstandingReason'] : []),
              ...(title === 'Checklists' ? ['requiresReview', 'dueTime', 'requiresPhoto', 'order'] : []),
              ...(title === 'ShiftSchedule'
                ? ['weekdays', 'registrationDays', 'closeBeforeMinutes', 'allowedRoles', 'autoRepeat', 'note']
                : []),
            ],
    }),
  ),
]
export const v4SettingsSpec: {
  key: keyof Tables['Settings'][number]
  valueType: 'string' | 'number' | 'boolean' | 'json-string' | 'timestamp-utc'
  meaning: string
}[] = [
  { key: 'name', valueType: 'string', meaning: 'Tên quán' },
  { key: 'address', valueType: 'string', meaning: 'Địa chỉ' },
  { key: 'lateGrace', valueType: 'number', meaning: 'Cho phép trễ (phút)' },
  { key: 'registrationDays', valueType: 'number', meaning: 'Mở đăng ký ca trước (ngày)' },
  { key: 'checkoutReminder', valueType: 'boolean', meaning: 'Nhắc chấm công ra' },
  { key: 'autoSchedule', valueType: 'boolean', meaning: 'Tự sinh ca' },
  { key: 'gpsEnabled', valueType: 'boolean', meaning: 'Bắt buộc đúng vị trí GPS' },
  { key: 'networkEnabled', valueType: 'boolean', meaning: 'Bắt buộc đúng mạng quán' },
  { key: 'latitude', valueType: 'number', meaning: 'Vĩ độ quán' },
  { key: 'longitude', valueType: 'number', meaning: 'Kinh độ quán' },
  { key: 'radius', valueType: 'number', meaning: 'Bán kính cho phép (m)' },
  { key: 'allowedIps', valueType: 'json-string', meaning: 'Dải IP mạng quán' },
  { key: 'gpsAccuracy', valueType: 'number', meaning: 'Sai số GPS tối đa (m)' },
  { key: 'lateCancelHours', valueType: 'number', meaning: 'Hủy ca sát giờ (số giờ)' },
  { key: 'contactPhone', valueType: 'string', meaning: 'SĐT liên hệ' },
  { key: 'logoUrl', valueType: 'string', meaning: 'Logo' },
  { key: 'shiftReminderMinutes', valueType: 'number', meaning: 'Nhắc ca trước (phút)' },
  { key: 'stockReminderMinutes', valueType: 'number', meaning: 'Nhắc kiểm kho (phút)' },
  { key: 'checklistReminderMinutes', valueType: 'number', meaning: 'Nhắc checklist (phút)' },
  { key: 'checkInEarlyMinutes', valueType: 'number', meaning: 'Cho chấm công sớm (phút)' },
  { key: 'openTime', valueType: 'string', meaning: 'Giờ mở cửa' },
  { key: 'closeTime', valueType: 'string', meaning: 'Giờ đóng cửa' },
  { key: 'registrationNotifyEnabled', valueType: 'boolean', meaning: 'Thông báo mở đăng ký ca' },
  { key: 'automationRules', valueType: 'json-string', meaning: 'Quy tắc thông báo tự động' },
  { key: 'stockCountTemplates', valueType: 'json-string', meaning: 'Mẫu kiểm kê' },
  { key: 'payslipTemplate', valueType: 'json-string', meaning: 'Mẫu phiếu lương' },
  {
    key: 'staffWasteEnabled',
    valueType: 'boolean',
    meaning: 'Cho phép nhân viên gửi báo cáo hao hụt thành phẩm',
  },
  { key: 'abnormalDropPercent', valueType: 'number', meaning: 'Ngưỡng giảm tồn bất thường (%)' },
  { key: 'aiAssistantEnabled', valueType: 'boolean', meaning: 'Bật trợ lý AI điều hành' },
  { key: 'aiMonthlyBudgetVnd', valueType: 'number', meaning: 'Ngân sách AI tháng (VND)' },
  { key: 'aiDailyLimit', valueType: 'number', meaning: 'Giới hạn lượt AI mỗi ngày' },
  { key: 'overtimeMultiplier', valueType: 'number', meaning: 'Hệ số tăng ca' },
  { key: 'nightShiftMultiplier', valueType: 'number', meaning: 'Hệ số làm đêm' },
  { key: 'id', valueType: 'string', meaning: 'Khóa cấu hình gốc; giữ nguyên' },
  { key: 'version', valueType: 'number', meaning: 'Phiên bản bản ghi cấu hình' },
  { key: 'createdAt', valueType: 'timestamp-utc', meaning: 'Thời điểm tạo cấu hình (UTC)' },
  { key: 'updatedAt', valueType: 'timestamp-utc', meaning: 'Thời điểm cập nhật cấu hình (UTC)' },
]

export const v4Sheets: Sheet[] = [
  {
    title: 'Employees',
    tables: ['Employees'],
    format: 'v4',
    headers: [
      'code',
      'name',
      'role',
      'employmentStatus',
      'active',
      'email',
      'phone',
      'startedOn',
      'notes',
      'avatarUrl',
      'uid',
      'sessionRevokedAt',
      'id',
      'version',
      'createdAt',
      'updatedAt',
    ],
  },
  {
    title: 'Roles',
    tables: ['Roles'],
    format: 'v4',
    headers: ['code', 'name', 'id', 'version', 'createdAt', 'updatedAt'],
  },
  {
    title: 'Permissions',
    tables: ['Permissions'],
    format: 'v4',
    headers: ['role', 'key', 'enabled', 'id', 'version', 'createdAt', 'updatedAt'],
  },
  {
    title: 'ShiftTemplates',
    tables: ['ShiftTemplates'],
    format: 'v4',
    headers: [
      'name',
      'start',
      'end',
      'capacity',
      'active',
      'weekdays',
      'closeBeforeMinutes',
      'registrationDays',
      'allowedRoles',
      'autoRepeat',
      'note',
      'id',
      'version',
      'createdAt',
      'updatedAt',
    ],
  },
  {
    title: 'Shifts',
    tables: ['Shifts'],
    format: 'v4',
    headers: [
      'date',
      'name',
      'startsAt',
      'endsAt',
      'capacity',
      'opensAt',
      'closesAt',
      'templateId',
      'note',
      'deletedAt',
      'id',
      'version',
      'createdAt',
      'updatedAt',
    ],
  },
  {
    title: 'ShiftRegistrations',
    tables: ['ShiftRegistrations'],
    format: 'v4',
    headers: [
      'shiftId',
      'employeeId',
      'status',
      'cancelStatus',
      'cancelReviewedBy',
      'cancelReason',
      'id',
      'version',
      'createdAt',
      'updatedAt',
    ],
  },
  {
    title: 'Attendance',
    tables: ['Attendance'],
    format: 'v4',
    headers: [
      'shiftId',
      'employeeId',
      'inAt',
      'outAt',
      'breakMinutes',
      'minutes',
      'late',
      'early',
      'outstandingReason',
      'id',
      'version',
      'createdAt',
      'updatedAt',
      'approval',
    ],
  },
  {
    title: 'AttendanceRequests',
    tables: ['AttendanceRequests'],
    format: 'v4',
    headers: [
      'attendanceId',
      'shiftId',
      'employeeId',
      'inAt',
      'outAt',
      'breakMinutes',
      'reason',
      'status',
      'reviewedBy',
      'id',
      'version',
      'createdAt',
      'updatedAt',
    ],
  },
  {
    title: 'SalaryRates',
    tables: ['SalaryRates'],
    format: 'v4',
    headers: ['employeeId', 'effective', 'hourly', 'id', 'version', 'createdAt', 'updatedAt', 'effectiveAt'],
  },
  {
    title: 'PayrollPeriods',
    tables: ['PayrollPeriods'],
    format: 'v4',
    headers: ['name', 'from', 'to', 'status', 'id', 'version', 'createdAt', 'updatedAt'],
  },
  {
    title: 'PayrollDetails',
    tables: ['PayrollDetails'],
    format: 'v4',
    headers: [
      'periodId',
      'employeeId',
      'attendanceId',
      'date',
      'minutes',
      'hourly',
      'basePay',
      'allowance',
      'bonus',
      'adjustment',
      'total',
      'id',
      'version',
      'createdAt',
      'updatedAt',
      'rateSegments',
      'attendanceBonus',
      'performanceBonus',
      'deduction',
    ],
  },
  {
    title: 'Ingredients',
    tables: ['Ingredients'],
    format: 'v4',
    headers: [
      'name',
      'group',
      'unit',
      'minimum',
      'active',
      'order',
      'id',
      'version',
      'createdAt',
      'updatedAt',
    ],
  },
  {
    title: 'StockReports',
    tables: ['StockReports'],
    format: 'v4',
    headers: ['shiftId', 'employeeId', 'date', 'id', 'version', 'createdAt', 'updatedAt'],
  },
  {
    title: 'StockReportDetails',
    tables: ['StockReportDetails'],
    format: 'v4',
    headers: [
      'reportId',
      'ingredientId',
      'quantity',
      'good',
      'quantityStatus',
      'note',
      'id',
      'version',
      'createdAt',
      'updatedAt',
    ],
  },
  {
    title: 'ChecklistTemplates',
    tables: ['ChecklistTemplates'],
    format: 'v4',
    headers: [
      'templateId',
      'name',
      'active',
      'requiresReview',
      'requiresPhoto',
      'id',
      'version',
      'createdAt',
      'updatedAt',
    ],
  },
  {
    title: 'ChecklistItems',
    tables: ['ChecklistItems'],
    format: 'v4',
    headers: [
      'checklistId',
      'name',
      'order',
      'dueTime',
      'requiresReview',
      'requiresPhoto',
      'active',
      'id',
      'version',
      'createdAt',
      'updatedAt',
    ],
  },
  {
    title: 'ChecklistResults',
    tables: ['ChecklistResults'],
    format: 'v4',
    headers: [
      'shiftId',
      'itemId',
      'employeeId',
      'status',
      'note',
      'evidenceUrl',
      'id',
      'version',
      'createdAt',
      'updatedAt',
    ],
  },
  {
    title: 'Settings',
    tables: ['Settings'],
    format: 'v4-settings',
    headers: ['key', 'value', 'valueType', 'meaning'],
  },
  {
    title: 'Notifications',
    tables: ['Notifications'],
    format: 'v4',
    headers: ['title', 'body', 'employeeId', 'page', 'read', 'createdAt', 'id', 'version', 'updatedAt'],
  },
  {
    title: 'Devices',
    tables: ['Devices'],
    format: 'v4',
    headers: ['employeeId', 'label', 'token', 'active', 'id', 'version', 'createdAt', 'updatedAt'],
  },
  {
    title: 'AuditLogs',
    tables: ['AuditLogs'],
    format: 'v4',
    headers: ['createdAt', 'action', 'subject', 'detail', 'employeeId', 'id', 'version', 'updatedAt'],
  },
  {
    title: 'ScheduledJobs',
    tables: ['ScheduledJobs'],
    format: 'v4',
    headers: ['key', 'slot', 'status', 'createdAt', 'id', 'version', 'updatedAt'],
  },
  {
    title: 'Operations',
    tables: ['Operations'],
    format: 'v4',
    headers: ['id', 'action', 'employeeId', 'createdAt', 'request', 'result', 'version', 'updatedAt'],
  },
]

export const v25ExtraSheets: Sheet[] = [
  {
    title: 'InventoryMovements',
    tables: ['InventoryMovements'],
    format: 'v4',
    headers: headersFor('InventoryMovements'),
  },
  {
    title: 'InventoryDocuments',
    tables: ['InventoryDocuments'],
    format: 'v4',
    headers: headersFor('InventoryDocuments'),
  },
  {
    title: 'InventoryBatches',
    tables: ['InventoryBatches'],
    format: 'v4',
    headers: headersFor('InventoryBatches'),
  },
  {
    title: 'Recipes',
    tables: ['Recipes'],
    format: 'v4',
    headers: headersFor('Recipes'),
  },
  {
    title: 'PayrollTransactions',
    tables: ['PayrollTransactions'],
    format: 'v4',
    headers: headersFor('PayrollTransactions'),
  },
]
const v25SharedTables = new Set<Table>([
  'Ingredients',
  'StockReports',
  'StockReportDetails',
  'PayrollPeriods',
  'PayrollDetails',
  'ChecklistTemplates',
  'ChecklistItems',
])
const v25SharedSheets = v4Sheets.map((sheet) => {
  const table = sheet.tables[0]
  if (!v25SharedTables.has(table)) return sheet
  const additions = headersFor(table).filter(
    (column) => !sheet.headers.includes(column) && !(table === 'StockReportDetails' && column === 'status'),
  )
  return { ...sheet, headers: [...sheet.headers, ...additions] }
})
export const v25Sheets: Sheet[] = [...v25SharedSheets, ...v25ExtraSheets]

// Only additive changes from the previous released schema may be upgraded in place.
export function upgradeHeaders(sheet: Sheet, current: unknown[]): string[] | null {
  if (JSON.stringify(current) === JSON.stringify(sheet.headers)) return null
  const addedFda71d5 =
    sheet.title === 'ShiftRegistrations'
      ? ['cancelStatus', 'cancelReviewedBy', 'cancelReason']
      : sheet.title === 'Ingredients'
        ? ['order']
        : sheet.title === 'Employees'
          ? ['startedOn', 'avatarUrl', 'notes', 'employmentStatus', 'code', 'sessionRevokedAt']
          : sheet.title === 'InventoryReports' || sheet.title === 'StockReportDetails'
            ? ['quantityStatus']
            : sheet.title === 'ShiftTemplates' || sheet.title === 'ShiftSchedule'
              ? ['weekdays', 'registrationDays', 'closeBeforeMinutes', 'allowedRoles', 'autoRepeat', 'note']
              : sheet.title === 'Settings'
                ? [
                    'gpsAccuracy',
                    'lateCancelHours',
                    'contactPhone',
                    'logoUrl',
                    'shiftReminderMinutes',
                    'stockReminderMinutes',
                    'checklistReminderMinutes',
                    'checkInEarlyMinutes',
                    'openTime',
                    'closeTime',
                  ]
                : sheet.title === 'Timekeeping' || sheet.title === 'Attendance'
                  ? ['outstandingReason']
                  : sheet.title === 'AttendanceRequests'
                    ? ['shiftId']
                    : sheet.title === 'ChecklistTemplates'
                      ? ['requiresReview', 'requiresPhoto']
                      : sheet.title === 'Checklists' || sheet.title === 'ChecklistItems'
                        ? ['requiresReview', 'dueTime', 'requiresPhoto', 'order']
                        : sheet.title === 'ChecklistResults'
                          ? ['evidenceUrl']
                          : []
  const added85374ab =
    sheet.title === 'ShiftRegistrations'
      ? ['cancelReason']
      : sheet.title === 'Employees'
        ? ['code', 'sessionRevokedAt']
        : sheet.title === 'ShiftTemplates' || sheet.title === 'ShiftSchedule'
          ? ['allowedRoles', 'autoRepeat', 'note']
          : sheet.title === 'Settings'
            ? [
                'contactPhone',
                'logoUrl',
                'shiftReminderMinutes',
                'stockReminderMinutes',
                'checklistReminderMinutes',
                'checkInEarlyMinutes',
                'openTime',
                'closeTime',
              ]
            : sheet.title === 'ChecklistTemplates'
              ? ['requiresPhoto']
              : sheet.title === 'Checklists' || sheet.title === 'ChecklistItems'
                ? ['requiresPhoto', 'order']
                : sheet.title === 'ChecklistResults'
                  ? ['evidenceUrl']
                  : []
  const addedB0b4062 = sheet.title === 'Shifts' || sheet.title === 'ShiftSchedule' ? ['note'] : []
  const addedT58 =
    sheet.title === 'ShiftRegistrations'
      ? ['cancelReason']
      : sheet.title === 'Settings'
        ? ['openTime', 'closeTime']
        : []
  const matches = (added: string[]) =>
    added.length > 0 &&
    JSON.stringify(current) === JSON.stringify(sheet.headers.filter((header) => !added.includes(header)))
  const addedT79 =
    sheet.title === 'Attendance'
      ? ['approval']
      : sheet.title === 'SalaryRates'
        ? ['effectiveAt']
        : sheet.title === 'PayrollDetails'
          ? ['rateSegments']
          : []
  const addedT126 = sheet.title === 'StockReports' ? ['templateId', 'templateName'] : []
  if (
    !matches(addedT126) &&
    !matches(addedT79) &&
    !matches([...addedFda71d5, ...addedT79]) &&
    !matches([...added85374ab, ...addedT79]) &&
    !matches([...addedB0b4062, ...addedT79]) &&
    !matches([...addedT58, ...addedT79])
  )
    throw new Error(`Tiêu đề bảng ${sheet.title} không khớp schema cũ đã biết.`)
  return sheet.headers
}
export const sheetMetadata =
  '?fields=namedRanges(namedRangeId,name),sheets.properties(title,sheetId,gridProperties(columnCount,rowCount))'
export type SheetMetadata = {
  namedRanges?: {
    namedRangeId?: string
    name?: string
  }[]
  sheets?: {
    properties: {
      title: string
      sheetId: number
      gridProperties?: { columnCount: number; rowCount?: number }
    }
  }[]
}
export function sheetLayout(meta: SheetMetadata) {
  const titles = new Set(
    (meta.sheets ?? [])
      .map(({ properties }) => properties.title)
      .filter((title) => title !== 'HUONG_DAN' && title !== 'TU_DIEN'),
  )
  const rawTitles = new Set(meta.sheets?.map(({ properties }) => properties.title))
  const readable = Object.keys(mergedTables).some((title) => titles.has(title))
  const legacy = Array.from(merged).some((title) => titles.has(title))
  if (readable && legacy)
    throw unavailable('Phát hiện hai định dạng. Dùng một spreadsheet riêng cho mỗi định dạng.')
  if (titles.has('People') || titles.has('Schedule'))
    throw unavailable('Bản thử 5 tab không còn được hỗ trợ. Tạo spreadsheet mới để chuyển dữ liệu.')
  if (readable) return readableSheets
  const settingsSheet = meta.sheets?.find(({ properties }) => properties.title === 'Settings')?.properties
  if (
    rawTitles.has('HUONG_DAN') ||
    rawTitles.has('TU_DIEN') ||
    settingsSheet?.gridProperties?.columnCount === 4
  ) {
    const extra = v25ExtraSheets.filter((sheet) => rawTitles.has(sheet.title))
    return extra.length ? [...v25SharedSheets, ...extra] : v4Sheets
  }
  return legacy || v20TableNames.some((title) => titles.has(title)) ? legacySheets : readableSheets
}
type Cell = string | boolean | number
const cellData = (cells: Cell[]) => ({
  values: cells.map((value) =>
    typeof value === 'number'
      ? { userEnteredValue: { numberValue: value } }
      : typeof value === 'boolean'
        ? { userEnteredValue: { boolValue: value } }
        : value
          ? { userEnteredValue: { stringValue: value } }
          : {},
  ),
})
const encodeJson = (value: unknown) => {
  const text = JSON.stringify(value) ?? ''
  if (text.length > 49000) throw unavailable('Một bản ghi vượt giới hạn ô của Google Sheets.')
  return text
}
export function encodeV4SheetRow(table: Table, row: Tables[Table][number], headers?: string[]): Cell[] {
  const sheet = v25Sheets.find((s) => s.tables[0] === table)
  if (!sheet) throw new Error(`Missing V4 sheet definition for ${table}`)
  return encodeRow(sheet, table, row, headers ?? sheet.headers)
}

function encodeRow(sheet: Sheet, table: Table, row: Tables[Table][number], headers = sheet.headers): Cell[] {
  if (sheet.format === 'legacy') return headers.map((col) => JSON.stringify(Reflect.get(row, col)) ?? '')
  if (sheet.format === 'system') {
    const { id, ...data } = row
    return [table, id, encodeJson(data)]
  }
  if (sheet.format === 'v4') {
    for (const key of ['approval', 'effectiveAt', 'rateSegments']) {
      if (Reflect.get(row, key) !== undefined && !headers.includes(key))
        throw unavailable('Cần nâng cấp cột Google Sheets trước khi ghi dữ liệu lương.')
    }
    return headers.map((col) => {
      if (table === 'StockReportDetails' && col === 'quantityStatus') {
        const detail = row as Tables['StockReportDetails'][number]
        return (
          detail.quantityStatus ??
          (detail.status === 'BAD' ? (detail.quantity === 0 ? 'OUT' : 'ENOUGH') : detail.status)
        )
      }
      const value = Reflect.get(row, col)
      if (
        v4JsonCols.has(col) ||
        (table === 'Operations' && col === 'result') ||
        (col === 'uid' && value === '')
      )
        return value === undefined ? '' : encodeJson(value)
      if (value === null && v4NullableCols.has(col)) return ''
      return value ?? ''
    })
  }
  return headers.map((col) => {
    if (col === 'type') return table
    const value = Reflect.get(row, col)
    if (
      col === 'allowedIps' ||
      col === 'weekdays' ||
      col === 'allowedRoles' ||
      col === 'automationRules' ||
      (col === 'uid' && value === '')
    )
      return value === undefined && col === 'automationRules' ? '' : encodeJson(value)
    return value ?? ''
  })
}
const v4JsonCols = new Set([
  'approval',
  'rateSegments',
  'allowedIps',
  'weekdays',
  'allowedRoles',
  'automationRules',
  'stockCountTemplates',
  'assignedIngredientIds',
  'lines',
  'recipeSnapshot',
  'ingredients',
])
const v4NullableCols = new Set([
  'outAt',
  'onHandQty',
  'availableQty',
  'targetQty',
  'defaultShelfLifeHours',
  'averageUnitCost',
  'qtyBefore',
  'unitCost',
  'totalCost',
  'totalMaterialCost',
  'referenceQty',
  'deltaQty',
  'expiresAt',
  'shelfLifeHours',
])
const emptyStrings = new Set(['phone', 'address', 'note', 'body'])
const v4EmptyStrings = new Set(['phone', 'note', 'body', 'reason'])
const v4Booleans = new Set([
  'active',
  'enabled',
  'autoRepeat',
  'good',
  'requiresReview',
  'requiresPhoto',
  'read',
  'staffCountEnabled',
  'staffWasteAllowed',
  'trackBatch',
  'overpaymentException',
])
const v4Numbers = new Set([
  'version',
  'capacity',
  'closeBeforeMinutes',
  'registrationDays',
  'breakMinutes',
  'minutes',
  'late',
  'early',
  'hourly',
  'basePay',
  'allowance',
  'bonus',
  'attendanceBonus',
  'performanceBonus',
  'deduction',
  'adjustment',
  'total',
  'minimum',
  'order',
  'quantity',
  'conversionFactor',
  'onHandQty',
  'availableQty',
  'targetQty',
  'defaultShelfLifeHours',
  'averageUnitCost',
  'abnormalDropPercent',
  'referenceQty',
  'referenceVersion',
  'confirmedQuantity',
  'deltaQty',
  'qtyBefore',
  'qtyDelta',
  'qtyAfter',
  'unitCost',
  'totalCost',
  'recipeVersion',
  'batchCount',
  'outputQty',
  'otherCost',
  'totalMaterialCost',
  'initialQty',
  'remainingQty',
  'standardOutputQty',
  'defaultOtherCost',
  'shelfLifeHours',
  'requestedAmount',
  'approvedAmount',
  'disbursedAmount',
  'deductedAmount',
  'amount',
])
const decodeBool = (value: unknown) => {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') {
    const norm = value.trim().toLowerCase()
    if (norm === 'true') return true
    if (norm === 'false') return false
  }
  return value
}
const decodeNum = (value: unknown) => {
  if (typeof value === 'number') return value
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed !== '') {
      const parsed = Number(trimmed)
      if (!Number.isNaN(parsed)) return parsed
    }
  }
  return value
}
const settingsSpecMap = new Map(v4SettingsSpec.map((item) => [item.key as string, item]))
export function encodeV4SettingsRow(
  headers: string[],
  key: string,
  rawValue: unknown,
  meaning: string,
): Cell[] {
  const spec = settingsSpecMap.get(key)
  let valueType: string = spec?.valueType ?? 'string'
  let cellValue: Cell = ''
  if (
    rawValue === undefined ||
    rawValue === null ||
    (key === 'address' && rawValue === '') ||
    ((key === 'contactPhone' || key === 'logoUrl' || key === 'openTime' || key === 'closeTime') &&
      rawValue === '')
  ) {
    valueType = 'null'
    cellValue = ''
  } else if (spec?.valueType === 'json-string' || Array.isArray(rawValue)) {
    valueType = 'json-string'
    cellValue = encodeJson(rawValue)
  } else if (typeof rawValue === 'boolean') {
    valueType = 'boolean'
    cellValue = rawValue
  } else if (typeof rawValue === 'number') {
    valueType = 'number'
    cellValue = rawValue
  } else {
    cellValue = String(rawValue)
  }
  return headers.map((col) =>
    col === 'key' ? key : col === 'value' ? cellValue : col === 'valueType' ? valueType : meaning,
  )
}
function decodeV4Settings(headers: string[], rows: unknown[][]) {
  const keyIdx = headers.indexOf('key')
  const valIdx = headers.indexOf('value')
  const typeIdx = headers.indexOf('valueType')
  const meaningIdx = headers.indexOf('meaning')
  const positions = new Map<string, { index: number; cells: Cell[]; meaning: string }>()
  const obj: Record<string, unknown> = {}
  for (const [j, cells] of rows.entries()) {
    if (!cells.some((value) => value !== '' && value !== undefined)) continue
    const key = String(cells[keyIdx] ?? '').trim()
    if (!key) continue
    const rawVal = cells[valIdx]
    const valueType = String(cells[typeIdx] ?? settingsSpecMap.get(key)?.valueType ?? 'string').trim()
    const meaning = String(cells[meaningIdx] ?? settingsSpecMap.get(key)?.meaning ?? '')
    let decoded: unknown
    if (valueType === 'null' || rawVal === undefined || rawVal === '') {
      decoded = key === 'address' ? '' : key === 'allowedIps' ? [] : undefined
    } else if (valueType === 'boolean') {
      decoded = decodeBool(rawVal)
    } else if (valueType === 'number') {
      decoded = decodeNum(rawVal)
    } else if (valueType === 'json-string') {
      decoded = typeof rawVal === 'string' ? JSON.parse(rawVal) : rawVal
    } else {
      decoded = String(rawVal)
    }
    if (decoded !== undefined) obj[key] = decoded
    positions.set(key, {
      index: j + 1,
      cells: encodeV4SettingsRow(headers, key, decoded, meaning),
      meaning,
    })
  }
  return {
    settings: Object.keys(obj).length ? entities.Settings.parse(obj) : undefined,
    positions,
  }
}
export function decodeV4SheetRow(table: Table, cells: unknown[], headers: string[]) {
  const sheet = v25Sheets.find((s) => s.tables[0] === table)
  if (!sheet) throw new Error('Missing V4 sheet definition')
  return entities[table].parse(decodeRow(sheet, table, cells, headers))
}
function decodeRow(sheet: Sheet, table: Table, cells: unknown[], headers = sheet.headers) {
  if (sheet.format === 'system') return { ...(parseCell(cells[2]) as Record<string, unknown>), id: cells[1] }
  if (sheet.format === 'legacy')
    return Object.fromEntries(headers.map((col, k) => [col, parseCell(cells[k])]))
  if (sheet.format === 'v4') {
    const row: Record<string, unknown> = {}
    for (const column of headersFor(table)) {
      if (table === 'StockReportDetails' && column === 'status') continue
      const idx = headers.indexOf(column)
      const value = idx >= 0 ? cells[idx] : undefined
      if (table === 'Operations' && column === 'result') {
        row[column] =
          value === undefined || value === ''
            ? null
            : typeof value === 'string'
              ? (parseCell(value) ?? null)
              : value
      } else if (v4JsonCols.has(column)) {
        row[column] = typeof value === 'string' ? parseCell(value) : value
      } else if (column === 'uid' && value === '""') {
        row[column] = ''
      } else if (value !== undefined && value !== '') {
        if (v4Booleans.has(column)) row[column] = decodeBool(value)
        else if (v4Numbers.has(column)) row[column] = decodeNum(value)
        else row[column] = String(value)
      } else if (v4NullableCols.has(column) && (headers.includes(column) || column === 'outAt')) {
        row[column] = null
      } else if (
        v4EmptyStrings.has(column) &&
        !(table === 'Shifts' && column === 'note') &&
        !(table === 'ShiftTemplates' && column === 'note')
      ) {
        row[column] = ''
      }
    }
    if (table === 'Recipes') {
      row.instructions ??= ''
      row.storageGuide ??= ''
    }
    if (table === 'StockReportDetails') {
      const qtyStatus = (row.quantityStatus ?? 'ENOUGH') as 'ENOUGH' | 'LOW' | 'OUT'
      row.quantityStatus = qtyStatus
      row.status = stockStatusFromQuantity(Boolean(row.good), qtyStatus)
    }
    return row
  }
  const row: Record<string, unknown> = {}
  for (const column of headersFor(table)) {
    const value = cells[headers.indexOf(column)]
    if (
      column === 'allowedIps' ||
      column === 'weekdays' ||
      column === 'allowedRoles' ||
      column === 'automationRules'
    )
      row[column] = parseCell(value)
    else if (column === 'uid' && value === '""') row[column] = ''
    else if (value !== undefined && value !== '') row[column] = value
    else if (column === 'outAt') row[column] = null
    else if (emptyStrings.has(column)) row[column] = ''
  }
  return row
}
export const endColumn = (size: number) => {
  let n = size
  let col = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    col = String.fromCharCode(65 + rem) + col
    n = Math.floor((n - 1) / 26)
  }
  return col || 'A'
}
type ResolvedSheet = Sheet & {
  sheetId: number
  columnCount: number
  rowCount: number
  actualHeaders: string[]
}
type Snapshot = {
  db: Tables
  sheets: ResolvedSheet[]
  positions: Map<Table, Map<string, Row>>
  settingsPositions?: Map<string, { index: number; cells: Cell[]; meaning: string }>
}
type AppendedRows = {
  sheetId: number
  range: string
  rowIndex: number
  columnIndex: number
  ids: string[]
}
type BatchGrid = {
  updatedSpreadsheet?: {
    sheets?: {
      properties?: { sheetId?: number }
      data?: {
        startRow?: number
        startColumn?: number
        rowData?: { values?: { userEnteredValue?: { stringValue?: string } }[] }[]
      }[]
    }[]
  }
}
async function confirmsAppendedRows(response: Response, appends: AppendedRows[]) {
  if (!appends.length) return true
  const payload = (await response.json().catch(() => null)) as BatchGrid | null
  return appends.every(({ sheetId, rowIndex, columnIndex, ids }) => {
    const sheet = payload?.updatedSpreadsheet?.sheets?.find((item) => item.properties?.sheetId === sheetId)
    const grid = sheet?.data?.find(
      (item) => (item.startRow ?? 0) === rowIndex && (item.startColumn ?? 0) === columnIndex,
    )
    return ids.every((id, index) => grid?.rowData?.[index]?.values?.[0]?.userEnteredValue?.stringValue === id)
  })
}
type Pending = { id: string; fenced?: boolean }
const committed = (db: Tables, id: string) =>
  db.Operations.some((row) => row.id === id || (row.id === 'system_sheet_commit' && row.request === id))
type PendingStore = {
  get: () => Promise<Pending | undefined>
  put: (value: Pending) => Promise<void>
  clear: () => Promise<void>
}
export class GoogleClient {
  private bearer?: { value: string; expires: number }
  constructor(private env: GoogleConfig) {}
  async token() {
    const now = Math.floor(Date.now() / 1000)
    if (this.bearer && this.bearer.expires > now + 120) return this.bearer.value
    const key = await importPKCS8(this.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'), 'RS256')
    const assertion = await new SignJWT({
      scope:
        'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/identitytoolkit',
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(this.env.GOOGLE_CLIENT_EMAIL)
      .setAudience('https://oauth2.googleapis.com/token')
      .setIssuedAt(now)
      .setExpirationTime(now + 3500)
      .sign(key)
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
      signal: AbortSignal.timeout(8000),
    })
    if (!r.ok) throw unavailable('Không thể lấy quyền truy cập dịch vụ Google.')
    const data = (await r.json()) as { access_token: string; expires_in: number }
    this.bearer = { value: data.access_token, expires: now + data.expires_in }
    return data.access_token
  }
  url(path = '') {
    return `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(this.env.SHEETS_ID)}${path}`
  }
  async request(url: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers)
    headers.set('Authorization', `Bearer ${await this.token()}`)
    return fetch(url, { ...init, headers, signal: AbortSignal.timeout(12000) })
  }
  async read<T>(url: string): Promise<T> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await this.request(url)
        if (r.ok) return (await r.json()) as T
        if (r.status !== 429 && r.status < 500)
          throw unavailable('Dịch vụ Google từ chối đọc dữ liệu. Kiểm tra quyền và cấu hình.')
      } catch (error) {
        if (error instanceof Problem) throw error
      }
      if (attempt < 2) await backoff(attempt)
    }
    throw unavailable('Google đang quá tải hoặc mất kết nối.')
  }
  async signInEmployee(apiKey: string, email: string, password: string) {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
        signal: AbortSignal.timeout(8000),
      },
    )
    if (response.status === 400 || response.status === 401) return null
    if (!response.ok) throw unavailable('Không thể kết nối dịch vụ đăng nhập Firebase.')
    return (await response.json()) as { idToken: string; refreshToken: string; localId: string }
  }
  async provisionEmployee(project: string, apiKey: string, email: string, name: string, password?: string) {
    const normalizedEmail = email.toLowerCase()
    // A retry after a failed Sheets write must recover the same account.
    const emailHash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalizedEmail))
    const localId = `crew-${Array.from(new Uint8Array(emailHash), (byte) => byte.toString(16).padStart(2, '0')).join('')}`
    const url = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(project)}/accounts`
    const post = (url: string, body: object) =>
      this.request(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    const response = await post(`${url}?key=${encodeURIComponent(apiKey)}`, {
      localId,
      email: normalizedEmail,
      displayName: name,
      password: password ?? crypto.randomUUID() + crypto.randomUUID(),
    })
    if (response.ok && ((await response.json()) as { localId?: string }).localId === localId) return localId
    if (response.status === 400 || response.status === 409) {
      const lookup = await post(`${url}:lookup`, { localId: [localId] })
      if (lookup.ok) {
        const { users } = (await lookup.json()) as {
          users?: { localId: string; email: string; disabled?: boolean }[]
        }
        if (
          users?.some((user) => user.localId === localId && user.email === normalizedEmail && !user.disabled)
        ) {
          const session = password ? await this.signInEmployee(apiKey, normalizedEmail, password) : undefined
          if (password && session?.localId !== localId)
            throw new Problem(409, 'CONFLICT', 'Hãy thử lại với mật khẩu đã nhập lúc tạo tài khoản.')
          return localId
        }
      }
      const detail = (await response.json().catch(() => null)) as { error?: { message?: string } } | null
      if (detail?.error?.message === 'EMAIL_EXISTS')
        throw new Problem(409, 'CONFLICT', 'Email đã có tài khoản Firebase. Hãy liên hệ quản trị viên.')
    }
    throw unavailable('Không thể tạo tài khoản đăng nhập Firebase. Hãy thử lại.')
  }
  async removeEmployeeIdentity(project: string, localId: string) {
    const url = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(project)}/accounts:delete`
    const response = await this.request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ localId }),
    })
    if (response.ok) return
    const detail = (await response.json().catch(() => null)) as { error?: { message?: string } } | null
    if (response.status === 400 && detail?.error?.message === 'USER_NOT_FOUND') return
    throw unavailable('Không thể xóa tài khoản Firebase. Kiểm tra quyền hoặc thử lại.')
  }
  async batch(requests: unknown[], responseRanges: string[] = []) {
    const responseOptions = responseRanges.length
      ? { includeSpreadsheetInResponse: true, responseRanges, responseIncludeGridData: true }
      : {}
    const fields =
      'updatedSpreadsheet(sheets(properties(sheetId),data(startRow,startColumn,rowData(values(userEnteredValue)))))'
    const query = responseRanges.length ? `?${new URLSearchParams({ fields })}` : ''
    return this.request(this.url(`:batchUpdate${query}`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests, ...responseOptions }),
    })
  }
  async backup(db: Tables, slot: string) {
    if (!this.env.DRIVE_FOLDER_ID) throw unavailable('Chưa cấu hình thư mục Google Drive cho bản sao lưu.')
    const name = `cung-tea-${slot}.json`
    const query = new URLSearchParams({
      q: `trashed = false and name = '${name}' and '${this.env.DRIVE_FOLDER_ID}' in parents`,
      fields: 'files(id,name)',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    })
    const existing = await this.read<{ files: { id: string }[] }>(
      `https://www.googleapis.com/drive/v3/files?${query}`,
    )
    if (existing.files.length) return
    const boundary = `cungtea-${crypto.randomUUID()}`
    const content = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [this.env.DRIVE_FOLDER_ID] })}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify({ ...db, Devices: [] })}\r\n--${boundary}--`
    const response = await this.request(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true',
      {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body: content,
      },
    )
    if (!response.ok) throw unavailable('Không thể tạo bản sao lưu Google Drive.')
  }
  async uploadFile(filename: string, contentType: string, bytes: Uint8Array): Promise<string> {
    if (!this.env.DRIVE_FOLDER_ID) throw unavailable('Chưa cấu hình thư mục Google Drive cho tệp tải lên.')
    const boundary = `cungtea-${crypto.randomUUID()}`
    const encoder = new TextEncoder()
    const head = encoder.encode(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({
        name: filename,
        parents: [this.env.DRIVE_FOLDER_ID],
      })}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`,
    )
    const tail = encoder.encode(`\r\n--${boundary}--`)
    const body = new Uint8Array(head.length + bytes.length + tail.length)
    body.set(head, 0)
    body.set(bytes, head.length)
    body.set(tail, head.length + bytes.length)
    const response = await this.request(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true',
      {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      },
    )
    if (!response.ok) throw unavailable('Không thể tải tệp lên Google Drive.')
    const created = (await response.json()) as { id?: string }
    if (!created.id) throw unavailable('Không nhận được mã tệp từ Google Drive.')
    return created.id
  }
  async downloadFile(fileId: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
    const response = await this.request(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    )
    if (response.status === 404) return null
    if (!response.ok) throw unavailable('Không thể tải tệp từ Google Drive.')
    return {
      bytes: new Uint8Array(await response.arrayBuffer()),
      contentType: response.headers.get('Content-Type') ?? 'application/octet-stream',
    }
  }
  async removeUploadedFile(fileId: string) {
    if (!this.env.DRIVE_FOLDER_ID) throw unavailable('Chưa cấu hình thư mục tệp Google Drive.')
    const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`
    const metadata = await this.request(`${url}?fields=parents,mimeType&supportsAllDrives=true`)
    if (metadata.status === 404) return
    if (!metadata.ok) throw unavailable('Không thể kiểm tra tệp Google Drive.')
    const info = (await metadata.json()) as { parents?: string[]; mimeType?: string }
    if (!info.parents?.includes(this.env.DRIVE_FOLDER_ID) || !info.mimeType?.startsWith('image/'))
      throw unavailable('Tệp không nằm trong thư mục tải lên được cấu hình.')
    const response = await this.request(`${url}?supportsAllDrives=true`, { method: 'DELETE' })
    if (!response.ok && response.status !== 404) throw unavailable('Không thể xóa tệp Google Drive.')
  }
  async push(project: string, token: string, item: Tables['Notifications'][number]) {
    const response = await this.request(
      `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(project)}/messages:send`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: item.title, body: item.body },
            data: { page: item.page, notificationId: item.id },
            webpush: { headers: { TTL: '86400' }, notification: { tag: item.id } },
          },
        }),
      },
    )
    return response.status
  }
}
type Values = { valueRanges?: { values?: unknown[][] }[] }
export class SheetsStore {
  private snapshot?: Snapshot
  private readAt = 0
  private sheetsMeta?: ResolvedSheet[]
  private metaAt = 0
  constructor(
    private google: GoogleClient,
    private pending: PendingStore,
  ) {}
  private clearMeta() {
    this.sheetsMeta = undefined
    this.metaAt = 0
  }
  private async resolveSheets(): Promise<ResolvedSheet[]> {
    if (this.sheetsMeta && Date.now() - this.metaAt < 600_000) return this.sheetsMeta
    const meta = await this.google.read<SheetMetadata>(this.google.url(sheetMetadata))
    const sheets = sheetLayout(meta).map((sheet) => {
      const match = meta.sheets?.find(({ properties }) => properties.title === sheet.title)?.properties
      if (!match) throw unavailable('Google Sheets thiếu bảng. Hãy chạy lệnh kiểm tra schema.')
      const columnCount = match.gridProperties?.columnCount ?? sheet.headers.length
      if (sheet.format === 'v4' || sheet.format === 'v4-settings') {
        if (
          match.gridProperties &&
          columnCount <
            sheet.headers.filter(
              (column) => sheet.title !== 'StockReports' || !['templateId', 'templateName'].includes(column),
            ).length
        )
          throw unavailable(`Số cột không khớp ở bảng ${sheet.title}.`)
      } else if (sheet.format !== 'legacy' && match.gridProperties && columnCount !== sheet.headers.length) {
        throw unavailable(`Số cột không khớp ở bảng ${sheet.title}.`)
      }
      return {
        ...sheet,
        sheetId: match.sheetId,
        columnCount,
        rowCount: match.gridProperties?.rowCount ?? 1000,
        actualHeaders: sheet.headers,
      }
    })
    this.sheetsMeta = sheets
    this.metaAt = Date.now()
    return sheets
  }
  private async readMetaFresh(): Promise<SheetMetadata> {
    return this.google.read<SheetMetadata>(this.google.url(sheetMetadata))
  }
  private async fresh(): Promise<Snapshot> {
    try {
      const sheets = await this.resolveSheets()
      const args = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE' })
      for (const sheet of sheets) {
        const lastCol =
          sheet.format === 'legacy' ? 'Z' : endColumn(Math.max(sheet.headers.length, sheet.columnCount))
        args.append('ranges', `${sheet.title}!A:${lastCol}`)
      }
      const { valueRanges = [] } = await this.google.read<Values>(this.google.url(`/values:batchGet?${args}`))
      const db = empty()
      const positions = new Map(tableNames.map((table) => [table, new Map<string, Row>()]))
      let settingsPositions: Snapshot['settingsPositions']
      const resolvedSheets: ResolvedSheet[] = []
      for (const [i, sheet] of sheets.entries()) {
        const [header, ...rows] = valueRanges[i]?.values ?? []
        const actualHeaders = (header ?? []).map((h) => String(h ?? '').trim())
        if (sheet.format === 'v4' || sheet.format === 'v4-settings') {
          const headerSet = new Set(actualHeaders)
          if (
            !sheet.headers.every(
              (required) =>
                headerSet.has(required) ||
                ['approval', 'effectiveAt', 'rateSegments'].includes(required) ||
                (sheet.title === 'StockReports' && ['templateId', 'templateName'].includes(required)),
            )
          )
            throw unavailable(`Google Sheets thiếu cột bắt buộc ở bảng ${sheet.title}.`)
        } else if (JSON.stringify(header) !== JSON.stringify(sheet.headers)) {
          throw unavailable(`Google Sheets có tiêu đề cột không khớp ở bảng ${sheet.title}.`)
        }
        const activeSheet: ResolvedSheet = { ...sheet, actualHeaders }
        resolvedSheets.push(activeSheet)
        if (sheet.format === 'v4-settings') {
          const parsedSettings = decodeV4Settings(actualHeaders, rows)
          settingsPositions = parsedSettings.positions
          if (parsedSettings.settings) db.Settings.push(parsedSettings.settings)
          continue
        }
        for (const [j, cells] of rows.entries()) {
          if (!cells.some((value) => value !== '' && value !== undefined)) continue
          const table =
            sheet.tables.length > 1 ? sheet.tables.find((entry) => entry === cells[0]) : sheet.tables[0]
          if (!table) throw unavailable(`Loại bản ghi không hợp lệ ở bảng ${sheet.title}.`)
          const row = decodeRow(sheet, table, cells, actualHeaders)
          const rowMap = positions.get(table)
          if (!rowMap || typeof row.id !== 'string' || rowMap.has(row.id))
            throw unavailable(`Dữ liệu có ID thiếu hoặc trùng ở bảng ${table}.`)
          const parsed = entities[table].parse(row)
          rowMap.set(row.id, {
            index: j + 1,
            cells:
              sheet.format === 'system' || sheet.format === 'v4'
                ? encodeRow(sheet, table, parsed, actualHeaders)
                : cells,
          })
          const records = db[table] as Tables[Table][number][]
          records.push(parsed)
        }
      }
      this.snapshot = { db, sheets: resolvedSheets, positions, settingsPositions }
      this.readAt = Date.now()
      return this.snapshot
    } catch (error) {
      this.clearMeta()
      throw error
    }
  }
  async inspectPending(): Promise<{
    pending: Pending | null
    committedOnSheets: boolean
    fenced: boolean
    guardId: string | null
    db: Tables
  }> {
    const pending = (await this.pending.get()) ?? null
    const [current, meta] = await Promise.all([this.fresh(), this.readMetaFresh().catch(() => null)])
    const guardId =
      meta?.namedRanges?.find((entry) => entry.name === 'ctm_transaction_guard')?.namedRangeId ?? null
    return {
      pending,
      committedOnSheets: pending ? committed(current.db, pending.id) : false,
      fenced: Boolean(pending?.fenced),
      guardId,
      db: current.db,
    }
  }
  async clearPending(id: string): Promise<boolean> {
    const currentPending = await this.pending.get()
    if (!currentPending || currentPending.id !== id || currentPending.fenced) return false
    await this.pending.clear()
    this.snapshot = undefined
    return true
  }
  async recoverFencedPending(id: string): Promise<{ recovered: boolean; committed: boolean }> {
    const currentPending = await this.pending.get()
    if (!currentPending || currentPending.id !== id) return { recovered: false, committed: false }
    const current = await this.fresh()
    if (committed(current.db, id)) {
      await this.pending.clear()
      return { recovered: true, committed: true }
    }
    const isV4 = current.sheets.every((sheet) => sheet.format === 'v4' || sheet.format === 'v4-settings')
    if (!isV4) return { recovered: false, committed: false }
    const operations = current.sheets.find((sheet) => sheet.tables.includes('Operations'))
    if (!operations) throw unavailable('Google Sheets thiếu bảng Operations.')
    const meta = await this.readMetaFresh()
    const guardId =
      meta.namedRanges?.find((entry) => entry.name === 'ctm_transaction_guard')?.namedRangeId ?? null
    // Rotate the guard with a fresh recovery marker so any in-flight stale batch with `id` is fenced out (400).
    const recoveryMarker = `ctm_tx_${crypto.randomUUID().replaceAll('-', '')}`
    const range = {
      sheetId: operations.sheetId,
      startRowIndex: 0,
      endRowIndex: 1,
      startColumnIndex: 0,
      endColumnIndex: 1,
    }
    const requests: unknown[] = []
    if (guardId) {
      requests.push({ updateNamedRange: { namedRange: { namedRangeId: guardId, range }, fields: 'range' } })
      requests.push({ deleteNamedRange: { namedRangeId: guardId } })
    }
    requests.push({
      addNamedRange: { namedRange: { namedRangeId: recoveryMarker, name: 'ctm_transaction_guard', range } },
    })
    const markerPos = current.positions.get('Operations')?.get('system_sheet_commit')
    const nowIso = new Date().toISOString()
    const markerRow = {
      ...metadata('system_sheet_commit', nowIso),
      employeeId: 'system',
      action: 'Google Sheets commit',
      request: recoveryMarker,
      result: null,
    }
    const cells = encodeRow(operations, 'Operations', markerRow, operations.actualHeaders)
    const values = cellData(cells)
    if (markerPos) {
      requests.push({
        updateCells: {
          start: { sheetId: operations.sheetId, rowIndex: markerPos.index, columnIndex: 0 },
          rows: [values],
          fields: 'userEnteredValue',
        },
      })
    } else {
      requests.push({
        appendCells: { sheetId: operations.sheetId, rows: [values], fields: 'userEnteredValue' },
      })
    }
    const result = await this.google.batch(requests)
    if (!result.ok) {
      this.clearMeta()
      throw unavailable('Không thể xoay khóa bảo vệ giao dịch trên Google Sheets.')
    }
    await this.pending.clear()
    this.snapshot = undefined
    return { recovered: true, committed: false }
  }
  async loadScoped(tables: Table[]): Promise<Partial<Tables>> {
    const sheets = (await this.resolveSheets()).filter((sheet) =>
      sheet.tables.some((table) => tables.includes(table)),
    )
    if (!sheets.length) return {}
    const args = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE' })
    for (const sheet of sheets) {
      const lastCol =
        sheet.format === 'legacy' ? 'Z' : endColumn(Math.max(sheet.headers.length, sheet.columnCount))
      args.append('ranges', `${sheet.title}!A:${lastCol}`)
    }
    const { valueRanges = [] } = await this.google.read<Values>(this.google.url(`/values:batchGet?${args}`))
    const out: Partial<Tables> = {}
    for (const table of tables) out[table] = [] as never
    for (const [i, sheet] of sheets.entries()) {
      const [header, ...rows] = valueRanges[i]?.values ?? []
      const actualHeaders = (header ?? []).map((h) => String(h ?? '').trim())
      if (sheet.format === 'v4-settings') {
        const parsedSettings = decodeV4Settings(actualHeaders, rows)
        if (parsedSettings.settings) out.Settings = [parsedSettings.settings]
        continue
      }
      for (const cells of rows) {
        if (!cells.some((value) => value !== '' && value !== undefined)) continue
        const table =
          sheet.tables.length > 1 ? sheet.tables.find((entry) => entry === cells[0]) : sheet.tables[0]
        if (!table || !tables.includes(table)) continue
        const parsed = entities[table].parse(decodeRow(sheet, table, cells, actualHeaders))
        ;(out[table] as Tables[Table][number][]).push(parsed)
      }
    }
    return out
  }
  async readTablePage<T extends Table>(
    table: T,
    opts: { page: number; limit: number },
  ): Promise<{ items: Tables[T]; total: number; page: number; limit: number }> {
    const page = Math.max(1, Math.floor(opts.page))
    const limit = Math.max(1, Math.min(100, Math.floor(opts.limit)))
    if (this.snapshot && Date.now() - this.readAt < 20000) {
      const all = this.snapshot.db[table]
      const start = (page - 1) * limit
      return { items: all.slice(start, start + limit) as Tables[T], total: all.length, page, limit }
    }
    const sheets = await this.resolveSheets()
    const sheet = sheets.find((entry) => entry.tables.includes(table))
    if (!sheet || sheet.tables.length > 1 || sheet.format === 'v4-settings') {
      const db = await this.load()
      const all = db[table]
      const start = (page - 1) * limit
      return { items: all.slice(start, start + limit) as Tables[T], total: all.length, page, limit }
    }
    const lastCol =
      sheet.format === 'legacy' ? 'Z' : endColumn(Math.max(sheet.headers.length, sheet.columnCount))
    const totalEstimate = Math.max(0, sheet.rowCount - 1)
    const startRow = 2 + (page - 1) * limit
    const endRow = startRow + limit - 1
    const args = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE' })
    args.append('ranges', `${sheet.title}!A1:${lastCol}1`)
    args.append('ranges', `${sheet.title}!A${startRow}:${lastCol}${endRow}`)
    const { valueRanges = [] } = await this.google.read<Values>(this.google.url(`/values:batchGet?${args}`))
    const header = valueRanges[0]?.values?.[0] ?? []
    const actualHeaders = header.map((h) => String(h ?? '').trim())
    const rows = valueRanges[1]?.values ?? []
    const items = rows
      .filter((cells) => cells.some((value) => value !== '' && value !== undefined))
      .map((cells) => entities[table].parse(decodeRow(sheet, table, cells, actualHeaders))) as Tables[T]
    return { items, total: totalEstimate, page, limit }
  }
  async load() {
    const pending = await this.pending.get()
    if (pending) {
      const current = await this.fresh()
      if (!committed(current.db, pending.id))
        throw unavailable('Đang chờ đối soát thao tác ghi Google Sheets. Liên hệ chủ quán.')
      await this.pending.clear()
      return current.db
    }
    return this.snapshot && Date.now() - this.readAt < 20000 ? this.snapshot.db : (await this.fresh()).db
  }
  async save(db: Tables, before: Tables) {
    const snapshot = this.snapshot
    if (!snapshot) throw unavailable('Chưa tải bảng dữ liệu để ghi.')
    if (JSON.stringify(db) === JSON.stringify(before)) return
    const isV4 = snapshot.sheets.every((sheet) => sheet.format === 'v4' || sheet.format === 'v4-settings')
    if (isV4) {
      const activeTables = new Set(snapshot.sheets.flatMap((sheet) => sheet.tables))
      for (const table of v25OnlyTables) {
        if (!activeTables.has(table) && db[table].length > 0) {
          throw unavailable('Cần nâng cấp bảng Google Sheets V2.5 trước khi ghi dữ liệu mới.')
        }
      }
    }
    for (const [table, column, required] of [
      ['Ingredients', 'defaultSupplier', db.Ingredients.some((row) => Boolean(row.defaultSupplier))],
      ['StockReports', 'reviewMode', db.StockReports.some((row) => row.reviewMode === 'REPORT')],
      ['StockReports', 'templateId', db.StockReports.some((row) => row.templateId !== undefined)],
      ['StockReports', 'templateName', db.StockReports.some((row) => row.templateName !== undefined)],
      [
        'StockReportDetails',
        'confirmedQuantity',
        db.StockReportDetails.some((row) => row.confirmedQuantity !== undefined),
      ],
      ['ChecklistTemplates', 'applyFrom', db.ChecklistTemplates.some((row) => row.applyFrom !== undefined)],
      ['ChecklistTemplates', 'applyTo', db.ChecklistTemplates.some((row) => row.applyTo !== undefined)],
      [
        'ChecklistTemplates',
        'assignedEmployeeId',
        db.ChecklistTemplates.some((row) => row.assignedEmployeeId !== undefined),
      ],
      ['ChecklistItems', 'instructions', db.ChecklistItems.some((row) => row.instructions !== undefined)],
    ] as const) {
      if (
        required &&
        !snapshot.sheets.some((sheet) => sheet.tables.includes(table) && sheet.actualHeaders.includes(column))
      ) {
        throw unavailable('Cần nâng cấp cột Google Sheets V2.5 trước khi ghi thay đổi.')
      }
    }
    if (
      db.Settings[0]?.stockCountTemplates?.length &&
      !snapshot.sheets.some(
        (sheet) =>
          sheet.tables.includes('Settings') &&
          (sheet.format === 'v4-settings' || sheet.actualHeaders.includes('stockCountTemplates')),
      )
    )
      throw unavailable('Cần nâng cấp bảng Settings trước khi lưu mẫu kiểm kê.')
    const previousMarker = before.Operations.find(isCommitMarker)?.request
    const marker = isV4
      ? `ctm_tx_${crypto.randomUUID().replaceAll('-', '')}`
      : `commit_${crypto.randomUUID()}`
    const markerRow = {
      ...metadata('system_sheet_commit'),
      employeeId: 'system',
      action: 'Google Sheets commit',
      request: marker,
      result: null,
    }
    db.Operations = db.Operations.filter((op) => op.id !== markerRow.id && !isCommitMarker(op))
    db.Operations.push(markerRow)
    const requests: unknown[] = []
    let keepSnapshot = snapshot.sheets.every(
      (sheet) => sheet.format === 'v4' || sheet.format === 'v4-settings',
    )
    const rowUpdates: { rowMap: Map<string, Row>; id: string; row: Row }[] = []
    const appends: AppendedRows[] = []
    for (const sheet of snapshot.sheets) {
      const { sheetId, actualHeaders } = sheet
      if (sheet.format === 'v4-settings') {
        const requestCount = requests.length
        const prevMap = snapshot.settingsPositions ?? new Map()
        const current = db.Settings[0]
        const appended: ReturnType<typeof cellData>[] = []
        if (!current) {
          for (const old of prevMap.values())
            requests.push({
              updateCells: {
                range: {
                  sheetId,
                  startRowIndex: old.index,
                  endRowIndex: old.index + 1,
                  startColumnIndex: 0,
                  endColumnIndex: actualHeaders.length,
                },
                fields: 'userEnteredValue',
              },
            })
        } else {
          const orderedKeys = [
            ...v4SettingsSpec.map((s) => s.key as string),
            ...Array.from(prevMap.keys()).filter((k) => !settingsSpecMap.has(k)),
          ]
          for (const key of orderedKeys) {
            const prev = prevMap.get(key)
            const meaning = prev?.meaning ?? settingsSpecMap.get(key)?.meaning ?? ''
            const cells = encodeV4SettingsRow(actualHeaders, key, Reflect.get(current, key), meaning)
            if (prev && cells.every((value, idx) => value === (prev.cells[idx] ?? ''))) continue
            const values = cellData(cells)
            if (!prev) appended.push(values)
            else
              requests.push({
                updateCells: {
                  start: { sheetId, rowIndex: prev.index, columnIndex: 0 },
                  rows: [values],
                  fields: 'userEnteredValue',
                },
              })
          }
          if (appended.length)
            requests.push({ appendCells: { sheetId, rows: appended, fields: 'userEnteredValue' } })
        }
        if (requestCount !== requests.length) keepSnapshot = false
        continue
      }
      const appended: ReturnType<typeof cellData>[] = []
      for (const table of sheet.tables) {
        const rowMap = snapshot.positions.get(table) ?? new Map<string, Row>()
        const newIds = new Set<string>()
        const appendedRows: { id: string; cells: Cell[] }[] = []
        for (const row of db[table]) {
          newIds.add(row.id)
          const prev = rowMap.get(row.id)
          const cells = encodeRow(sheet, table, row, actualHeaders)
          if (prev && cells.every((value, i) => value === (prev.cells[i] ?? ''))) continue
          const values = cellData(cells)
          if (!prev) {
            appended.push(values)
            if (keepSnapshot) appendedRows.push({ id: row.id, cells })
          } else {
            requests.push({
              updateCells: {
                start: { sheetId, rowIndex: prev.index, columnIndex: 0 },
                rows: [values],
                fields: 'userEnteredValue',
              },
            })
            if (keepSnapshot) rowUpdates.push({ rowMap, id: row.id, row: { index: prev.index, cells } })
          }
        }
        let lastRowIndex = 0
        for (const [id, old] of rowMap) {
          lastRowIndex = Math.max(lastRowIndex, old.index)
          if (!newIds.has(id)) {
            keepSnapshot = false
            requests.push({
              updateCells: {
                range: {
                  sheetId,
                  startRowIndex: old.index,
                  endRowIndex: old.index + 1,
                  startColumnIndex: 0,
                  endColumnIndex: actualHeaders.length,
                },
                fields: 'userEnteredValue',
              },
            })
          }
        }
        if (keepSnapshot && appendedRows.length) {
          const rowIndex = lastRowIndex + 1
          const columnIndex = actualHeaders.indexOf('id')
          const column = endColumn(columnIndex + 1)
          const range = `${sheet.title}!${column}${rowIndex + 1}:${column}${rowIndex + appendedRows.length}`
          appends.push({ sheetId, range, rowIndex, columnIndex, ids: appendedRows.map(({ id }) => id) })
          for (const [offset, { id, cells }] of appendedRows.entries())
            rowUpdates.push({ rowMap, id, row: { index: rowIndex + offset, cells } })
        }
      }
      if (appended.length)
        requests.push({ appendCells: { sheetId, rows: appended, fields: 'userEnteredValue' } })
    }
    if (isV4) {
      const operations = snapshot.sheets.find((sheet) => sheet.tables.includes('Operations'))
      if (!operations) throw unavailable('Google Sheets thiếu bảng Operations.')
      const range = {
        sheetId: operations.sheetId,
        startRowIndex: 0,
        endRowIndex: 1,
        startColumnIndex: 0,
        endColumnIndex: 1,
      }
      const fence: unknown[] = []
      if (previousMarker?.startsWith('ctm_tx_')) {
        fence.push({
          updateNamedRange: { namedRange: { namedRangeId: previousMarker, range }, fields: 'range' },
        })
        fence.push({ deleteNamedRange: { namedRangeId: previousMarker } })
      }
      fence.push({
        addNamedRange: { namedRange: { namedRangeId: marker, name: 'ctm_transaction_guard', range } },
      })
      requests.unshift(...fence)
    }
    if (new TextEncoder().encode(JSON.stringify(requests)).length > 1800000)
      throw unavailable('Lô ghi vượt giới hạn kích thước an toàn.')
    await this.pending.put(isV4 ? { id: marker, fenced: true } : { id: marker })
    for (let attempt = 0; attempt < 3; attempt++) {
      let result: Response
      try {
        result = await this.google.batch(requests, keepSnapshot ? appends.map(({ range }) => range) : [])
      } catch {
        break
      }
      if (result.ok) {
        this.snapshot = undefined
        await this.pending.clear()
        // Use the original read TTL. The write response must confirm physical positions of appended rows.
        const positionsConfirmed =
          keepSnapshot && (await confirmsAppendedRows(result, appends).catch(() => false))
        if (positionsConfirmed) {
          for (const { rowMap, id, row } of rowUpdates) rowMap.set(id, row)
          snapshot.db = db
          this.snapshot = snapshot
        }
        return
      }
      if (result.status === 429) {
        if (attempt < 2) {
          await backoff(attempt)
          continue
        }
        this.clearMeta()
        await this.pending.clear()
        throw unavailable('Google Sheets đã hết hạn mức ghi hiện tại.')
      }
      if (result.status >= 500) break
      this.clearMeta()
      await this.pending.clear()
      this.snapshot = undefined
      throw unavailable('Google Sheets từ chối lô cập nhật. Kiểm tra quyền và schema.')
    }
    const current = await this.fresh()
    if (committed(current.db, marker)) {
      await this.pending.clear()
      return
    }
    if (isV4 && current.db.Operations.find(isCommitMarker)?.request === previousMarker) {
      try {
        const retry = await this.google.batch(requests)
        if (retry.ok) {
          this.snapshot = undefined
          await this.pending.clear()
          return
        }
      } catch {
        // Outcome is still unknown; check the marker again below.
      }
      const checked = await this.fresh()
      if (committed(checked.db, marker)) {
        await this.pending.clear()
        return
      }
    }
    this.clearMeta()
    throw unavailable('Chưa xác định được kết quả ghi. Yêu cầu sẽ không được gửi lại tự động.')
  }
}
