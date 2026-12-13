import { expect, test } from '@playwright/test'

test('tạo, sửa, xóa việc checklist riêng ngày và nhân viên hoàn thành đúng ngày đó', async ({
  browser,
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#work')

  await page.getByRole('button', { name: 'Thêm việc riêng ngày', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Thêm việc riêng ngày', exact: true })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Tên công việc').fill('Lau tủ bánh riêng hôm nay')
  await dialog.getByLabel('Hướng dẫn (tùy chọn)').fill('Lau mặt kính và khay trên')
  await dialog.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click()

  await expect(dialog).toBeHidden()
  await expect(page.getByText('Lau tủ bánh riêng hôm nay')).toBeVisible()
  await expect(page.getByText('Riêng ngày', { exact: true }).first()).toBeVisible()

  // Không xuất hiện trong Danh sách mẫu checklist chung
  await page.getByRole('button', { name: 'Danh sách mẫu', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Quản lý mẫu checklist' })).toBeVisible()
  await expect(page.getByText('Lau tủ bánh riêng hôm nay')).toHaveCount(0)

  // Quay lại Theo dõi ca và chuyển sang ngày mai -> không áp dụng cho ngày khác
  await page.getByRole('button', { name: 'Theo dõi ca', exact: true }).click()
  await page.getByRole('button', { name: 'Ngày sau', exact: true }).click()
  await expect(page.getByText('Lau tủ bánh riêng hôm nay')).toHaveCount(0)

  // Quay lại hôm nay và kiểm tra không tràn ngang mobile
  await page.getByRole('button', { name: 'Hôm nay', exact: true }).click()
  await expect(page.getByText('Lau tủ bánh riêng hôm nay')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()

  // Sửa việc riêng ngày trực tiếp tại Theo dõi ca
  await page.getByRole('button', { name: 'Sửa Lau tủ bánh riêng hôm nay', exact: true }).click()
  const editDialog = page.getByRole('dialog', { name: 'Sửa việc riêng ngày', exact: true })
  await expect(editDialog).toBeVisible()
  await editDialog.getByLabel('Tên công việc').fill('Lau tủ bánh & quầy lạnh hôm nay')
  await editDialog.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click()
  await expect(editDialog).toBeHidden()
  await expect(page.getByText('Lau tủ bánh & quầy lạnh hôm nay')).toBeVisible()

  // Nhân viên xem được việc riêng hôm nay trên màn #today (tab Vệ sinh) và bấm hoàn thành
  const staffContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const staffPage = await staffContext.newPage()
  await staffPage.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-employee-1'))
  await staffPage.goto('/#today')
  await staffPage.getByRole('tab', { name: /Vệ sinh/ }).click()
  const taskButton = staffPage.locator('.today-clean-list button', {
    hasText: 'Lau tủ bánh & quầy lạnh hôm nay',
  })
  await expect(taskButton).toBeVisible()
  await expect(taskButton).toContainText('Việc riêng hôm nay')
  await taskButton.click()
  await expect(taskButton).toContainText('✓ Đã xong')
  await staffContext.close()

  // Xóa việc riêng ngày trực tiếp tại Theo dõi ca
  await page.getByRole('button', { name: 'Xóa Lau tủ bánh & quầy lạnh hôm nay', exact: true }).click()
  const deleteDialog = page.getByRole('dialog', { name: 'Xóa việc riêng ngày', exact: true })
  await expect(deleteDialog).toBeVisible()
  await deleteDialog.getByRole('button', { name: 'Xác nhận xóa', exact: true }).click()
  await expect(deleteDialog).toBeHidden()
  await expect(page.getByText('Lau tủ bánh & quầy lạnh hôm nay')).toHaveCount(0)
})
