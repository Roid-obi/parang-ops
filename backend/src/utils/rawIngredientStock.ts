import { Prisma, StockEventType } from "@prisma/client";
import { deriveStockStatus, comparableLowStockThreshold } from "./stockStatus";
import { unitCostOf } from "./recipeCost";

type TxClient = Prisma.TransactionClient;

/**
 * Records a PURCHASE event: a new batch of stock arriving at a known
 * price. Both `quantity` and `totalPrice` are added directly onto
 * `stok`/`hargaBeli` — the same weighted-average mechanic used for
 * PreparedIngredient.totalCostBasis, so unitCostOf() (hargaBeli / stok)
 * keeps tracking a running average unit cost as purchases at
 * different prices accumulate.
 */
export async function applyPurchase(
  tx: TxClient,
  rawIngredientId: string,
  params: {
    quantity: number;
    totalPrice: number;
    purchasedBy: string;
    note?: string;
    /** Defaults to now — the batch Purchase flow (Stock Purchase page)
     * passes through the user-entered "Date Purchased" instead. */
    purchasedAt?: Date;
    /** Set alongside a batch Purchase so the ingredient's "last
     * supplier" reflects it — the single-item Record Purchase flow
     * leaves this undefined and the ingredient's existing supplier
     * is left untouched. */
    supplier?: string;
  }
) {
  const ingredient = await tx.rawIngredient.findUnique({ where: { id: rawIngredientId } });
  if (!ingredient) throw new Error("Ingredient not found");

  const newStok = ingredient.stok + params.quantity;
  const newHargaBeli = (ingredient.hargaBeli ?? 0) + params.totalPrice;
  const purchasedAt = params.purchasedAt ?? new Date();
  const newStatus = deriveStockStatus(
    newStok,
    ingredient.tanggalExpired,
    comparableLowStockThreshold(ingredient.lowStockThreshold, ingredient)
  );

  const [updated] = await Promise.all([
    tx.rawIngredient.update({
      where: { id: rawIngredientId },
      data: {
        stok: newStok,
        hargaBeli: newHargaBeli,
        tanggalBeli: purchasedAt,
        dibeliOleh: params.purchasedBy,
        supplier: params.supplier ?? ingredient.supplier,
        status: newStatus,
      },
    }),
    tx.rawIngredientStockEvent.create({
      data: {
        rawIngredientId,
        type: StockEventType.PURCHASE,
        quantityDelta: params.quantity,
        costDelta: params.totalPrice,
        note: params.note || null,
        recordedBy: params.purchasedBy,
        createdAt: purchasedAt,
      },
    }),
  ]);

  return updated;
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

  const currentUnitCost = unitCostOf(ingredient);
  const costDelta = Math.round(currentUnitCost * params.quantityDelta);

  const newStok = Math.max(0, ingredient.stok + params.quantityDelta);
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
        quantityDelta: params.quantityDelta,
        costDelta,
        note: params.note || null,
        recordedBy: params.recordedBy,
      },
    }),
  ]);

  return updated;
}
