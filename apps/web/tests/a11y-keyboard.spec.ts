import { expect, test } from '@playwright/test'

test('điều hướng bằng bàn phím có focus-visible và Escape đóng bảng thông báo', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#overview')

  const bell = page.getByRole('button', { name: /Thông báo/i }).first()
  await bell.focus()
  await expect(bell).toBeFocused()
  const outline = await bell.evaluate((el) => getComputedStyle(el).outlineStyle)
  expect(outline).not.toBe('none')

  await bell.click()
  await expect(page.getByRole('dialog', { name: 'Thông báo' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Thông báo' })).toBeHidden()
  await expect(bell).toBeFocused()
})

test('giảm chuyển động tắt animation dài', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#overview')
  await page.waitForTimeout(200)

  const longAnimations = await page.evaluate(() => {
    return document.getAnimations().filter((a) => {
      const dur = a.effect?.getComputedTiming().duration
      return typeof dur === 'number' && dur > 1
    }).length
  })
  expect(longAnimations).toBe(0)
})
