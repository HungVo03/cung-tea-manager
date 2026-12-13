type StockUnit = { unit: string; displayUnit?: string | null; conversionFactor?: number | null }

function stockFactor(item: StockUnit): number {
  return item.displayUnit &&
    item.displayUnit !== item.unit &&
    item.conversionFactor &&
    item.conversionFactor > 0
    ? item.conversionFactor
    : 1
}
export function stockUnit(item: StockUnit): string {
  return item.displayUnit && item.conversionFactor && item.conversionFactor > 0 ? item.displayUnit : item.unit
}
export function displayStockQty(qty: number, item: StockUnit): number {
  return qty / stockFactor(item)
}
export function stockQuantityPair(qty: number | null | undefined, item: StockUnit) {
  return qty == null ? { pack: null, base: null } : { pack: displayStockQty(qty, item), base: qty }
}
export function stockToBaseQty(qty: number, item: StockUnit): number {
  return qty * stockFactor(item)
}
export function stockUnitPrice(price: number, item: StockUnit): number {
  return price * stockFactor(item)
}

export function normalizeBaseUnit(unit: string, factor: number): { unit: string; factor: number } {
  const value = unit.trim().toLocaleLowerCase('vi')
  if (value === 'kg' || value === 'kilogram') return { unit: 'gr', factor: factor * 1000 }
  if (value === 'l' || value === 'lít' || value === 'lit' || value === 'litter' || value === 'liter')
    return { unit: 'ml', factor: factor * 1000 }
  return { unit, factor }
}
