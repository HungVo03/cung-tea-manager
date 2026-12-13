import type { Workspace } from '../../../../packages/contracts/src/index'

export function latestPurchasePrices(data: Pick<Workspace, 'inventoryDocuments' | 'inventoryMovements'>) {
  const receipts = new Map(
    (data.inventoryDocuments ?? [])
      .filter(
        (doc) =>
          (doc.docType === 'STOCK_IN' || doc.docType === 'OPENING_BALANCE') && doc.status === 'CONFIRMED',
      )
      .map((doc) => [doc.id, { key: `${doc.docDate}:${doc.updatedAt}:${doc.id}`, type: doc.docType }]),
  )
  const prices = new Map<
    string,
    { receipt: string; qty: number; total: number; complete: boolean; origin: 'opening' | 'receipt' }
  >()
  for (const movement of data.inventoryMovements ?? []) {
    const doc = receipts.get(movement.documentId ?? '')
    if (!doc || movement.movementType !== doc.type || movement.qtyDelta <= 0) continue
    const previous = prices.get(movement.itemId)
    if (previous && previous.receipt > doc.key) continue
    const price =
      previous?.receipt === doc.key
        ? previous
        : {
            receipt: doc.key,
            qty: 0,
            total: 0,
            complete: true,
            origin: doc.type === 'OPENING_BALANCE' ? ('opening' as const) : ('receipt' as const),
          }
    price.qty += movement.qtyDelta
    price.total += movement.totalCost ?? 0
    price.complete &&= movement.totalCost != null
    prices.set(movement.itemId, price)
  }
  return prices
}
