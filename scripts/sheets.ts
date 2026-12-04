import { GoogleClient, headersFor } from '../apps/api/src/infrastructure/google.ts'
import { tableNames } from '../packages/contracts/src/index.ts'

const { GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY, SHEETS_ID } = process.env
if (!GOOGLE_CLIENT_EMAIL || !GOOGLE_PRIVATE_KEY || !SHEETS_ID)
  throw new Error('Cần cấu hình SHEETS_ID, GOOGLE_CLIENT_EMAIL và GOOGLE_PRIVATE_KEY.')
const client = new GoogleClient({ GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY, SHEETS_ID })
const apply = process.argv.includes('--apply')
const meta = await client.read<{ sheets: { properties: { title: string; sheetId: number } }[] }>(
  client.url('?fields=sheets.properties(title,sheetId)'),
)
const changes: unknown[] = []
let missing = 0
for (const table of tableNames) {
  const expected = headersFor(table)
  const sheet = meta.sheets.find((x) => x.properties.title === table)
  if (!sheet) {
    missing++
    const sheetId =
      Math.max(1000, ...meta.sheets.map((s) => s.properties.sheetId)) + tableNames.indexOf(table) + 1
    changes.push({
      addSheet: {
        properties: {
          title: table,
          sheetId,
          gridProperties: { frozenRowCount: 1, columnCount: Math.max(26, expected.length) },
        },
      },
    })
    changes.push({
      updateCells: {
        start: { sheetId, rowIndex: 0, columnIndex: 0 },
        rows: [{ values: expected.map((stringValue) => ({ userEnteredValue: { stringValue } })) }],
        fields: 'userEnteredValue',
      },
    })
    console.log(`Thiếu bảng ${table}`)
    continue
  }
  const data = await client.read<{ values?: unknown[][] }>(
    client.url(`/values/${encodeURIComponent(`${table}!1:1`)}`),
  )
  if (JSON.stringify(data.values?.[0]) !== JSON.stringify(expected))
    throw new Error(`Tiêu đề bảng ${table} không khớp. Kiểm tra và sửa thủ công.`)
}
if (apply && changes.length) {
  const response = await client.batch(changes)
  if (!response.ok) throw new Error(`Tạo bảng thất bại (${response.status}). Hãy chạy lại kiểm tra.`)
  console.log(`Đã thêm ${missing} bảng thiếu.`)
} else if (missing) {
  process.exitCode = 1
} else console.log('Schema 23 bảng hợp lệ.')
