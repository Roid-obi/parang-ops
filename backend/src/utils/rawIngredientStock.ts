import { Prisma, StockEventType } from "@prisma/client";
import { deriveStockStatus, comparableLowStockThreshold } from "./stockStatus";
import { unitCostOf } from "./recipeCost";

type TxClient = Prisma.TransactionClient;

/**
 * Records the PURCHASE events of one purchase: new stock arriving at a
 * known price. Each line's `quantity` and `totalPrice` are added directly
 * onto `stok`/`hargaBeli` — the same weighted-average mechanic used for
 * PreparedIngredient.totalCostBasis, so unitCostOf() (hargaBeli / stok)
 * keeps tracking a running average unit cost as purchases at
 * different prices accumulate.
 *
 * Takes all lines at once so a long purchase costs one read and one event
 * insert in total, not per line.
 */
export async function applyPurchase(
  tx: TxClient,
  lines: { rawIngredientId: string; quantity: number; totalPrice: number }[],
  params: { purchasedBy: string; purchasedAt: Date; supplier: string }
) {
  const { purchasedBy, purchasedAt, supplier } = params;

  // The same item can be on two lines (e.g. at two prices).
  const added = new Map<string, { quantity: number; totalPrice: number }>();
  for (const line of lines) {
    const sum = added.get(line.rawIngredientId) ?? { quantity: 0, totalPrice: 0 };
    sum.quantity += line.quantity;
    sum.totalPrice += line.totalPrice;
    added.set(line.rawIngredientId, sum);
  }

  const ingredients = await tx.rawIngredient.findMany({ where: { id: { in: [...added.keys()] } } });
  if (ingredients.length !== added.size) throw new Error("Ingredient not found");

  for (const ingredient of ingredients) {
    const { quantity, totalPrice } = added.get(ingredient.id)!;
    const stok = ingredient.stok + quantity;
    await tx.rawIngredient.update({
      where: { id: ingredient.id },
      data: {
        stok,
        hargaBeli: (ingredient.hargaBeli ?? 0) + totalPrice,
        tanggalBeli: purchasedAt,
        dibeliOleh: purchasedBy,
        supplier,
        status: deriveStockStatus(
          stok,
          ingredient.tanggalExpired,
          comparableLowStockThreshold(ingredient.lowStockThreshold, ingredient)
        ),
      },
    });
  }

  await tx.rawIngredientStockEvent.createMany({
    data: lines.map((line) => ({
      rawIngredientId: line.rawIngredientId,
      type: StockEventType.PURCHASE,
      quantityDelta: line.quantity,
      costDelta: line.totalPrice,
      note: `Purchase from ${supplier}`,
      recordedBy: purchasedBy,
      createdAt: purchasedAt,
    })),
  });
}

/**
 * Records an ADJUSTMENT event: an explicit manual correction (e.g. a
 * stock count found a discrepancy). `quantityDelta` can be positive
 * (found more than recorded) or negative (found less). There's no
 * independently-known price for a "found"/"missing" quantity, so the
 * cost delta is valued at the ingredient's *current* weighted-average
 * unit cost — this keeps that average unchanged by the adjustment
 * itself, only the total stock/value shifts.
 */
export async function applyAdjustment(
  tx: TxClient,
  rawIngredientId: string,
  params: { quantityDelta: number; recordedBy: string; note?: string }
) {
  const ingredient = await tx.rawIngredient.findUnique({ where: { id: rawIngredientId } });
  if (!ingredient) throw new Error("Ingredient not found");

  // Stock can't go below 0, and the event records what really changed.
  const quantityDelta = Math.max(-ingredient.stok, params.quantityDelta);
  const costDelta = Math.round(unitCostOf(ingredient) * quantityDelta);

  const newStok = ingredient.stok + quantityDelta;
  const newHargaBeli = Math.max(0, (ingredient.hargaBeli ?? 0) + costDelta);
  const newStatus = deriveStockStatus(
    newStok,
    ingredient.tanggalExpired,
    comparableLowStockThreshold(ingredient.lowStockThreshold, ingredient)
  );

  const [updated] = await Promise.all([
    tx.rawIngredient.update({
      where: { id: rawIngredientId },
      data: { stok: newStok, hargaBeli: newHargaBeli, status: newStatus },
    }),
    tx.rawIngredientStockEvent.create({
      data: {
        rawIngredientId,
        type: StockEventType.ADJUSTMENT,
        quantityDelta,
        costDelta,
        note: params.note || null,
        recordedBy: params.recordedBy,
      },
    }),
  ]);

  return updated;
}
