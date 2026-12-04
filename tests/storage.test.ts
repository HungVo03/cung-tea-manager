import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { fileRepository } from '../apps/api/src/demo'
import { xlsx } from '../apps/api/src/excel'
import type { ApiResult, Tables } from '../packages/contracts/src/index'

it('đọc lại thay đổi sau khi mở lại kho dữ liệu demo', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'cung-tea-tests-'))
  try {
    const path = join(temp, 'store.json')
    const headers = { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' }
    const first = createApi({ repository: fileRepository(path), mode: 'demo' })
    const created = await first.request('/api/v1/ingredients', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Trà thử lưu trữ', group: 'Trà', unit: 'kg', minimum: 1, active: true }),
    })
    expect(created.status).toBe(200)
    const reopened = createApi({ repository: fileRepository(path), mode: 'demo' })
    const response = await reopened.request('/api/v1/ingredients?limit=100', { headers })
    const result = (await response.json()) as ApiResult<{ items: Tables['Ingredients'] }>
    expect('data' in result && result.data.items.some((item) => item.name === 'Trà thử lưu trữ')).toBe(true)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})

it('giữ chuỗi an toàn và số tiền dạng số trong tệp Excel', () => {
  const file = unzipSync(
    xlsx([
      {
        name: 'Báo cáo',
        rows: [
          ['Dữ liệu', 'Giá trị'],
          ['=1+2 & trà', 25000],
        ],
      },
    ]),
  )
  const xml = strFromU8(file['xl/worksheets/sheet1.xml'])
  expect(xml).toContain('=1+2 &amp; trà')
  expect(xml).toContain('<v>25000</v>')
  expect(xml).not.toContain('<f>')
})
