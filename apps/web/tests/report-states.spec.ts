import { expect, test } from '@playwright/test'

test('báo cáo cho phép thử lại khi tải thất bại trên mobile', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#more')
  await page.route('**/api/v1/dashboard?*', (route) => route.fulfill({ status: 503, body: 'Không khả dụng' }))
  await page.getByRole('button', { name: /^Báo cáo/ }).click()
  await expect(page.getByText('Không thể tải báo cáo.')).toBeVisible({ timeout: 15000 })
  await page.unroute('**/api/v1/dashboard?*')
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click()
  await expect(page.getByText('Giờ công đã ghi nhận')).toBeVisible()
})
