import { isDeepStrictEqual } from 'node:util'
import {
  readableSheets,
  GoogleClient,
  isCommitMarker,
  legacySheets,
  sheetLayout,
  sheetMetadata,
  SheetsStore,
  type SheetMetadata,
} from '../apps/api/src/infrastructure/google.ts'
import { tableNames } from '../packages/contracts/src/index.ts'

const { GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY, SHEETS_ID, SOURCE_SHEETS_ID } = process.env
if (
  !GOOGLE_CLIENT_EMAIL ||
  !GOOGLE_PRIVATE_KEY ||
  !SHEETS_ID ||
  !SOURCE_SHEETS_ID ||
  SHEETS_ID === SOURCE_SHEETS_ID
)
  throw new Error('Cần tài khoản Google và hai spreadsheet khác nhau cho nguồn và đích.')
const config = { GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY }
const source = new GoogleClient({ ...config, SHEETS_ID: SOURCE_SHEETS_ID })
const target = new GoogleClient({ ...config, SHEETS_ID })
const pending = { get: async () => undefined, put: async () => {}, clear: async () => {} }
if (
  sheetLayout(await source.read<SheetMetadata>(source.url(sheetMetadata))) !== legacySheets ||
  sheetLayout(await target.read<SheetMetadata>(target.url(sheetMetadata))) !== readableSheets
)
  throw new Error('Nguồn phải có định dạng 23 tab, đích phải có định dạng 15 tab.')

const data = await new SheetsStore(source, pending).load()
const targetStore = new SheetsStore(target, pending)
const before = await targetStore.load()
const apply = process.argv.includes('--apply')
const verify = process.argv.includes('--verify')
if (apply && verify) throw new Error('Chọn --apply hoặc --verify.')
if (!verify && tableNames.some((table) => before[table].length))
  throw new Error('Spreadsheet đích đã có dữ liệu. Dùng --verify để đối soát.')
const count = tableNames.reduce((sum, table) => sum + data[table].length, 0)
if (apply) await targetStore.save(structuredClone(data), before)
if (apply || verify) {
  const copied = apply ? await new SheetsStore(target, pending).load() : before
  for (const snapshot of [data, copied])
    snapshot.Operations = snapshot.Operations.filter((op) => !isCommitMarker(op))
  for (const table of tableNames) {
    // Legacy rows may explicitly contain undefined in blank optional columns.
    if (
      !isDeepStrictEqual(JSON.parse(JSON.stringify(copied[table])), JSON.parse(JSON.stringify(data[table])))
    )
      throw new Error(`Đối soát thất bại ở bảng ${table}.`)
  }
  console.log('Đã đọc lại và đối soát toàn bộ dữ liệu nghiệp vụ.')
}
console.log(`${count} bản ghi trong nguồn, gồm marker kỹ thuật.`)
if (!apply && !verify) console.log('Thêm --apply để chuyển.')
