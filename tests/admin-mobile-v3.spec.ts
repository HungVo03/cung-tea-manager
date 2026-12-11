import { expect, test } from '@playwright/test'

test('quản trị mobile mở điều phối từ Tổng quan và lọc đội ngũ từ KPI', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.route('**/api/v1/workspace', async (route) => {
    const response = await route.fetch()
    const workspace = await response.json()
    workspace.data.now = `${workspace.data.today}T01:00:00.000Z`
    await route.fulfill({ response, json: workspace })
  })
  await page.goto('/#overview')
  await expect(page.getByRole('button', { name: /Ca thiếu người/ })).toBeVisible()
  await page.getByRole('button', { name: 'Điều phối ca', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Điều phối ca' })).toBeVisible()
  await expect(page).toHaveURL(/#overview$/)
  await page.getByRole('button', { name: 'Đóng', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Điều hướng trên điện thoại' })
    .getByRole('link', { name: 'Thêm' })
    .click()
  await page.getByRole('button', { name: 'Nhân viên', exact: true }).click()
  const working = page.getByRole('button', { name: /Trong ca/ })
  await working.click()
  await expect(working).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

test('vuốt thông báo có thể hoàn tác trước khi ghi nhận đã đọc', async ({ browser, request, baseURL }) => {
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  try {
    const page = await context.newPage()
    await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
    await page.goto('/#overview')
    await page.getByRole('button', { name: /^Thông báo/ }).click()
    const notice = page.getByRole('button', { name: /Nguyên liệu cần bổ sung/ })
    await expect(notice).toContainText('Chưa đọc')
    const cdp = await context.newCDPSession(page)
    await page.clock.install()
    const swipe = async () => {
      const box = await notice.boundingBox()
      if (!box) throw new Error('Notification is offscreen')
      const x = Math.round(box.x) + 24
      const y = Math.round(box.y + box.height / 2)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      for (const offset of [36, 72, 112]) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + offset, y }] })
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await swipe()
    await page.getByRole('button', { name: 'Hoàn tác' }).click()
    await page.clock.fastForward(4100)
    await expect(notice).toContainText('Chưa đọc')

    await swipe()
    await expect(page.getByRole('button', { name: 'Hoàn tác' })).toBeVisible()
    const firstWrite = page.waitForResponse(
      (response) => response.url().includes('/notifications/') && response.request().method() === 'PATCH',
    )
    await page.clock.fastForward(4100)
    expect((await firstWrite).ok()).toBe(true)
    await expect(notice).not.toContainText('Chưa đọc')
    await expect(page).toHaveURL(/#overview$/)
  } finally {
    await context.close()
  }
})

test('báo cáo 360px kéo biểu đồ để xem giờ công theo ngày', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 844 })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#more/reports')
  const chart = page.getByRole('slider', { name: 'Xem giờ công theo ngày' })
  await chart.scrollIntoViewIfNeeded()
  const rect = await chart.boundingBox()
  if (!rect) throw new Error('Report chart is offscreen')
  await page.mouse.move(rect.x + rect.width / 3, rect.y + rect.height / 2)
  await expect(chart).toHaveAttribute('aria-valuetext', /[0-9]+\/[0-9]+\/[0-9]+ · .* giờ/)
  const first = await chart.getAttribute('aria-valuenow')
  await page.mouse.move(rect.x + rect.width * 0.8, rect.y + rect.height / 2)
  await expect(chart).not.toHaveAttribute('aria-valuenow', first ?? '')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})
