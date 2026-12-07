import {
  GoogleClient,
  sheetLayout,
  sheetMetadata,
  upgradeHeaders,
  type SheetMetadata,
} from '../apps/api/src/infrastructure/google.ts'

const { GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY, SHEETS_ID } = process.env
if (!GOOGLE_CLIENT_EMAIL || !GOOGLE_PRIVATE_KEY || !SHEETS_ID)
  throw new Error('Cần SHEETS_ID, GOOGLE_CLIENT_EMAIL và GOOGLE_PRIVATE_KEY.')
const client = new GoogleClient({ GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY, SHEETS_ID })
const meta = await client.read<SheetMetadata>(client.url(sheetMetadata))
const requests: unknown[] = []
for (const sheet of sheetLayout(meta)) {
  const props = meta.sheets?.find((s) => s.properties.title === sheet.title)?.properties
  if (!props) throw new Error(`Thiếu bảng ${sheet.title}.`)
  const value = await client.read<{ values?: unknown[][] }>(
    client.url(`/values/${encodeURIComponent(`${sheet.title}!1:1`)}`),
  )
  const existing = value.values?.[0] ?? []
  const headers = upgradeHeaders(sheet, existing)
  if (!headers) continue
  const count = props.gridProperties?.columnCount
  if (
    count === undefined ||
    count < existing.length ||
    (sheet.format !== 'legacy' && count !== existing.length)
  )
    throw new Error(`Số cột bảng ${sheet.title} không khớp; dừng nâng cấp.`)
  if (count < headers.length)
    requests.push({
      appendDimension: { sheetId: props.sheetId, dimension: 'COLUMNS', length: headers.length - count },
    })
  requests.push({
    updateCells: {
      start: { sheetId: props.sheetId, rowIndex: 0, columnIndex: existing.length },
      rows: [
        {
          values: headers
            .slice(existing.length)
            .map((stringValue) => ({ userEnteredValue: { stringValue } })),
        },
      ],
      fields: 'userEnteredValue',
    },
  })
  if (sheet.format !== 'legacy')
    requests.push({
      setBasicFilter: {
        filter: {
          range: {
            sheetId: props.sheetId,
            startRowIndex: 0,
            startColumnIndex: 0,
            endColumnIndex: headers.length,
          },
        },
      },
    })
  console.log(`${sheet.title}: ${existing.length} → ${headers.length} cột`)
}
if (process.argv.includes('--apply') && requests.length) {
  const response = await client.batch(requests)
  if (!response.ok) throw new Error(`Nâng cấp schema thất bại (${response.status}).`)
  console.log('Đã cập nhật tiêu đề. Chạy pnpm schema để kiểm tra lại.')
} else if (requests.length)
  console.log('Chế độ kiểm tra: chưa ghi. Sao lưu và dùng --apply sau khi dừng các phiên ghi.')
else console.log('Schema đã cập nhật.')
