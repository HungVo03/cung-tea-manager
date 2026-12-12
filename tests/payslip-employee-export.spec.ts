import { test, expect } from '@playwright/test'

test('nhân viên xuất phiếu cùng mẫu quản trị', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Nhân viên', exact: true }).click()
  await page.getByRole('link', { name: 'Ca làm', exact: true }).click()
  await page.getByRole('button', { name: 'Thu nhập' }).click()
  await page.getByRole('button', { name: 'Xuất PDF / PNG' }).click()
  const slip = page.getByRole('dialog', { name: 'Phiếu lương' })
  await expect(slip.getByText('An Nguyễn')).toBeVisible()
  await expect(slip.getByText('990.000', { exact: false }).first()).toBeVisible()
  const download = page.waitForEvent('download')
  await slip.getByRole('button', { name: 'Tải PNG' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/\.png$/)
  expect(await file.failure()).toBeNull()
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printCalled = 'yes'
    }
  })
  await slip.getByRole('button', { name: 'In / PDF' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-print-called', 'yes')
})
