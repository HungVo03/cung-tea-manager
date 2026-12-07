import { expect, it, vi } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

it('đăng ký chờ duyệt, báo đúng người, rồi đăng nhập bằng tên tài khoản', async () => {
  let db = seed()
  const employee = db.Employees.find((row) => row.role === 'EMPLOYEE')
  const manager = db.Employees.find((row) => row.role === 'MANAGER')
  if (!employee || !manager) throw new Error('Missing test users')
  employee.uid = 'staff'
  manager.uid = 'manager'
  const repository = coordinated(
    async () => db,
    async (next) => {
      db = next
    },
  )
  const provisionEmployee = vi.fn(async () => 'signup')
  const signInEmployee = vi.fn(async () => ({
    idToken: 'signup',
    refreshToken: 'refresh',
    localId: 'signup',
  }))
  const afterWrite = vi.fn()
  const app = createApi({
    repository,
    mode: 'production',
    identity: { apiKey: 'mock' },
    verify: async (token) => token,
    provisionEmployee,
    signInEmployee,
    afterWrite,
  })
  const request = (path: string, method: string, body?: object, token?: string) =>
    app.request(`/api/v1/${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body ? JSON.stringify(body) : undefined,
    })
  const form = {
    name: 'Người đăng ký',
    username: 'CuaHang01',
    email: 'crew@example.com',
    password: 'example-pass',
    role: 'OWNER',
    active: true,
  }
  expect((await request('account-registration', 'POST', form)).status).toBe(202)
  expect(provisionEmployee).toHaveBeenCalledWith(form.email, form.name, form.password)
  const pending = db.Employees.find((row) => row.email === form.email)
  if (!pending) throw new Error('Missing pending employee')
  expect(pending).toMatchObject({
    role: 'EMPLOYEE',
    active: false,
    employmentStatus: 'PENDING',
    username: 'cuahang01',
  })
  expect(JSON.stringify(db)).not.toContain(form.password)
  expect(
    db.Notifications.filter((row) => row.title === 'Tài khoản chờ duyệt').map((row) => row.employeeId),
  ).toContain(manager.id)
  expect(afterWrite).toHaveBeenCalledTimes(1)
  expect((await request('workspace', 'GET', undefined, 'signup')).status).toBe(403)
  const login = { username: form.username, password: form.password }
  const waiting = await request('account-login', 'POST', login)
  expect(waiting.status).toBe(403)
  expect(await waiting.json()).toMatchObject({ error: { code: 'ACCOUNT_PENDING' } })
  const approval = { ...pending, active: true, employmentStatus: 'ACTIVE' }
  expect((await request(`employees/${pending.id}`, 'PATCH', approval, 'staff')).status).toBe(403)
  expect(
    (
      await request(
        `employees/${pending.id}`,
        'PATCH',
        { ...approval, employmentStatus: undefined },
        'manager',
      )
    ).status,
  ).toBe(409)
  expect((await request(`employees/${pending.id}`, 'PATCH', approval, 'manager')).status).toBe(200)
  expect((await request('account-login', 'POST', login)).status).toBe(200)
  expect(signInEmployee).toHaveBeenCalledWith(form.email, form.password)
  provisionEmployee.mockResolvedValueOnce('admin-issued')
  const issued = { ...form, email: 'issued@example.com', username: 'issued', phone: '', role: 'EMPLOYEE' }
  expect((await request('employees', 'POST', issued, 'manager')).status).toBe(200)
  expect(db.Employees.find((row) => row.username === 'issued')).toMatchObject({
    uid: 'admin-issued',
    active: true,
  })
  expect(provisionEmployee).toHaveBeenLastCalledWith(issued.email, issued.name, issued.password)
  expect(JSON.stringify(db)).not.toContain(issued.password)
  expect((await request('account-login', 'POST', { ...login, username: form.email })).status).toBe(401)
  expect(
    (await request('account-registration', 'POST', { ...form, email: 'other@example.com' })).status,
  ).toBe(409)
})
