import { expect, test } from '@playwright/test'

test('xem phiếu lương từng nhân viên và lưu mẫu', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#shifts/payroll')
  await page.getByRole('button', { name: 'Thiết lập mẫu phiếu lương' }).click()
  const setup = page.getByRole('dialog', { name: 'Thiết lập mẫu phiếu lương' })
  await setup.getByLabel('Ghi chú chân trang').fill('Lời nhắn kiểm thử')
  await setup.getByRole('button', { name: 'Lưu thiết lập' }).click()
  await expect(setup).toBeHidden()
  await page.reload()
  await page.getByRole('button', { name: 'Xem phiếu lương Lan Phạm' }).click()
  const slip = page.getByRole('dialog', { name: /Phiếu lương/ })
  await expect(slip.getByText('Lời nhắn kiểm thử')).toBeVisible()
  await expect(slip.getByText('Lương cơ bản')).toBeVisible()
  await expect(slip.getByText('889.933', { exact: false }).first()).toBeVisible()
})
