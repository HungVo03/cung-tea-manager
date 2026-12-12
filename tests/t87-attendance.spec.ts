import { test, expect } from '@playwright/test'

test('T87 chủ quán điều chỉnh giờ thực tế', async ({ page, request }) => {
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#shifts/attendance')
  const all = page.getByRole('button', { name: 'Tất cả', exact: true })
  if (await all.isVisible()) await all.click()
  await page.getByRole('button', { name: 'Điều chỉnh giờ' }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Điều chỉnh giờ công thực tế')
  await dialog.getByLabel('Giờ ra (giờ Việt Nam)').fill('2026-12-04T18:00')
  await dialog.getByLabel('Giờ vào (giờ Việt Nam)').fill('2026-12-04T08:00')
  await dialog.getByLabel('Lý do').fill('Kiểm thử giờ thực tế')
  const response = page.waitForResponse(
    (r) => r.url().includes('/attendance-events/') && r.request().method() === 'PATCH',
  )
  await dialog.getByRole('button', { name: 'Lưu giờ công' }).click()
  expect((await response).status()).toBe(200)
  await expect(dialog).toBeHidden()
})
