import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

test.beforeEach(async ({ request }) => {
  const response = await request.post('/api/v1/demo-reset', {
    headers: { Authorization: 'Bearer demo-owner' },
    data: {},
  })
  expect(response.ok()).toBeTruthy()
})
test('nhân viên đổi vai trò, đăng ký ca, chấm công và gửi báo cáo', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Nhân viên', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Hôm nay', exact: true })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link')).toHaveCount(4)
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Ca làm' })
    .click()
  const start = page
    .locator('.shift-card')
    .filter({ has: page.getByRole('button', { name: 'Đăng ký ca', exact: true }) })
    .first()
  await start.getByRole('button', { name: 'Đăng ký ca', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Hôm nay' })
    .click()
  await page.getByRole('button', { name: 'Chấm công vào' }).click()
  await expect(page.getByRole('button', { name: 'Chấm công ra', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Chấm công ra', exact: true }).click()
  await page.getByRole('button', { name: 'Xác nhận chấm công ra' }).click()
  await expect(page.getByText('Đã kết thúc', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Gửi báo cáo nguyên liệu', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Gửi báo cáo', exact: true }).click()
  await expect(page.getByText('Ca này đã gửi báo cáo nguyên liệu.')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Ca này đã gửi báo cáo nguyên liệu.')).toBeVisible()
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Quản lý', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Công việc' })
    .click()
  await page.getByRole('button', { name: 'Báo cáo nguyên liệu', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Báo cáo nguyên liệu' })).toBeVisible()
  await expect(page.getByText('Trân châu đen')).toBeVisible()
})
test('quản lý duyệt giờ công rồi xác nhận kỳ lương', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Quản lý', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Ca làm' })
    .click()
  await page.getByRole('button', { name: 'Yêu cầu điều chỉnh', exact: true }).click()
  for (const count of [1, 2, 3]) {
    const approve = page.getByRole('button', { name: 'Phê duyệt', exact: true }).first()
    await approve.click()
    await expect(page.getByText('Đã duyệt', { exact: true })).toHaveCount(count)
  }
  await page.getByRole('button', { name: 'Tiền lương', exact: true }).click()
  await page.getByRole('button', { name: 'Xác nhận kỳ lương', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click()
  await expect(page.getByText('Đã xác nhận', { exact: true })).toBeVisible()
})
test('nhân viên không truy cập báo cáo quản lý qua API', async ({ request }) => {
  expect(
    (
      await request.get('/api/v1/dashboard', { headers: { Authorization: 'Bearer demo-employee-1' } })
    ).status(),
  ).toBe(403)
  expect(
    (
      await request.get('/api/v1/exports/backup', { headers: { Authorization: 'Bearer demo-manager' } })
    ).status(),
  ).toBe(403)
})
for (const width of [360, 390, 768, 1024, 1440]) {
  test(`giao diện responsive ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Tổng quan', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Hoạt động cửa hàng' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await expect(
      page.getByRole('navigation', { name: width < 850 ? 'Điều hướng trên điện thoại' : 'Điều hướng chính' }),
    ).toBeVisible()
  })
}
test('chủ quán kiểm tra tài khoản, bảo mật và sao lưu/khôi phục JSON', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name: 'Thêm' }).click()

  await page.getByRole('button', { name: 'Tài khoản', exact: true }).click()
  await expect(page.getByText('Email tài khoản')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Thiết bị và thông báo' })).toBeVisible()

  await page.getByRole('button', { name: 'Bảo mật', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Phân quyền quản lý' })).toBeVisible()
  const firstPermission = page.locator('input[name="rights"]').first()
  const initialChecked = await firstPermission.isChecked()

  await page.getByRole('button', { name: 'Dữ liệu', exact: true }).click()
  const [backupResponse, download] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes('/api/v1/exports/backup') && res.request().method() === 'GET',
    ),
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Tải bản sao lưu' }).click(),
  ])
  expect(backupResponse.status()).toBe(200)
  const backupPath = await download.path()
  expect(backupPath).toBeTruthy()
  const backupJson = JSON.parse(readFileSync(backupPath as string, 'utf8')) as Record<string, unknown>
  expect(backupJson).toBeTruthy()

  await page.getByRole('button', { name: 'Bảo mật', exact: true }).click()
  await firstPermission.click()
  expect(await firstPermission.isChecked()).toBe(!initialChecked)
  await page.getByRole('button', { name: 'Lưu quyền', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu thay đổi.')

  await page.getByRole('button', { name: 'Dữ liệu', exact: true }).click()
  await page.getByRole('button', { name: 'Khôi phục từ tệp' }).click()
  await page
    .getByRole('dialog')
    .locator('input[type="file"]')
    .setInputFiles(backupPath as string)
  const [restoreResponse] = await Promise.all([
    page.waitForResponse((res) => res.url().includes('/api/v1/restore') && res.request().method() === 'POST'),
    page.getByRole('dialog').getByRole('button', { name: 'Xác nhận khôi phục' }).click(),
  ])
  expect(restoreResponse.status()).toBe(200)
  await expect(page.getByRole('status')).toContainText('Đã lưu thay đổi.')

  await page.getByRole('button', { name: 'Bảo mật', exact: true }).click()
  await expect(page.locator('input[name="rights"]').first()).toHaveJSProperty('checked', initialChecked)
})
test('tài nguyên PWA trả về HTTP 200 với nội dung hợp lệ', async ({ request }) => {
  const manifestResponse = await request.get('/manifest.webmanifest')
  expect(manifestResponse.status()).toBe(200)
  const manifest = (await manifestResponse.json()) as { name?: string; start_url?: string }
  expect(manifest.name).toBe('Cưng Tea Manager')
  expect(manifest.start_url).toBe('/')

  const swResponse = await request.get('/sw.js')
  expect(swResponse.status()).toBe(200)
  const swText = await swResponse.text()
  expect(swText).toContain("'/offline.html'")
  expect(swText).toContain('self.addEventListener')

  const offlineResponse = await request.get('/offline.html')
  expect(offlineResponse.status()).toBe(200)
  const offlineText = await offlineResponse.text()
  expect(offlineText).toContain('Cưng Tea')
  expect(offlineText).toContain('mất kết nối')
})
