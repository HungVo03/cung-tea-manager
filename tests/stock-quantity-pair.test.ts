import { describe, expect, it } from 'vitest'
import { stockQuantityPair } from '../apps/web/src/features/stock-unit'

describe('số lượng đóng gói và quy đổi', () => {
  it('dùng cùng số khả dụng cho cả hai đơn vị', () => {
    expect(stockQuantityPair(908, { unit: 'gr', displayUnit: 'Hũ', conversionFactor: 454 })).toEqual({ pack: 2, base: 908 })
    expect(stockQuantityPair(null, { unit: 'gr', displayUnit: 'Hũ', conversionFactor: 454 })).toEqual({ pack: null, base: null })
  })
})
