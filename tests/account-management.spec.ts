import { expect, test } from '@playwright/test'

test('chủ quán có thể gửi email cấp lại và ngừng tài khoản', async ({ page, request }) => {
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.route('**/api/v1/config', (route) =>
    route.fulfill({ json: { data: { mode: 'production', identity: { apiKey: 'test' } } } }),
  )
  await page.route('**/api/v1/workspace', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    json.data.mode = 'production'
    await route.fulfill({ response, json })
  })
  let sent = false
  await page.route('https://identitytoolkit.googleapis.com/**', (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ requestType: 'PASSWORD_RESET' })
    sent = true
    return route.fulfill({ json: {} })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#employees')
  await page.locator('.person-cell').last().click()
  await page.getByRole('button', { name: 'Cấp lại mật khẩu' }).click()
  await page
    .getByRole('dialog', { name: 'Cấp lại mật khẩu' })
    .getByRole('button', { name: 'Xác nhận' })
    .click()
  await expect.poll(() => sent).toBe(true)
  await page.locator('.person-cell').last().click()
  await page.getByRole('button', { name: 'Xóa mềm' }).click()
  await expect(page.getByText(/lịch sử ca làm, chấm công và lương vẫn được giữ lại/i)).toBeVisible()
  await page
    .getByRole('dialog', { name: 'Xóa mềm nhân viên' })
    .getByRole('button', { name: 'Xác nhận' })
    .click()
  await expect(page.getByRole('dialog', { name: 'Xóa mềm nhân viên' })).toBeHidden()
})

test('chủ quán xác nhận trước khi xóa vĩnh viễn nhân viên trên mobile', async ({ page, request }) => {
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#employees')
  const person = page.locator('.person-cell').last()
  const email = (await person.locator('small').textContent())?.trim()
  expect(email).toBeTruthy()
  await person.click()
  await page.getByRole('button', { name: 'Xóa vĩnh viễn' }).click()
  const dialog = page.getByRole('dialog', { name: 'Xóa vĩnh viễn nhân viên' })
  await expect(dialog.getByText(/Giao dịch kho chung được giữ lại/)).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Xác nhận' })).toBeDisabled()
  await dialog.getByLabel('Nhập XÓA để xác nhận').fill('XÓA')
  await dialog.getByRole('button', { name: 'Xác nhận' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('.person-cell').filter({ hasText: email! })).toHaveCount(0)
})
