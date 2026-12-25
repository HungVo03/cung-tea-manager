import type { ApiResult, Role, Workspace } from '../../../../packages/contracts/src/index'
import { permissionParent, type permissions } from '../../../../packages/contracts/src/permissions'
export type Right = (typeof permissions)[number]
export function can(data: Workspace, key: Right): boolean {
  if (data.me.role === 'OWNER') return true
  if (data.me.role === 'EMPLOYEE') return false
  const parent = permissionParent[key as keyof typeof permissionParent]
  const enabled = (name: Right) =>
    data.permissions.find((x) => x.role === data.me.role && x.key === name)?.enabled
  if (parent) return enabled(parent) === true && (enabled(key) ?? true)
  return enabled(key) === true
}
export function isStaff(data: Workspace): boolean {
  if (data.me.role === 'EMPLOYEE') return true
  if (data.me.role === 'OWNER' || data.me.role === 'MANAGER') return false
  return !data.permissions.some((p) => p.role === data.me.role && !p.key.includes('.') && p.enabled)
}
export function staffName(data: Workspace, employeeId: string): string {
  if (employeeId === 'system') return 'Nhân viên đã xóa'
  return data.staffNames?.[employeeId] ?? data.employees.find((e) => e.id === employeeId)?.name ?? 'Nhân viên'
}
export const roleLabels: Record<Role, string> = {
  OWNER: 'Chủ quán',
  MANAGER: 'Quản lý',
  EMPLOYEE: 'Nhân viên',
}
export const statusLabels: Record<string, string> = {
  CONFIRMED: 'Đã xác nhận',
  WAITING: 'Danh sách chờ',
  CANCELLED: 'Đã hủy',
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Đã từ chối',
  ESTIMATED: 'Dự kiến',
  PAID: 'Đã thanh toán',
  DONE: 'Hoàn thành',
  REVIEW: 'Chờ kiểm tra',
  REWORK: 'Yêu cầu làm lại',
  ISSUE: 'Có vấn đề',
  ENOUGH: 'Đủ',
  LOW: 'Sắp hết',
  OUT: 'Đã hết',
  BAD: 'Không đạt',
  OVERDUE: 'Quá hạn',
  BACKLOG: 'Tồn đọng',
}
export const money = (value: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value)
export const number = (value: number) =>
  new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value)
export const date = (
  value: string,
  options: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' },
) =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', ...options }).format(
    new Date(value.length === 10 ? `${value}T00:00:00+07:00` : value),
  )
export const time = (value: string) => date(value, { hour: '2-digit', minute: '2-digit' })
export const initials = (value: string) =>
  value
    .split(' ')
    .map((x) => x[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
export const shortDate = (value: string) => date(value, { day: '2-digit', month: '2-digit' })
export const addDays = (value: string, offset: number) =>
  new Date(Date.parse(`${value}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10)
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
export function randomId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
let unauthorizedHandler: (() => Promise<string | null>) | null = null
export function setUnauthorizedHandler(handler: (() => Promise<string | null>) | null) {
  unauthorizedHandler = handler
}
let sessionExpiredHandler: ((message?: string) => void) | null = null
export function setSessionExpiredHandler(handler: ((message?: string) => void) | null) {
  sessionExpiredHandler = handler
}
async function readUnauthorizedError(response: Response) {
  return (await response
    .clone()
    .json()
    .catch(() => null)) as { error?: { code?: string; message?: string } } | null
}
export async function api<T>(
  path: string,
  token?: string,
  options?: { method: 'POST' | 'PATCH' | 'DELETE'; body: unknown; key?: string },
  refresh?: () => Promise<string | null>,
): Promise<T> {
  const key = options ? (options.key ?? randomId()) : undefined
  const send = (authToken?: string) => {
    const headers: Record<string, string> = {}
    if (authToken) headers.Authorization = `Bearer ${authToken}`
    if (options && key) {
      headers['Content-Type'] = 'application/json'
      headers['Idempotency-Key'] = key
    }
    return fetch(`/api/v1/${path}`, {
      method: options?.method ?? 'GET',
      headers,
      body: options ? JSON.stringify(options.body) : undefined,
    })
  }
  let response = await send(token)
  const refreshHandler = refresh ?? unauthorizedHandler
  if (response.status === 401) {
    const errPayload = await readUnauthorizedError(response)
    if (errPayload?.error?.code === 'SESSION_REVOKED') {
      sessionExpiredHandler?.(errPayload.error.message)
      throw new ApiError(
        401,
        'SESSION_REVOKED',
        errPayload.error.message ?? 'Phiên đăng nhập đã bị thu hồi. Hãy đăng nhập lại.',
      )
    }
    if (refreshHandler) {
      const next = await refreshHandler()
      if (next) {
        response = await send(next)
        if (response.status === 401) {
          const retryErr = await readUnauthorizedError(response)
          sessionExpiredHandler?.(retryErr?.error?.message)
        }
      }
    }
  }
  const text = await response.text()
  let result: ApiResult<T> | undefined
  try {
    result = JSON.parse(text) as ApiResult<T>
  } catch {
    throw new ApiError(response.status, 'UNAVAILABLE', 'Không thể kết nối máy chủ.')
  }
  if ('error' in result) throw new ApiError(response.status, result.error.code, result.error.message)
  return result.data
}
export async function download(path: string, token: string, refresh?: () => Promise<string | null>) {
  const send = (authToken: string) =>
    fetch(`/api/v1/exports/${path}`, { headers: { Authorization: `Bearer ${authToken}` } })
  let response = await send(token)
  const refreshHandler = refresh ?? unauthorizedHandler
  if (response.status === 401) {
    const errPayload = await readUnauthorizedError(response)
    if (errPayload?.error?.code === 'SESSION_REVOKED') {
      sessionExpiredHandler?.(errPayload.error.message)
      throw new ApiError(
        401,
        'SESSION_REVOKED',
        errPayload.error.message ?? 'Phiên đăng nhập đã bị thu hồi. Hãy đăng nhập lại.',
      )
    }
    if (refreshHandler) {
      const next = await refreshHandler()
      if (next) {
        response = await send(next)
        if (response.status === 401) {
          const retryErr = await readUnauthorizedError(response)
          sessionExpiredHandler?.(retryErr?.error?.message)
        }
      }
    }
  }
  if (!response.ok) {
    const result = (await response.json().catch(() => ({}))) as Partial<{ error: { message: string } }>
    throw new Error(result.error?.message ?? 'Không thể xuất tệp.')
  }
  const url = URL.createObjectURL(await response.blob())
  const a = document.createElement('a')
  a.href = url
  a.download =
    response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'cung-tea.xlsx'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
export async function firebaseAuth(
  apiKey: string,
  action: string,
  payload: unknown,
): Promise<{ idToken?: string; refreshToken?: string }> {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:${action}?key=${encodeURIComponent(apiKey)}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
  )
  if (!response.ok)
    throw new Error('Firebase không thể xác thực yêu cầu. Kiểm tra email, mật khẩu và cấu hình.')
  return response.json()
}
export async function sendPasswordReset(apiKey: string, email: string) {
  await firebaseAuth(apiKey, 'sendOobCode', { requestType: 'PASSWORD_RESET', email })
}
export async function refreshFirebaseToken(
  apiKey: string,
  refreshToken: string,
): Promise<{ idToken: string; refreshToken: string }> {
  const response = await fetch(
    `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }),
    },
  )
  if (!response.ok) throw new Error('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.')
  const data = (await response.json()) as { id_token?: string; refresh_token?: string }
  if (!data.id_token || !data.refresh_token) throw new Error('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.')
  return { idToken: data.id_token, refreshToken: data.refresh_token }
}
export async function uploadImage(file: File, token: string, purpose?: 'checklist'): Promise<string> {
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'] as const
  const toBase64 = async (blob: Blob) => {
    const buffer = await blob.arrayBuffer()
    let binary = ''
    for (const b of new Uint8Array(buffer)) binary += String.fromCharCode(b)
    return btoa(binary)
  }
  let contentType: (typeof allowedTypes)[number] = allowedTypes.includes(
    file.type as (typeof allowedTypes)[number],
  )
    ? (file.type as (typeof allowedTypes)[number])
    : 'image/jpeg'
  let data = await toBase64(file)
  if (typeof document !== 'undefined' && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file)
      const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.78))
        if (blob && blob.size > 0) {
          contentType = 'image/jpeg'
          data = await toBase64(blob)
        }
      }
      bitmap.close?.()
    } catch {
      /* Fallback to original image bytes when canvas resize is unavailable. */
    }
  }
  const uploaded = await api<{ id: string; url: string }>('uploads', token, {
    method: 'POST',
    body: { filename: file.name || 'image.jpg', contentType, data, purpose },
  })
  return uploaded.url
}
