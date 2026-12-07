import { expect, test } from '@playwright/test'

test('nhân viên gửi đăng ký và đăng nhập bằng tên tài khoản trên mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.route('**/api/v1/config', (route) =>
    route.fulfill({ json: { data: { mode: 'production', identity: { apiKey: 'test' } } } }),
  )
  await page.route('**/api/v1/account-registration', (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      name: 'Nhân viên thử',
      username: 'minh.tea',
      email: 'crew@example.com',
    })
    return route.fulfill({ status: 202, json: { data: { pending: true } } })
  })
  await page.route('**/api/v1/account-login', (route) => {
    const values = route.request().postDataJSON()
    expect(values.username).toBe('minh.tea')
    expect(values).not.toHaveProperty('email')
    return route.fulfill({
      status: 403,
      json: { error: { code: 'ACCOUNT_PENDING', message: 'Tài khoản đang chờ quản lý duyệt.' } },
    })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Tự đăng ký' }).click()
  await page.getByLabel('Họ và tên').fill('Nhân viên thử')
  await page.getByLabel('Tên đăng nhập').fill('minh.tea')
  await page.getByLabel('Email khôi phục').fill('crew@example.com')
  await page.getByLabel('Mật khẩu', { exact: true }).fill('example-pass')
  await page.getByRole('button', { name: 'Gửi đăng ký' }).click()
  await expect(page.getByText('Đã gửi đăng ký. Bạn có thể đăng nhập sau khi quản lý duyệt.')).toBeVisible()
  await page.getByLabel('Tên đăng nhập').fill('minh.tea')
  await page.getByLabel('Mật khẩu', { exact: true }).fill('example-pass')
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page.getByText('Tài khoản đang chờ quản lý duyệt.')).toBeVisible()
  await page.getByRole('button', { name: 'Quên mật khẩu?' }).click()
  await expect(page.getByLabel('Email', { exact: true })).toHaveAttribute('type', 'email')
})

test('quản lý mở thông báo, xem danh sách chờ và duyệt tài khoản', async ({ page }) => {
  let approved = false
  await page.route('**/api/v1/workspace', async (route) => {
    const response = await route.fetch()
    if (!response.ok()) return route.fulfill({ response })
    const payload = await response.json()
    const employee = payload.data.employees.find((row: { role: string }) => row.role === 'EMPLOYEE')
    if (employee) {
      employee.name = 'Nhân viên đăng ký'
      employee.username = 'minh.tea'
      employee.active = approved
      employee.employmentStatus = approved ? 'ACTIVE' : 'PENDING'
      if (!approved) {
        payload.data.notifications.unshift({
          id: 'pending-approval-test',
          version: 1,
          employeeId: payload.data.me.id,
          title: 'Tài khoản chờ duyệt',
          body: 'Nhân viên đăng ký vừa gửi yêu cầu đăng ký.',
          page: 'employees',
          read: false,
          createdAt: '2026-12-07T03:00:00.000Z',
          updatedAt: '2026-12-07T03:00:00.000Z',
        })
      }
    }
    await route.fulfill({ response, json: payload })
  })
  await page.route('**/api/v1/notifications/pending-approval-test', (route) =>
    route.fulfill({ json: { data: { read: true } } }),
  )
  await page.route('**/api/v1/employees/*', async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue()
    expect(route.request().postDataJSON()).toMatchObject({
      active: true,
      role: 'EMPLOYEE',
      employmentStatus: 'ACTIVE',
    })
    approved = true
    await route.fulfill({ json: { data: {} } })
  })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Quản lý', exact: true }).click()
  await page.getByRole('button', { name: /Thông báo \(/ }).click()
  await page.getByText('Tài khoản chờ duyệt', { exact: true }).click()
  await expect(page).toHaveURL(/#employees$/)
  const filter = page.getByRole('button', { name: '1 tài khoản chờ duyệt' })
  await filter.click()
  await page.getByRole('button', { name: 'Duyệt Nhân viên đăng ký' }).click()
  await expect(filter).toBeHidden()
  expect(approved).toBe(true)
})
