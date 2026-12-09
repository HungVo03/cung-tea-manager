import { expect, test } from '@playwright/test'

for (const width of [360, 1440]) {
  test(`tự động hóa chỉ có 2 việc cốt lõi và cho phép thêm/bật-tắt/xóa thông báo ở ${width}px`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width, height: 844 })
    await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
    await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))

    await page.goto('/#more')
    await page.getByRole('button', { name: /Quy tắc & Tự động hóa/ }).click()
    await page.getByRole('button', { name: 'Tự động hóa', exact: true }).click()

    await expect(page.getByRole('heading', { name: 'Tác vụ cốt lõi' })).toBeVisible()
    await expect(page.getByRole('switch', { name: /Tạo lịch tuần mới/ })).toBeVisible()
    await expect(page.getByRole('switch', { name: /Thông báo mở đăng ký/ })).toBeVisible()
    await expect(page.getByText('Tổng hợp giờ công và lương theo dữ liệu')).toHaveCount(0)

    // Thêm thông báo mới theo giờ hằng ngày
    await page.getByRole('button', { name: 'Thêm thông báo' }).click()
    const dialog = page.getByRole('dialog', { name: 'Thêm thông báo tự động' })
    await expect(dialog).toBeVisible()
    await dialog.getByLabel('Tên thông báo').fill('Nhắc vệ sinh quầy')
    await dialog.getByLabel('Tiêu đề thông báo').fill('Vệ sinh quầy cuối ngày')
    await dialog.getByLabel('Nội dung (tùy chọn)').fill('Lau máy pha trà và tủ lạnh')
    await dialog.getByRole('button', { name: 'Lưu thông báo' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('switch', { name: /Nhắc vệ sinh quầy/ })).toBeChecked()

    // Tắt một quy tắc mặc định
    const stockSwitch = page.getByRole('switch', { name: /Nhắc báo cáo nguyên liệu/ })
    await stockSwitch.click()
    await expect(stockSwitch).not.toBeChecked()

    // Xóa một quy tắc mặc định
    await page.getByRole('button', { name: 'Xóa Báo ca thiếu nhân viên' }).click()
    await expect(page.getByRole('switch', { name: /Báo ca thiếu nhân viên/ })).toHaveCount(0)

    // Chạy tác vụ ngay -> thông báo mới bật được gửi
    await page.getByRole('button', { name: 'Chạy tác vụ ngay' }).click()
    await page
      .getByRole('button', { name: /Thông báo/i })
      .first()
      .click()
    await expect(page.getByText('Vệ sinh quầy cuối ngày')).toBeVisible()
    await page.keyboard.press('Escape')

    // Không tràn ngang
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    expect(overflow).toBe(false)
  })
}
