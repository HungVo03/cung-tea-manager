import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  encodeV4SettingsRow,
  endColumn,
  GoogleClient,
  legacySheets,
  readableSheets,
  sheetLayout,
  upgradeHeaders,
  v4Sheets,
  SheetsStore,
} from '../apps/api/src/infrastructure/google'
import { coordinated } from '../apps/api/src/repository'
import { empty } from '../apps/api/src/domain'
import { seed } from '../apps/api/src/seed'
import type { Tables } from '../packages/contracts/src/index'

it('yêu cầu phản hồi vị trí dòng mới với biểu thức fields hợp lệ', async () => {
  const client = new GoogleClient({ SHEETS_ID: 'test', GOOGLE_CLIENT_EMAIL: '', GOOGLE_PRIVATE_KEY: '' })
  const request = vi.spyOn(client, 'request').mockResolvedValue(new Response('{}'))
  await client.batch([], ['Ingredients!A2:A2'])
  const url = new URL(String(request.mock.calls[0][0]))
  expect(url.searchParams.get('fields')).toBe(
    'updatedSpreadsheet(sheets(properties(sheetId),data(startRow,startColumn,rowData(values(userEnteredValue)))))',
  )
  expect(JSON.parse(String(request.mock.calls[0][1]?.body)).responseRanges).toEqual(['Ingredients!A2:A2'])
})

it('đọc và ghi tab tinh gọn trong một lô có marker', async () => {
  const db = seed(new Date('2026-12-04T03:00:00Z'))
  const columns = {
    Employees: [
      'id',
      'version',
      'createdAt',
      'updatedAt',
      'name',
      'email',
      'phone',
      'role',
      'active',
      'uid',
      'startedOn',
      'avatarUrl',
      'notes',
      'employmentStatus',
      'code',
      'sessionRevokedAt',
    ],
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

describe('GoogleClient and SheetsStore resilience', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('sheetLayout detects 15-tab, 23-tab legacy, and rejects mixed or 5-tab layouts', () => {
    expect(sheetLayout({ sheets: [{ properties: { title: 'Access', sheetId: 1 } }] })).toBe(readableSheets)
    expect(sheetLayout({ sheets: [{ properties: { title: 'Roles', sheetId: 1 } }] })).toBe(legacySheets)
    expect(() =>
      sheetLayout({
        sheets: [
          { properties: { title: 'Access', sheetId: 1 } },
          { properties: { title: 'Roles', sheetId: 2 } },
        ],
      }),
    ).toThrow('Phát hiện hai định dạng')
    expect(() => sheetLayout({ sheets: [{ properties: { title: 'People', sheetId: 1 } }] })).toThrow(
      'Bản thử 5 tab',
    )
  })

  it('GoogleClient.read retries 429/500, fails fast on 403, and throws after 3 failures', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const client = new GoogleClient({ SHEETS_ID: 's1', GOOGLE_CLIENT_EMAIL: 'e', GOOGLE_PRIVATE_KEY: 'k' })
    client.token = async () => 'tok'

    let calls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls++
        if (calls === 1) return new Response('rate', { status: 429 })
        if (calls === 2) return new Response('err', { status: 502 })
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      }),
    )
    await expect(client.read('https://example.com')).resolves.toEqual({ ok: true })
    expect(calls).toBe(3)

    let forbiddenCalls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        forbiddenCalls++
        return new Response('denied', { status: 403 })
      }),
    )
    await expect(client.read('https://example.com')).rejects.toMatchObject({ status: 503, code: 'GOOGLE' })
    expect(forbiddenCalls).toBe(1)

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('down', { status: 500 })),
    )
    await expect(client.read('https://example.com')).rejects.toMatchObject({ status: 503, code: 'GOOGLE' })
  })

  it('GoogleClient.backup validates config, skips existing slot, and strips Devices on upload', async () => {
    const db = seed(new Date('2026-12-04T03:00:00Z'))
    const noFolder = new GoogleClient({ SHEETS_ID: 's1', GOOGLE_CLIENT_EMAIL: 'e', GOOGLE_PRIVATE_KEY: 'k' })
    await expect(noFolder.backup(db, '2026-12-04')).rejects.toMatchObject({ status: 503, code: 'GOOGLE' })

    const client = new GoogleClient({
      SHEETS_ID: 's1',
      GOOGLE_CLIENT_EMAIL: 'e',
      GOOGLE_PRIVATE_KEY: 'k',
      DRIVE_FOLDER_ID: 'folder-1',
    })
    client.token = async () => 'tok'

    const uploadCalls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.startsWith('https://www.googleapis.com/drive/v3/files')) {
          return new Response(JSON.stringify({ files: [{ id: 'existing-1' }] }), { status: 200 })
        }
        uploadCalls.push(String(init?.body ?? ''))
        return new Response(JSON.stringify({ id: 'new' }), { status: 200 })
      }),
    )
    await client.backup(db, '2026-12-04')
    expect(uploadCalls).toHaveLength(0)

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.startsWith('https://www.googleapis.com/drive/v3/files')) {
          return new Response(JSON.stringify({ files: [] }), { status: 200 })
        }
        uploadCalls.push(String(init?.body ?? ''))
        return new Response(JSON.stringify({ id: 'new' }), { status: 200 })
      }),
    )
    await client.backup(db, '2026-12-05')
    expect(uploadCalls).toHaveLength(1)
    expect(uploadCalls[0]).toContain('"Devices":[]')
    expect(uploadCalls[0]).toContain('cung-tea-2026-12-05.json')
  })

  it('GoogleClient.push sends FCM HTTP v1 payload and returns status', async () => {
    const client = new GoogleClient({ SHEETS_ID: 's1', GOOGLE_CLIENT_EMAIL: 'e', GOOGLE_PRIVATE_KEY: 'k' })
    client.token = async () => 'tok'
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ name: 'msg/1' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const status = await client.push('proj-1', 'dev-tok', {
      id: 'n1',
      version: 1,
      createdAt: '2026-12-04T00:00:00.000Z',
      updatedAt: '2026-12-04T00:00:00.000Z',
      employeeId: 'emp-1',
      title: 'Ca mới',
      body: 'Đã mở đăng ký',
      page: 'shifts',
      read: false,
    })
    expect(status).toBe(200)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://fcm.googleapis.com/v1/projects/proj-1/messages:send')
    expect(JSON.parse(String(init.body))).toEqual({
      message: {
        token: 'dev-tok',
        notification: { title: 'Ca mới', body: 'Đã mở đăng ký' },
        data: { page: 'shifts', notificationId: 'n1' },
        webpush: { headers: { TTL: '86400' }, notification: { tag: 'n1' } },
      },
    })
  })

  it('SheetsStore handles 429 retry, pending commit recovery, and unresolved lock', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const db = empty()
    db.Employees = seed(new Date('2026-12-04T03:00:00Z')).Employees.slice(0, 1)
    let pending: { id: string } | undefined

    const makeRead =
      (current: Tables) =>
      async <T>(url: string) => {
        if (!url.includes('batchGet')) {
          return {
            sheets: readableSheets.map((s, sheetId) => ({
              properties: { title: s.title, sheetId, gridProperties: { columnCount: s.headers.length } },
            })),
          } as T
        }
        return {
          valueRanges: readableSheets.map((s) => {
            const rows = s.tables.flatMap((t) =>
              (current[t] as Record<string, unknown>[]).map((row) => {
                if (s.format === 'system') {
                  const { id, ...rest } = row
                  return [t, id, JSON.stringify(rest)]
                }
                return s.headers.map((col) => (col === 'type' ? t : (row[col] ?? '')))
              }),
            )
            return { values: [s.headers, ...rows] }
          }),
        } as T
      }

    const client = new GoogleClient({ SHEETS_ID: 's1', GOOGLE_CLIENT_EMAIL: 'e', GOOGLE_PRIVATE_KEY: 'k' })
    client.read = makeRead(db)

    let batchAttempt = 0
    client.batch = async () => {
      batchAttempt++
      if (batchAttempt === 1) return new Response('429', { status: 429 })
      return new Response('{}', { status: 200 })
    }

    const store = new SheetsStore(client, {
      get: async () => pending,
      put: async (v) => {
        pending = v
      },
      clear: async () => {
        pending = undefined
      },
    })

    const before = await store.load()
    const next = structuredClone(before)
    next.Employees[0].name = 'Đã đổi'
    await store.save(next, before)
    expect(batchAttempt).toBe(2)
    expect(pending).toBeUndefined()

    // No-op save skips batch
    await store.load()
    const beforeNoop = structuredClone(await store.load())
    await store.save(structuredClone(beforeNoop), beforeNoop)
    expect(batchAttempt).toBe(2)

    // Network error during batch, but marker actually committed on Sheets -> resolves cleanly!
    client.batch = async (requests) => {
      const serialized = JSON.stringify(requests)
      const match = serialized.match(/commit_[0-9a-f-]+/)
      if (match) {
        db.Operations = [
          {
            id: 'system_sheet_commit',
            version: 1,
            createdAt: '2026-12-04T00:00:00.000Z',
            updatedAt: '2026-12-04T00:00:00.000Z',
            employeeId: 'system',
            action: 'Google Sheets commit',
            request: match[0],
            result: null,
          },
        ]
      }
      throw new Error('network lost')
    }
    const next2 = structuredClone(beforeNoop)
    next2.Employees[0].name = 'Committed despite timeout'
    await expect(store.save(next2, beforeNoop)).resolves.toBeUndefined()
    expect(pending).toBeUndefined()

    // Network error during batch and marker NOT committed -> locks pending, load() refuses until marker appears
    db.Operations = []
    client.batch = async () => new Response('err', { status: 500 })
    const before3 = await store.load()
    const next3 = structuredClone(before3)
    next3.Employees[0].name = 'Uncommitted'
    await expect(store.save(next3, before3)).rejects.toMatchObject({ status: 503, code: 'GOOGLE' })
    expect(pending).toBeDefined()
    await expect(store.load()).rejects.toThrow('Đang chờ đối soát')

    // Once marker appears on Sheets, load() unlocks automatically
    if (!pending) throw new Error('Expected pending lock')
    db.Operations = [
      {
        id: 'system_sheet_commit',
        version: 1,
        createdAt: '2026-12-04T00:00:00.000Z',
        updatedAt: '2026-12-04T00:00:00.000Z',
        employeeId: 'system',
        action: 'Google Sheets commit',
        request: pending.id,
        result: null,
      },
    ]
    await expect(store.load()).resolves.toBeDefined()
    expect(pending).toBeUndefined()
  })

  it('SheetsStore supports 23-tab legacy schema and rejects oversized System cells', async () => {
    const db = seed(new Date('2026-12-04T03:00:00Z'))
    const legacyClient = new GoogleClient({
      SHEETS_ID: 's1',
      GOOGLE_CLIENT_EMAIL: 'e',
      GOOGLE_PRIVATE_KEY: 'k',
    })
    legacyClient.read = async <T>(url: string) => {
      if (!url.includes('batchGet')) {
        return {
          sheets: legacySheets.map((s, sheetId) => ({ properties: { title: s.title, sheetId } })),
        } as T
      }
      return {
        valueRanges: legacySheets.map((s) => ({
          values: [
            s.headers,
            ...(db[s.tables[0]] as Record<string, unknown>[]).map((row) =>
              s.headers.map((col) => JSON.stringify(row[col]) ?? ''),
            ),
          ],
        })),
      } as T
    }
    const legacyStore = new SheetsStore(legacyClient, {
      get: async () => undefined,
      put: async () => {},
      clear: async () => {},
    })
    const loaded = await legacyStore.load()
    expect(loaded.Employees).toHaveLength(15)

    // Oversized System record (> 49,000 chars) on 15-tab readable layout
    const readableClient = new GoogleClient({
      SHEETS_ID: 's2',
      GOOGLE_CLIENT_EMAIL: 'e',
      GOOGLE_PRIVATE_KEY: 'k',
    })
    readableClient.read = async <T>(url: string) => {
      if (!url.includes('batchGet')) {
        return {
          sheets: readableSheets.map((s, sheetId) => ({
            properties: { title: s.title, sheetId, gridProperties: { columnCount: s.headers.length } },
          })),
        } as T
      }
      return { valueRanges: readableSheets.map((s) => ({ values: [s.headers] })) } as T
    }
    const readableStore = new SheetsStore(readableClient, {
      get: async () => undefined,
      put: async () => {},
      clear: async () => {},
    })
    const base = await readableStore.load()
    const oversized = structuredClone(base)
    oversized.Operations.push({
      id: 'huge',
      version: 1,
      createdAt: '2026-12-04T00:00:00.000Z',
      updatedAt: '2026-12-04T00:00:00.000Z',
      employeeId: 'owner',
      action: 'huge',
      request: 'x'.repeat(50000),
      result: null,
    })
    await expect(readableStore.save(oversized, base)).rejects.toThrow('vượt giới hạn ô')
  })

  it('SheetsStore caches sheet metadata for 10 minutes and invalidates on read or write failure', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-04T03:00:00Z'))
    try {
      const db = empty()
      db.Employees = seed(new Date('2026-12-04T03:00:00Z')).Employees.slice(0, 1)
      let metaCalls = 0
      let batchGetCalls = 0
      let failBatchGet = false

      const client = new GoogleClient({ SHEETS_ID: 's1', GOOGLE_CLIENT_EMAIL: 'e', GOOGLE_PRIVATE_KEY: 'k' })
      client.read = async <T>(url: string) => {
        if (!url.includes('batchGet')) {
          metaCalls++
          return {
            sheets: readableSheets.map((s, sheetId) => ({
              properties: { title: s.title, sheetId, gridProperties: { columnCount: s.headers.length } },
            })),
          } as T
        }
        batchGetCalls++
        if (failBatchGet) throw new Error('read failed')
        return {
          valueRanges: readableSheets.map((s) => {
            const rows = s.tables.flatMap((t) =>
              (db[t] as Record<string, unknown>[]).map((row) => {
                if (s.format === 'system') {
                  const { id, ...rest } = row
                  return [t, id, JSON.stringify(rest)]
                }
                return s.headers.map((col) => (col === 'type' ? t : (row[col] ?? '')))
              }),
            )
            return { values: [s.headers, ...rows] }
          }),
        } as T
      }
      client.batch = async () => new Response('denied', { status: 403 })

      const store = new SheetsStore(client, {
        get: async () => undefined,
        put: async () => {},
        clear: async () => {},
      })

      // Initial load fetches metadata + batchGet
      await store.load()
      expect(metaCalls).toBe(1)
      expect(batchGetCalls).toBe(1)

      // Within 20s read cache: neither metadata nor batchGet called
      vi.advanceTimersByTime(10_000)
      await store.load()
      expect(metaCalls).toBe(1)
      expect(batchGetCalls).toBe(1)

      // After 20s read cache expires (< 10 min): batchGet called, metadata reused
      vi.advanceTimersByTime(15_000)
      await store.load()
      expect(metaCalls).toBe(1)
      expect(batchGetCalls).toBe(2)

      // After 10 minutes total: metadata TTL expires and is re-fetched
      vi.advanceTimersByTime(600_000)
      await store.load()
      expect(metaCalls).toBe(2)
      expect(batchGetCalls).toBe(3)

      // Read failure invalidates metadata cache
      vi.advanceTimersByTime(25_000)
      failBatchGet = true
      await expect(store.load()).rejects.toThrow('read failed')
      failBatchGet = false
      await store.load()
      expect(metaCalls).toBe(3)
      expect(batchGetCalls).toBe(5)

      // Write failure invalidates metadata cache
      const before = await store.load()
      const next = structuredClone(before)
      next.Employees[0].name = 'Trigger write fail'
      await expect(store.save(next, before)).rejects.toMatchObject({ status: 503, code: 'GOOGLE' })
      await store.load()
      expect(metaCalls).toBe(4)
    } finally {
      vi.useRealTimers()
    }
  })

  it('SheetsStore.inspectPending and clearPending manage recovery safely', async () => {
    const db = empty()
    db.Employees = seed(new Date('2026-12-04T03:00:00Z')).Employees.slice(0, 1)
    let pending: { id: string } | undefined = { id: 'commit_abc' }

    const client = new GoogleClient({ SHEETS_ID: 's1', GOOGLE_CLIENT_EMAIL: 'e', GOOGLE_PRIVATE_KEY: 'k' })
    client.read = async <T>(url: string) => {
      if (!url.includes('batchGet')) {
        return {
          sheets: readableSheets.map((s, sheetId) => ({
            properties: { title: s.title, sheetId, gridProperties: { columnCount: s.headers.length } },
          })),
        } as T
      }
      return {
        valueRanges: readableSheets.map((s) => {
          const rows = s.tables.flatMap((t) =>
            (db[t] as Record<string, unknown>[]).map((row) => {
              if (s.format === 'system') {
                const { id, ...rest } = row
                return [t, id, JSON.stringify(rest)]
              }
              return s.headers.map((col) => (col === 'type' ? t : (row[col] ?? '')))
            }),
          )
          return { values: [s.headers, ...rows] }
        }),
      } as T
    }

    const store = new SheetsStore(client, {
      get: async () => pending,
      put: async (v) => {
        pending = v
      },
      clear: async () => {
        pending = undefined
      },
    })

    // inspectPending does not throw while locked and uncommitted
    const inspected = await store.inspectPending()
    expect(inspected.pending).toEqual({ id: 'commit_abc' })
    expect(inspected.committedOnSheets).toBe(false)
    expect(inspected.db.Employees).toHaveLength(1)

    // Mismatched ID returns false and preserves lock
    await expect(store.clearPending('commit_wrong')).resolves.toBe(false)
    expect(pending).toEqual({ id: 'commit_abc' })

    // Matching ID clears lock and allows load() to succeed
    await expect(store.clearPending('commit_abc')).resolves.toBe(true)
    expect(pending).toBeUndefined()
    await expect(store.load()).resolves.toBeDefined()
  })
})

it('chỉ cho nâng cấp tiêu đề schema cũ được nhận diện và không xóa dữ liệu', () => {
  const sheet = readableSheets.find((x) => x.title === 'Timekeeping')
  if (!sheet) throw new Error('Missing Timekeeping sheet')
  const old = sheet.headers.filter((x) => x !== 'outstandingReason')
  expect(upgradeHeaders(sheet, old)).toEqual(sheet.headers)
  expect(() => upgradeHeaders(sheet, ['unexpected'])).toThrow()
  expect(upgradeHeaders(sheet, sheet.headers)).toBeNull()
})

it('nâng cấp đúng các tiêu đề 15 tab ở bản fda71d5', () => {
  const old: Record<string, string[]> = {
    Employees: ['id', 'version', 'createdAt', 'updatedAt', 'name', 'email', 'phone', 'role', 'active', 'uid'],
    Ingredients: ['id', 'version', 'createdAt', 'updatedAt', 'name', 'group', 'unit', 'minimum', 'active'],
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
    ShiftSchedule: [
      'type',
      'id',
      'version',
      'createdAt',
      'updatedAt',
      'name',
      'start',
      'end',
      'capacity',
      'active',
      'templateId',
      'date',
      'startsAt',
      'endsAt',
      'opensAt',
      'closesAt',
    ],
    Timekeeping: [
      'type',
      'id',
      'version',
      'createdAt',
      'updatedAt',
      'shiftId',
      'employeeId',
      'inAt',
      'outAt',
      'breakMinutes',
      'minutes',
      'late',
      'early',
      'attendanceId',
      'reason',
      'status',
      'reviewedBy',
    ],
    InventoryReports: [
      'type',
      'id',
      'version',
      'createdAt',
      'updatedAt',
      'shiftId',
      'employeeId',
      'date',
      'reportId',
      'ingredientId',
      'quantity',
      'good',
      'note',
      'status',
    ],
    Checklists: [
      'type',
      'id',
      'version',
      'createdAt',
      'updatedAt',
      'templateId',
      'name',
      'active',
      'checklistId',
    ],
  }
  for (const [title, headers] of Object.entries(old)) {
    const sheet = readableSheets.find((x) => x.title === title)
    if (!sheet) throw new Error(`Missing ${title}`)
    expect(upgradeHeaders(sheet, headers)).toEqual(sheet.headers)
    expect(sheet.headers.slice(0, headers.length)).toEqual(headers)
    expect(new Set(sheet.headers).size).toBe(sheet.headers.length)
  }
})

it('đọc mẫu ca có ngày áp dụng từ Google Sheets', async () => {
  const client = new GoogleClient({ SHEETS_ID: 'fake', GOOGLE_CLIENT_EMAIL: '', GOOGLE_PRIVATE_KEY: '' })
  const sample = {
    id: 'shift-template',
    version: 1,
    createdAt: '2026-12-04T03:00:00.000Z',
    updatedAt: '2026-12-04T03:00:00.000Z',
    name: 'Sáng',
    start: '08:00',
    end: '12:00',
    capacity: 3,
    active: true,
    weekdays: [1, 3],
    registrationDays: 3,
    closeBeforeMinutes: 60,
  }
  client.read = async <T>(url: string) =>
    (url.includes('batchGet')
      ? {
          valueRanges: readableSheets.map(({ title, headers }) => ({
            values:
              title === 'ShiftSchedule'
                ? [
                    headers,
                    headers.map((key) =>
                      key === 'type'
                        ? 'ShiftTemplates'
                        : key === 'weekdays'
                          ? JSON.stringify(sample.weekdays)
                          : (Reflect.get(sample, key) ?? ''),
                    ),
                  ]
                : [headers],
          })),
        }
      : { sheets: readableSheets.map(({ title }, sheetId) => ({ properties: { title, sheetId } })) }) as T
  const store = new SheetsStore(client, {
    get: async () => undefined,
    put: async () => {},
    clear: async () => {},
  })
  expect((await store.load()).ShiftTemplates[0]).toMatchObject(sample)
})

it('nâng cấp đúng các tiêu đề 23 tab legacy ở bản fda71d5', () => {
  const old: Record<string, string[]> = {
    Employees: ['id', 'version', 'createdAt', 'updatedAt', 'name', 'email', 'phone', 'role', 'active', 'uid'],
    Ingredients: ['id', 'version', 'createdAt', 'updatedAt', 'name', 'group', 'unit', 'minimum', 'active'],
    ShiftTemplates: ['id', 'version', 'createdAt', 'updatedAt', 'name', 'start', 'end', 'capacity', 'active'],
    Attendance: [
      'id',
      'version',
      'createdAt',
      'updatedAt',
      'shiftId',
      'employeeId',
      'inAt',
      'outAt',
      'breakMinutes',
      'minutes',
      'late',
      'early',
    ],
    AttendanceRequests: [
      'id',
      'version',
      'createdAt',
      'updatedAt',
      'attendanceId',
      'employeeId',
      'inAt',
      'outAt',
      'breakMinutes',
      'reason',
      'status',
      'reviewedBy',
    ],
    ChecklistTemplates: ['id', 'version', 'createdAt', 'updatedAt', 'templateId', 'name', 'active'],
    ChecklistItems: ['id', 'version', 'createdAt', 'updatedAt', 'checklistId', 'name', 'active'],
    StockReportDetails: [
      'id',
      'version',
      'createdAt',
      'updatedAt',
      'reportId',
      'ingredientId',
      'quantity',
      'good',
      'note',
      'status',
    ],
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
  for (const [title, headers] of Object.entries(old)) {
    const sheet = legacySheets.find((x) => x.title === title)
    if (!sheet) throw new Error(`Missing ${title}`)
    expect(upgradeHeaders(sheet, headers)).toEqual(sheet.headers)
    expect(sheet.headers.slice(0, headers.length)).toEqual(headers)
  }
})

it('hỗ trợ endColumn > 26 cột và nâng cấp từ schema 85374ab cùng round-trip trường mới', async () => {
  expect(endColumn(1)).toBe('A')
  expect(endColumn(26)).toBe('Z')
  expect(endColumn(27)).toBe('AA')
  expect(endColumn(52)).toBe('AZ')

  const v85374abReadable: Record<string, string[]> = {
    Employees: [
      'id',
      'version',
      'createdAt',
      'updatedAt',
      'name',
      'email',
      'phone',
      'role',
      'active',
      'uid',
      'startedOn',
      'avatarUrl',
      'notes',
      'employmentStatus',
    ],
    ShiftSchedule: [
      'type',
      'id',
      'version',
      'createdAt',
      'updatedAt',
      'name',
      'start',
      'end',
      'capacity',
      'active',
      'templateId',
      'date',
      'startsAt',
      'endsAt',
      'opensAt',
      'closesAt',
      'weekdays',
      'registrationDays',
      'closeBeforeMinutes',
    ],
    Checklists: [
      'type',
      'id',
      'version',
      'createdAt',
      'updatedAt',
      'templateId',
      'name',
      'active',
      'checklistId',
      'requiresReview',
      'dueTime',
    ],
    ChecklistResults: [
      'id',
      'version',
      'createdAt',
      'updatedAt',
      'shiftId',
      'itemId',
      'employeeId',
      'status',
      'note',
    ],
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
      'gpsAccuracy',
      'lateCancelHours',
    ],
  }
  for (const [title, headers] of Object.entries(v85374abReadable)) {
    const sheet = readableSheets.find((x) => x.title === title)
    if (!sheet) throw new Error(`Missing ${title}`)
    expect(upgradeHeaders(sheet, headers)).toEqual(sheet.headers)
    expect(sheet.headers.slice(0, headers.length)).toEqual(headers)
  }

  const client = new GoogleClient({ SHEETS_ID: 'fake', GOOGLE_CLIENT_EMAIL: '', GOOGLE_PRIVATE_KEY: '' })
  const tpl = {
    id: 'tpl-roles',
    version: 1,
    createdAt: '2026-12-04T03:00:00.000Z',
    updatedAt: '2026-12-04T03:00:00.000Z',
    name: 'Ca tối',
    start: '17:00',
    end: '22:00',
    capacity: 3,
    active: true,
    weekdays: [5, 6],
    allowedRoles: ['MANAGER', 'EMPLOYEE'],
    autoRepeat: false,
  }
  client.read = async <T>(url: string) =>
    (url.includes('batchGet')
      ? {
          valueRanges: readableSheets.map(({ title, headers }) => ({
            values:
              title === 'ShiftSchedule'
                ? [
                    headers,
                    headers.map((key) =>
                      key === 'type'
                        ? 'ShiftTemplates'
                        : key === 'weekdays' || key === 'allowedRoles'
                          ? JSON.stringify(Reflect.get(tpl, key))
                          : (Reflect.get(tpl, key) ?? ''),
                    ),
                  ]
                : [headers],
          })),
        }
      : { sheets: readableSheets.map(({ title }, sheetId) => ({ properties: { title, sheetId } })) }) as T
  const store = new SheetsStore(client, {
    get: async () => undefined,
    put: async () => {},
    clear: async () => {},
  })
  expect((await store.load()).ShiftTemplates[0]).toMatchObject(tpl)
})

it('nâng cấp schema từ bản T54 lên T58 cho Settings và ShiftRegistrations', () => {
  const settingsSheet = readableSheets.find((x) => x.title === 'Settings')
  const regSheet = readableSheets.find((x) => x.title === 'ShiftRegistrations')
  if (!settingsSheet || !regSheet) throw new Error('Missing sheets')
  const oldSettings = settingsSheet.headers.filter((h) => h !== 'openTime' && h !== 'closeTime')
  const oldReg = regSheet.headers.filter((h) => h !== 'cancelReason')
  expect(upgradeHeaders(settingsSheet, oldSettings)).toEqual(settingsSheet.headers)
  expect(upgradeHeaders(regSheet, oldReg)).toEqual(regSheet.headers)
})

it('nhận diện v4Sheets và round-trip Settings dọc, StockReportDetails.quantityStatus, Shifts.deletedAt theo header', async () => {
  expect(
    sheetLayout({
      sheets: [
        { properties: { title: 'HUONG_DAN', sheetId: 1 } },
        { properties: { title: 'Settings', sheetId: 2, gridProperties: { columnCount: 4 } } },
      ],
    }),
  ).toBe(v4Sheets)

  const db = seed(new Date('2026-12-04T03:00:00Z'))
  db.Shifts[0].deletedAt = '2026-12-04T02:00:00.000Z'
  db.StockReportDetails[0].good = false
  db.StockReportDetails[0].status = 'BAD'
  db.StockReportDetails[0].quantityStatus = 'OUT'
  db.Operations = [
    {
      id: 'op-1',
      version: 1,
      createdAt: '2026-12-04T03:00:00.000Z',
      updatedAt: '2026-12-04T03:00:00.000Z',
      employeeId: 'owner',
      action: 'POST shifts',
      request: 'hash-1',
      result: null,
    },
    {
      id: 'op-empty',
      version: 1,
      createdAt: '2026-12-04T03:00:00.000Z',
      updatedAt: '2026-12-04T03:00:00.000Z',
      employeeId: 'owner',
      action: 'POST shifts',
      request: 'hash-2',
      result: null,
    },
  ]

  // Đảo thứ tự cột bảng Shifts để kiểm chứng ánh xạ theo header
  const sheetHeaders = new Map(
    v4Sheets.map((s) => [s.title, s.title === 'Shifts' ? [...s.headers].reverse() : [...s.headers]]),
  )
  const tableData = new Map<string, unknown[][]>()
  const { buildV4SpreadsheetRequests } = await import('../apps/api/src/v4-migration')
  const reqs = buildV4SpreadsheetRequests(db, { includeDocs: false }) as Record<string, unknown>[]
  for (const req of reqs) {
    if ('updateCells' in req) {
      const uc = req.updateCells as {
        start: { sheetId: number }
        rows: { values: { userEnteredValue?: Record<string, unknown> }[] }[]
      }
      const sheet = v4Sheets[uc.start.sheetId - 1001]
      if (!sheet) continue
      const hdrs = sheetHeaders.get(sheet.title) ?? sheet.headers
      const rawRows = uc.rows.map((r) =>
        r.values.map((v) => {
          const u = v.userEnteredValue
          if (!u) return ''
          if ('numberValue' in u) return u.numberValue
          if ('boolValue' in u) return u.boolValue
          if ('stringValue' in u) return u.stringValue
          return ''
        }),
      )
      if (sheet.title === 'Shifts') {
        const origHdrs = sheet.headers
        const reordered = rawRows.map((r) => hdrs.map((h) => r[origHdrs.indexOf(h)]))
        tableData.set(sheet.title, reordered)
      } else {
        tableData.set(sheet.title, rawRows)
      }
    }
  }

  const opRows = tableData.get('Operations')
  const opResultIdx = v4Sheets.find((s) => s.title === 'Operations')?.headers.indexOf('result') ?? -1
  if (opRows?.[2] && opResultIdx >= 0) opRows[2][opResultIdx] = ''

  const client = new GoogleClient({ SHEETS_ID: 'v4-fake', GOOGLE_CLIENT_EMAIL: 'e', GOOGLE_PRIVATE_KEY: 'k' })
  client.read = async <T>(url: string) => {
    if (!url.includes('batchGet')) {
      return {
        sheets: [
          { properties: { title: 'HUONG_DAN', sheetId: 1, gridProperties: { columnCount: 3 } } },
          ...v4Sheets.map((s, idx) => ({
            properties: {
              title: s.title,
              sheetId: idx + 10,
              gridProperties: { columnCount: (sheetHeaders.get(s.title) ?? s.headers).length },
            },
          })),
        ],
      } as T
    }
    return {
      valueRanges: v4Sheets.map((s) => ({ values: tableData.get(s.title) ?? [s.headers] })),
    } as T
  }
  const batches: unknown[][] = []
  client.batch = async (requests) => {
    batches.push(requests)
    return new Response('{}', { status: 200 })
  }

  const store = new SheetsStore(client, {
    get: async () => undefined,
    put: async () => {},
    clear: async () => {},
  })

  const loaded = await store.load()
  expect(loaded.Shifts[0].deletedAt).toBe('2026-12-04T02:00:00.000Z')
  expect(loaded.StockReportDetails[0].status).toBe('BAD')
  expect(loaded.StockReportDetails[0].quantityStatus).toBe('OUT')
  expect(loaded.Operations[0].result).toBeNull()
  expect(loaded.Operations[1].result).toBeNull()
  expect(loaded.Settings[0]).toEqual(db.Settings[0])

  const next = structuredClone(loaded)
  next.Settings[0].name = 'Cưng Tea V4'
  next.Settings[0].version = 2
  await store.save(next, loaded)
  expect(batches).toHaveLength(1)
  // 1 addNamedRange guard V4 + update 2 dòng Settings thay đổi (name, version) + append 1 dòng marker commit vào Operations
  expect(batches[0]).toHaveLength(4)

  // Lưu và đọc lại registrationNotifyEnabled + automationRules trong V4 Settings
  const rules = [
    {
      id: 'rule-1',
      name: 'Nhắc đầu ca',
      enabled: true,
      trigger: 'DAILY_TIME' as const,
      timeOfDay: '08:00',
      target: 'ALL_STAFF' as const,
      title: 'Kiểm tra đầu ngày',
      body: 'Nội dung mẫu',
    },
  ]
  const settingsRows = tableData.get('Settings')
  if (!settingsRows) throw new Error('Missing V4 Settings')
  settingsRows.push(
    encodeV4SettingsRow(
      ['key', 'value', 'valueType', 'meaning'],
      'registrationNotifyEnabled',
      false,
      'Thông báo mở đăng ký ca',
    ),
    encodeV4SettingsRow(
      ['key', 'value', 'valueType', 'meaning'],
      'automationRules',
      rules,
      'Quy tắc thông báo tự động',
    ),
  )
  const reloaded = await store.load()
  expect(reloaded.Settings[0].registrationNotifyEnabled).toBe(false)
  expect(reloaded.Settings[0].automationRules).toEqual(rules)
})
