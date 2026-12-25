import { test, expect } from '@playwright/test'

test('xóa mặt hàng chưa phát sinh và giữ mặt hàng đã có lịch sử', async ({ page, request }) => {
  const headers = { Authorization: 'Bearer demo-owner' }
  await request.post('/api/v1/demo-reset', { headers, data: {} })
  for (const [name, receipt] of [['Xóa thử chưa dùng', false], ['Xóa thử có lịch sử', true]] as const) {
    const response = await request.post('/api/v1/catalog-create', { headers, data: {
      item: { name, group: 'Thử', unit: 'gr', displayUnit: 'Hũ', conversionFactor: 100, minimum: 0, active: true, itemType: 'RAW_MATERIAL' },
      ...(receipt ? { openingReceipt: { qty: 1, unitPrice: 5000, docDate: '2026-12-14' } } : {}),
    } })
    expect(response.ok()).toBeTruthy()
  }
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#stock/raw')
  const search = page.getByRole('searchbox', { name: 'Tìm nguyên liệu' })
  await search.fill('Xóa thử chưa dùng')
  await page.getByRole('button', { name: 'Xóa Xóa thử chưa dùng' }).click()
  await page.getByRole('button', { name: 'Xác nhận xóa' }).click()
  await expect(page.getByText('Xóa thử chưa dùng', { exact: true })).toHaveCount(0)
  await search.fill('Xóa thử có lịch sử')
  const card = page.locator('article').filter({ hasText: 'Xóa thử có lịch sử' })
  await card.getByRole('button', { name: 'Sửa', exact: true }).click()
  const edit = page.getByRole('dialog', { name: 'Sửa nguyên liệu' })
  await expect(edit.getByLabel('Giá nhập mỗi đơn vị đóng gói (đ)')).toHaveAttribute('readonly', '')
  await edit.getByRole('button', { name: 'Hủy' }).click()
  await card.getByRole('button', { name: 'Xóa Xóa thử có lịch sử' }).click()
  await expect(page.getByRole('dialog')).toContainText('không thể xóa vĩnh viễn')
  await expect(page.getByRole('button', { name: 'Ngừng sử dụng' })).toBeVisible()
})
