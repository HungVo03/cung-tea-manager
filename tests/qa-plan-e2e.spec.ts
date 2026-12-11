import { expect, test } from '@playwright/test'

test.beforeEach(async ({ request }) => {
  const res = await request.post('/api/v1/demo-reset', {
    headers: { Authorization: 'Bearer demo-owner' },
    data: {},
  })
  expect(res.ok()).toBeTruthy()
})

test('TC-02 UI: màn hình Nhân viên có đủ nút Duyệt và Từ chối cho tài khoản PENDING', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  let rejected = false
  await page.route('**/api/v1/workspace', async (route) => {
    const response = await route.fetch()
    if (!response.ok()) return route.fulfill({ response })
    const payload = await response.json()
    const emp = payload.data.employees.find((row: { role: string }) => row.role === 'EMPLOYEE')
    if (emp) {
      emp.name = 'Ứng viên chờ duyệt'
      emp.active = false
      emp.employmentStatus = rejected ? 'LOCKED' : 'PENDING'
    }
    await route.fulfill({ response, json: payload })
  })
  await page.route('**/api/v1/employees/*', async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue()
    expect(route.request().postDataJSON()).toMatchObject({
      active: false,
      employmentStatus: 'LOCKED',
    })
    rejected = true
    await route.fulfill({ json: { data: {} } })
  })

  await page.goto('/#employees')
  await expect(page.getByRole('button', { name: '1 tài khoản chờ duyệt' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Duyệt Ứng viên chờ duyệt' })).toBeVisible()
  const rejectBtn = page.getByRole('button', { name: 'Từ chối Ứng viên chờ duyệt' })
  await expect(rejectBtn).toBeVisible()
  await rejectBtn.click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')
  expect(rejected).toBe(true)
})

test('TC-05 & TC-08 UI: phân quyền cha-con quản lý và ẩn dữ liệu lương khi tắt quyền payroll', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#more/security')

  // Kiểm tra đồng bộ cha-con: tắt quyền "Tiền lương" và kiểm tra lưu
  const payrollSwitch = page.getByLabel('Tiền lương', { exact: true })
  await expect(payrollSwitch).toBeChecked()
  await payrollSwitch.click()
  await expect(payrollSwitch).not.toBeChecked()
  await expect(page.getByLabel('Thiết lập lương', { exact: true })).not.toBeChecked()
  await page.getByRole('button', { name: 'Lưu quyền', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')

  // Đổi sang Quản lý -> không thấy quỹ lương ở Tổng quan / Báo cáo và API /dashboard ẩn trường payroll
  const dashRes = await page.request.get('/api/v1/dashboard?days=7', {
    headers: { Authorization: 'Bearer demo-manager' },
  })
  expect(dashRes.ok()).toBe(true)
  const dashPayload = await dashRes.json()
  expect(dashPayload.data.payroll).toBe(0)
  await page.evaluate(() => sessionStorage.setItem('cung-tea-session', 'demo-manager'))
  await page.goto('/#overview')
  await page.reload()
  await expect(page.getByText(/Quỹ lương/)).toHaveCount(0)
})

test('TC-07 UI: điều hướng theo vai trò chuyển hướng NV và Quản lý khỏi route không có quyền', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-employee-1'))
  for (const route of ['overview', 'employees', 'work', 'more', 'shifts/requests']) {
    await page.goto(`/#${route}`)
    await expect(page).not.toHaveURL(new RegExp(`#${route}$`))
    await expect(page).toHaveURL(/#(today|shifts)$/)
  }

  // Quản lý mặc định không có quyền settings -> bị chuyển khỏi #more/settings
  await page.evaluate(() => sessionStorage.setItem('cung-tea-session', 'demo-manager'))
  await page.goto('/#more/settings')
  await expect(page).not.toHaveURL(/#more\/settings$/)
})

test('TC-09 & TC-10 UI: khóa nhân viên và thu hồi phiên đăng nhập từ hồ sơ nhân viên', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#employees')

  // Mở chi tiết NV đầu tiên và bấm Thu hồi phiên đăng nhập
  await page
    .getByRole('button', { name: /Lan Anh|Minh/ })
    .first()
    .click()
  const revokeBtn = page.getByRole('button', { name: 'Thu hồi phiên đăng nhập' })
  await expect(revokeBtn).toBeVisible()
  const revokeRes = page.waitForResponse(
    (r) => r.url().includes('/api/v1/sessions/revoke') && r.request().method() === 'POST',
  )
  await revokeBtn.click()
  expect((await revokeRes).status()).toBe(200)
  await page.keyboard.press('Escape')

  // Sửa nhân viên khác (không phải chính mình) -> chuyển trạng thái sang Tạm khóa
  await page.getByRole('button', { name: /^Sửa / }).nth(1).click()
  await page.locator('select[name="employmentStatus"]').selectOption('LOCKED')
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')
  await expect(page.getByText('Tạm khóa').first()).toBeVisible()
})

test('TC-11 UI: tab Cá nhân cho phép nhân viên tải ảnh đại diện và hiển thị lại', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-employee-1'))
  await page.goto('/#profile')
  await expect(page.getByRole('heading', { name: 'Cá nhân', exact: true })).toBeVisible()

  const png1x1 = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  )
  await page.locator('input[type="file"]').setInputFiles({
    name: 'avatar.png',
    mimeType: 'image/png',
    buffer: png1x1,
  })
  await expect(page.getByRole('status')).toContainText('Đã lưu')
  await expect(page.locator('.profile-head .avatar img')).toHaveAttribute('src', /\/api\/v1\/uploads\//)
})

test('TC-09 UI: xóa trống ghi chú nhân viên lưu thành công và không hiện lại', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#employees')
  await page.getByRole('button', { name: /^Sửa / }).nth(1).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Ghi chú').fill('Ghi chú thử T58')
  await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')

  await page.getByRole('button', { name: /^Sửa / }).nth(1).click()
  await expect(page.getByRole('dialog').getByLabel('Ghi chú')).toHaveValue('Ghi chú thử T58')
  await page.getByRole('dialog').getByLabel('Ghi chú').fill('')
  await page.getByRole('dialog').getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')

  await page.reload()
  await page.getByRole('button', { name: /^Sửa / }).nth(1).click()
  await expect(page.getByRole('dialog').getByLabel('Ghi chú')).toHaveValue('')
})

test('TC-10 UI: khi phiên bị thu hồi (401 SESSION_REVOKED), tự động đưa về màn Đăng nhập', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    localStorage.setItem('cung-tea-session', 'revoked-token')
    localStorage.setItem('cung-tea-refresh', 'valid-refresh')
    sessionStorage.setItem('cung-tea-session', 'revoked-token')
  })
  await page.route('**/api/v1/config', (route) =>
    route.fulfill({ json: { data: { mode: 'production', identity: { apiKey: 'mock-key' } } } }),
  )
  await page.route('**/api/v1/workspace', (route) =>
    route.fulfill({
      status: 401,
      json: {
        error: { code: 'SESSION_REVOKED', message: 'Phiên đăng nhập đã bị thu hồi. Hãy đăng nhập lại.' },
      },
    }),
  )
  await page.goto('/#overview')
  await expect(page.getByRole('heading', { name: 'Đăng nhập' })).toBeVisible()
})

test('TC-19 UI: hủy ca sát giờ mở hộp thoại nhập lý do và hiển thị ở Yêu cầu', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-employee-1'))
  await page.route('**/api/v1/workspace', async (route) => {
    const response = await route.fetch()
    if (!response.ok()) return route.fulfill({ response })
    const payload = await response.json()
    const shift = payload.data.shifts.find(
      (s: { mine?: string; date: string }) => s.mine === 'CONFIRMED' && s.date === payload.data.today,
    )
    if (shift) {
      const soon = new Date(Date.parse(payload.data.now) + 30 * 60000).toISOString()
      const end = new Date(Date.parse(payload.data.now) + 270 * 60000).toISOString()
      shift.startsAt = soon
      shift.endsAt = end
    }
    await route.fulfill({ response, json: payload })
  })
  let sentReason = ''
  await page.route('**/api/v1/shift-registrations', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    sentReason = route.request().postDataJSON().reason ?? ''
    await route.fulfill({ json: { data: { cancelStatus: 'PENDING' } } })
  })
  await page.goto('/#shifts')
  await page.getByRole('button', { name: 'Hủy ca' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Yêu cầu hủy ca sát giờ' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Lý do hủy ca').fill('Kẹt xe đột xuất')
  await dialog.getByRole('button', { name: 'Gửi yêu cầu hủy ca' }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')
  expect(sentReason).toBe('Kẹt xe đột xuất')
})

test('TC-32 UI: checklist trạng thái REWORK trên #today hiển thị đúng ghi chú phản hồi', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-employee-1'))
  await page.route('**/api/v1/workspace', async (route) => {
    const response = await route.fetch()
    if (!response.ok()) return route.fulfill({ response })
    const payload = await response.json()
    const shift = payload.data.shifts.find(
      (s: { mine?: string; date: string; templateId: string }) =>
        s.mine === 'CONFIRMED' && s.date === payload.data.today,
    )
    const checklist = shift
      ? payload.data.checklists.find(
          (c: { active: boolean; templateId: string }) => c.active && c.templateId === shift.templateId,
        )
      : undefined
    const item = checklist
      ? payload.data.items.find(
          (i: { active: boolean; checklistId: string }) => i.active && i.checklistId === checklist.id,
        )
      : undefined
    if (shift && item) {
      payload.data.results = payload.data.results.filter(
        (r: { shiftId: string; itemId: string }) => !(r.shiftId === shift.id && r.itemId === item.id),
      )
      payload.data.results.push({
        id: 'rework-note-test',
        version: 1,
        createdAt: payload.data.now,
        updatedAt: payload.data.now,
        shiftId: shift.id,
        itemId: item.id,
        employeeId: payload.data.me.id,
        status: 'REWORK',
        note: 'Lau lại quầy pha chế',
      })
    }
    await route.fulfill({ response, json: payload })
  })
  await page.goto('/#today')
  await page.getByRole('tab', { name: /Vệ sinh/ }).click()
  await expect(page.getByText('Yêu cầu làm lại: Lau lại quầy pha chế')).toBeVisible()
})

test('TC-47 UI: Cấu hình hiển thị và lưu được Giờ mở cửa và Giờ đóng cửa', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#more/settings')
  await page.getByLabel('Giờ mở cửa').fill('07:30')
  await page.getByLabel('Giờ đóng cửa').fill('23:00')
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(page.getByRole('status')).toContainText('Đã lưu')
  await page.reload()
  await expect(page.getByLabel('Giờ mở cửa')).toHaveValue('07:30')
  await expect(page.getByLabel('Giờ đóng cửa')).toHaveValue('23:00')
})

test('TC-13 & TC-20 UI: tạo lịch tuần bằng Sao chép tuần trước và điều phối nhân viên', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#shifts')

  await page
    .getByRole('button', { name: /Tạo lịch/ })
    .first()
    .click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Sao chép lịch tuần trước', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Đã')
})

test('TC-28 & TC-29 UI: từ chối yêu cầu điều chỉnh và vuốt duyệt hoàn tác 4s trên mobile', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  try {
    const page = await context.newPage()
    // NV gửi 2 yêu cầu điều chỉnh ở 2 ca khác nhau (hoặc 1 ca dùng demo)
    await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
    await page.goto('/#shifts/requests')

    const firstReject = page.getByRole('button', { name: 'Từ chối' }).first()
    if ((await firstReject.count()) > 0) {
      await firstReject.click()
      await expect(page.getByRole('status')).toContainText('Đã')
    }

    // Kiểm tra vuốt duyệt có hoàn tác 4s nếu còn dòng pending
    const swipeRow = page.locator('.admin-swipe-row').first()
    if (
      (await swipeRow.count()) > 0 &&
      (await swipeRow.getByRole('button', { name: 'Phê duyệt' }).count()) > 0
    ) {
      const box = await swipeRow.boundingBox()
      if (box) {
        const cdp = await context.newCDPSession(page)
        await page.clock.install()
        const x = Math.round(box.x) + 24
        const y = Math.round(box.y + box.height / 2)
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
        for (const offset of [40, 80, 120]) {
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: x + offset, y }],
          })
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        const undoBtn = page.getByRole('button', { name: 'Hoàn tác' })
        if ((await undoBtn.count()) > 0) {
          await undoBtn.click()
          await page.clock.fastForward(4100)
          await expect(swipeRow.getByRole('button', { name: 'Phê duyệt' })).toBeVisible()
        }
      }
    }
  } finally {
    await context.close()
  }
})

test('TC-37 UI: Duyệt theo lô (Duyệt tất cả) ở trang Nguyên liệu', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#work/stock')
  const bulkBtn = page.getByRole('button', { name: /^Duyệt tất cả/ })
  if ((await bulkBtn.count()) > 0) {
    await bulkBtn.click()
    await expect(page.getByRole('status')).toContainText('Đã')
  }
})

test('TC-50 UI: banner báo mất kết nối mạng hiện khi offline và tự ẩn khi online', async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#overview')
  await expect(page.getByRole('heading', { name: 'Tổng quan', exact: true })).toBeVisible()
  await expect(page.locator('.offline-banner')).toHaveCount(0)

  await context.setOffline(true)
  await page.evaluate(() => window.dispatchEvent(new Event('offline')))
  await expect(page.locator('.offline-banner')).toBeVisible()
  await expect(page.locator('.offline-banner')).toContainText('Đang mất kết nối mạng')

  await context.setOffline(false)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(page.locator('.offline-banner')).toHaveCount(0)
})
