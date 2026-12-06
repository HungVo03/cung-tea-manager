import { expect, test } from '@playwright/test'

test('kiểm nguyên liệu nhanh và gửi báo cáo trên điện thoại', async ({ page, request }) => {
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-employee-1'))
  await page.goto('/#today')
  await expect(page.getByRole('button', { name: 'Trượt để chấm công vào' })).toBeVisible()
  await page.getByRole('button', { name: 'Trượt để chấm công vào' }).press('Enter')
  await expect(page.getByRole('button', { name: 'Tan ca' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Đã kiểm 0\/20.*Còn 20 mục/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Gửi báo cáo', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Trân châu đen: 0 kg' }).click()
  await expect(page.getByText(/1 mục hết/)).toBeVisible()
  await page.getByLabel('Số lượng Sữa tươi').fill('2.5')
  await page.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(page.getByRole('button', { name: /Đã kiểm 2\/20.*Còn 18 mục/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Gửi báo cáo', exact: true })).toBeDisabled()
  await page.getByRole('tab', { name: /Vệ sinh/ }).click()
  await expect(page.getByRole('tab', { name: /Vệ sinh/ })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: /Nguyên liệu/ }).click()
  const quickQuantity = page
    .locator('.staff-stock-collapse[data-expanded="true"] .today-quick-grid button')
    .last()
  for (let i = 0; i < 18; i++) {
    await quickQuantity.evaluate((button) => button.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await quickQuantity.click()
  }
  await page.getByRole('button', { name: 'Gửi báo cáo', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Đã gửi ✓' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})
