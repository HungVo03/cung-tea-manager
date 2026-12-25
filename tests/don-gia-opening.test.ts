import { describe, expect, it } from 'vitest'
import { latestPurchasePrices } from '../apps/web/src/features/stock-prices'

describe('giá nguyên liệu', () => {
  it('hiển thị đơn giá đã lưu trong tồn đầu khi chưa có phiếu nhập', () => {
    const prices = latestPurchasePrices({
      inventoryDocuments: [
        {
          id: 'opening',
          docType: 'OPENING_BALANCE',
          status: 'CONFIRMED',
          docDate: '2026-12-13',
          updatedAt: '2026-12-13',
        },
      ],
      inventoryMovements: [
        {
          itemId: 'rich',
          documentId: 'opening',
          movementType: 'OPENING_BALANCE',
          qtyDelta: 192,
          totalCost: 5640000,
        },
      ],
    } as never)
    expect(prices.get('rich')).toMatchObject({ qty: 192, total: 5640000, complete: true, origin: 'opening' })
  })
  it('ưu tiên phiếu nhập mới nhất và không nhầm giá trị không xác định thành 0', () => {
    const prices = latestPurchasePrices({
      inventoryDocuments: [
        {
          id: 'opening',
          docType: 'OPENING_BALANCE',
          status: 'CONFIRMED',
          docDate: '2026-12-01',
          updatedAt: '2026-12-01',
        },
        {
          id: 'receipt',
          docType: 'STOCK_IN',
          status: 'CONFIRMED',
          docDate: '2026-12-02',
          updatedAt: '2026-12-02',
        },
      ],
      inventoryMovements: [
        {
          itemId: 'rich',
          documentId: 'opening',
          movementType: 'OPENING_BALANCE',
          qtyDelta: 2,
          totalCost: 100,
        },
        { itemId: 'rich', documentId: 'receipt', movementType: 'STOCK_IN', qtyDelta: 2, totalCost: null },
      ],
    } as never)
    expect(prices.get('rich')).toMatchObject({ origin: 'receipt', complete: false })
  })
})
