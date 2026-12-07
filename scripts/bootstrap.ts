import { GoogleClient, SheetsStore } from '../apps/api/src/infrastructure/google.ts'
import { metadata } from '../apps/api/src/domain.ts'
import { employeeInput, permissions, settingsInput, type Tables } from '../packages/contracts/src/index.ts'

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
  radius: 50,
  allowedIps: [],
})
const initial = {
  Employees: [{ ...metadata('owner'), code: 'NV001', ...owner }],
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
} satisfies Pick<Tables, 'Employees' | 'Roles' | 'Permissions' | 'Settings'>
const store = new SheetsStore(google, {
  get: async () => undefined,
  put: async () => {},
  clear: async () => {},
})
const before = await store.load()
for (const table of ['Employees', 'Roles', 'Permissions', 'Settings'] as const)
  if (before[table].length) throw new Error('Bảng cấu hình đã có dữ liệu. Dừng bootstrap.')
if (!process.argv.includes('--apply'))
  console.log('Bảng cấu hình trống. Thêm --apply để tạo dữ liệu ban đầu.')
else {
  await store.save({ ...before, ...initial }, before)
  console.log('Đã tạo tài khoản chủ quán và cấu hình ban đầu.')
}
