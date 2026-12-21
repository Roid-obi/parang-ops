import { PrepIngredientSourceType, Prisma } from "@prisma/client";
import { formatQuantity, PortalError } from "../utils/portal";
import { applyPrepLogInputEffect } from "../utils/prepLogStock";
import { comparableLowStockThreshold, derivePrepStockHealth, deriveStockStatus } from "../utils/stockStatus";

type Tx = Prisma.TransactionClient;

/** Part of a material line that came from one stock row. */
export interface Allocation {
  itemId: string;
  quantity: number;
  cost: number;
}

/** Below this, a leftover amount is floating-point noise. */
export const EPSILON = 1e-6;

const ID_FIELD = {
  RAW: "rawIngredientId",
  REPACKED: "packedStockId",
  PREP: "preparedIngredientId",
} as const;

async function refreshRawStatus(tx: Tx, id: string) {
  const raw = await tx.rawIngredient.findUniqueOrThrow({ where: { id } });
  const status = deriveStockStatus(
    raw.stok,
    raw.tanggalExpired,
    comparableLowStockThreshold(raw.lowStockThreshold, raw)
  );
  if (status !== raw.status) await tx.rawIngredient.update({ where: { id }, data: { status } });
}

/** The stock rows a material may come from, oldest pack first. */
async function stockRows(tx: Tx, sourceType: PrepIngredientSourceType, sourceId: string) {
  const select = { id: true, stok: true } as const;
  if (sourceType === "REPACKED") {
    return tx.packedStock.findMany({
      where: { repackedItemId: sourceId, stok: { gt: 0 } },
      orderBy: { packedAt: "asc" },
      select,
    });
  }
  const row =
    sourceType === "RAW"
      ? await tx.rawIngredient.findUnique({ where: { id: sourceId }, select })
      : await tx.preparedIngredient.findUnique({ where: { prepItemId: sourceId }, select });
  return row ? [row] : [];
}

interface MaterialRequest {
  sourceType: PrepIngredientSourceType;
  sourceId: string;
  name: string;
  unit: string;
  quantity: number;
}

export async function takeMaterial(tx: Tx, request: MaterialRequest): Promise<Allocation[]> {
  const { sourceType, sourceId, name, unit, quantity } = request;
  const rows = await stockRows(tx, sourceType, sourceId);
  const available = rows.reduce((sum, row) => sum + row.stok, 0);
  if (quantity > available + EPSILON) {
    throw new PortalError(
      `Stok ${name} tidak mencukupi: dibutuhkan ${formatQuantity(quantity)} ${unit}, ` +
        `tercatat ${formatQuantity(available)} ${unit}.`,
      409
    );
  }

  const allocations: Allocation[] = [];
  let needed = quantity;
  for (const row of rows) {
    if (needed <= EPSILON) break;
    const take = Math.min(needed, row.stok);
    const { totalRawCost } = await applyPrepLogInputEffect(tx, [
      { sourceType, [ID_FIELD[sourceType]]: row.id, quantity: take },
    ]);
    allocations.push({ itemId: row.id, quantity: take, cost: totalRawCost });
    needed -= take;
  }
  if (sourceType === "RAW") await refreshRawStatus(tx, sourceId);
  return allocations;
}

/** Cuts `quantity` off the end of the allocations, so the newest pack goes
 * back first. Costs follow in proportion and always add up. */
export function splitAllocations(allocations: Allocation[], quantity: number) {
  const kept = allocations.map((a) => ({ ...a }));
  const cut: Allocation[] = [];
  let left = quantity;
  while (left > EPSILON && kept.length > 0) {
    const last = kept[kept.length - 1];
    const take = Math.min(left, last.quantity);
    const isWhole = last.quantity - take <= EPSILON;
    const cost = isWhole ? last.cost : Math.round((last.cost * take) / last.quantity);
    cut.push({ itemId: last.itemId, quantity: take, cost });
    if (isWhole) {
      kept.pop();
    } else {
      last.quantity -= take;
      last.cost -= cost;
    }
    left -= take;
  }
  return { cut, kept };
}

export async function returnMaterial(
  tx: Tx,
  sourceType: PrepIngredientSourceType,
  allocations: Allocation[]
) {
  for (const { itemId, quantity, cost } of allocations) {
    if (sourceType === "RAW") {
      const raw = await tx.rawIngredient.findUniqueOrThrow({ where: { id: itemId } });
      await tx.rawIngredient.update({
        where: { id: itemId },
        data: { stok: raw.stok + quantity, hargaBeli: (raw.hargaBeli ?? 0) + cost },
      });
      await refreshRawStatus(tx, itemId);
    } else if (sourceType === "REPACKED") {
      await tx.packedStock.update({ where: { id: itemId }, data: { stok: { increment: quantity } } });
    } else {
      const prep = await tx.preparedIngredient.findUniqueOrThrow({ where: { id: itemId } });
      const stok = prep.stok + quantity;
      await tx.preparedIngredient.update({
        where: { id: itemId },
        data: {
          stok,
          totalCostBasis: prep.totalCostBasis + cost,
          status: derivePrepStockHealth(stok, prep.lowStockThreshold, prep.tanggalExpired),
        },
      });
    }
  }
}

export function totalOf(allocations: Allocation[]) {
  return allocations.reduce(
    (sum, a) => ({ quantity: sum.quantity + a.quantity, cost: sum.cost + a.cost }),
    { quantity: 0, cost: 0 }
  );
}
