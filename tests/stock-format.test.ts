import { describe, expect, it } from 'vitest'
import { formatStockQty } from '../apps/web/src/features/inventory-v25'

describe('hiển thị số lượng tồn kho', () => {
  it('làm tròn tối đa hai chữ số thập phân', () => {
    expect(formatStockQty(190.55947136563876, 'Hũ')).toBe('190,56 Hũ')
    expect(formatStockQty(192, 'Hũ')).toBe('192 Hũ')
    expect(formatStockQty(1.5, 'Hũ')).toBe('1,5 Hũ')
    expect(formatStockQty(null, 'Hũ')).toBe('Chưa xác định tồn')
  })
})
