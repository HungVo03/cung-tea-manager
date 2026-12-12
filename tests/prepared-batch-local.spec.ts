import { expect, test } from '@playwright/test'

test('tạo công thức 5 can một mẻ và nấu nhiều mẻ theo sản lượng', async ({ page, request }) => {
  const headers = { Authorization: 'Bearer demo-owner' }
  await request.post('/api/v1/demo-reset', { headers, data: {} })
  const raw = await request.post('/api/v1/catalog-create', {
    headers,
    data: {
      item: {
        name: 'Nguyên liệu kiểm thử mẻ',
        group: 'Kiểm thử',
        unit: 'kg',
        minimum: 0,
        active: true,
        itemType: 'RAW_MATERIAL',
      },
      openingReceipt: { qty: 20, unitPrice: 10000, docDate: '2026-12-12' },
    },
  })
  expect(raw.ok()).toBeTruthy()
  await page.addInitScript(() => sessionStorage.setItem('cung-tea-session', 'demo-owner'))
  await page.goto('/#stock/prepared')
  await page.getByRole('button', { name: 'Thêm mới', exact: true }).click()
  const create = page.getByRole('dialog', { name: 'Thêm thành phẩm' })
  await create.getByLabel('Tên thành phẩm').fill('Trà sữa kiểm thử mẻ')
  await create.getByLabel('Số thành phẩm từ 1 mẻ').fill('5')
  await create.getByLabel('Đơn vị', { exact: true }).fill('can')
  await create.getByRole('button', { name: 'Thêm nguyên liệu' }).click()
  await create.getByLabel('Chọn nguyên liệu 1').selectOption({ label: 'Nguyên liệu kiểm thử mẻ' })
  await create.getByLabel('Định lượng (kg)').fill('2')
  await create.getByRole('button', { name: 'Lưu thành phẩm' }).click()
  await expect(create).toBeHidden()
  const product = page.locator('article').filter({ hasText: 'Trà sữa kiểm thử mẻ' })
  await expect(product).toContainText('5 can/mẻ')
  await product.getByRole('button', { name: 'Nấu mẻ mới' }).click()
  const cook = page.getByRole('dialog', { name: 'Nấu thành phẩm' })
  await expect(cook.getByLabel('Sản lượng thực tế (can)')).toHaveValue('5')
  await cook.getByLabel('Sản lượng thực tế (can)').fill('4')
  await cook.getByLabel('Số mẻ').fill('2')
  await expect(cook.getByLabel('Sản lượng thực tế (can)')).toHaveValue('10')
  await expect(cook.getByLabel('Nguyên liệu kiểm thử mẻ thực dùng (kg)')).toHaveValue('4')
  await cook.getByRole('button', { name: 'Xác nhận sản xuất' }).click()
  await expect(cook).toBeHidden()
  await expect(product).toContainText('10 can')
})
