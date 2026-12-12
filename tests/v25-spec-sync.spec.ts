import { expect, test } from '@playwright/test'

test('phiếu nhập nhiều dòng giữ dữ liệu khi máy chủ báo xung đột', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#work/stock')
  await page.getByRole('button', { name: 'Nhập kho', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Phiếu nhập kho' })
  await dialog.getByLabel('Nhà cung cấp').fill('Nhà cung cấp mẫu')
  await dialog.getByRole('button', { name: 'Thêm dòng' }).click()
  await expect(dialog.getByLabel('Mặt hàng')).toHaveCount(2)
  await dialog.getByLabel('Số lượng').first().fill('3')
  await dialog.getByLabel('Đơn giá').first().fill('12000')
  await expect(dialog.getByText('36.000', { exact: false }).first()).toBeVisible()

  let sent: unknown
  await page.route('**/api/v1/inventory-receipts', async (route) => {
    sent = route.request().postDataJSON()
    await route.fulfill({ status: 409, json: { error: { message: 'Tồn kho vừa được cập nhật.' } } })
  })
  for (const checkbox of await dialog.getByLabel('Xác nhận tồn đầu bằng 0').all()) await checkbox.check()
  const response = page.waitForResponse('**/api/v1/inventory-receipts')
  await dialog.getByRole('button', { name: 'Xác nhận nhập kho' }).click()
  expect((await response).status()).toBe(409)
  expect(sent).toMatchObject({
    supplier: 'Nhà cung cấp mẫu',
    lines: [{ qty: 3, unitPrice: 12000 }, { qty: 1 }],
  })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Nhà cung cấp')).toHaveValue('Nhà cung cấp mẫu')
  await expect(dialog.getByLabel('Số lượng').first()).toHaveValue('3')
})

test('chủ quán bấm nhập kho, tạo thành phẩm, lưu công thức và nấu mẻ thật', async ({ page, request }) => {
  test.setTimeout(60000)
  const owner = { Authorization: 'Bearer demo-owner' }
  expect((await request.post('/api/v1/demo-reset', { headers: owner, data: {} })).ok()).toBeTruthy()
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'Điều hướng trên điện thoại' })
  await expect(nav.getByRole('link')).toHaveText(['Tổng quan', /Lịch & ca/, /Checklist/, /Kho/, 'Thêm'])
  await nav.getByRole('link', { name: /Kho/ }).click()
  await expect(page.getByRole('heading', { name: 'Kiểm kê đầu ca' })).toBeVisible()
  await page.getByRole('button', { name: 'Nguyên liệu', exact: true }).click()
  await page.getByRole('button', { name: 'Nhập kho', exact: true }).click()
  const receipt = page.getByRole('dialog')
  await receipt.getByLabel('Số lượng').fill('100')
  await receipt.getByLabel('Đơn giá').fill('20')
  for (const checkbox of await receipt.getByLabel('Xác nhận tồn đầu bằng 0').all()) await checkbox.check()
  const ingredientId = await receipt.getByLabel('Mặt hàng').inputValue()
  await receipt.getByRole('button', { name: 'Xác nhận nhập kho' }).click()
  await expect(receipt).toBeHidden()

  await page.getByRole('button', { name: 'Thành phẩm', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm mới', exact: true }).click()
  const item = page.getByRole('dialog')
  await item.getByLabel('Tên mặt hàng').fill('Trà nấu mẫu V2.5')
  await item.getByLabel('Nhóm', { exact: true }).fill('Trà')
  await item.getByLabel('Đơn vị cơ sở').fill('ml')
  await item.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(item).toBeHidden()
  await page.getByRole('button', { name: 'Công thức và sản xuất' }).click()
  const product = page.locator('article').filter({ hasText: 'Trà nấu mẫu V2.5' })
  await product.getByRole('button', { name: 'Thêm công thức' }).click()
  const recipe = page.getByRole('dialog')
  await recipe.getByLabel('Sản lượng chuẩn (ml)').fill('25')
  await recipe.getByLabel('Hạn dùng (giờ)').fill('24')
  await recipe.getByRole('button', { name: 'Thêm dòng nguyên liệu' }).click()
  await recipe.getByLabel('Mặt hàng').selectOption(ingredientId)
  await recipe.getByLabel('Định lượng').fill('2')
  await recipe.getByRole('button', { name: 'Lưu công thức' }).click()
  await expect(recipe).toBeHidden()
  await product.getByRole('button', { name: 'Nấu mẻ mới' }).click()
  const cook = page.getByRole('dialog')
  await cook.getByLabel('Sản lượng thực tế (ml)').fill('24')
  await cook.getByRole('button', { name: 'Xác nhận sản xuất' }).click()
  await expect(cook).toBeHidden({ timeout: 15000 })
  await page.getByRole('button', { name: 'Tồn và hạn dùng' }).click()
  await expect(page.getByText('Còn 24 ml', { exact: false })).toBeVisible()

  await nav.getByRole('link', { name: 'Thêm' }).click()
  await page.getByRole('button', { name: 'Kho, sản xuất và lương' }).click()
  await page.getByRole('button', { name: 'Sản xuất', exact: true }).click()
  await expect(page.getByRole('cell', { name: 'Trà nấu mẫu V2.5' })).toBeVisible()
  const exported = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Xuất Excel' }).click()
  expect((await exported).suggestedFilename()).toMatch(/\.xlsx$/)
})

test('tabs kho dùng được bằng bàn phím và không tràn ở bốn viewport', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/#stock')
    const raw = page.getByRole('button', { name: 'Nguyên liệu', exact: true })
    await raw.focus()
    await expect(raw).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Nguyên liệu', exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})

test('kiểm kê và hao hụt chỉ thay đổi tồn sau khi chủ quán bấm duyệt', async ({ page, request }) => {
  const owner = { Authorization: 'Bearer demo-owner' }
  const employee = { Authorization: 'Bearer demo-employee-1' }
  expect((await request.post('/api/v1/demo-reset', { headers: owner, data: {} })).ok()).toBeTruthy()
  const getWorkspace = async (headers: Record<string, string>) =>
    (await (await request.get('/api/v1/workspace', { headers })).json())
      .data as import('../packages/contracts/src/index').Workspace
  const before = await getWorkspace(owner)
  const staff = await getWorkspace(employee)
  const shift =
    staff.shifts.find(
      (entry) =>
        entry.mine === 'CONFIRMED' &&
        entry.date === staff.today &&
        !staff.reports.some((report) => report.shiftId === entry.id),
    ) ??
    staff.shifts.find(
      (entry) => entry.mine === 'CONFIRMED' && !staff.reports.some((report) => report.shiftId === entry.id),
    )
  if (!shift) throw Error('Không tìm thấy ca demo để kiểm kê.')
  const submitted = await request.post('/api/v1/stock-reports', {
    headers: employee,
    data: {
      shiftId: shift.id,
      items: staff.ingredients
        .filter((item) => item.active && item.staffCountEnabled !== false)
        .map((item) => ({
          ingredientId: item.id,
          quantity: 3,
          good: true,
          note: '',
        })),
    },
  })
  expect(submitted.ok(), await submitted.text()).toBeTruthy()
  const report = (await submitted.json()).data
  const checkedItem = staff.ingredients[0]
  expect((await getWorkspace(owner)).ingredients.find((item) => item.id === checkedItem.id)?.onHandQty).toBe(
    before.ingredients.find((item) => item.id === checkedItem.id)?.onHandQty,
  )

  await page.addInitScript(() => {
    if (!sessionStorage.getItem('cung-tea-session')) sessionStorage.setItem('cung-tea-session', 'demo-owner')
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#stock')
  await page.getByLabel('Ngày kiểm kê').fill(report.date)
  await page.getByRole('button', { name: 'Duyệt báo cáo', exact: true }).first().click()
  const stockReview = page.getByRole('dialog', { name: 'Duyệt báo cáo kiểm kê' })
  await stockReview.getByLabel(`Xác nhận ${checkedItem.name}`, { exact: true }).fill('4')
  await stockReview.getByLabel('Lý do / ghi chú').fill('Đã đếm lại tại quầy')
  await stockReview.getByRole('button', { name: 'Duyệt toàn bộ báo cáo' }).click()
  await expect(stockReview).toBeHidden()
  expect((await getWorkspace(owner)).ingredients.find((item) => item.id === checkedItem.id)?.onHandQty).toBe(
    4,
  )

  const current = await getWorkspace(owner)
  const settings = await request.patch('/api/v1/settings', {
    headers: owner,
    data: { ...current.settings, staffWasteEnabled: true },
  })
  expect(settings.ok(), await settings.text()).toBeTruthy()
  const productResponse = await request.post('/api/v1/ingredients', {
    headers: owner,
    data: {
      name: 'Hao hụt mẫu V2.5',
      group: 'Mẫu',
      unit: 'ml',
      active: true,
      minimum: 0,
      itemType: 'PREPARED_PRODUCT',
      trackBatch: false,
      staffCountEnabled: false,
      staffWasteAllowed: true,
    },
  })
  expect(productResponse.ok(), await productResponse.text()).toBeTruthy()
  const productId = (await productResponse.json()).data.id
  expect(
    (
      await request.post('/api/v1/inventory-adjustments', {
        headers: owner,
        data: {
          itemId: productId,
          movementType: 'OPENING_BALANCE',
          qtyDelta: 20,
          reason: 'Dữ liệu mẫu',
        },
      })
    ).ok(),
  ).toBeTruthy()

  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Nhân viên', exact: true }).click()
  await page.getByRole('link', { name: 'Báo cáo hao hụt' }).click()
  await page.getByRole('button', { name: 'Báo cáo hao hụt', exact: true }).click()
  const waste = page.getByRole('dialog')
  await waste.getByLabel('Mặt hàng').selectOption(productId)
  await waste.getByLabel('Số lượng (ml)').fill('3')
  await waste.getByRole('button', { name: 'Gửi chờ duyệt' }).click()
  await expect(waste).toBeHidden()
  await expect(page.getByText('Chờ duyệt', { exact: true })).toBeVisible()
  expect((await getWorkspace(owner)).ingredients.find((item) => item.id === productId)?.onHandQty).toBe(20)

  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Chủ quán', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Điều hướng trên điện thoại' })
    .getByRole('link', { name: /Kho/ })
    .click()
  await page.getByRole('button', { name: /Hao hụt kho/ }).click()
  await page.getByRole('button', { name: 'Duyệt hao hụt' }).click()
  const review = page.getByRole('dialog', { name: 'Duyệt hao hụt' })
  await review.getByLabel('Số lượng xác nhận').fill('2')
  await review.getByRole('button', { name: 'Xác nhận duyệt' }).click()
  await expect(review).toBeHidden()
  await expect(page.getByText('Đã xác nhận', { exact: true })).toBeVisible()
  expect((await getWorkspace(owner)).ingredients.find((item) => item.id === productId)?.onHandQty).toBe(18)
})

test('chủ quán lưu cấu hình kiểm kê và giao mẫu checklist theo người, theo ngày', async ({
  page,
  request,
}) => {
  const owner = { Authorization: 'Bearer demo-owner' }
  const staffHeaders = { Authorization: 'Bearer demo-employee-1' }
  expect((await request.post('/api/v1/demo-reset', { headers: owner, data: {} })).ok()).toBeTruthy()
  const getWorkspace = async (headers: Record<string, string>) =>
    (await (await request.get('/api/v1/workspace', { headers })).json())
      .data as import('../packages/contracts/src/index').Workspace
  const initial = await getWorkspace(staffHeaders)
  const todayShifts = initial.shifts.filter(
    (entry) => entry.date === initial.today && entry.mine === 'CONFIRMED',
  )
  const shift =
    todayShifts.find((entry) => entry.startsAt <= initial.now && entry.endsAt >= initial.now) ??
    todayShifts[0]
  if (!shift) throw Error('Thiếu ca demo cho nhân viên.')
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('cung-tea-session')) sessionStorage.setItem('cung-tea-session', 'demo-owner')
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#stock')
  await page.getByRole('button', { name: 'Cấu hình danh sách kiểm kê' }).click()
  const config = page.getByRole('dialog', { name: 'Danh sách kiểm kê đầu ca' })
  const item = initial.ingredients[0]
  await config.getByLabel('Tìm mặt hàng').fill(item.name)
  await config.getByRole('checkbox', { name: item.name, exact: true }).uncheck()
  await config.getByRole('button', { name: 'Lưu danh sách kiểm kê' }).click()
  await expect(config).toBeHidden()
  expect((await getWorkspace(staffHeaders)).ingredients.some((entry) => entry.id === item.id)).toBe(false)

  const nav = page.getByRole('navigation', { name: 'Điều hướng trên điện thoại' })
  await nav.getByRole('link', { name: /Checklist/ }).click()
  await page.getByRole('button', { name: 'Danh sách mẫu' }).click()
  await page.getByRole('button', { name: 'Thêm mẫu' }).click()
  const checklist = page.getByRole('dialog', { name: 'Thêm mẫu checklist' })
  await checklist.getByLabel('Tên mẫu').fill('Giao việc mẫu theo ngày')
  await checklist.getByLabel('Mẫu ca').selectOption(shift.templateId)
  await checklist.getByLabel('Áp dụng từ ngày').fill(shift.date)
  await checklist.getByLabel('Áp dụng đến ngày').fill(shift.date)
  await checklist.getByLabel('Giao cho').selectOption(initial.me.id)
  await checklist.getByPlaceholder('Công việc 1').fill('Kiểm tra lưới lọc mẫu')
  await checklist.getByLabel('Hướng dẫn công việc 1').fill('Lau khô trước khi cất.')
  await checklist.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(checklist).toBeHidden()
  await expect(page.getByRole('button', { name: /Giao việc mẫu theo ngày/ }).first()).toBeVisible()
  const assigned = (await getWorkspace(staffHeaders)).checklists.find(
    (entry) => entry.name === 'Giao việc mẫu theo ngày',
  )
  expect(assigned).toMatchObject({
    applyFrom: shift.date,
    applyTo: shift.date,
    assignedEmployeeId: initial.me.id,
  })

  await page.getByRole('button', { name: 'Tài khoản và vai trò' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Nhân viên', exact: true }).click()
  await page.getByRole('tab', { name: /Vệ sinh/ }).click()
  const task = page.getByRole('button', { name: /Kiểm tra lưới lọc mẫu/ })
  await expect(task).toContainText('Lau khô trước khi cất.')
  await task.click()
  await expect(task).toContainText('Đã xong')
})

test('lương tháng hiển thị một dòng theo nhân viên và mở các ca trong kỳ', async ({ page, request }) => {
  const owner = { Authorization: 'Bearer demo-owner' }
  expect((await request.post('/api/v1/demo-reset', { headers: owner, data: {} })).ok()).toBeTruthy()
  const { data } = await (await request.get('/api/v1/workspace', { headers: owner })).json()
  const month = data.today.slice(0, 7)
  const period = data.periods.find((entry: { from: string }) => entry.from === `${month}-01`)
  const [year, monthNumber] = month.split('-').map(Number)
  expect(period.to).toBe(`${month}-${new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()}`)
  const detail = data.payroll.find((entry: { periodId: string }) => entry.periodId === period.id)
  expect(detail).toBeDefined()
  const employee = data.employees.find((entry: { id: string }) => entry.id === detail.employeeId)
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#shifts/payroll')
  await expect(page.getByLabel('Kỳ lương')).toHaveValue(period.id)
  const table = page.getByRole('region', { name: 'Lương theo nhân viên' }).getByRole('table')
  await expect(table.getByRole('cell', { name: /Tổng thu nhập/ }).first()).toBeVisible()
  await table.getByRole('button', { name: `Xem chi tiết ${employee.name}`, exact: true }).click()
  const detailDialog = page.getByRole('dialog', { name: /Chi tiết ca làm/ })
  await expect(
    detailDialog.getByRole('list', { name: 'Danh sách ca làm' }).getByRole('listitem').first(),
  ).toBeVisible()
  await detailDialog.getByRole('button', { name: 'Đóng' }).click()
  await expect(detailDialog).toHaveCount(0)
})

test('danh mục lưu nhà cung cấp mặc định và đọc giá nhập gần nhất từ phiếu xác nhận', async ({
  page,
  request,
}) => {
  const owner = { Authorization: 'Bearer demo-owner' }
  expect((await request.post('/api/v1/demo-reset', { headers: owner, data: {} })).ok()).toBeTruthy()
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#stock')
  await page.getByRole('button', { name: 'Nguyên liệu', exact: true }).click()
  const item = page
    .locator('article')
    .filter({ has: page.getByRole('button', { name: 'Sửa', exact: true }) })
    .first()
  const itemName = (await item.locator('strong').first().textContent()) ?? ''
  await item.getByRole('button', { name: 'Sửa', exact: true }).click()
  let dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nhà cung cấp mặc định').fill('Đại lý kiểm thử')
  await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(dialog).toHaveCount(0)
  const row = page.locator('article').filter({ hasText: itemName }).first()
  await expect(row.getByText(/Đại lý kiểm thử/)).toBeVisible()
  await page.getByRole('button', { name: 'Nhập kho', exact: true }).click()
  dialog = page.getByRole('dialog', { name: 'Phiếu nhập kho' })
  await dialog.getByLabel('Mặt hàng').selectOption({ label: itemName })
  await expect(dialog.getByLabel('Nhà cung cấp')).toHaveValue('Đại lý kiểm thử')
  await dialog.getByRole('combobox', { name: 'Đơn vị', exact: true }).selectOption({ index: 0 })
  await dialog.getByLabel('Đơn giá').fill('73500')
  for (const checkbox of await dialog.getByLabel('Xác nhận tồn đầu bằng 0').all()) await checkbox.check()
  await dialog.getByRole('button', { name: 'Xác nhận nhập kho' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(row.getByText(/Giá nhập gần nhất 73.500/)).toBeVisible()
})
