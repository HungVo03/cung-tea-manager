import { expect, test } from '@playwright/test'

test('nút nhắc và phần hướng dẫn không chồng nhau trên mobile', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#stock')
  const panel = page.locator('.stock-count-panel')
  await panel.getByLabel('Ngày kiểm kê').fill('2020-01-01')
  const button = panel.getByRole('button', { name: 'Nhắc nhân viên kiểm kê' })
  const help = panel.locator('.stock-reminder-help')
  const config = panel.getByRole('button', { name: 'Cấu hình danh sách kiểm kê' })
  await expect(help).toContainText('Không xác định được một ca')
  const buttonBox = await button.boundingBox()
  const helpBox = await help.boundingBox()
  const configBox = await config.boundingBox()
  expect(buttonBox && helpBox && configBox).toBeTruthy()
  if (!buttonBox || !helpBox || !configBox) throw new Error('Missing layout boxes')
  expect(helpBox.y).toBeGreaterThanOrEqual(buttonBox.y + buttonBox.height)
  expect(configBox.y).toBeGreaterThanOrEqual(helpBox.y + helpBox.height)
})

test('chỉ hiển thị báo cáo nhân viên đã gửi theo ngày, không hiện danh sách cấu hình', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.route('**/api/v1/workspace', async (route) => {
    const response = await route.fetch()
    const payload = await response.json()
    const day = payload.data.today
    const employee = payload.data.employees[0]
    payload.data.reports = [
      {
        id: 'submitted',
        date: day,
        shiftId: 'shift-test',
        employeeId: employee.id,
        reportStatus: 'SUBMITTED',
      },
      { id: 'draft', date: day, shiftId: 'shift-test', employeeId: employee.id, reportStatus: 'DRAFT' },
      { id: 'system', date: day, shiftId: `batch:${day}`, employeeId: employee.id },
      {
        id: 'old',
        date: '2020-01-01',
        shiftId: 'old-shift',
        employeeId: employee.id,
        reportStatus: 'SUBMITTED',
      },
    ]
    const ingredient = payload.data.ingredients[0]
    payload.data.stock = [
      {
        id: 'line-test',
        reportId: 'submitted',
        ingredientId: ingredient.id,
        quantity: 2,
        referenceQty: null,
        reconcileStatus: 'PENDING_REVIEW',
      },
    ]
    await route.fulfill({ response, json: payload })
  })
  await page.goto('/#stock')
  const panel = page.locator('.stock-count-panel')
  await expect(panel.getByRole('heading', { name: 'Báo cáo của nhân viên' })).toBeVisible({ timeout: 20000 })
  await expect(panel.locator('details')).toHaveCount(1)
  await expect(panel.getByRole('columnheader', { name: 'Tồn khi đếm' })).toBeVisible()
  await expect(panel.getByRole('columnheader', { name: 'Nhân viên báo' })).toBeVisible()
  const quantity = panel.getByLabel(/Số lượng xác nhận/)
  await expect(quantity).toHaveValue('2')
  await quantity.fill('3')
  const note = panel.getByLabel(/Lý do điều chỉnh/)
  await expect(note).toHaveAttribute('required', '')
  await note.fill('Kiểm tra lại số lượng')
  let submitted: any
  await page.route('**/api/v1/stock-report-reviews/submitted', async (route) => {
    submitted = route.request().postDataJSON()
    await route.fulfill({ status: 200, json: { data: {} } })
  })
  await panel.getByRole('button', { name: 'Duyệt báo cáo' }).click()
  await expect.poll(() => submitted?.lines?.[0]?.quantity).toBe(3)
  expect(submitted.note).toBe('Kiểm tra lại số lượng')
  await panel.getByText('Xem chi tiết').click()
  await expect(panel.locator('.stock-report-details')).toBeVisible()
  await expect(panel.getByLabel('Danh sách mặt hàng cần kiểm kê')).toHaveCount(0)
  await panel.getByLabel('Ngày kiểm kê').fill('2020-01-02')
  await expect(panel.locator('details')).toHaveCount(0)
  await expect(panel.getByText(/Chưa có báo cáo kiểm kê/)).toHaveCount(0)
  await panel.getByLabel('Ngày kiểm kê').fill('2020-01-01')
  await expect(panel.locator('details')).toHaveCount(1)
})
