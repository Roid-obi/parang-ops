import { Prisma, PrismaClient } from "@prisma/client";
import { prepItemCosts, PrepItemCosts, REPACK_COMPOSITION_COST_SELECT } from "./costing";

type Db = PrismaClient | Prisma.TransactionClient;
type NestedCost = Pick<PrepItemCosts, "costPerBaseUnit" | "referenceCostPerBaseUnit">;

const STOCK_COST_FIELDS = {
  satuan: true,
  stok: true,
  pricePerUnit: true,
  planningUnit: true,
  weightPerPack: true,
  hargaBeli: true,
} as const;

/** Everything prepItemCosts needs, for every Prep Item at once. */
const COST_TREE_SELECT = {
  id: true,
  expectedOutputQty: true,
  ingredients: {
    select: {
      sourceType: true,
      quantity: true,
      sourcePrepItemId: true,
      repackedItem: {
        select: {
          packSize: true,
          sourceIngredient: { select: STOCK_COST_FIELDS },
          ingredients: REPACK_COMPOSITION_COST_SELECT,
        },
      },
      rawIngredient: { select: STOCK_COST_FIELDS },
    },
  },
} as const;

function isPrepLine(line: any) {
  return line?.sourceType === "PREP" && Boolean(line.sourcePrepItemId);
}

/**
 * Prisma includes have a fixed depth, so a Prep Item that uses a Prep
 * Item that uses another Prep Item can't be costed from one query. This
 * loads every recipe once, costs the whole tree in memory (memoised,
 * cycle-safe), and writes the per-base-unit figures onto each PREP line
 * of `roots` as `sourcePrepItemCosts` — which prepItemCosts reads.
 *
 * Mutates `roots` in place. Skips the query entirely when no root has a
 * PREP line, so recipes without nesting cost nothing extra.
 */
export async function attachNestedPrepCosts(db: Db, roots: any[]): Promise<void> {
  const lines = roots.flatMap((r) => (r?.ingredients ?? []).filter(isPrepLine));
  if (lines.length === 0) return;

  const all = await db.prepItem.findMany({ select: COST_TREE_SELECT });
  const byId = new Map<string, any>(all.map((p) => [p.id, p]));
  const memo = new Map<string, NestedCost>();
  const inProgress = new Set<string>();
  const zero: NestedCost = { costPerBaseUnit: 0, referenceCostPerBaseUnit: 0 };

  const costOf = (id: string): NestedCost => {
    const cached = memo.get(id);
    if (cached) return cached;
    const item = byId.get(id);
    // A cycle is blocked on save, but never loop forever on bad data.
    if (!item || inProgress.has(id)) return zero;

    inProgress.add(id);
    for (const line of item.ingredients) {
      if (isPrepLine(line)) line.sourcePrepItemCosts = costOf(line.sourcePrepItemId);
    }
    const c = prepItemCosts(item);
    inProgress.delete(id);

    const result = { costPerBaseUnit: c.costPerBaseUnit, referenceCostPerBaseUnit: c.referenceCostPerBaseUnit };
    memo.set(id, result);
    return result;
  };

  for (const line of lines) line.sourcePrepItemCosts = costOf(line.sourcePrepItemId);
}

/** Rp per base unit of a Prep Item, from its recipe at Stock List purchase
 * prices — the same figure the Products page shows. */
export async function plannedPrepUnitCost(db: Db, prepItemId: string): Promise<number> {
  const item = await db.prepItem.findUnique({ where: { id: prepItemId }, select: COST_TREE_SELECT });
  if (!item) return 0;
  await attachNestedPrepCosts(db, [item]);
  return prepItemCosts(item).referenceCostPerBaseUnit;
}
