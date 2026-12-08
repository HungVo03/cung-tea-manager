import {
  GoogleClient,
  readableSheets,
  sheetLayout,
  sheetMetadata,
  SheetsStore,
  v4Sheets,
  type SheetMetadata,
} from '../apps/api/src/infrastructure/google.ts'
import { auditV4Database, prepareV4Database, verifyV4Migration } from '../apps/api/src/v4-migration.ts'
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
  sheetLayout(await source.read<SheetMetadata>(source.url(sheetMetadata))) !== readableSheets ||
  sheetLayout(await target.read<SheetMetadata>(target.url(sheetMetadata))) !== v4Sheets
)
  throw new Error('Nguồn phải có định dạng 15 tab, đích phải có định dạng 23 bảng V4.')

const rawSource = await new SheetsStore(source, pending).load()
const prepared = prepareV4Database(rawSource)
const audit = auditV4Database(prepared)
if (audit.errors.length > 0) {
  throw new Error(`Kiểm toán V4 phát hiện lỗi: ${audit.errors.join('; ')}`)
}

const targetStore = new SheetsStore(target, pending)
const before = await targetStore.load()
const apply = process.argv.includes('--apply')
const verify = process.argv.includes('--verify')
if (apply && verify) throw new Error('Chọn --apply hoặc --verify.')
if (!verify && tableNames.some((table) => before[table].length > 0))
  throw new Error('Spreadsheet đích V4 đã có dữ liệu. Dùng --verify để đối soát.')

if (apply) await targetStore.save(structuredClone(prepared), before)
if (apply || verify) {
  const actual = apply ? await new SheetsStore(target, pending).load() : before
  verifyV4Migration(prepared, actual)
  console.log('Đã đọc lại và đối soát 100% dữ liệu V4.')
}

console.log(
  `Tổng bản ghi V4: ${audit.totalRecords} (ca hoạt động: ${audit.activeShifts}, ca xóa mềm: ${audit.softDeletedShifts}, FK kiểm tra: ${audit.fkChecked}).`,
)
if (audit.warnings.length > 0) console.log(`Cảnh báo: ${audit.warnings.join(' | ')}`)
if (!apply && !verify) console.log('Thêm --apply để chuyển dữ liệu sang V4.')
