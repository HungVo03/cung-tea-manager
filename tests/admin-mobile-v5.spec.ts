import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 } })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
})

test('Tổng quan mở Lịch làm và chọn ngày trong tuần', async ({ page }) => {
  await page.goto('/#overview')
  await expect(page.getByRole('heading', { name: 'Tổng quan', exact: true })).toBeVisible()
  await expect(page.getByText('Ca thiếu người', { exact: true })).toBeVisible()
  await page.locator('.bottom-nav a[href="#shifts"]').click()
  const week = page.getByRole('group', { name: 'Chọn ngày trong tuần' })
  await expect(week.getByRole('button')).toHaveCount(7)
  const monday = week.getByRole('button').first()
  const otherDay =
    (await monday.getAttribute('aria-pressed')) === 'true' ? week.getByRole('button').last() : monday
  await otherDay.click()
  await expect(otherDay).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('heading', { name: 'Các ca trong ngày' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

test('Yêu cầu lọc theo loại và Cấu hình lưu qua API', async ({ page }) => {
  await page.goto('/#shifts/requests')
  await expect(page.getByRole('heading', { name: 'Yêu cầu', exact: true })).toBeVisible()
  const filters = page.getByRole('group', { name: 'Loại yêu cầu' })
  await filters.getByRole('button', { name: 'Hủy ca', exact: true }).click()
  await expect(filters.getByRole('button', { name: 'Hủy ca', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('heading', { name: 'Yêu cầu điều chỉnh' })).toHaveCount(0)
  await filters.getByRole('button', { name: 'Điều chỉnh', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Yêu cầu hủy ca sát giờ' })).toHaveCount(0)

  await page.goto('/#more/settings')
  await expect(page.getByRole('heading', { name: 'Cấu hình', exact: true })).toBeVisible()
  const field = page.getByLabel('Dung sai đi muộn (phút)')
  const original = await field.inputValue()
  const updated = original === '12' ? '13' : '12'
  for (const value of [updated, original]) {
    await field.fill(value)
    const saved = page.waitForResponse(
      (r) => r.url().endsWith('/api/v1/settings') && r.request().method() === 'PATCH',
    )
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click()
    expect((await saved).ok()).toBe(true)
    await expect(page.getByRole('button', { name: 'Lưu thay đổi', exact: true })).toBeEnabled()
    await page.reload()
    await expect(field).toHaveValue(value)
  }
})
