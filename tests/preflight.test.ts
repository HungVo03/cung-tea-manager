import { generateKeyPairSync } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readableSheets } from '../apps/api/src/infrastructure/google.ts'
import { checkEnv, runPreflight, type EnvMap } from '../scripts/preflight.ts'

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
})

const SECRET_API_KEY = 'AIzaSyFakeSecretApiKeyForTesting12345'

const fullRequiredEnv = (): EnvMap => ({
  SHEETS_ID: 'sheet-id-123',
  GOOGLE_CLIENT_EMAIL: 'bot@example.iam.gserviceaccount.com',
  GOOGLE_PRIVATE_KEY: privateKey,
  FIREBASE_PROJECT_ID: 'cung-tea-prod',
  FIREBASE_API_KEY: SECRET_API_KEY,
})

const fullEnv = (): EnvMap => ({
  ...fullRequiredEnv(),
  DRIVE_FOLDER_ID: 'drive-folder-123',
  FIREBASE_APP_ID: '1:123456:web:abcdef',
  FIREBASE_MESSAGING_SENDER_ID: '123456',
  FIREBASE_VAPID_KEY: 'vapid-public-key-secret-test',
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('preflight checkEnv', () => {
  it('phát hiện đầy đủ các biến môi trường bắt buộc bị thiếu', () => {
    const result = checkEnv({
      SHEETS_ID: 'sheet-id-123',
      GOOGLE_CLIENT_EMAIL: '   ',
    })

    expect(result.ok).toBe(false)
    expect(result.missingRequired).toEqual([
      'GOOGLE_CLIENT_EMAIL',
      'GOOGLE_PRIVATE_KEY',
      'FIREBASE_PROJECT_ID',
      'FIREBASE_API_KEY',
    ])
    expect(result.items.some((item) => item.id === 'env:GOOGLE_PRIVATE_KEY' && item.status === 'fail')).toBe(
      true,
    )
  })

  it('đạt khi đủ biến bắt buộc và cảnh báo khi thiếu Drive/Push tùy chọn', () => {
    const result = checkEnv(fullRequiredEnv())

    expect(result.ok).toBe(true)
    expect(result.missingRequired).toEqual([])
    expect(result.missingOptional).toEqual([
      'DRIVE_FOLDER_ID',
      'FIREBASE_APP_ID',
      'FIREBASE_MESSAGING_SENDER_ID',
      'FIREBASE_VAPID_KEY',
    ])
    expect(result.items.filter((item) => item.status === 'warn')).toHaveLength(4)
  })

  it('không còn cảnh báo khi cấu hình đầy đủ cả biến tùy chọn', () => {
    const result = checkEnv(fullEnv())

    expect(result.ok).toBe(true)
    expect(result.missingRequired).toEqual([])
    expect(result.missingOptional).toEqual([])
    expect(result.items.every((item) => item.status === 'pass')).toBe(true)
  })

  it('che giấu hoàn toàn private key và API key khỏi output', async () => {
    const lines: string[] = []
    const result = await runPreflight(fullEnv(), {
      live: false,
      log: (line) => lines.push(line),
    })

    expect(result.ok).toBe(true)
    const output = [...result.lines, ...lines, JSON.stringify(result.items)].join('\n')
    expect(output).not.toContain('BEGIN PRIVATE KEY')
    expect(output).not.toContain(privateKey.slice(30, 60))
    expect(output).not.toContain(SECRET_API_KEY)
    expect(output).not.toContain('vapid-public-key-secret-test')
  })
})

describe('preflight --check-live', () => {
  it('kiểm tra thành công Google Sheets 15 tab, Drive folder và Firebase Identity Toolkit', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === 'https://oauth2.googleapis.com/token') {
        return new Response(JSON.stringify({ access_token: 'mock-access-token', expires_in: 3600 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url.startsWith('https://sheets.googleapis.com/v4/spreadsheets/sheet-id-123')) {
        return new Response(
          JSON.stringify({
            sheets: readableSheets.map((sheet, index) => ({
              properties: { title: sheet.title, sheetId: index + 1 },
            })),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url.includes('https://www.googleapis.com/drive/v3/files/drive-folder-123')) {
        expect(url).toContain('supportsAllDrives=true')
        return new Response(
          JSON.stringify({
            id: 'drive-folder-123',
            name: 'CungTea Backups',
            mimeType: 'application/vnd.google-apps.folder',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
        return new Response(JSON.stringify({ error: { code: 400, message: 'MISSING_ID_TOKEN' } }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response('Not found', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await runPreflight(fullEnv(), { live: true, log: () => {} })

    expect(result.ok).toBe(true)
    expect(result.items.some((item) => item.id === 'live:sheets' && item.status === 'pass')).toBe(true)
    expect(result.items.some((item) => item.id === 'live:drive' && item.status === 'pass')).toBe(true)
    expect(result.items.some((item) => item.id === 'live:firebase' && item.status === 'pass')).toBe(true)
  })

  it('báo lỗi khi thiếu tab trong Google Sheets, Drive lỗi hoặc Firebase API key không hợp lệ', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === 'https://oauth2.googleapis.com/token') {
        return new Response(JSON.stringify({ access_token: 'mock-access-token', expires_in: 3600 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url.startsWith('https://sheets.googleapis.com/v4/spreadsheets/sheet-id-123')) {
        return new Response(
          JSON.stringify({
            sheets: [{ properties: { title: 'Access', sheetId: 1 } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url.includes('https://www.googleapis.com/drive/v3/files/drive-folder-123')) {
        return new Response('Forbidden', { status: 403 })
      }
      if (url.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
        return new Response(JSON.stringify({ error: { code: 400, message: 'API_KEY_INVALID' } }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response('Not found', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await runPreflight(fullEnv(), { live: true, log: () => {} })

    expect(result.ok).toBe(false)
    expect(result.items.some((item) => item.id === 'live:sheets' && item.status === 'fail')).toBe(true)
    expect(result.items.some((item) => item.id === 'live:drive' && item.status === 'fail')).toBe(true)
    expect(result.items.some((item) => item.id === 'live:firebase' && item.status === 'fail')).toBe(true)
    const output = result.lines.join('\n')
    expect(output).not.toContain(SECRET_API_KEY)
    expect(output).not.toContain('BEGIN PRIVATE KEY')
  })

  it('bỏ qua kiểm tra live khi thiếu biến môi trường bắt buộc', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const result = await runPreflight({ SHEETS_ID: 'only-one' }, { live: true, log: () => {} })

    expect(result.ok).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.items.some((item) => item.id === 'live:skipped' && item.status === 'warn')).toBe(true)
  })
})
