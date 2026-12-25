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
  await expect(page).toHaveURL(/#today$/)
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Đăng xuất' }).click()
  await expect(page.getByRole('heading', { name: 'Đăng nhập' })).toBeVisible()
  await page.getByRole('button', { name: 'Chủ quán', exact: true }).click()
  await expect(nav.getByRole('link', { name: 'Nhân viên' })).toBeVisible()
})

test('trang đăng nhập Lucian hiển thị chuẩn trên mobile 375px và desktop 1440px, hỗ trợ Email mẫu', async ({
  page,
  request,
}) => {
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })

  // Mobile 375px
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Đăng nhập' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Chủ quán', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Quản lý', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Nhân viên', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // Desktop 1440px + Email mẫu tab (Lucian #403)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: 'Email mẫu', exact: true }).click()
  const emailInput = page.getByLabel('Email')
  const pwInput = page.getByLabel('Mật khẩu')
  await expect(emailInput).toBeVisible()
  await expect(pwInput).toBeVisible()

  await emailInput.fill('unknown@cungtea.example')
  await pwInput.fill('123456')
  await page.getByRole('button', { name: 'Hiện ký tự' }).click()
  await expect(pwInput).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Email không thuộc tài khoản mẫu demo.')

  await page.getByRole('button', { name: 'Quản lý', exact: true }).click()
  await expect(emailInput).toHaveValue('manager@cungtea.example')
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Tổng quan', exact: true })).toBeVisible()
})

test('kiểm tra phạm vi chức năng đúng vai trò EMPLOYEE, MANAGER và OWNER', async ({ page, request }) => {
  await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')

  // 1. EMPLOYEE: bị chặn các hash quản trị và chuẩn hóa URL
  await page.getByRole('button', { name: 'Nhân viên', exact: true }).click()
  for (const forbidden of ['#overview', '#work', '#more', '#more/security']) {
    await page.goto(`/${forbidden}`)
    await expect(page).toHaveURL(/#today$/)
    await expect(page.getByRole('heading', { name: 'Hôm nay', exact: true })).toBeVisible()
  }
  await page.goto('/#shifts/requests')
  await expect(page).toHaveURL(/#shifts$/)

  // 2. MANAGER: 5 mục, chỉ 3 tab trong Thêm (không có Cấu hình/Dữ liệu/Bảo mật), không sửa được Chủ quán
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Quản lý', exact: true }).click()
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' })
  await expect(nav.getByRole('link', { name: 'Kho' })).toBeVisible()

  await nav.getByRole('link', { name: 'Nhân viên' }).click()
  await expect(page.getByRole('button', { name: 'Sửa Linh Nguyễn' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Sửa An Nguyễn' })).toBeVisible()

  await nav.getByRole('link', { name: 'Thêm' }).click()
  const hub = page.locator('.admin-more-hub')
  await expect(hub.getByRole('button', { name: /Nhân viên/ })).toBeVisible()
  await expect(hub.getByRole('button', { name: /Quy tắc/ })).toHaveCount(0)
  await page.goto('/#more/security')
  await expect(page).toHaveURL(/#more$/)

  await page.goto('/#shifts/mine')
  await expect(page.getByRole('tab', { name: /Nguyên liệu/ })).toBeVisible()

  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Chủ quán', exact: true }).click()
  await nav.getByRole('link', { name: 'Thêm' }).click()
  await expect(hub.getByRole('button', { name: /Sản xuất/ })).toHaveCount(0)
  await expect(hub.getByRole('button', { name: 'Kho, sản xuất và lương' })).toHaveCount(0)
  await expect(hub.getByRole('button', { name: /Quy tắc & Tự động hóa/ })).toBeVisible()
  await hub.getByRole('button', { name: /Bảo mật & Tài khoản/ }).click()
  await expect(page.getByLabel('Cấu hình và tự động hóa', { exact: true })).not.toBeChecked()
  await expect(page.getByLabel('Phân quyền', { exact: true })).not.toBeChecked()
  await expect(page.getByLabel('Sao lưu dữ liệu', { exact: true })).not.toBeChecked()
})
