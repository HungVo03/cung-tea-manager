import {
  GoogleClient,
  readableSheets,
  sheetLayout,
  sheetMetadata,
  v4Sheets,
  v25Sheets,
  type SheetMetadata,
} from '../apps/api/src/infrastructure/google.ts'

const { GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY, SHEETS_ID } = process.env
if (!GOOGLE_CLIENT_EMAIL || !GOOGLE_PRIVATE_KEY || !SHEETS_ID)
  throw new Error('Cần cấu hình SHEETS_ID, GOOGLE_CLIENT_EMAIL và GOOGLE_PRIVATE_KEY.')
const client = new GoogleClient({ GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY, SHEETS_ID })
const apply = process.argv.includes('--apply')
const useV25 = process.argv.includes('--v25')
const useV4 = process.argv.includes('--v4') || useV25
const meta = await client.read<SheetMetadata>(client.url(sheetMetadata))
const sheets = meta.sheets ?? []
const detected = sheetLayout(meta)
const layout =
  useV4 && (sheets.length === 0 || (sheets.length === 1 && sheets[0].properties.title === 'Sheet1'))
    ? useV25
      ? v25Sheets
      : v4Sheets
    : detected
const changes: unknown[] = []
let added = 0
let sheetId = Math.max(1000, ...sheets.map((s) => s.properties.sheetId))
for (const sheet of layout) {
  const { title, headers, format } = sheet
  const existing = sheets.find((s) => s.properties.title === title)?.properties
  if (!existing) {
    sheetId++
    added++
    changes.push(
      {
        addSheet: {
          properties: {
            title,
            sheetId,
            gridProperties: {
              frozenRowCount: 1,
              columnCount: format === 'legacy' ? 26 : headers.length,
            },
          },
        },
      },
      {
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
          ],
          fields: 'userEnteredValue,userEnteredFormat',
        },
      },
    )
    if (format !== 'legacy')
      changes.push(
        {
          setBasicFilter: {
            filter: {
              range: { sheetId, startRowIndex: 0, startColumnIndex: 0, endColumnIndex: headers.length },
            },
          },
        },
        {
          updateDimensionProperties: {
            range: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: headers.length },
            properties: { pixelSize: 140 },
            fields: 'pixelSize',
          },
        },
      )
    console.log(`Thiếu bảng ${title}`)
    continue
  }
  const data = await client.read<{ values?: unknown[][] }>(
    client.url(`/values/${encodeURIComponent(`${title}!1:1`)}`),
  )
  const actualHeaders = (data.values?.[0] ?? []).map((h) => String(h ?? '').trim())
  if (format === 'v4' || format === 'v4-settings') {
    const headerSet = new Set(actualHeaders)
    const columnCount = existing.gridProperties?.columnCount ?? actualHeaders.length
    if (!headers.every((h) => headerSet.has(h)) || columnCount < headers.length)
      throw new Error(`Tiêu đề hoặc số cột của bảng ${title} không khớp chuẩn V4.`)
  } else if (
    JSON.stringify(data.values?.[0]) !== JSON.stringify(headers) ||
    (format !== 'legacy' && existing.gridProperties?.columnCount !== headers.length)
  )
    throw new Error(`Tiêu đề hoặc số cột của bảng ${title} không khớp.`)
}
if (layout === readableSheets && useV4) {
  console.log('Lưu ý: spreadsheet hiện có đang dùng layout 15 tab.')
}
if (apply && changes.length) {
  const response = await client.batch(changes)
  if (!response.ok) throw new Error(`Tạo bảng thất bại (${response.status}). Hãy chạy lại kiểm tra.`)
  console.log(`Đã thêm ${added} bảng thiếu.`)
} else if (changes.length) process.exitCode = 1
else console.log(`Schema ${layout.length} bảng hợp lệ.`)
