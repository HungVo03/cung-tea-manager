import { expect, test } from '@playwright/test'

test('chuông mở danh sách và dẫn tới báo cáo nguyên liệu trên điện thoại', async ({ page, request }) => {
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#overview')
  await page.getByRole('button', { name: /^Thông báo/ }).click()
  const panel = page.getByRole('dialog', { name: 'Thông báo' })
  await expect(panel).toBeVisible()
  await panel.getByRole('button', { name: /Nguyên liệu cần bổ sung/ }).click()
  await expect(page).toHaveURL(/#work\/stock$/)
  await expect(page.getByRole('heading', { name: 'Báo cáo nguyên liệu', exact: true })).toBeVisible()
  await expect(panel).toBeHidden()
  await page.getByRole('button', { name: /^Thông báo/ }).click()
  await expect(panel.getByRole('button', { name: /Nguyên liệu cần bổ sung/ })).not.toContainText('Chưa đọc')
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})

test('iPhone trong Safari hướng dẫn cài ứng dụng trước khi bật thông báo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone)' })
    sessionStorage.setItem('cung-tea-session', 'demo-owner')
  })
  await page.route('**/api/v1/config', (route) =>
    route.fulfill({
      json: {
        data: {
          mode: 'demo',
          identity: { push: {} },
        },
      },
    }),
  )
  await page.goto('/#more/account')
  const message = 'Trên iPhone hoặc iPad, mở bằng Safari, chọn Chia sẻ → Thêm vào MH chính'
  await expect(page.getByText(message, { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Bật trên thiết bị này' }).click()
  await expect(page.getByText(message, { exact: false })).toHaveCount(2)
})

for (const vp of [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 800 },
]) {
  test(`bảng thông báo #074 lọc tab, đánh dấu tất cả đã đọc và trả focus trên ${vp.name}`, async ({
    page,
    request,
  }) => {
    await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
    await page.setViewportSize({ width: vp.width, height: vp.height })
    await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
    await page.goto('/#overview')

    const bell = page.getByRole('button', { name: /^Thông báo/ })
    await bell.click()
    await expect(bell).toHaveClass(/u074-bell/)

    const panel = page.getByRole('dialog', { name: 'Thông báo' })
    await expect(panel).toBeVisible()

    const unreadTab = panel.getByRole('tab', { name: /Chưa đọc/ })
    const allTab = panel.getByRole('tab', { name: 'Tất cả', exact: true })
    await expect(allTab).toHaveAttribute('aria-selected', 'true')
    await unreadTab.click()
    await expect(unreadTab).toHaveAttribute('aria-selected', 'true')

    const markAll = panel.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' })
    await expect(markAll).toBeEnabled()
    await markAll.click()
    await expect(markAll).toBeDisabled()
    await expect(panel.getByText('Bạn đã xem hết thông báo')).toBeVisible()

    await allTab.click()
    await expect(allTab).toHaveAttribute('aria-selected', 'true')

    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await expect(bell).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  })
}
