import { test, expect } from '@playwright/test'

test('tồn và ngưỡng đóng gói được quy đổi khi điều chỉnh', async ({ page, request }) => {
  const headers = { Authorization: 'Bearer demo-owner' }
  await request.post('/api/v1/demo-reset', { headers, data: {} })
  const created = await request.post('/api/v1/catalog-create', {
    headers,
    data: {
      item: {
        name: 'Kem thử quy đổi',
        group: 'Thử',
        unit: 'gr',
        displayUnit: 'Hũ',
        conversionFactor: 454,
        minimum: 454,
        active: true,
        itemType: 'RAW_MATERIAL',
      },
      openingReceipt: { qty: 2, unitPrice: 29375, docDate: '2026-12-13' },
    },
  })
  expect(created.ok()).toBeTruthy()
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#stock/raw')
  await page.getByRole('searchbox', { name: 'Tìm nguyên liệu' }).fill('Kem thử quy đổi')
  const card = page.locator('article').filter({ hasText: 'Kem thử quy đổi' })
  await expect(card).toContainText('2 Hũ / 2 Hũ')
  await expect(card).toContainText('1 Hũ /')
  await card.getByRole('button', { name: 'Sửa', exact: true }).click()
  const edit = page.getByRole('dialog', { name: 'Sửa nguyên liệu' })
  await expect(edit.getByLabel('Tồn tối thiểu (Hũ)')).toHaveValue('1')
  await edit.getByLabel('Tồn tối thiểu (Hũ)').fill('2')
  await edit.getByRole('button', { name: 'Lưu nguyên liệu' }).click()
  await expect(edit).toBeHidden()
  await expect(card).toContainText('2 Hũ /')
  await card.getByRole('button', { name: 'Điều chỉnh tồn' }).click()
  const dialog = page.getByRole('dialog', { name: 'Điều chỉnh tồn kho' })
  await dialog.getByLabel('Số lượng (Hũ)').fill('1')
  await expect(dialog).toContainText('Sau 3 Hũ')
  await dialog.getByRole('button', { name: 'Xác nhận điều chỉnh' }).click()
  await expect(dialog).toBeHidden()
  await expect(card).toContainText('3 Hũ / 3 Hũ')
  const response = await request.get('/api/v1/workspace', { headers })
  const body = await response.json()
  const item = body.data.ingredients.find((x: { name: string }) => x.name === 'Kem thử quy đổi')
  expect(item.onHandQty).toBe(1362)
  expect(item.minimum).toBe(908)
})

test('tự đổi kg ra gr để tính đơn giá pha chế', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#stock/raw')
  await page.getByRole('button', { name: 'Thêm mới' }).click()
  const dialog = page.getByRole('dialog', { name: 'Thêm nguyên liệu' })
  await dialog.getByLabel('Đơn vị cơ sở').fill('kg')
  await dialog.getByLabel('Đơn vị đóng gói', { exact: true }).click()
  await expect(dialog.getByLabel('Đơn vị cơ sở')).toHaveValue('gr')
  await expect(dialog.getByLabel('Định lượng mỗi gói')).toHaveValue('1000')
  await dialog.getByLabel('Giá nhập mỗi đơn vị đóng gói (đ)').fill('100000')
  await expect(dialog).toContainText('100 đ/gr')
})
