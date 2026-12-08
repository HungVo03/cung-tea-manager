import { expect, test } from '@playwright/test'

test('mở ứng dụng hiện lời chào và biểu tượng trước trang đích', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#overview', { waitUntil: 'domcontentloaded' })
  const splash = page.getByRole('status', { name: 'Đang mở Cưng Tea' })
  await expect(splash).toBeVisible()
  await expect(splash.getByText('Cưng Tea xin chào')).toBeVisible()
  await expect(splash.locator('img')).toHaveAttribute('src', '/icon.svg')
  await expect(splash).toBeHidden()
  await expect(page.locator('.view-stage')).toBeVisible()
})

test('bảng thông báo bung từ tâm chuông', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#overview')
  const bell = page.getByRole('button', { name: /^Thông báo/ })
  await bell.click()
  const panel = page.getByRole('dialog', { name: 'Thông báo' })
  await expect(panel).toBeVisible()
  const pos = await panel.evaluate((el) => {
    const origin = getComputedStyle(el).transformOrigin.split(' ').map(Number.parseFloat)
    const node = el as HTMLElement
    return { x: node.offsetLeft + origin[0], y: node.offsetTop + origin[1] }
  })
  const box = await bell.boundingBox()
  if (!box) throw new Error('Không đo được nút chuông')
  expect(Math.abs(pos.x - (box.x + box.width / 2))).toBeLessThan(2)
  expect(Math.abs(pos.y - (box.y + box.height / 2))).toBeLessThan(2)
})

test('nội dung tab phụ có chuyển động khi đổi tab', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-employee-1'))
  await page.goto('/#today')
  await page.getByRole('tab', { name: /Vệ sinh/ }).click()
  await expect(page.locator('.tab-motion')).toHaveCSS('animation-name', 'tab-enter')
})
