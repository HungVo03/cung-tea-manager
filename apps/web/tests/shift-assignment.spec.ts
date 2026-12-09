import { expect, test } from '@playwright/test'

for (const role of ['owner', 'manager']) {
  test(`${role} điều phối ca đã đủ người trên điện thoại`, async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
    await page.addInitScript((token) => sessionStorage.setItem('cung-tea-session', token), `demo-${role}`)
    await page.goto('/#shifts')

    const shift = page.locator('.shift-card').filter({ hasText: 'Ca tối', visible: true }).first()
    await expect(shift).toContainText('Đủ người', { timeout: 20000 })
    await shift.getByRole('button', { name: 'Điều phối', exact: true }).click()
    let dialog = page.getByRole('dialog', { name: /Điều phối · Ca tối/ })
    await expect(dialog).toBeVisible()
    const picker = dialog.getByLabel('Chọn nhân viên cần xóa khỏi ca')
    await picker.selectOption({ label: 'My Lương' })
    await dialog.getByRole('button', { name: 'Xóa khỏi ca' }).click()
    await expect(dialog).toBeHidden()
    await expect(shift).toContainText('Thiếu 1 người')

    await shift.getByRole('button', { name: 'Điều phối', exact: true }).click()
    dialog = page.getByRole('dialog', { name: /Điều phối · Ca tối/ })
    const search = dialog.getByLabel('Tìm nhân viên')
    if (await search.isVisible()) await search.fill('My Lương')
    await dialog.getByRole('button', { name: /My Lương/ }).click()
    await expect(dialog).toBeHidden()
    await expect(shift).toContainText('Đủ người')
  })
}

test('thêm nhân viên vào ca đủ người đưa vào danh sách chờ', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#shifts')

  const shift = page.locator('.shift-card').filter({ hasText: 'Ca tối', visible: true }).first()
  await shift.getByRole('button', { name: 'Điều phối', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: /Điều phối · Ca tối/ })
  await expect(dialog).toContainText('nhân viên được thêm vào danh sách chờ')
  await dialog.getByLabel('Tìm nhân viên').fill('Phúc Lê')
  await dialog.getByRole('button', { name: /Phúc Lê/ }).click()
  await expect(dialog).toBeHidden()
  await shift.getByRole('button', { name: 'Điều phối', exact: true }).click()
  await expect(dialog.getByRole('option', { name: 'Phúc Lê (Đang chờ)' })).toHaveCount(1)
})

test('mục điều hướng không bị trễ khi bật giảm chuyển động', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#more')
  const lastLink = page.locator('.admin-more-hub > button').last()
  await expect(lastLink).toBeVisible()
  await expect(lastLink).toHaveCSS('animation-delay', '0s')
})

test('cấu hình thông báo có thể mở từ nhóm thiết lập trên điện thoại', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#more')
  await page.getByRole('button', { name: /Quy tắc & Tự động hóa/ }).click()
  await page.getByRole('button', { name: 'Gửi thông báo', exact: true }).click()
  await expect(page.locator('.settings-form').first()).toBeVisible()
})
