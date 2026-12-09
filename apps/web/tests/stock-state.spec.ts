import { expect, test } from '@playwright/test'

test('nút lưu mẻ chỉ báo đang lưu khi có yêu cầu lưu', async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#work/stock')
  await page.getByRole('button', { name: 'Nhập mẻ mới', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Nhập mẻ nguyên liệu mới' })
  await expect(dialog.getByRole('button', { name: 'Lưu mẻ mới', exact: true })).toBeDisabled()
  await expect(dialog.getByText('Đang lưu…')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Đủ ngưỡng' }).first().click()
  await expect(dialog.getByRole('button', { name: 'Lưu mẻ mới (1)', exact: true })).toBeEnabled()
})
