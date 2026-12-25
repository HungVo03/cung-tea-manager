import { describe, expect, it } from 'vitest'
import {
  displayStockQty,
  stockToBaseQty,
  stockUnit,
  stockUnitPrice,
} from '../apps/web/src/features/stock-unit'

describe('đơn vị đóng gói của tồn kho', () => {
  const item = { unit: 'gr', displayUnit: 'Hũ', conversionFactor: 454 }
  it('hiển thị số lượng theo hũ nhưng tính toán theo gram', () => {
    expect(stockUnit(item)).toBe('Hũ')
    expect(displayStockQty(87168, item)).toBe(192)
    expect(stockToBaseQty(1.5, item)).toBe(681)
    expect(stockUnitPrice(29375 / 454, item)).toBeCloseTo(29375)
  })
  it('giữ đơn vị cơ sở nếu không có quy cách hợp lệ', () => {
    const unpacked = { unit: 'ml', displayUnit: '', conversionFactor: 0 }
    expect(stockUnit(unpacked)).toBe('ml')
    expect(displayStockQty(12, unpacked)).toBe(12)
    expect(stockToBaseQty(1.5, unpacked)).toBe(1.5)
  })
})
