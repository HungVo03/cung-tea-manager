import { describe, expect, it } from 'vitest'
import { settingsInput } from '../packages/contracts/src/index'

describe('mẫu phiếu lương', () => {
  it('kiểm tra màu, trường hiển thị và giới hạn ghi chú', () => {
    const schema = settingsInput.shape.payslipTemplate
    const value = {
      showBrand: true,
      color: 'green',
      style: 'modern',
      showHours: true,
      showBonus: true,
      showAllowance: true,
      showAdvances: true,
      footer: 'Cảm ơn',
    }
    expect(schema.parse(value)).toEqual(value)
    expect(schema.safeParse({ ...value, color: 'unknown' }).success).toBe(false)
    expect(schema.safeParse({ ...value, footer: 'x'.repeat(501) }).success).toBe(false)
  })
})
