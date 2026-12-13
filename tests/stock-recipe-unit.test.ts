import { describe, expect, it } from 'vitest'
import { normalizeBaseUnit } from '../apps/web/src/features/stock-unit'

describe('quy đổi đơn giá pha chế', () => {
  it('quy đổi kg và lít thành gram và ml', () => {
    expect(normalizeBaseUnit('kg', 1)).toEqual({ unit: 'gr', factor: 1000 })
    expect(normalizeBaseUnit('lít', 2)).toEqual({ unit: 'ml', factor: 2000 })
    expect(normalizeBaseUnit('gr', 454)).toEqual({ unit: 'gr', factor: 454 })
  })
})
