import { expect, test } from '@playwright/test'

test('hiển thị lỗi và nút Thử lại khi tải workspace thất bại ở chế độ demo', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.route('**/api/v1/workspace*', (route) =>
    route.fulfill({ status: 503, body: 'Service Unavailable' }),
  )
  await page.goto('/#overview')
  await expect(page.getByText('Không thể kết nối máy chủ.')).toBeVisible({ timeout: 15000 })
  await page.unroute('**/api/v1/workspace*')
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible({ timeout: 10000 })
})

test('hiển thị trạng thái rỗng khi tìm kiếm nhân viên không có kết quả', async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#employees')
  await page.getByLabel('Tìm nhân viên').fill('khongtontaixyz123')
  await expect(page.locator('.empty').first()).toBeVisible()
})
