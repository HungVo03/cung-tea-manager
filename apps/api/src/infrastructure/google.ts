import { importPKCS8, SignJWT } from 'jose'
import {
  databaseSchema,
  entities,
  tableNames,
  type Table,
  type Tables,
} from '../../../../packages/contracts/src/index.ts'
import { empty, metadata } from '../domain.ts'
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
type Row = { id: string; index: number; cells: unknown[] }
type Snapshot = { db: Tables; ids: Map<Table, number>; positions: Map<Table, Map<string, Row>> }
type Pending = { id: string }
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
        'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/firebase.messaging',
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
            data: { page: item.page },
            webpush: { notification: { tag: item.id } },
          },
        }),
      },
    )
    return response.status
  }
}
type Metadata = { sheets?: { properties: { title: string; sheetId: number } }[] }
type Values = { valueRanges?: { values?: unknown[][] }[] }
export class SheetsStore {
  private snapshot?: Snapshot
  private readAt = 0
  constructor(
    private google: GoogleClient,
    private pending: PendingStore,
  ) {}
  private async fresh(): Promise<Snapshot> {
    const meta = await this.google.read<Metadata>(this.google.url('?fields=sheets.properties(title,sheetId)'))
    const ids = new Map(meta.sheets?.map(({ properties: p }) => [p.title as Table, p.sheetId]))
    if (tableNames.some((t) => !ids.has(t)))
      throw unavailable('Google Sheets thiếu bảng. Hãy chạy lệnh kiểm tra schema.')
    const args = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE' })
    for (const table of tableNames) args.append('ranges', `${table}!A:Z`)
    const { valueRanges = [] } = await this.google.read<Values>(this.google.url(`/values:batchGet?${args}`))
    const db = empty()
    const positions = new Map<Table, Map<string, Row>>()
    tableNames.forEach((table, i) => {
      const [header, ...rows] = valueRanges[i]?.values ?? []
      const cols = headersFor(table)
      if (JSON.stringify(header) !== JSON.stringify(cols))
        throw unavailable(`Google Sheets có tiêu đề cột không khớp ở bảng ${table}.`)
      const map = new Map<string, Row>()
      const parsed = rows.flatMap((cells, j) => {
        if (!cells.some((x) => x !== '' && x !== undefined)) return []
        const row = Object.fromEntries(cols.map((col, k) => [col, parseCell(cells[k])]))
        if (typeof row.id !== 'string' || map.has(row.id))
          throw unavailable(`Dữ liệu có ID thiếu hoặc trùng ở bảng ${table}.`)
        map.set(row.id, { id: row.id, index: j + 1, cells })
        return [row]
      })
      positions.set(table, map)
      Object.assign(db, { [table]: parsed })
    })
    this.snapshot = { db: databaseSchema.parse(db), ids, positions }
    this.readAt = Date.now()
    return this.snapshot
  }
  async load() {
    const pending = await this.pending.get()
    if (pending) {
      const current = await this.fresh()
      if (!current.db.Operations.some((x) => x.id === pending.id))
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
    db.Operations.push({
      ...metadata(marker),
      employeeId: 'system',
      action: 'Google Sheets commit',
      request: '',
      result: null,
    })
    const requests: unknown[] = []
    for (const table of tableNames) {
      const rowMap = snapshot.positions.get(table) ?? new Map<string, Row>()
      const newIds = new Set<string>()
      const sheetId = snapshot.ids.get(table)
      const cols = headersFor(table)
      const appended: { values: unknown[] }[] = []
      for (const row of db[table]) {
        newIds.add(row.id)
        const prev = rowMap.get(row.id)
        const cells = cols.map((col) => JSON.stringify(Reflect.get(row, col)) ?? '')
        if (prev && cells.every((v, i) => v === (prev.cells[i] ?? ''))) continue
        const values = cells.map((stringValue) => (stringValue ? { userEnteredValue: { stringValue } } : {}))
        if (!prev) appended.push({ values })
        else
          requests.push({
            updateCells: {
              start: { sheetId, rowIndex: prev.index, columnIndex: 0 },
              rows: [{ values }],
              fields: 'userEnteredValue',
            },
          })
      }
      for (const old of rowMap.values())
        if (!newIds.has(old.id))
          requests.push({
            updateCells: {
              range: {
                sheetId,
                startRowIndex: old.index,
                endRowIndex: old.index + 1,
                startColumnIndex: 0,
                endColumnIndex: cols.length,
              },
              fields: 'userEnteredValue',
            },
          })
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
        await this.pending.clear()
        throw unavailable('Google Sheets đã hết hạn mức ghi hiện tại.')
      }
      if (result.status >= 500) break
      await this.pending.clear()
      this.snapshot = undefined
      throw unavailable('Google Sheets từ chối lô cập nhật. Kiểm tra quyền và schema.')
    }
    const current = await this.fresh()
    if (current.db.Operations.some((x) => x.id === marker)) {
      await this.pending.clear()
      return
    }
    throw unavailable('Chưa xác định được kết quả ghi. Yêu cầu sẽ không được gửi lại tự động.')
  }
}
