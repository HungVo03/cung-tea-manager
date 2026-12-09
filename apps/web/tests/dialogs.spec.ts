import { expect, test, type Locator } from '@playwright/test'

async function checkDialog(dialog: Locator) {
  await expect(dialog).toBeVisible()
  await dialog.evaluate(async (element) => {
    await Promise.allSettled(element.getAnimations().map((animation) => animation.finished))
  })
  const bounds = await dialog.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const body = element.querySelector('.dialog-body')
    return {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      width: window.innerWidth,
      height: window.innerHeight,
      scrollWidth: body?.scrollWidth ?? 0,
      clientWidth: body?.clientWidth ?? 0,
    }
  })
  expect(bounds.left).toBeGreaterThanOrEqual(-1)
  expect(bounds.right).toBeLessThanOrEqual(bounds.width + 1)
  expect(bounds.top).toBeGreaterThanOrEqual(-1)
  expect(bounds.bottom).toBeLessThanOrEqual(bounds.height + 1)
  expect(bounds.scrollWidth).toBeLessThanOrEqual(bounds.clientWidth + 1)
  await expect(dialog.getByRole('button', { name: 'Đóng', exact: true })).toBeVisible()
}

test('hộp thoại lồng nhau trả lại tiêu điểm về hộp thoại trước', async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  for (const item of [
    { route: 'shifts', button: 'Mẫu ca', parent: 'Mẫu ca', add: 'Thêm mẫu', child: 'Thêm mẫu ca' },
    {
      route: 'work',
      button: 'Mẫu checklist',
      parent: 'Mẫu checklist',
      add: 'Thêm mẫu',
      child: 'Thêm mẫu checklist',
    },
    {
      route: 'work/stock',
      button: 'Danh mục',
      parent: 'Danh mục nguyên liệu',
      add: 'Thêm nguyên liệu',
      child: 'Thêm nguyên liệu',
    },
  ]) {
    await page.goto(`/#${item.route}`)
    await page.getByRole('button', { name: item.button, exact: true }).first().click()
    const parent = page.getByRole('dialog', { name: item.parent, exact: true })
    const opener = parent.getByRole('button', { name: item.add, exact: true })
    await opener.click()
    const child = page.getByRole('dialog', { name: item.child, exact: true })
    await checkDialog(child)
    await page.keyboard.press('Escape')
    await expect(child).toBeHidden()
    await expect(parent).toBeVisible()
    await expect(opener).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(parent).toBeHidden()
  }
})

for (const width of [360, 768, 1440]) {
  test(`hộp thoại quản lý hiển thị và đóng bằng bàn phím tại ${width}px`, async ({ page, request }) => {
    test.setTimeout(60000)
    await page.setViewportSize({ width, height: 800 })
    await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
    await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))

    for (const item of [
      { route: 'employees', button: 'Thêm nhân viên', title: 'Thêm nhân viên' },
      { route: 'shifts', button: 'Mẫu ca', title: 'Mẫu ca' },
      { route: 'shifts', button: 'Thêm ca', title: 'Thêm ca làm' },
      { route: 'shifts/payroll', button: 'Tạo kỳ lương', title: 'Tạo kỳ lương' },
      { route: 'shifts/payroll', button: 'Đơn giá', title: 'Thiết lập đơn giá giờ' },
      { route: 'work', button: 'Mẫu checklist', title: 'Mẫu checklist' },
      { route: 'work/stock', button: 'Danh mục', title: 'Danh mục nguyên liệu' },
      { route: 'work/stock', button: 'Nhập mẻ mới', title: 'Nhập mẻ nguyên liệu mới' },
    ]) {
      await page.goto(`/#${item.route}`)
      const opener = page.getByRole('button', { name: item.button, exact: true }).first()
      await opener.click()
      const dialog = page.getByRole('dialog', { name: item.title, exact: true })
      await checkDialog(dialog)
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(opener).toBeFocused()
    }
  })
}
