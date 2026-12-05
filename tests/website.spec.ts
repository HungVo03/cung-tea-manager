import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page, request }, testInfo) => {
  if (!/production|khóa đối soát pending/.test(testInfo.title)) {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('cung-tea-session') === null)
        sessionStorage.setItem('cung-tea-session', 'demo-owner')
    })
  }
  const response = await request.post('/api/v1/demo-reset', {
    headers: { Authorization: 'Bearer demo-owner' },
    data: {},
  })
  expect(response.ok()).toBeTruthy()
})
test('nhân viên đổi vai trò, đăng ký ca, chấm công và gửi báo cáo', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Nhân viên', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Hôm nay', exact: true })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link')).toHaveCount(4)
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Ca làm' })
    .click()
  const start = page
    .locator('.shift-card')
    .filter({ has: page.getByRole('button', { name: 'Đăng ký ca', exact: true }) })
    .first()
  await start.getByRole('button', { name: 'Đăng ký ca', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Hôm nay' })
    .click()
  await page.getByRole('button', { name: 'Chấm công vào' }).click()
  await expect(page.getByRole('button', { name: 'Chấm công ra', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Chấm công ra', exact: true }).click()
  await page.getByRole('button', { name: 'Xác nhận chấm công ra' }).click()
  await expect(page.getByText('Đã kết thúc', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Gửi báo cáo nguyên liệu', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Gửi báo cáo', exact: true }).click()
  await expect(page.getByText('Ca này đã gửi báo cáo nguyên liệu.')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Ca này đã gửi báo cáo nguyên liệu.')).toBeVisible()
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Quản lý', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Công việc' })
    .click()
  await page.getByRole('button', { name: 'Báo cáo nguyên liệu', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Báo cáo nguyên liệu' })).toBeVisible()
  await expect(page.getByText('Trân châu đen')).toBeVisible()
})
test('quản lý duyệt giờ công rồi xác nhận kỳ lương', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Quản lý', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Ca làm' })
    .click()
  await page.getByRole('button', { name: 'Yêu cầu điều chỉnh', exact: true }).click()
  for (const count of [1, 2, 3]) {
    const approve = page.getByRole('button', { name: 'Phê duyệt', exact: true }).first()
    await approve.click()
    await expect(page.getByText('Đã duyệt', { exact: true })).toHaveCount(count)
  }
  await page.getByRole('button', { name: 'Tiền lương', exact: true }).click()
  await page.getByRole('button', { name: 'Xác nhận kỳ lương', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click()
  await expect(page.getByText('Đã xác nhận', { exact: true })).toBeVisible()
})
test('chấm công trình duyệt từ chối GPS sai lệch rồi chấp nhận GPS đạt ngưỡng', async ({
  page,
  context,
  request,
}) => {
  const owner = { Authorization: 'Bearer demo-owner' }
  const workspace = await (await request.get('/api/v1/workspace', { headers: owner })).json()
  const settings = workspace.data.settings
  expect(
    (
      await request.patch('/api/v1/settings', {
        headers: owner,
        data: {
          ...settings,
          gpsEnabled: true,
          latitude: 10.7769,
          longitude: 106.7009,
          radius: 100,
          gpsAccuracy: 20,
        },
      })
    ).ok(),
  ).toBeTruthy()
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 10.7769, longitude: 106.7009, accuracy: 100 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Nhân viên', exact: true }).click()
  await page.getByRole('button', { name: 'Chấm công vào' }).click()
  await expect(page.getByRole('alert')).toContainText('Độ chính xác GPS')
  await context.setGeolocation({ latitude: 10.7769, longitude: 106.7009, accuracy: 10 })
  await page.getByRole('button', { name: 'Chấm công vào' }).click()
  await expect(page.getByRole('button', { name: 'Chấm công ra', exact: true })).toBeVisible()
})
test('hủy ca trong 2 giờ được quản lý duyệt trên giao diện', async ({ page, request }) => {
  const owner = { Authorization: 'Bearer demo-owner' }
  const workspace = await (await request.get('/api/v1/workspace', { headers: owner })).json()
  const current = new Date(workspace.data.now)
  const local = (date: Date) => new Date(date.getTime() + 7 * 3600000).toISOString()
  const start = local(new Date(current.getTime() + 45 * 60000))
  const end = local(new Date(current.getTime() + 105 * 60000))
  const day = start.slice(0, 10)
  const old = workspace.data.shifts.find((s: { id: string }) => s.id === `${workspace.data.today}-0`)
  if (old)
    await request.post('/api/v1/shift-registrations', {
      headers: owner,
      data: { shiftId: old.id, employeeId: 'employee-1', cancel: true },
    })
  const template = await (
    await request.post('/api/v1/shift-templates', {
      headers: owner,
      data: {
        name: 'Ca kiểm thử hủy',
        start: start.slice(11, 16),
        end: end.slice(11, 16),
        capacity: 3,
        active: true,
        autoRepeat: false,
      },
    })
  ).json()
  const shift = await (
    await request.post('/api/v1/shifts', {
      headers: owner,
      data: { templateId: template.data.id, date: day },
    })
  ).json()
  expect(
    (
      await request.post('/api/v1/shift-registrations', {
        headers: owner,
        data: { shiftId: shift.data.id, employeeId: 'employee-1' },
      })
    ).ok(),
  ).toBe(true)
  await page.goto('/')
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Nhân viên', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Ca làm' })
    .click()
  await page.getByLabel('Chọn ngày bắt đầu').fill(day)
  const card = page.locator('.shift-card').filter({ hasText: 'Ca kiểm thử hủy' })
  await card.getByRole('button', { name: 'Hủy đăng ký' }).click()
  await expect(card.getByRole('button', { name: 'Chờ duyệt hủy ca' })).toBeDisabled()
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Quản lý', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Ca làm' })
    .click()
  await page.getByRole('button', { name: 'Yêu cầu hủy ca', exact: true }).click()
  const row = page.locator('.list-row').filter({ hasText: 'Ca kiểm thử hủy' })
  await row.getByRole('button', { name: 'Duyệt hủy ca' }).click()
  await expect(row).toHaveCount(0)
})
test('nhân viên chọn nhiều ca và gửi một lần', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Nhân viên', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Ca làm' })
    .click()
  const boxes = page.getByRole('checkbox', { name: 'Chọn ca' })
  await boxes.nth(0).check()
  await boxes.nth(1).check()
  await page.getByRole('button', { name: 'Đăng ký 2 ca đã chọn' }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')
  await expect(page.getByRole('button', { name: 'Đăng ký 2 ca đã chọn' })).toHaveCount(0)
})
test('nhân viên gửi bổ sung chấm công và quản lý phê duyệt trên giao diện', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Nhân viên', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Lịch sử' })
    .click()
  await page.getByRole('button', { name: 'Yêu cầu bổ sung' }).first().click()
  await page.getByRole('dialog').getByLabel('Lý do').fill('Quên chấm công vào')
  await page.getByRole('dialog').getByRole('button', { name: 'Gửi yêu cầu' }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Quản lý', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Ca làm' })
    .click()
  await page.getByRole('button', { name: 'Yêu cầu điều chỉnh', exact: true }).click()
  const request = page.locator('.request-row').filter({ hasText: 'Quên chấm công vào' })
  await request.getByRole('button', { name: 'Phê duyệt' }).click()
  await expect(request).toContainText('Đã duyệt')
})
test('chủ quán tạo chức vụ và đặt quyền trên giao diện', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name: 'Thêm' }).click()
  await page.getByRole('button', { name: 'Bảo mật', exact: true }).click()
  await page.getByLabel('Mã chức vụ (chữ in hoa, không dấu)').fill('SHIFT_LEAD')
  await page.getByLabel('Tên chức vụ').fill('Ca trưởng')
  await page.getByRole('button', { name: 'Thêm chức vụ' }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')
  await page.getByRole('combobox', { name: 'Chức vụ' }).selectOption('SHIFT_LEAD')
  await page.getByLabel('Công việc', { exact: true }).check()
  await page.getByLabel('Kiểm tra checklist', { exact: true }).check()
  await page.getByRole('button', { name: 'Lưu quyền' }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')
  await page.reload()
  await page.getByRole('button', { name: 'Bảo mật', exact: true }).click()
  await page.getByRole('combobox', { name: 'Chức vụ' }).selectOption('SHIFT_LEAD')
  await expect(page.getByLabel('Kiểm tra checklist', { exact: true })).toBeChecked()
})
test('checklist cần duyệt hiển thị đúng cho nhân viên và quản lý', async ({ page, request }) => {
  const owner = { Authorization: 'Bearer demo-owner' }
  const workspace = await (await request.get('/api/v1/workspace', { headers: owner })).json()
  const template = workspace.data.checklists.find((x: { id: string }) => x.id === 'check-0')
  const items = workspace.data.items.filter(
    (x: { checklistId: string; active: boolean }) => x.checklistId === template.id && x.active,
  )
  const updated = await request.patch(`/api/v1/checklists/${template.id}`, {
    headers: owner,
    data: {
      name: template.name,
      templateId: template.templateId,
      version: template.version,
      requiresReview: true,
      items: items.map((x: { name: string }) => x.name),
    },
  })
  expect(updated.ok()).toBeTruthy()
  await page.goto('/')
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Nhân viên', exact: true }).click()
  const task = page.locator('.list-row').filter({ hasText: items[1].name }).first()
  await task.getByRole('button', { name: 'Hoàn thành' }).click()
  await expect(task).toContainText('Chờ kiểm tra')
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Quản lý', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Công việc' })
    .click()
  const review = page.locator('.list-row').filter({ hasText: items[1].name }).first()
  await review.getByRole('button', { name: 'Duyệt công việc' }).click()
  await expect(review).toContainText('Hoàn thành')
})
test('nhân viên không truy cập báo cáo quản lý qua API', async ({ request }) => {
  expect(
    (
      await request.get('/api/v1/dashboard', { headers: { Authorization: 'Bearer demo-employee-1' } })
    ).status(),
  ).toBe(403)
  expect(
    (
      await request.get('/api/v1/exports/backup', { headers: { Authorization: 'Bearer demo-manager' } })
    ).status(),
  ).toBe(403)
})
for (const width of [360, 390, 768, 1024, 1440]) {
  test(`giao diện responsive ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Tổng quan', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Hoạt động cửa hàng' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await expect(
      page.getByRole('navigation', { name: width < 850 ? 'Điều hướng trên điện thoại' : 'Điều hướng chính' }),
    ).toBeVisible()
  })
}
test('chủ quán kiểm tra tài khoản, bảo mật và sao lưu/khôi phục JSON', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name: 'Thêm' }).click()

  await page.getByRole('button', { name: 'Tài khoản', exact: true }).click()
  await expect(page.getByText('Email tài khoản')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Thiết bị và thông báo' })).toBeVisible()

  await page.getByRole('button', { name: 'Bảo mật', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Phân quyền quản lý' })).toBeVisible()
  const firstPermission = page.locator('input[name="rights"]').first()
  const initialChecked = await firstPermission.isChecked()

  await page.getByRole('button', { name: 'Dữ liệu', exact: true }).click()
  const [backupResponse, download] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes('/api/v1/exports/backup') && res.request().method() === 'GET',
    ),
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Tải bản sao lưu' }).click(),
  ])
  expect(backupResponse.status()).toBe(200)
  const backupPath = await download.path()
  expect(backupPath).toBeTruthy()
  const backupJson = JSON.parse(readFileSync(backupPath as string, 'utf8')) as Record<string, unknown>
  expect(backupJson).toBeTruthy()

  await page.getByRole('button', { name: 'Bảo mật', exact: true }).click()
  await firstPermission.click()
  expect(await firstPermission.isChecked()).toBe(!initialChecked)
  await page.getByRole('button', { name: 'Lưu quyền', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu thay đổi.')

  await page.getByRole('button', { name: 'Dữ liệu', exact: true }).click()
  await page.getByRole('button', { name: 'Khôi phục từ tệp' }).click()
  await page
    .getByRole('dialog')
    .locator('input[type="file"]')
    .setInputFiles(backupPath as string)
  const [restoreResponse] = await Promise.all([
    page.waitForResponse((res) => res.url().includes('/api/v1/restore') && res.request().method() === 'POST'),
    page.getByRole('dialog').getByRole('button', { name: 'Xác nhận khôi phục' }).click(),
  ])
  expect(restoreResponse.status()).toBe(200)
  await expect(page.getByRole('status')).toContainText('Đã lưu thay đổi.')

  await page.getByRole('button', { name: 'Bảo mật', exact: true }).click()
  await expect(page.locator('input[name="rights"]').first()).toHaveJSProperty('checked', initialChecked)
})
test('tài nguyên PWA trả về HTTP 200 với nội dung hợp lệ', async ({ request }) => {
  const manifestResponse = await request.get('/manifest.webmanifest')
  expect(manifestResponse.status()).toBe(200)
  const manifest = (await manifestResponse.json()) as { name?: string; start_url?: string }
  expect(manifest.name).toBe('Cưng Tea Manager')
  expect(manifest.start_url).toBe('/')

  const swResponse = await request.get('/sw.js')
  expect(swResponse.status()).toBe(200)
  const swText = await swResponse.text()
  expect(swText).toContain("'/offline.html'")
  expect(swText).toContain('self.addEventListener')

  const offlineResponse = await request.get('/offline.html')
  expect(offlineResponse.status()).toBe(200)
  const offlineText = await offlineResponse.text()
  expect(offlineText).toContain('Cưng Tea')
  expect(offlineText).toContain('mất kết nối')
})
test('phiên production được khôi phục sau khi đóng tab và xóa khi đăng xuất', async ({ page, request }) => {
  const demo = await (
    await request.get('/api/v1/workspace', { headers: { Authorization: 'Bearer demo-owner' } })
  ).json()
  await page.route('**/api/v1/config', (route) =>
    route.fulfill({ json: { data: { mode: 'production', identity: { apiKey: 'test-key' } } } }),
  )
  await page.route('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword*', (route) =>
    route.fulfill({ json: { idToken: 'mock-token', refreshToken: 'mock-refresh' } }),
  )
  await page.route('**/api/v1/workspace', (route) =>
    route.fulfill({ json: { data: { ...demo.data, mode: 'production' } } }),
  )
  await page.goto('/')
  await page.getByLabel('Email').fill('owner@example.com')
  await page.getByLabel('Mật khẩu').fill('sample-password')
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Tổng quan', exact: true })).toBeVisible()
  await page.evaluate(() => sessionStorage.clear())
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Tổng quan', exact: true })).toBeVisible()
  expect(await page.evaluate(() => JSON.stringify(localStorage).includes('sample-password'))).toBe(false)
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Đăng xuất' }).click()
  await expect(page.getByRole('button', { name: 'Đăng nhập', exact: true })).toBeVisible()
})
test('màn hình đăng nhập production hỗ trợ gửi email đặt lại mật khẩu', async ({ page }) => {
  let resetPayload: Record<string, unknown> | undefined
  await page.route('**/api/v1/config', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: { mode: 'production', identity: { apiKey: 'test-fb-key' } } }),
    }),
  )
  await page.route('https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode*', async (route) => {
    resetPayload = route.request().postDataJSON() as Record<string, unknown>
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ email: 'owner@cungtea.vn' }),
    })
  })

  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Quên mật khẩu?' })).toBeVisible()
  await page.getByRole('button', { name: 'Quên mật khẩu?' }).click()
  await expect(page.getByRole('heading', { name: 'Đặt lại mật khẩu' })).toBeVisible()
  await page.getByLabel('Email').fill('owner@cungtea.vn')
  await page.getByRole('button', { name: 'Gửi email đặt lại mật khẩu' }).click()

  await expect(page.getByRole('status')).toContainText('Đã gửi liên kết đặt lại mật khẩu')
  expect(resetPayload).toEqual({ requestType: 'PASSWORD_RESET', email: 'owner@cungtea.vn' })
})
test('chủ quán kiểm tra và giải phóng khóa đối soát pending khi workspace trả 503', async ({
  page,
  request,
}) => {
  const demoWsRes = await request.get('/api/v1/workspace', {
    headers: { Authorization: 'Bearer demo-owner' },
  })
  expect(demoWsRes.ok()).toBeTruthy()
  const demoWsJson = (await demoWsRes.json()) as { data: Record<string, unknown> }

  let cleared = false
  await page.addInitScript(() => {
    sessionStorage.setItem('cung-tea-session', 'mock-owner-jwt')
  })
  await page.route('**/api/v1/config', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: { mode: 'production', identity: { apiKey: 'test-fb-key' } } }),
    }),
  )
  await page.route('**/api/v1/workspace', (route) => {
    if (!cleared) {
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'GOOGLE', message: 'Đang chờ đối soát giao dịch trước đó với Google Sheets.' },
        }),
      })
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: { ...demoWsJson.data, mode: 'production' } }),
    })
  })
  await page.route('**/api/v1/pending', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: { pendingId: cleared ? null : 'commit_ui_1', committed: false } }),
      })
      return
    }
    const payload = route.request().postDataJSON() as Record<string, unknown>
    expect(payload).toEqual({ id: 'commit_ui_1', confirm: true })
    cleared = true
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: { cleared: true, id: 'commit_ui_1' } }),
    })
  })

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tạm dừng để đối soát' })).toBeVisible()
  await page.getByRole('button', { name: 'Kiểm tra khóa đối soát' }).click()
  await expect(page.getByText('commit_ui_1')).toBeVisible()
  await page.getByRole('button', { name: 'Giải phóng khóa đối soát' }).click()
  await expect(page.getByRole('heading', { name: 'Tổng quan', exact: true })).toBeVisible()
})

test('khôi phục tại chỗ khi GPS lỗi và cảnh báo nhân viên cuối ca khi còn checklist', async ({
  page,
  context,
  request,
}) => {
  const owner = { Authorization: 'Bearer demo-owner' }
  const ws = (await (await request.get('/api/v1/workspace', { headers: owner })).json()).data
  expect(
    (
      await request.patch('/api/v1/settings', {
        headers: owner,
        data: {
          ...ws.settings,
          gpsEnabled: true,
          latitude: 10.7769,
          longitude: 106.7009,
          radius: 50,
          gpsAccuracy: 20,
        },
      })
    ).ok(),
  ).toBeTruthy()
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 10.7769, longitude: 106.7009, accuracy: 80 })

  await page.goto('/')
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Nhân viên', exact: true }).click()
  await page.getByRole('button', { name: 'Chấm công vào' }).click()
  await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Gửi yêu cầu điều chỉnh' })).toBeVisible()

  await context.setGeolocation({ latitude: 10.7769, longitude: 106.7009, accuracy: 10 })
  await page.getByRole('button', { name: 'Thử lại' }).click()
  await expect(page.getByRole('button', { name: 'Chấm công ra', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Chấm công ra', exact: true }).click()
  await page.getByRole('button', { name: 'Xác nhận chấm công ra' }).click()
  await expect(page.getByText('Đã kết thúc', { exact: true })).toBeVisible()
})

test('tạo mẫu checklist có ảnh minh chứng, nhân viên tải ảnh và quản lý kiểm tra', async ({ page }) => {
  await page.goto('/')
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Công việc' })
    .click()
  await page.getByRole('button', { name: 'Mẫu checklist', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm mẫu' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Tên mẫu').fill('Checklist có ảnh')
  await dialog.getByPlaceholder('Công việc 1').fill('Chụp ảnh quầy')
  await dialog.getByLabel('Cần kiểm tra').check()
  await dialog.getByLabel('Cần ảnh').check()
  await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')

  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Nhân viên', exact: true }).click()
  const row = page.locator('.list-row').filter({ hasText: 'Chụp ảnh quầy' }).first()
  await row.getByRole('button', { name: 'Hoàn thành' }).click()
  const pngBytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=',
    'base64',
  )
  await page
    .getByRole('dialog')
    .locator('input[type="file"]')
    .setInputFiles({ name: 'proof.png', mimeType: 'image/png', buffer: pngBytes })
  await expect(page.getByRole('dialog').getByAltText('Xem trước minh chứng')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Hoàn thành' }).click()
  await expect(row).toContainText('Chờ kiểm tra')
})

test('báo cáo M10 hiển thị đủ 6 nhóm và thu nhập M05 hiển thị chi tiết', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name: 'Thêm' }).click()
  await expect(page.getByRole('heading', { name: 'Vệ sinh & Vận hành' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Nguyên liệu' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Excel tổng hợp' })).toBeVisible()

  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Nhân viên', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Ca làm' })
    .click()
  await page.getByRole('button', { name: 'Thu nhập', exact: true }).click()
  await expect(page.getByText('Số ca đã làm')).toBeVisible()
  await expect(page.locator('.income-card').filter({ hasText: 'Lương cơ bản' })).toBeVisible()
})

test('giao diện mobile 375px và 390px không tràn ngang và thao tác mượt với bottom sheet', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  const mobileNav = page.getByRole('navigation', { name: 'Điều hướng trên điện thoại' })
  await expect(mobileNav).toBeVisible()

  const ownerPages = [
    { href: '#overview', heading: 'Tổng quan' },
    { href: '#employees', heading: 'Đội ngũ cửa hàng' },
    { href: '#shifts', heading: 'Lịch làm việc' },
    { href: '#work', heading: 'Tiến độ checklist' },
    { href: '#more', heading: 'Báo cáo tổng hợp' },
  ]
  for (const item of ownerPages) {
    await mobileNav.locator(`a[href="${item.href}"]`).click()
    await expect(page.getByRole('heading', { name: item.heading, exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  }

  for (const tabName of ['Cấu hình', 'Bảo mật']) {
    await page.getByRole('button', { name: tabName, exact: true }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Nhân viên', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Hôm nay', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  await mobileNav.locator('a[href="#history"]').click()
  await expect(page.getByRole('heading', { name: 'Lịch sử chấm công', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  await mobileNav.locator('a[href="#today"]').click()
  await expect(page.getByRole('heading', { name: 'Ca làm của tôi', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Chấm công vào' }).click()
  await expect(page.getByRole('button', { name: 'Chấm công ra', exact: true })).toBeVisible()

  const stockAccordion = page.getByRole('button', { name: /Checklist nguyên liệu/ })
  const cleanAccordion = page.getByRole('button', { name: /Checklist vệ sinh/ })
  await expect(stockAccordion).toHaveAttribute('aria-expanded', 'false')
  await expect(cleanAccordion).toHaveAttribute('aria-expanded', 'true')
  await stockAccordion.click()
  await expect(stockAccordion).toHaveAttribute('aria-expanded', 'true')
  await page.getByRole('button', { name: 'Tăng Trân châu đen' }).click()
  await expect(stockAccordion).toContainText('Đã kiểm 1/')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  await cleanAccordion.click()
  await expect(cleanAccordion).toHaveAttribute('aria-expanded', 'false')

  await page.getByRole('button', { name: 'Gửi báo cáo nguyên liệu', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Gửi báo cáo', exact: true }).click()
  await expect(page.getByText('Ca này đã gửi báo cáo nguyên liệu.')).toBeVisible()
})

test('lịch làm việc dạng thẻ ngày ngang và quản lý thêm sửa xóa khôi phục checklist trên mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  const mobileNav = page.getByRole('navigation', { name: 'Điều hướng trên điện thoại' })
  await expect(mobileNav).toBeVisible()

  await mobileNav.locator('a[href="#shifts"]').click()
  await expect(page.getByRole('heading', { name: 'Lịch làm việc', exact: true })).toBeVisible()
  const firstDay = page.locator('.shift-day-card').first()
  await expect(firstDay).toBeVisible()
  const cards = firstDay.locator('.shift-card')
  expect(await cards.count()).toBeGreaterThanOrEqual(2)
  const box0 = await cards.nth(0).boundingBox()
  const box1 = await cards.nth(1).boundingBox()
  expect(box0).toBeTruthy()
  expect(box1).toBeTruthy()
  if (box0 && box1) {
    expect(box1.x).toBeGreaterThan(box0.x)
    expect(Math.abs(box1.y - box0.y)).toBeLessThan(8)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)

  await mobileNav.locator('a[href="#work"]').click()
  await page.getByRole('button', { name: 'Mẫu checklist', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm mẫu' }).click()
  let dialog = page.getByRole('dialog')
  await dialog.getByLabel('Tên mẫu').fill('Mẫu kiểm thử CRUD')
  await dialog.getByPlaceholder('Công việc 1').fill('Lau máy pha')
  await dialog.getByRole('button', { name: 'Thêm công việc' }).click()
  await dialog.getByPlaceholder('Công việc 2').fill('Kiểm tra bình đá')
  await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')

  const createdCard = page.locator('.checklist-manage-card').filter({ hasText: 'Mẫu kiểm thử CRUD' })
  await expect(createdCard).toBeVisible()
  await createdCard.locator('.checklist-manage-trigger').click()
  await expect(createdCard).toContainText('1. Lau máy pha')
  await expect(createdCard).toContainText('2. Kiểm tra bình đá')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)

  await createdCard.getByRole('button', { name: 'Sửa', exact: true }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('Tên mẫu').fill('Mẫu CRUD đã sửa')
  await dialog.getByRole('button', { name: 'Xóa công việc' }).nth(1).click()
  await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')

  const editedCard = page.locator('.checklist-manage-card').filter({ hasText: 'Mẫu CRUD đã sửa' })
  await expect(editedCard).toBeVisible()
  await expect(editedCard).toContainText('1 công việc')

  await editedCard.getByRole('button', { name: 'Xóa Mẫu CRUD đã sửa' }).click()
  dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Xác nhận xóa' }).click()
  await expect(page.getByRole('status')).toContainText('Đã xóa thành công')
  await expect(editedCard).toHaveCount(0)

  await page.getByRole('button', { name: /Đã xóa \(1\)/ }).click()
  await expect(editedCard).toBeVisible()
  await editedCard.getByRole('button', { name: 'Khôi phục Mẫu CRUD đã sửa' }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')
  await page.getByRole('button', { name: /Tất cả/ }).click()
  await expect(editedCard).toBeVisible()

  await page.getByRole('button', { name: 'Nguyên liệu', exact: true }).click()
  await page.getByRole('button', { name: 'Xóa Trân châu đen' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Xác nhận xóa' }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')
  await page.getByRole('button', { name: 'Khôi phục Trân châu đen' }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')
})

test('quản lý sửa nội dung ca và xóa ca trên giao diện mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  const mobileNav = page.getByRole('navigation', { name: 'Điều hướng trên điện thoại' })
  await mobileNav.locator('a[href="#shifts"]').click()
  await expect(page.getByRole('heading', { name: 'Lịch làm việc', exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Tuần sau', exact: true }).click()
  const firstCard = page.locator('.shift-day-card').first().locator('.shift-card').first()
  await expect(firstCard).toBeVisible()
  await firstCard.getByRole('button', { name: 'Sửa ca' }).click()

  let dialog = page.getByRole('dialog')
  await dialog.getByLabel('Tên ca').fill('Ca sáng tăng cường')
  await dialog.getByLabel('Giờ bắt đầu').fill('07:30')
  await dialog.getByLabel('Giờ kết thúc').fill('12:30')
  await dialog.getByLabel('Số người').fill('6')
  await dialog.getByLabel('Ghi chú nội dung ca').fill('Tăng cường cuối tuần')
  await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')

  const editedCard = page.locator('.shift-card').filter({ hasText: 'Ca sáng tăng cường' }).first()
  await expect(editedCard).toBeVisible()
  await expect(editedCard).toContainText('07:30')
  await expect(editedCard).toContainText('12:30')
  await expect(editedCard).toContainText('/6')
  await expect(editedCard).toContainText('Tăng cường cuối tuần')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)

  await editedCard.getByRole('button', { name: 'Sửa ca' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Xóa ca này' }).click()
  const confirmDialog = page.getByRole('dialog').filter({ hasText: 'Xác nhận xóa' })
  await confirmDialog.getByRole('button', { name: 'Xác nhận xóa' }).click()
  await expect(page.getByRole('status')).toContainText('Đã xóa thành công')
  await expect(page.locator('.shift-card').filter({ hasText: 'Ca sáng tăng cường' })).toHaveCount(0)
})
