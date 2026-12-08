import { importPKCS8, SignJWT } from 'jose'
import { entities, tableNames, type Table, type Tables } from '../../../../packages/contracts/src/index.ts'
import { empty, isCommitMarker, metadata } from '../domain.ts'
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
type Sheet = {
  title: string
  tables: readonly Table[]
  headers: string[]
  format: 'legacy' | 'rows' | 'system'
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
export const legacySheets: Sheet[] = tableNames.map((table) => ({
  title: table,
  tables: [table],
  headers: headersFor(table),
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
                      !(title === 'ShiftSchedule' && field === 'note') &&
                      ![
                        'outstandingReason',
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
  if (!matches(addedFda71d5) && !matches(added85374ab) && !matches(addedB0b4062) && !matches(addedT58))
    throw new Error(`Tiêu đề bảng ${sheet.title} không khớp schema cũ đã biết.`)
  return sheet.headers
}
export const sheetMetadata = '?fields=sheets.properties(title,sheetId,gridProperties(columnCount))'
export type SheetMetadata = {
  sheets?: {
    properties: {
      title: string
      sheetId: number
      gridProperties?: { columnCount: number }
    }
  }[]
}
export function sheetLayout(meta: SheetMetadata) {
  const titles = new Set(meta.sheets?.map(({ properties }) => properties.title))
  const readable = Object.keys(mergedTables).some((title) => titles.has(title))
  const legacy = Array.from(merged).some((title) => titles.has(title))
  if (readable && legacy)
    throw unavailable('Phát hiện hai định dạng. Dùng một spreadsheet riêng cho mỗi định dạng.')
  if (titles.has('People') || titles.has('Schedule'))
    throw unavailable('Bản thử 5 tab không còn được hỗ trợ. Tạo spreadsheet mới để chuyển dữ liệu.')
  return legacy || (!readable && tableNames.some((title) => titles.has(title)))
    ? legacySheets
    : readableSheets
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
function encodeRow(sheet: Sheet, table: Table, row: Tables[Table][number]): Cell[] {
  if (sheet.format === 'legacy')
    return sheet.headers.map((col) => JSON.stringify(Reflect.get(row, col)) ?? '')
  if (sheet.format === 'system') {
    const { id, ...data } = row
    return [table, id, encodeJson(data)]
  }
  return sheet.headers.map((col) => {
    if (col === 'type') return table
    const value = Reflect.get(row, col)
    if (
      col === 'allowedIps' ||
      col === 'weekdays' ||
      col === 'allowedRoles' ||
      (col === 'uid' && value === '')
    )
      return encodeJson(value)
    return value ?? ''
  })
}
const emptyStrings = new Set(['phone', 'address', 'note', 'body'])
function decodeRow(sheet: Sheet, table: Table, cells: unknown[]) {
  if (sheet.format === 'system') return { ...(parseCell(cells[2]) as Record<string, unknown>), id: cells[1] }
  if (sheet.format === 'legacy')
    return Object.fromEntries(sheet.headers.map((col, k) => [col, parseCell(cells[k])]))
  const row: Record<string, unknown> = {}
  for (const column of headersFor(table)) {
    const value = cells[sheet.headers.indexOf(column)]
    if (column === 'allowedIps' || column === 'weekdays' || column === 'allowedRoles')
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
type Snapshot = {
  db: Tables
  sheets: (Sheet & { sheetId: number })[]
  positions: Map<Table, Map<string, Row>>
}
type Pending = { id: string }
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
  async batch(requests: unknown[]) {
    return this.request(this.url(':batchUpdate'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests }),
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
  private sheetsMeta?: (Sheet & { sheetId: number })[]
  private metaAt = 0
  constructor(
    private google: GoogleClient,
    private pending: PendingStore,
  ) {}
  private clearMeta() {
    this.sheetsMeta = undefined
    this.metaAt = 0
  }
  private async resolveSheets(): Promise<(Sheet & { sheetId: number })[]> {
    if (this.sheetsMeta && Date.now() - this.metaAt < 600_000) return this.sheetsMeta
    const meta = await this.google.read<SheetMetadata>(this.google.url(sheetMetadata))
    const sheets = sheetLayout(meta).map((sheet) => {
      const match = meta.sheets?.find(({ properties }) => properties.title === sheet.title)?.properties
      if (!match) throw unavailable('Google Sheets thiếu bảng. Hãy chạy lệnh kiểm tra schema.')
      if (
        sheet.format !== 'legacy' &&
        match.gridProperties &&
        match.gridProperties.columnCount !== sheet.headers.length
      )
        throw unavailable(`Số cột không khớp ở bảng ${sheet.title}.`)
      return { ...sheet, sheetId: match.sheetId }
    })
    this.sheetsMeta = sheets
    this.metaAt = Date.now()
    return sheets
  }
  private async fresh(): Promise<Snapshot> {
    try {
      const sheets = await this.resolveSheets()
      const args = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE' })
      for (const sheet of sheets)
        args.append(
          'ranges',
          `${sheet.title}!A:${sheet.format === 'legacy' ? 'Z' : endColumn(sheet.headers.length)}`,
        )
      const { valueRanges = [] } = await this.google.read<Values>(this.google.url(`/values:batchGet?${args}`))
      const db = empty()
      const positions = new Map(tableNames.map((table) => [table, new Map<string, Row>()]))
      for (const [i, sheet] of sheets.entries()) {
        const [header, ...rows] = valueRanges[i]?.values ?? []
        if (JSON.stringify(header) !== JSON.stringify(sheet.headers))
          throw unavailable(`Google Sheets có tiêu đề cột không khớp ở bảng ${sheet.title}.`)
        for (const [j, cells] of rows.entries()) {
          if (!cells.some((value) => value !== '' && value !== undefined)) continue
          const table =
            sheet.tables.length > 1 ? sheet.tables.find((entry) => entry === cells[0]) : sheet.tables[0]
          if (!table) throw unavailable(`Loại bản ghi không hợp lệ ở bảng ${sheet.title}.`)
          const row = decodeRow(sheet, table, cells)
          const rowMap = positions.get(table)
          if (!rowMap || typeof row.id !== 'string' || rowMap.has(row.id))
            throw unavailable(`Dữ liệu có ID thiếu hoặc trùng ở bảng ${table}.`)
          const parsed = entities[table].parse(row)
          rowMap.set(row.id, {
            index: j + 1,
            cells: sheet.format === 'system' ? encodeRow(sheet, table, parsed) : cells,
          })
          const records = db[table] as Tables[Table][number][]
          records.push(parsed)
        }
      }
      this.snapshot = { db, sheets, positions }
      this.readAt = Date.now()
      return this.snapshot
    } catch (error) {
      this.clearMeta()
      throw error
    }
  }
  async inspectPending(): Promise<{ pending: Pending | null; committedOnSheets: boolean; db: Tables }> {
    const pending = (await this.pending.get()) ?? null
    const current = await this.fresh()
    return {
      pending,
      committedOnSheets: pending ? committed(current.db, pending.id) : false,
      db: current.db,
    }
  }
  async clearPending(id: string): Promise<boolean> {
    const currentPending = await this.pending.get()
    if (!currentPending || currentPending.id !== id) return false
    await this.pending.clear()
    this.snapshot = undefined
    return true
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
    const marker = `commit_${crypto.randomUUID()}`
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
    for (const sheet of snapshot.sheets) {
      const { sheetId, headers } = sheet
      const appended: ReturnType<typeof cellData>[] = []
      for (const table of sheet.tables) {
        const rowMap = snapshot.positions.get(table) ?? new Map<string, Row>()
        const newIds = new Set<string>()
        for (const row of db[table]) {
          newIds.add(row.id)
          const prev = rowMap.get(row.id)
          const cells = encodeRow(sheet, table, row)
          if (prev && cells.every((value, i) => value === (prev.cells[i] ?? ''))) continue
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
        for (const [id, old] of rowMap)
          if (!newIds.has(id))
            requests.push({
              updateCells: {
                range: {
                  sheetId,
                  startRowIndex: old.index,
                  endRowIndex: old.index + 1,
                  startColumnIndex: 0,
                  endColumnIndex: headers.length,
                },
                fields: 'userEnteredValue',
              },
            })
      }
      if (appended.length)
        requests.push({ appendCells: { sheetId, rows: appended, fields: 'userEnteredValue' } })
    }
    if (new TextEncoder().encode(JSON.stringify(requests)).length > 1800000)
      throw unavailable('Lô ghi vượt giới hạn kích thước an toàn.')
    await this.pending.put({ id: marker })
    for (let attempt = 0; attempt < 3; attempt++) {
      let result: Response
      try {
        result = await this.google.batch(requests)
      } catch {
        break
      }
      if (result.ok) {
        this.snapshot = undefined
        await this.pending.clear()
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
    this.clearMeta()
    throw unavailable('Chưa xác định được kết quả ghi. Yêu cầu sẽ không được gửi lại tự động.')
  }
}
