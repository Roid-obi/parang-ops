/** How many base units (what `stok` is measured in) one purchase unit
 * holds. 1 for older items that are bought in their base unit. */
export function baseUnitsPerPurchaseUnit(item: { weightPerPack: number | null }): number {
  return item.weightPerPack && item.weightPerPack > 0 ? item.weightPerPack : 1;
}
