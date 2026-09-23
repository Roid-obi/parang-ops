import { PackedStock } from "../types/packedStock";

/**
 * Cost per weightUnit (e.g. per gram) and per pack of a repacking run,
 * both derived from its sources' real purchase cost basis
 * (hargaBeli / stok — a repack doesn't re-price anything, it only
 * portions, or blends, the same purchased material) — not the Stock
 * List's planned reference price. Per-unit is what actually flows into
 * Prep Log and Product COGS downstream (mirrors packedStockCosts on the
 * backend); per-pack is the more intuitive "what's this pack worth".
 *
 * It's each source's live unit cost × its share of the pack, spread over
 * the pack's own weight — so it holds even when the pack unit differs
 * from its sources'. Null (shown as "—") until every source has
 * actually been purchased at least once.
 */
export function derivePackedStockCost(
  packedStock: PackedStock
): { perUnit: number; perPack: number } | null {
  const parts = packedStock.ingredients ?? [];

  if (parts.length > 0) {
    let perPack = 0;
    for (const part of parts) {
      const { hargaBeli, stok } = part.rawIngredient;
      if (!hargaBeli || !stok) return null;
      perPack += (hargaBeli / stok) * part.quantityPerPack;
    }
    const perUnit = packedStock.weightPerPack > 0 ? perPack / packedStock.weightPerPack : 0;
    return { perUnit, perPack };
  }

  const source = packedStock.sourceIngredient;
  if (!source?.hargaBeli || !source.stok) return null;
  const perUnit = source.hargaBeli / source.stok;
  return { perUnit, perPack: perUnit * packedStock.weightPerPack };
}

/** "Raw Material + Non-Raw Material / Coffee Beans + Syrup" — the
 * union of every source's Inventory Type and Category, so a blend isn't
 * labelled by its first ingredient alone. Falls back to the one source
 * for runs recorded before the composition snapshot existed. */
export function packedStockClassification(packedStock: PackedStock): string {
  const cats = packedStock.ingredients?.length
    ? packedStock.ingredients.map((p) => p.rawIngredient.inventoryCategory)
    : [packedStock.sourceIngredient?.inventoryCategory];
  const unique = (values: (string | undefined)[]) =>
    [...new Set(values.filter((v): v is string => Boolean(v)))].join(" + ");
  return (
    [unique(cats.map((c) => c?.inventoryType)), unique(cats.map((c) => c?.name))]
      .filter(Boolean)
      .join(" / ") || "—"
  );
}

/** "Arabica Bean + Indonesia Bean" for a blend, else the one source. */
export function packedStockSourceName(packedStock: PackedStock): string {
  const parts = packedStock.ingredients ?? [];
  if (parts.length > 1) return parts.map((p) => p.rawIngredient.namaBahan).join(" + ");
  return packedStock.sourceIngredient?.namaBahan || "—";
}
