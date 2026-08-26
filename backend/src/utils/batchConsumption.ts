import { Prisma } from "@prisma/client";

type TxClient = Prisma.TransactionClient;

/**
 * Deducts `quantity` from a raw ingredient's batches in FEFO order
 * (soonest-expiring first; batches with no expiry are consumed last;
 * ties broken by oldest-received first). May span multiple batches if
 * the first one doesn't have enough remaining. Silently stops if total
 * available batch quantity is less than requested — batches are a
 * traceability layer on top of RawIngredient.stok, not the sole source
 * of truth yet, so this never blocks the caller's stock deduction even
 * if batch records happen to be out of sync (e.g. stock predating this
 * feature, with no batches at all).
 */
export async function consumeBatchesFefo(
  tx: TxClient,
  rawIngredientId: string,
  quantity: number
): Promise<void> {
  if (quantity <= 0) return;

  const batches = await tx.rawIngredientBatch.findMany({
    where: { rawIngredientId, quantityRemaining: { gt: 0 } },
    orderBy: [{ expiryDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
  });

  let remainingToConsume = quantity;
  for (const batch of batches) {
    if (remainingToConsume <= 0) break;
    const take = Math.min(batch.quantityRemaining, remainingToConsume);
    await tx.rawIngredientBatch.update({
      where: { id: batch.id },
      data: { quantityRemaining: batch.quantityRemaining - take },
    });
    remainingToConsume -= take;
  }
  // If remainingToConsume > 0 here, batch records are exhausted/out of
  // sync with RawIngredient.stok — intentionally not an error; batches
  // are an additive traceability layer, not yet the sole source of truth.
}
