import { expect, it } from 'vitest'
import { GoogleClient, readableSheets, SheetsStore } from '../apps/api/src/infrastructure/google'
import { coordinated } from '../apps/api/src/repository'
import { empty } from '../apps/api/src/domain'
import { seed } from '../apps/api/src/seed'

it('đọc và ghi tab tinh gọn trong một lô có marker', async () => {
  const db = seed(new Date('2026-12-04T03:00:00Z'))
  const columns = {
    Employees: ['id', 'version', 'createdAt', 'updatedAt', 'name', 'email', 'phone', 'role', 'active', 'uid'],
    Settings: [
      'id',
      'version',
      'createdAt',
      'updatedAt',
      'name',
      'address',
      'lateGrace',
      'registrationDays',
      'checkoutReminder',
      'autoSchedule',
      'gpsEnabled',
      'networkEnabled',
      'latitude',
      'longitude',
      'radius',
      'allowedIps',
    ],
  }
  const data = empty()
  data.Employees = db.Employees
  data.Settings = db.Settings
  data.Employees[0].uid = ''
  const makeRows = (title: string, headers: string[]) => {
    const records = title === 'Employees' ? data.Employees : title === 'Settings' ? data.Settings : []
    return [
      headers,
      ...records.map((row) =>
        headers.map((key) =>
          key === 'allowedIps' || (key === 'uid' && Reflect.get(row, key) === '')
            ? JSON.stringify(Reflect.get(row, key))
            : (Reflect.get(row, key) ?? ''),
        ),
      ),
    ]
  }
  const client = new GoogleClient({ SHEETS_ID: 'fake', GOOGLE_CLIENT_EMAIL: '', GOOGLE_PRIVATE_KEY: '' })
  const batches: unknown[][] = []
  client.read = async <T>(url: string) =>
    (url.includes('batchGet')
      ? {
          valueRanges: readableSheets.map(({ title, headers }) => ({
            values: makeRows(title, columns[title as keyof typeof columns] ?? headers),
          })),
        }
      : { sheets: readableSheets.map(({ title }, sheetId) => ({ properties: { title, sheetId } })) }) as T
  client.batch = async (requests) => {
    batches.push(requests)
    return new Response(null, { status: 200 })
  }
  const store = new SheetsStore(client, {
    get: async () => undefined,
    put: async () => {},
    clear: async () => {},
  })
  await expect(store.load()).resolves.toEqual(data)
  const repository = coordinated(
    () => store.load(),
    (next, before) => store.save(next, before),
  )
  await repository.run(true, (next) => {
    next.Settings[0].name = 'Quán thử'
    next.Settings[0].lateGrace = 8
  })
  expect(batches).toHaveLength(1)
  const settings = readableSheets.findIndex(({ title }) => title === 'Settings')
  const system = readableSheets.findIndex(({ title }) => title === 'System')
  expect(readableSheets).toHaveLength(15)
  expect(batches[0]).toHaveLength(2)
  expect(batches[0]).toEqual([
    {
      updateCells: expect.objectContaining({
        start: expect.objectContaining({ sheetId: settings }),
        rows: [
          {
            values: expect.arrayContaining([
              { userEnteredValue: { stringValue: 'Quán thử' } },
              { userEnteredValue: { numberValue: 8 } },
            ]),
          },
        ],
      }),
    },
    { appendCells: expect.objectContaining({ sheetId: system, rows: expect.any(Array) }) },
  ])
})
