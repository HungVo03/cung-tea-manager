import type { ApiResult, Role } from '../../../../packages/contracts/src/index'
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
  ISSUE: 'Có vấn đề',
  ENOUGH: 'Đủ',
  LOW: 'Sắp hết',
  OUT: 'Đã hết',
  BAD: 'Không đạt',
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
export async function api<T>(
  path: string,
  token?: string,
  options?: { method: 'POST' | 'PATCH'; body: unknown; key?: string },
): Promise<T> {
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (options) {
    headers['Content-Type'] = 'application/json'
    headers['Idempotency-Key'] = options.key ?? crypto.randomUUID()
  }
  const response = await fetch(`/api/v1/${path}`, {
    method: options?.method ?? 'GET',
    headers,
    body: options ? JSON.stringify(options.body) : undefined,
  })
  const result: ApiResult<T> = await response.json()
  if ('error' in result) throw new Error(result.error.message)
  return result.data
}
export async function download(path: string, token: string) {
  const response = await fetch(`/api/v1/exports/${path}`, { headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) {
    const result = (await response.json()) as Partial<{ error: { message: string } }>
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
