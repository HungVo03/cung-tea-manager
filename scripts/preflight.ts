import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  GoogleClient,
  sheetLayout,
  sheetMetadata,
  type SheetMetadata,
} from '../apps/api/src/infrastructure/google.ts'

export type EnvMap = Record<string, string | undefined>

export type CheckStatus = 'pass' | 'warn' | 'fail'

export type PreflightItem = {
  id: string
  label: string
  status: CheckStatus
  detail: string
}

export type EnvCheckOptions = {
  bootstrap?: boolean
}

export type EnvCheckResult = {
  ok: boolean
  missingRequired: string[]
  missingOptional: string[]
  items: PreflightItem[]
}

export type PreflightOptions = {
  live?: boolean
  bootstrap?: boolean
  log?: (line: string) => void
}

export type PreflightResult = {
  ok: boolean
  items: PreflightItem[]
  lines: string[]
}

const REQUIRED_VARS = [
  { key: 'SHEETS_ID', label: 'Google Sheets ID (SHEETS_ID)' },
  { key: 'GOOGLE_CLIENT_EMAIL', label: 'Service Account Email (GOOGLE_CLIENT_EMAIL)' },
  { key: 'GOOGLE_PRIVATE_KEY', label: 'Service Account Private Key (GOOGLE_PRIVATE_KEY)' },
  { key: 'FIREBASE_PROJECT_ID', label: 'Firebase Project ID (FIREBASE_PROJECT_ID)' },
  { key: 'FIREBASE_API_KEY', label: 'Firebase Web API Key (FIREBASE_API_KEY)' },
] as const

const OPTIONAL_VARS = [
  {
    key: 'DRIVE_FOLDER_ID',
    label: 'Google Drive Backup Folder (DRIVE_FOLDER_ID)',
    missingDetail: 'Chưa cấu hình (tắt sao lưu Google Drive tự động)',
  },
  {
    key: 'FIREBASE_APP_ID',
    label: 'Firebase App ID (FIREBASE_APP_ID)',
    missingDetail: 'Chưa cấu hình (tắt thông báo đẩy Web Push)',
  },
  {
    key: 'FIREBASE_MESSAGING_SENDER_ID',
    label: 'Firebase Sender ID (FIREBASE_MESSAGING_SENDER_ID)',
    missingDetail: 'Chưa cấu hình (tắt thông báo đẩy Web Push)',
  },
  {
    key: 'FIREBASE_VAPID_KEY',
    label: 'Firebase VAPID Key (FIREBASE_VAPID_KEY)',
    missingDetail: 'Chưa cấu hình (tắt thông báo đẩy Web Push)',
  },
] as const

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PUSH_KEYS = ['FIREBASE_APP_ID', 'FIREBASE_MESSAGING_SENDER_ID', 'FIREBASE_VAPID_KEY'] as const

const hasValue = (env: EnvMap, key: string) => Boolean(env[key]?.trim())
const trimmed = (env: EnvMap, key: string) => env[key]?.trim() ?? ''

const validateRequiredFormat = (key: string, value: string): string | null => {
  if (key === 'SHEETS_ID' && /[\s/]/.test(value)) {
    return 'SHEETS_ID phải là ID spreadsheet, không phải URL đầy đủ hoặc chứa khoảng trắng'
  }
  if ((key === 'GOOGLE_CLIENT_EMAIL' || key === 'OWNER_EMAIL') && !EMAIL_RE.test(value)) {
    return `${key} không đúng định dạng email hợp lệ`
  }
  if (key === 'GOOGLE_PRIVATE_KEY') {
    const normalized = value.replace(/\\n/g, '\n')
    if (
      !normalized.includes('-----BEGIN PRIVATE KEY-----') ||
      !normalized.includes('-----END PRIVATE KEY-----')
    ) {
      return 'GOOGLE_PRIVATE_KEY thiếu header/footer PEM chuẩn PKCS#8'
    }
  }
  if (key === 'OWNER_UID' && value.length > 128) {
    return 'OWNER_UID vượt quá giới hạn 128 ký tự'
  }
  return null
}

const BOOTSTRAP_VARS = [
  { key: 'OWNER_UID', label: 'Owner Firebase UID (OWNER_UID)' },
  { key: 'OWNER_NAME', label: 'Tên chủ quán (OWNER_NAME)' },
  { key: 'OWNER_EMAIL', label: 'Email chủ quán (OWNER_EMAIL)' },
] as const

export function checkEnv(env: EnvMap, options: EnvCheckOptions = {}): EnvCheckResult {
  const missingRequired: string[] = []
  const missingOptional: string[] = []
  const items: PreflightItem[] = []
  const requiredList = options.bootstrap ? [...REQUIRED_VARS, ...BOOTSTRAP_VARS] : [...REQUIRED_VARS]

  for (const { key, label } of requiredList) {
    const value = trimmed(env, key)
    if (!value) {
      missingRequired.push(key)
      items.push({
        id: `env:${key}`,
        label,
        status: 'fail',
        detail: 'Thiếu biến môi trường bắt buộc',
      })
      continue
    }
    const formatError = validateRequiredFormat(key, value)
    if (formatError) {
      items.push({
        id: `env:${key}`,
        label,
        status: 'fail',
        detail: formatError,
      })
    } else {
      items.push({
        id: `env:${key}`,
        label,
        status: 'pass',
        detail: 'Đã cấu hình (đã ẩn giá trị)',
      })
    }
  }

  for (const { key, label, missingDetail } of OPTIONAL_VARS) {
    if (hasValue(env, key)) {
      items.push({
        id: `env:${key}`,
        label,
        status: 'pass',
        detail: 'Đã cấu hình (đã ẩn giá trị)',
      })
    } else {
      missingOptional.push(key)
      items.push({
        id: `env:${key}`,
        label,
        status: 'warn',
        detail: missingDetail,
      })
    }
  }

  const pushConfigured = PUSH_KEYS.filter((key) => hasValue(env, key)).length
  if (pushConfigured > 0 && pushConfigured < PUSH_KEYS.length) {
    items.push({
      id: 'env:push-partial',
      label: 'Cấu hình Web Push (FCM)',
      status: 'warn',
      detail:
        'Cần đủ cả FIREBASE_APP_ID, FIREBASE_MESSAGING_SENDER_ID và FIREBASE_VAPID_KEY để bật thông báo đẩy',
    })
  }

  return {
    ok: items.every((item) => item.status !== 'fail'),
    missingRequired,
    missingOptional,
    items,
  }
}

async function checkSheetsLive(client: GoogleClient): Promise<PreflightItem> {
  try {
    const meta = await client.read<SheetMetadata>(client.url(sheetMetadata))
    const layout = sheetLayout(meta)
    const existingTitles = new Set((meta.sheets ?? []).map((sheet) => sheet.properties.title))
    const missingTabs = layout.map((sheet) => sheet.title).filter((title) => !existingTitles.has(title))

    if (missingTabs.length > 0) {
      return {
        id: 'live:sheets',
        label: 'Google Sheets metadata & layout',
        status: 'fail',
        detail: `Thiếu ${missingTabs.length}/${layout.length} tab: ${missingTabs.join(', ')}`,
      }
    }

    return {
      id: 'live:sheets',
      label: 'Google Sheets metadata & layout',
      status: 'pass',
      detail: `Kết nối thành công (${layout.length} tab hợp lệ)`,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Lỗi không xác định'
    return {
      id: 'live:sheets',
      label: 'Google Sheets metadata & layout',
      status: 'fail',
      detail: `Không thể kiểm tra Google Sheets: ${message}`,
    }
  }
}

async function checkDriveLive(client: GoogleClient, folderId: string): Promise<PreflightItem> {
  try {
    const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType&supportsAllDrives=true`
    const folder = await client.read<{ id: string; name?: string; mimeType?: string }>(url)
    if (folder.mimeType && folder.mimeType !== 'application/vnd.google-apps.folder') {
      return {
        id: 'live:drive',
        label: 'Google Drive backup folder',
        status: 'fail',
        detail: 'DRIVE_FOLDER_ID không phải là thư mục Google Drive',
      }
    }
    return {
      id: 'live:drive',
      label: 'Google Drive backup folder',
      status: 'pass',
      detail: folder.name ? `Truy cập thư mục thành công (${folder.name})` : 'Truy cập thư mục thành công',
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Lỗi không xác định'
    return {
      id: 'live:drive',
      label: 'Google Drive backup folder',
      status: 'fail',
      detail: `Không thể truy cập thư mục Google Drive: ${message}`,
    }
  }
}

async function checkFirebaseLive(apiKey: string): Promise<PreflightItem> {
  try {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(8000),
      },
    )

    if (response.ok) {
      return {
        id: 'live:firebase',
        label: 'Firebase Identity Toolkit',
        status: 'pass',
        detail: 'Endpoint sẵn sàng',
      }
    }

    let errorMessage = ''
    try {
      const payload = (await response.json()) as { error?: { message?: string } }
      errorMessage = payload.error?.message ?? ''
    } catch {
      errorMessage = ''
    }

    if (
      response.status === 400 &&
      !errorMessage.includes('API_KEY_INVALID') &&
      !errorMessage.includes('KEY_INVALID')
    ) {
      return {
        id: 'live:firebase',
        label: 'Firebase Identity Toolkit',
        status: 'pass',
        detail: 'Endpoint sẵn sàng và API key hợp lệ',
      }
    }

    if (errorMessage.includes('API_KEY_INVALID') || errorMessage.includes('KEY_INVALID')) {
      return {
        id: 'live:firebase',
        label: 'Firebase Identity Toolkit',
        status: 'fail',
        detail: 'FIREBASE_API_KEY không hợp lệ hoặc bị từ chối',
      }
    }

    return {
      id: 'live:firebase',
      label: 'Firebase Identity Toolkit',
      status: 'fail',
      detail: `Không thể kết nối Firebase Identity Toolkit (HTTP ${response.status})`,
    }
  } catch {
    return {
      id: 'live:firebase',
      label: 'Firebase Identity Toolkit',
      status: 'fail',
      detail: 'Mất kết nối tới Firebase Identity Toolkit',
    }
  }
}

const formatItem = (item: PreflightItem) => {
  const tag = item.status === 'pass' ? '[PASS]' : item.status === 'warn' ? '[WARN]' : '[FAIL]'
  return `${tag} ${item.label}: ${item.detail}`
}

export async function runPreflight(env: EnvMap, options: PreflightOptions = {}): Promise<PreflightResult> {
  const envResult = checkEnv(env, { bootstrap: options.bootstrap })
  const items: PreflightItem[] = [...envResult.items]

  if (options.live) {
    if (!envResult.ok) {
      items.push({
        id: 'live:skipped',
        label: 'Kiểm tra kết nối trực tiếp (--check-live)',
        status: 'warn',
        detail: 'Bỏ qua vì thiếu biến môi trường bắt buộc',
      })
    } else {
      const sheetsId = env.SHEETS_ID?.trim() ?? ''
      const clientEmail = env.GOOGLE_CLIENT_EMAIL?.trim() ?? ''
      const privateKey = env.GOOGLE_PRIVATE_KEY?.trim() ?? ''
      const driveFolderId = env.DRIVE_FOLDER_ID?.trim()
      const firebaseApiKey = env.FIREBASE_API_KEY?.trim() ?? ''

      const client = new GoogleClient({
        SHEETS_ID: sheetsId,
        GOOGLE_CLIENT_EMAIL: clientEmail,
        GOOGLE_PRIVATE_KEY: privateKey,
        DRIVE_FOLDER_ID: driveFolderId,
      })

      items.push(await checkSheetsLive(client))
      if (driveFolderId) {
        items.push(await checkDriveLive(client, driveFolderId))
      }
      items.push(await checkFirebaseLive(firebaseApiKey))
    }
  }

  const failCount = items.filter((item) => item.status === 'fail').length
  const warnCount = items.filter((item) => item.status === 'warn').length
  const passCount = items.filter((item) => item.status === 'pass').length
  const ok = failCount === 0

  const lines = [
    '=== Kiểm tra cấu hình production (Preflight) ===',
    ...items.map(formatItem),
    ok
      ? `Kết quả preflight: ĐẠT (${passCount} đạt, ${warnCount} cảnh báo).`
      : `Kết quả preflight: THẤT BẠI (${failCount} lỗi, ${warnCount} cảnh báo).`,
  ]

  const log = options.log ?? console.log
  for (const line of lines) log(line)

  return { ok, items, lines }
}

const isDirectExecution = () => {
  const entry = process.argv[1]
  if (!entry) return false
  return pathToFileURL(resolve(entry)).href === import.meta.url
}

if (isDirectExecution()) {
  const args = process.argv.slice(2)
  const live = args.includes('--check-live')
  const bootstrap = args.includes('--bootstrap')
  const result = await runPreflight(process.env, { live, bootstrap })
  if (!result.ok) process.exitCode = 1
}
