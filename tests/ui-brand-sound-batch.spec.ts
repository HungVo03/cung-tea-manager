import { expect, test } from '@playwright/test'

test.describe('T51 — Đồng bộ màu, Dropdown Avatar #408, Brand Sound & Nhập mẻ nguyên liệu', () => {
  for (const vp of [
    { name: 'mobile', width: 390, height: 844 },
    { name: 'desktop', width: 1280, height: 800 },
  ]) {
    test(`đồng bộ bảng màu giấy trà & xanh trà trên ${vp.name}`, async ({ page, request }) => {
      await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
      await page.goto('/#overview')
      await expect(page.locator('.admin-shell')).toBeVisible()

      const adminTokens = await page.evaluate(() => {
        const el = document.querySelector('.admin-shell')
        if (!el) throw new Error('Missing .admin-shell')
        const cs = getComputedStyle(el)
        return {
          bg: cs.getPropertyValue('--bg').trim(),
          green: cs.getPropertyValue('--green').trim(),
          overflow: document.documentElement.scrollWidth > window.innerWidth,
        }
      })
      expect(adminTokens.bg).toBe('#f5f1e8')
      expect(adminTokens.green).toBe('#1d4d3a')
      expect(adminTokens.overflow).toBe(false)

      await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
      await page
        .getByRole('dialog', { name: 'Tài khoản' })
        .getByRole('button', { name: 'Nhân viên', exact: true })
        .click()
      await expect(page.locator('.staff-shell')).toBeVisible()
      const staffTokens = await page.evaluate(() => {
        const el = document.querySelector('.staff-shell')
        if (!el) throw new Error('Missing .staff-shell')
        const cs = getComputedStyle(el)
        return {
          primary: cs.getPropertyValue('--color-tea-primary').trim(),
          bg: cs.getPropertyValue('--bg').trim(),
          overflow: document.documentElement.scrollWidth > window.innerWidth,
        }
      })
      expect(staffTokens.primary).toBe('#1d4d3a')
      expect(staffTokens.bg).toBe('#f5f1e8')
      expect(staffTokens.overflow).toBe(false)
    })

    test(`dropdown avatar Lucian #408 mở, điều hướng, Escape và đóng trên ${vp.name}`, async ({
      page,
      request,
    }) => {
      await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
      await page.goto('/#overview')

      const avatarBtn = page.getByRole('button', { name: 'Tài khoản và vai trò' })
      await avatarBtn.click()
      const menu = page.getByRole('dialog', { name: 'Tài khoản' })
      await expect(menu).toBeVisible()
      await expect(menu.getByRole('button', { name: 'Trang cá nhân' })).toBeVisible()
      await expect(menu.getByRole('button', { name: 'Đăng xuất' })).toBeVisible()

      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      await expect(avatarBtn).toBeFocused()

      await avatarBtn.click()
      await menu.getByRole('button', { name: 'Trang cá nhân' }).click()
      await expect(page).toHaveURL(/#more\/account$/)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    })
  }

  test('Brand Sound nghe thử, lưu bật/tắt bền và đồng bộ với bảng thông báo #074', async ({
    page,
    request,
  }) => {
    await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
    await page.goto('/#more/notifications')

    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))

    await expect(page.getByText('Âm thanh thương hiệu · Cưng Chime & Boba Pop')).toBeVisible()
    await page.getByRole('button', { name: 'Nghe thử' }).click()

    const soundSwitch = page.getByLabel('Tự động phát khi có thông báo mới')
    await expect(soundSwitch).toBeChecked()
    await soundSwitch.click()
    await expect(soundSwitch).not.toBeChecked()

    await page.reload()
    await expect(page.getByLabel('Tự động phát khi có thông báo mới')).not.toBeChecked()

    await page.getByRole('button', { name: /^Thông báo/ }).click()
    const panel = page.getByRole('dialog', { name: 'Thông báo' })
    await expect(panel.getByRole('button', { name: 'Bật âm thanh thông báo' })).toBeVisible()
    await panel.getByRole('button', { name: 'Bật âm thanh thông báo' }).click()
    await expect(panel.getByRole('button', { name: 'Tắt âm thanh thông báo' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByLabel('Tự động phát khi có thông báo mới')).toBeChecked()
    expect(errors).toEqual([])
  })

  test('thanh trượt tab Hôm nay của nhân viên hoạt động mượt trên mobile', async ({ page, request }) => {
    await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-employee-1'))
    await page.goto('/#today')

    const thumb = page.locator('.today-tabs-thumb')
    await expect(thumb).toHaveAttribute('data-active-index', '0')
    await page.getByRole('tab', { name: /Vệ sinh/ }).click()
    await expect(thumb).toHaveAttribute('data-active-index', '1')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })

  test('Admin nhập mẻ nguyên liệu mới tự động cập nhật tồn kho và giảm cảnh báo', async ({
    page,
    request,
  }) => {
    await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
    await page.goto('/#work/stock')

    await expect(page.getByRole('button', { name: 'Nhập mẻ mới' })).toBeVisible()
    await page.getByRole('button', { name: 'Nhập mẻ mới' }).click()

    const dialog = page.getByRole('dialog', { name: 'Nhập mẻ nguyên liệu mới' })
    await expect(dialog).toBeVisible()
    const fillBtns = dialog.getByRole('button', { name: 'Đủ ngưỡng' })
    const count = await fillBtns.count()
    expect(count).toBeGreaterThan(0)
    await fillBtns.first().click()
    await expect(dialog.getByText('Sau cập nhật:')).toBeVisible()

    const responsePromise = page.waitForResponse(
      (r) => r.url().endsWith('/api/v1/stock-batches') && r.request().method() === 'POST',
    )
    await dialog.getByRole('button', { name: /Lưu mẻ mới \(1\)/ }).click()
    const res = await responsePromise
    expect(res.ok()).toBe(true)
    await expect(dialog).toBeHidden()
    await expect(page.getByLabel('Chọn báo cáo')).toContainText('Nhập mẻ mới (Chủ quán)')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })

  test('Chủ quán nhập mẻ mới không làm khóa phần kiểm tra nguyên liệu hằng ngày của nhân viên', async ({
    page,
    request,
  }) => {
    await request.post('/api/v1/demo-reset', { headers: { Authorization: 'Bearer demo-owner' }, data: {} })
    const wsRes = await request.get('/api/v1/workspace', {
      headers: { Authorization: 'Bearer demo-owner' },
    })
    const ws = (await wsRes.json()) as {
      data: { ingredients: { id: string; active: boolean; minimum: number }[] }
    }
    const firstActive = ws.data.ingredients.find((x) => x.active)
    expect(firstActive).toBeDefined()
    const batchRes = await request.post('/api/v1/stock-batches', {
      headers: { Authorization: 'Bearer demo-owner' },
      data: {
        mode: 'set',
        items: [{ ingredientId: firstActive?.id, quantity: (firstActive?.minimum ?? 1) + 5, note: '' }],
        batchNote: 'Chuẩn bị nguyên liệu đầu ngày',
      },
    })
    expect(batchRes.ok()).toBe(true)

    await page.setViewportSize({ width: 390, height: 844 })
    await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-employee-1'))
    await page.goto('/#today')

    await expect(page.getByRole('button', { name: 'Gửi báo cáo' })).toBeVisible()
    await expect(page.getByText(/Đã kiểm 0\//)).toBeVisible()
    await expect(page.locator('.today-stock-status.unchecked').first()).toBeVisible()
  })
})
