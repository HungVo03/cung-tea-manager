import { expect, test } from '@playwright/test'

test('chọn tài khoản demo để vào đúng màn hình và đăng xuất', async ({ page, request }) => {
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
  await page.goto('/#employees')
  await expect(page.getByRole('heading', { name: 'Đăng nhập' })).toBeVisible()
  await page.getByRole('button', { name: 'Nhân viên', exact: true }).click()
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' })
  await expect(page.getByRole('heading', { name: 'Hôm nay', exact: true })).toBeVisible()
  await expect(nav.getByRole('link')).toHaveCount(4)
  await expect(nav.getByRole('link', { name: 'Nhân viên' })).toHaveCount(0)
  await page.goto('/#employees')
  await expect(page.getByRole('heading', { name: 'Hôm nay', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Đăng xuất' }).click()
  await expect(page.getByRole('heading', { name: 'Đăng nhập' })).toBeVisible()
  await page.getByRole('button', { name: 'Chủ quán', exact: true }).click()
  await expect(nav.getByRole('link', { name: 'Nhân viên' })).toBeVisible()
})
