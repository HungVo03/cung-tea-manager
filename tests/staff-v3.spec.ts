import { expect, test } from '@playwright/test'

for (const width of [360, 390, 430]) {
  test(`nhân viên thao tác trên màn hình ${width}px`, async ({ page, request }) => {
    await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
    await page.setViewportSize({ width, height: 844 })
    await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-employee-1'))
    await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
    await page.goto('/#today', { waitUntil: 'domcontentloaded' })
    const swipe = page.getByRole('button', { name: 'Trượt để chấm công vào' })
    await swipe.click()
    await expect(swipe).toBeVisible()
    const box = await page.locator('.staff-swipe .u462-tr').boundingBox()
    if (!box) throw new Error('Không tìm thấy thanh chấm công')
    await page.mouse.move(box.x + 23, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width - 8, box.y + box.height / 2, { steps: 8 })
    await page.mouse.up()
    await expect(page.getByRole('button', { name: 'Tan ca' })).toBeVisible()
    await page.getByRole('button', { name: 'Trân châu đen: 0 kg' }).click()
    await expect(page.getByRole('button', { name: /Đã kiểm 1\/20/ })).toBeVisible()
    await page.getByRole('button', { name: 'Hoàn tác' }).click()
    await expect(page.getByRole('button', { name: /Đã kiểm 0\/20/ })).toBeVisible()
    await page.getByRole('button', { name: /Đã kiểm 0\/20.*Còn 20 mục/ }).click()
    await expect(page.getByRole('button', { name: 'Chưa kiểm', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)

    const nav = page.getByRole('navigation', { name: 'Điều hướng trên điện thoại' })
    await nav.getByRole('link', { name: 'Ca làm' }).click()
    await page.getByRole('button', { name: 'Thu nhập', exact: true }).click()
    await page.getByRole('button', { name: 'Ẩn thu nhập' }).click()
    await expect(page.getByText('•••••••• đ').first()).toBeVisible()
    await page.reload()
    await page.getByRole('button', { name: 'Thu nhập', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Hiện thu nhập' })).toBeVisible()

    await nav.getByRole('link', { name: 'Lịch sử' }).click()
    await expect(page.getByRole('heading', { name: 'Lịch sử vận hành' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Tất cả', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await page.getByRole('button', { name: 'Checklist', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Gửi giải trình / Khiếu nại' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Chấm công', exact: true }).click()
    await page.getByRole('button', { name: 'Gửi giải trình / Khiếu nại' }).first().click()
    await page.getByRole('button', { name: 'Quên chấm công' }).click()
    await expect(page.getByLabel('Lý do và ghi chú')).toHaveValue('Quên chấm công')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await nav.getByRole('link', { name: 'Cá nhân' }).click()
    await page.getByRole('button', { name: 'Đăng xuất tất cả thiết bị' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.getByRole('button', { name: 'Hủy', exact: true }).click()
    await expect(page).toHaveURL(/#profile$/)
  })
}
