import { GoogleClient, headersFor } from '../apps/api/src/infrastructure/google.ts'
import { metadata } from '../apps/api/src/domain.ts'
import { employeeInput, permissions, settingsInput, type Table } from '../packages/contracts/src/index.ts'

const { GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY, SHEETS_ID, OWNER_UID, OWNER_NAME, OWNER_EMAIL } = process.env
if (!GOOGLE_CLIENT_EMAIL || !GOOGLE_PRIVATE_KEY || !SHEETS_ID || !OWNER_UID || !OWNER_NAME || !OWNER_EMAIL)
  throw new Error('Cần cấu hình Google và OWNER_UID, OWNER_NAME, OWNER_EMAIL.')
const google = new GoogleClient({ GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY, SHEETS_ID })
const owner = employeeInput.parse({
  name: OWNER_NAME,
  email: OWNER_EMAIL,
  phone: '',
  role: 'OWNER',
  active: true,
  uid: OWNER_UID,
})
const settings = settingsInput.parse({
  name: 'Cưng Tea',
  address: '',
  lateGrace: 5,
  registrationDays: 7,
  checkoutReminder: true,
  autoSchedule: true,
  gpsEnabled: false,
  networkEnabled: false,
  latitude: 0,
  longitude: 0,
  radius: 100,
  allowedIps: [],
})
const initial = {
  Employees: [{ ...metadata('owner'), ...owner }],
  Roles: [
    { ...metadata('OWNER'), code: 'OWNER', name: 'Chủ quán' },
    { ...metadata('MANAGER'), code: 'MANAGER', name: 'Quản lý' },
    { ...metadata('EMPLOYEE'), code: 'EMPLOYEE', name: 'Nhân viên' },
  ],
  Permissions: permissions.map((key) => ({
    ...metadata(`manager_${key}`),
    role: 'MANAGER',
    key,
    enabled: key !== 'settings',
  })),
  Settings: [{ ...metadata('store'), ...settings }],
}
const tables = Object.keys(initial) as (keyof typeof initial)[]
const { sheets } = await google.read<{ sheets: { properties: { title: string; sheetId: number } }[] }>(
  google.url('?fields=sheets.properties(title,sheetId)'),
)
const args = new URLSearchParams()
tables.forEach((table) => {
  args.append('ranges', `${table}!A:Z`)
})
const { valueRanges } = await google.read<{ valueRanges: { values: unknown[][] }[] }>(
  google.url(`/values:batchGet?${args}`),
)
for (const [index, name] of tables.entries()) {
  const [header, ...rows] = valueRanges[index]?.values ?? []
  if (JSON.stringify(header) !== JSON.stringify(headersFor(name)))
    throw new Error(`Schema chưa hợp lệ ở bảng ${name}.`)
  if (rows.some((row) => row.some(Boolean))) throw new Error(`Bảng ${name} đã có dữ liệu. Dừng bootstrap.`)
}
if (!process.argv.includes('--apply'))
  console.log('Bảng cấu hình trống. Thêm --apply để tạo dữ liệu ban đầu.')
else {
  const requests = tables.map((name: Table) => ({
    appendCells: {
      sheetId: sheets.find((s) => s.properties.title === name)?.properties.sheetId,
      fields: 'userEnteredValue',
      rows: initial[name as keyof typeof initial].map((row) => ({
        values: headersFor(name).map((column) => {
          const stringValue = JSON.stringify(Reflect.get(row, column))
          return stringValue === undefined ? {} : { userEnteredValue: { stringValue } }
        }),
      })),
    },
  }))
  const response = await google.batch(requests)
  if (!response.ok) throw new Error(`Khởi tạo không thành công (${response.status}).`)
  console.log('Đã tạo tài khoản chủ quán và cấu hình ban đầu.')
}
