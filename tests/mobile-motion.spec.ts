import { expect, test } from '@playwright/test'

for (const width of [360, 390, 430]) {
  test(`thông báo mở ở góc trên trên màn hình ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
    await page.goto('/#overview')
    const bell = page.getByRole('button', { name: /^Thông báo/ })
    await bell.click()
    const panel = page.getByRole('dialog', { name: 'Thông báo' })
    await expect(panel).toBeVisible()
    await expect(panel).toHaveCSS('animation-name', 'u074-open')
    await page.waitForTimeout(500)
    const rect = await panel.boundingBox()
    const bellRect = await bell.boundingBox()
    expect(rect).not.toBeNull()
    expect(bellRect).not.toBeNull()
    expect(rect!.y).toBeLessThan(100)
    expect(rect!.x).toBeGreaterThanOrEqual(0)
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(width)
    expect(bellRect!.x + bellRect!.width / 2).toBeGreaterThan(rect!.x)
    expect(bellRect!.x + bellRect!.width / 2).toBeLessThan(rect!.x + rect!.width)
  })
}

test('chuyển trang con chạy hiệu ứng và nút lưu cấu hình vẫn cố định', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#more/reports')
  await expect(page.locator('.view-stage')).toBeVisible()
  const oldStage = await page.locator('.view-stage').elementHandle()
  await page.evaluate(() => { location.hash = '#more/settings' })
  await expect(page.locator('.admin-v5-settings')).toBeVisible()
  expect(await oldStage?.evaluate((el) => el.isConnected)).toBe(false)
  await expect(page.locator('.view-stage')).not.toHaveCSS('animation-name', 'none')
  await expect(page.locator('.admin-v5-settings-save')).toHaveCSS('position', 'fixed')
})
