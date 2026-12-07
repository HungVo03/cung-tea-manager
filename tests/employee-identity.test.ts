import { expect, it, vi } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { GoogleClient } from '../apps/api/src/infrastructure/google'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

it('production tạo UID từ email sau khi kiểm quyền và giữ UID khi sửa hồ sơ', async () => {
  let db = seed()
  const owner = db.Employees.find((row) => row.role === 'OWNER')
  const staff = db.Employees.find((row) => row.role === 'EMPLOYEE')
  if (!owner || !staff) throw new Error('Missing employee identity fixture')
  staff.uid = 'staff-uid'
  owner.uid = 'owner-uid'
  const store = coordinated(
    async () => db,
    async (next) => {
      db = next
    },
  )
  const provisionEmployee = vi.fn(async () => 'generated-firebase-uid')
  const app = createApi({
    repository: store,
    mode: 'production',
    identity: { apiKey: 'test' },
    verify: async (token) => token,
    provisionEmployee,
  })
  const call = (path: string, method: string, body: unknown, caller = 'owner-uid') =>
    app.request(`/api/v1/${path}`, {
      method,
      headers: { Authorization: `Bearer ${caller}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  const employee = {
    name: 'Nhân viên thử',
    email: 'crew@example.com',
    phone: '',
    active: true,
    role: 'EMPLOYEE',
  }
  expect((await call('employees', 'POST', employee, 'staff-uid')).status).toBe(403)
  expect(provisionEmployee).not.toHaveBeenCalled()
  provisionEmployee.mockRejectedValueOnce(new Error('Firebase unavailable'))
  expect((await call('employees', 'POST', employee)).status).toBe(503)
  expect(db.Employees.some((row) => row.email === employee.email)).toBe(false)
  const created = await call('employees', 'POST', { ...employee, uid: 'client-supplied' })
  expect(created.status).toBe(200)
  expect(provisionEmployee).toHaveBeenLastCalledWith(employee.email, employee.name)
  const id = db.Employees.find((row) => row.email === employee.email)?.id
  expect(db.Employees.find((row) => row.id === id)?.uid).toBe('generated-firebase-uid')
  expect((await call(`employees/${id}`, 'PATCH', { ...employee, name: 'Tên mới', version: 1 })).status).toBe(
    200,
  )
  expect(db.Employees.find((row) => row.id === id)?.uid).toBe('generated-firebase-uid')
  expect(
    (await call(`employees/${id}`, 'PATCH', { ...employee, email: 'other@example.com', version: 2 })).status,
  ).toBe(409)
  expect(provisionEmployee).toHaveBeenCalledTimes(2)
})

it('lấy lại đúng tài khoản Firebase nếu thử lại sau khi đã tạo tài khoản', async () => {
  const google = new GoogleClient({ SHEETS_ID: 's', GOOGLE_CLIENT_EMAIL: 'mock', GOOGLE_PRIVATE_KEY: 'mock' })
  let createdUid = ''
  const request = vi.spyOn(google, 'request').mockImplementation(async (url, options) => {
    const body = JSON.parse(String(options?.body))
    if (url.endsWith(':lookup')) {
      expect(body).toEqual({ localId: [createdUid] })
      return Response.json({ users: [{ localId: createdUid, email: 'crew@example.com' }] })
    }
    expect(url).toContain('/v1/projects/p/accounts?key=')
    expect(body).toMatchObject({ email: 'crew@example.com', displayName: 'Nhân viên thử' })
    expect(body.password.length).toBeGreaterThan(32)
    if (createdUid) return Response.json({ error: { message: 'EMAIL_EXISTS' } }, { status: 400 })
    createdUid = body.localId
    return Response.json({ localId: createdUid })
  })
  const first = await google.provisionEmployee('p', 'test-key', 'CREW@example.com', 'Nhân viên thử')
  expect(first).toMatch(/^crew-[a-f0-9]{64}$/)
  await expect(google.provisionEmployee('p', 'test-key', 'crew@example.com', 'Nhân viên thử')).resolves.toBe(
    first,
  )
  expect(request).toHaveBeenCalledTimes(3)
})
