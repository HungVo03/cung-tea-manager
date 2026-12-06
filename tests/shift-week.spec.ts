import { expect, test } from '@playwright/test'

for (const width of [360, 390]) {
  test(`lịch tuần dọc và xác nhận hủy ở ${width}px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.addInitScript(() => {
      if (sessionStorage.getItem('cung-tea-session') === null)
        sessionStorage.setItem('cung-tea-session', 'demo-owner')
    })
    await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
    await page.goto('/')
    await page.getByRole('button', { name: 'Tài khoản & Ca của tôi' }).click()
    await page.getByRole('button', { name: 'Đổi vai trò demo', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Nhân viên', exact: true }).click()
    await page
      .getByRole('navigation', { name: 'Điều hướng trên điện thoại' })
      .getByRole('link', { name: 'Ca làm' })
      .click()
    await expect(page.getByRole('navigation', { name: 'Ngày trong tuần' }).getByRole('button')).toHaveCount(7)
    await expect(page.getByLabel('Hiển thị')).toBeVisible()
    const start = await page.getByLabel('Chọn ngày bắt đầu').inputValue()
    await page.getByRole('button', { name: 'Tuần sau' }).click()
    expect(await page.getByLabel('Chọn ngày bắt đầu').inputValue()).not.toBe(start)
    await page.getByRole('button', { name: 'Hôm nay', exact: true }).click()
    expect(await page.getByLabel('Chọn ngày bắt đầu').inputValue()).toBe(start)
    await page.getByLabel('Hiển thị').selectOption('day')
    await expect(page.getByRole('navigation', { name: 'Ngày trong tuần' })).toHaveCount(0)
    await page.getByLabel('Hiển thị').selectOption('week')
    const index = await page
      .locator('.week-shift')
      .evaluateAll((cards) =>
        cards.findIndex((card) =>
          [...card.querySelectorAll('button')].some((button) => button.textContent?.trim() === 'Hủy ca'),
        ),
      )
    expect(index).toBeGreaterThanOrEqual(0)
    const card = page.locator('.week-shift').nth(index)
    await expect(card).toBeVisible()
    await card.getByRole('button', { name: 'Hủy ca', exact: true }).click()
    await expect(card.getByRole('button', { name: 'Giữ', exact: true })).toBeVisible()
    await expect(card.getByRole('button', { name: 'Xác nhận', exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
    await card.getByRole('button', { name: 'Giữ', exact: true }).click()
    await expect(card.getByRole('button', { name: 'Hủy ca', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Đăng ký thêm ca' }).click()
    await expect(page.getByRole('heading', { name: 'Đăng ký ca làm' })).toBeVisible()
  })
}

test('bốn ca hiển thị đủ và lỗi hủy được thông báo', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    if (sessionStorage.getItem('cung-tea-session') === null)
      sessionStorage.setItem('cung-tea-session', 'demo-owner')
  })
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
  let cancelled = false
  await page.route('**/api/v1/workspace', async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    const data = body.data
    const template = data.shifts[0]
    const next = new Date(`${data.today}T12:00:00Z`)
    next.setUTCDate(next.getUTCDate() + 1)
    data.shifts = [0, 1, 2, 3].map((i) => ({
      ...template,
      id: `sample-${i}`,
      name: `Ca mẫu ${i + 1}`,
      date: i < 2 ? data.today : next.toISOString().slice(0, 10),
      startsAt: new Date(Date.parse(data.now) + (i + 4) * 3600000).toISOString(),
      endsAt: new Date(Date.parse(data.now) + (i + 5) * 3600000).toISOString(),
      mine: i === 0 && cancelled ? 'CANCELLED' : 'CONFIRMED',
      mineCancelStatus: undefined,
      note: undefined,
    }))
    await route.fulfill({ response, json: body })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Tài khoản & Ca của tôi' }).click()
  await page.getByRole('button', { name: 'Đổi vai trò demo', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Nhân viên', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Điều hướng trên điện thoại' })
    .getByRole('link', { name: 'Ca làm' })
    .click()
  const cards = page.locator('.week-shift')
  await expect(cards).toHaveCount(4)
  const list = await page.locator('.week-list').boundingBox()
  const fourth = await cards.nth(3).boundingBox()
  expect(list && fourth && fourth.y + fourth.height <= list.y + list.height).toBeTruthy()
  await page.route('**/api/v1/shift-registrations', (route) =>
    route.fulfill({ status: 400, json: { error: { code: 'INVALID', message: 'Không thể hủy ca' } } }),
  )
  const card = cards.first()
  await card.getByRole('button', { name: 'Hủy ca' }).click()
  await card.getByRole('button', { name: 'Xác nhận' }).click()
  await expect(page.getByRole('alert')).toContainText('Không thể hủy ca')
  await expect(card.getByRole('button', { name: 'Xác nhận' })).toBeEnabled()
  await page.unroute('**/api/v1/shift-registrations')
  await page.route('**/api/v1/shift-registrations', (route) => {
    cancelled = true
    return route.fulfill({ json: { data: {} } })
  })
  await card.getByRole('button', { name: 'Xác nhận' }).click()
  await expect(card.getByText('Đã hủy')).toBeVisible()
})
