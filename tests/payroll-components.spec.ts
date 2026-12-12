import { test, expect } from '@playwright/test'

test('quản lý nhập và xem các khoản trong phiếu', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#shifts/payroll')
  const row = page
    .getByRole('row')
    .filter({ has: page.getByRole('button', { name: 'Điều chỉnh khoản lương' }) })
    .first()
  await row.getByRole('button', { name: 'Điều chỉnh khoản lương' }).click()
  const form = page.getByRole('dialog', { name: /Điều chỉnh khoản lương/ })
  await form.getByLabel('Thưởng chuyên cần (VND)').fill('12000')
  await form.getByLabel('Thưởng hiệu suất (VND)').fill('23000')
  await form.getByLabel('Phụ cấp (VND)').fill('34000')
  await form.getByLabel('Khấu trừ khác (VND)').fill('5000')
  await form.getByRole('button', { name: 'Lưu' }).click()
  await expect(form).toBeHidden()
  await row.getByRole('button', { name: /Xem phiếu lương/ }).click()
  const slip = page.getByRole('dialog', { name: 'Phiếu lương' })
  for (const value of ['12.000', '23.000', '34.000', '5.000'])
    await expect(slip.getByText(value, { exact: false })).toBeVisible()
})
