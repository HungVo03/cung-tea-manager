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
  await page.getByRole('button', { name: 'Xóa tài khoản' }).click()
  await expect(page.getByText(/lịch sử ca làm, chấm công và lương vẫn được giữ lại/i)).toBeVisible()
  await page.getByRole('dialog', { name: 'Xóa tài khoản' }).getByRole('button', { name: 'Xác nhận' }).click()
  await expect(page.getByRole('dialog', { name: 'Xóa tài khoản' })).toBeHidden()
})
