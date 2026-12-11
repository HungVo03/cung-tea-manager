import { expect, test } from '@playwright/test'

test('bật thông báo trực tiếp từ Thêm mà không cần vào Tài khoản', async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await context.grantPermissions(['notifications'])
  await page.route('**/api/v1/config', (route) =>
    route.fulfill({ json: { data: { mode: 'demo', identity: { push: { apiKey: 'mock' } } } } }),
  )
  await page.route('**/lib/push.ts*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: "export const registerPush = async () => 'fake-fcm-token'",
    }),
  )
  let active = false
  await page.route('**/api/v1/devices', async (route) => {
    const device = { id: 'test-phone', label: 'Trình duyệt web', active: true }
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toMatchObject({ active: true, token: 'fake-fcm-token' })
      active = true
      await route.fulfill({ json: { data: device } })
    } else await route.fulfill({ json: { data: active ? [device] : [] } })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Chủ quán', exact: true }).click()
  const nav = page.getByRole('navigation', { name: 'Điều hướng trên điện thoại' })
  await nav.getByRole('link', { name: 'Thêm', exact: true }).click()
  await page.getByRole('button', { name: /Bật thông báo/ }).click()
  await expect(page.getByRole('button', { name: /Đã bật thông báo/ })).toBeDisabled()
  await expect(page).toHaveURL(/#more$/)
})

test('form thêm nhân viên chỉ có ba trường và cùng kiểu với các form khác', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#employees')
  await page.getByRole('button', { name: 'Chủ quán', exact: true }).click()
  const nav = page.getByRole('navigation', { name: 'Điều hướng trên điện thoại' })
  await nav.getByRole('link', { name: 'Thêm', exact: true }).click()
  await page.getByRole('button', { name: 'Nhân viên', exact: true }).click()
  const opener = page.getByRole('button', { name: 'Thêm nhân viên', exact: true })
  await opener.click()
  const form = page.getByRole('dialog', { name: 'Thêm nhân viên' })
  await expect(form.locator('input, select, textarea')).toHaveCount(3)
  await expect(form.getByLabel('Chức vụ')).toHaveValue('EMPLOYEE')
  await expect(form.getByLabel('Email đăng nhập')).toHaveAttribute('type', 'email')
  await expect(form.getByRole('button', { name: 'Thêm nhân viên' })).toBeVisible()
  await expect(form).toHaveCSS('animation-name', 'none')
  await page.keyboard.press('Escape')
  await expect(form).toBeHidden()
  await expect(opener).toBeFocused()

  await page.setViewportSize({ width: 1280, height: 900 })
  await opener.click()
  await expect(form.getByRole('button', { name: 'Thêm nhân viên' })).toBeVisible()

  await page.route('**/api/v1/employees', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    const payload = route.request().postDataJSON()
    expect(payload).toMatchObject({
      name: 'Nhân viên thử',
      email: 'crew@example.com',
      role: 'MANAGER',
      active: true,
    })
    expect(payload).not.toHaveProperty('uid')
    return route.fulfill({ json: { data: {} } })
  })
  await form.getByLabel('Họ và tên').fill('Nhân viên thử')
  await form.getByLabel('Email đăng nhập').fill('crew@example.com')
  await form.getByLabel('Chức vụ').selectOption('MANAGER')
  await form.getByRole('button', { name: 'Thêm nhân viên' }).click()
  await expect(form).toBeHidden()
})
