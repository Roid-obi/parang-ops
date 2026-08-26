import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import { applyPrepLogInputEffect, applyPreparedIngredientYield } from "../utils/prepLogStock";
import { derivePrepStockHealth } from "../utils/stockStatus";

/**
 * Every Prep Log batch of the same recipe tops up ONE stock pool, found
 * by prepItemId rather than by name — a rename of the recipe can't
 * silently fork the pool in two the way the old name-matching could.
 * Takes a transaction client so the possible create is part of the
 * same atomic write as the rest of createPrepLog.
 */
async function findOrCreatePrepStock(
  tx: Prisma.TransactionClient,
  prepItem: { id: string; name: string },
  satuan: string
) {
  const existing = await tx.preparedIngredient.findUnique({
    where: { prepItemId: prepItem.id },
  });
  if (existing) return existing;

  return tx.preparedIngredient.create({
    data: {
      prepItemId: prepItem.id,
      name: prepItem.name,
      satuan,
      yieldRatio: 1,
      costGroup: "SYRUPS_INGREDIENTS",
      lowStockThreshold: 2,
      stok: 0,
      totalCostBasis: 0,
      status: derivePrepStockHealth(0, 2, null),
    },
  });
}

/**
 * A Prep Item's ingredient list names REPACKED ITEMS (definitions),
 * but stock lives on PackedStock (the individual runs) — so one pack of
 * each ingredient is drawn from that item's batches oldest-first.
 * Returns the {packedStockId, quantity} pairs applyPrepLogInputEffect
 * expects, or throws with a readable message if a batch can't cover it.
 *
 * ponytail: FIFO by packedAt with no batch-picking UI. If someone needs
 * to consume a specific batch, that's a picker on the modal, not a
 * change here.
 */
async function resolveInputPacks(
  tx: Prisma.TransactionClient,
  repackedItemIds: { id: string; name: string }[]
) {
  const inputs: { packedStockId: string; quantity: number }[] = [];

  for (const item of repackedItemIds) {
    const batches = await tx.packedStock.findMany({
      where: { repackedItemId: item.id, stok: { gt: 0 } },
      orderBy: { packedAt: "asc" },
    });

    // One pack of the ingredient per batch of the recipe — the Add Prep
    // Logs modal has no per-ingredient quantity field, matching
    // PrepItemIngredient's own "one line = one pack" rule.
    let needed = 1;
    for (const batch of batches) {
      if (needed <= 0) break;
      const take = Math.min(needed, batch.stok);
      inputs.push({ packedStockId: batch.id, quantity: take });
      needed -= take;
    }

    if (needed > 0) {
      throw new Error(
        `Not enough repacked stock for "${item.name}" — need 1 pack, short by ${needed}. Record a repacking run on Repacked Stock first.`
      );
    }
  }

  return inputs;
}

const logInclude = {
  ingredients: {
    include: {
      packedStock: {
        select: {
          id: true,
          packName: true,
          weightPerPack: true,
          weightUnit: true,
          sourceIngredient: { select: { id: true, namaBahan: true } },
        },
      },
    },
  },
  preparedIngredient: { select: { id: true, name: true, satuan: true, stok: true } },
  prepItem: {
    select: {
      id: true,
      name: true,
      prepCategory: { select: { id: true, name: true } },
    },
  },
} as const;

function serializeLog(log: any) {
  return {
    id: log.id,
    preparedIngredientId: log.preparedIngredientId,
    prepItemId: log.prepItemId,
    prepItemName: log.prepItem?.name ?? log.outputName,
    prepCategoryId: log.prepItem?.prepCategory?.id ?? null,
    prepCategoryName: log.prepItem?.prepCategory?.name ?? null,
    outputName: log.outputName,
    outputUnit: log.outputUnit,
    totalOutputQuantity: log.totalOutputQuantity,
    assignedStaff: log.assignedStaff,
    status: log.status,
    createdAt: log.createdAt,
    updatedAt: log.updatedAt,
    ingredients: log.ingredients.map((li: any) => ({
      id: li.id,
      packedStockId: li.packedStockId,
      packName: li.packedStock.packName,
      namaBahan: li.packedStock.sourceIngredient.namaBahan,
      quantity: li.quantity, // packs
      weightPerPack: li.packedStock.weightPerPack,
      weightUnit: li.packedStock.weightUnit,
      costAtUse: li.costAtUse,
    })),
  };
}

/**
 * GET /api/prep-logs
 * ?search= matches prep item name or the staff who prepped it.
 * ?prepItemId= / ?prepCategoryId= back the page's Filter panel and the
 * per-item history on a Prep Item's detail modal.
 * ?loggedFrom=&loggedTo= filters by createdAt.
 */
export async function getPrepLogs(req: Request, res: Response) {
  try {
    const search = (req.query.search as string) ?? "";
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "20", 10);
    const { prepItemId, prepCategoryId, preparedIngredientId, loggedFrom, loggedTo } =
      req.query as Record<string, string | undefined>;

    const and: Prisma.PreparationLogWhereInput[] = [];
    if (search) {
      and.push({
        OR: [
          { outputName: { contains: search, mode: "insensitive" } },
          { assignedStaff: { contains: search, mode: "insensitive" } },
        ],
      });
    }
    if (prepItemId) and.push({ prepItemId });
    if (prepCategoryId) and.push({ prepItem: { prepCategoryId } });
    if (preparedIngredientId) and.push({ preparedIngredientId });
    if (loggedFrom || loggedTo) {
      and.push({
        createdAt: {
          ...(loggedFrom ? { gte: new Date(loggedFrom) } : {}),
          ...(loggedTo ? { lte: new Date(loggedTo) } : {}),
        },
      });
    }
    const where = and.length ? { AND: and } : {};

    const [items, total] = await Promise.all([
      prisma.preparationLog.findMany({
        where,
        include: logInclude,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.preparationLog.count({ where }),
    ]);

    res.json({
      items: items.map(serializeLog),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getPrepLogs error:", error);
    res.status(500).json({ message: "Failed to fetch preparation logs" });
  }
}

/** GET /api/prep-logs/:id */
export async function getPrepLogById(req: Request, res: Response) {
  try {
    const log = await prisma.preparationLog.findUnique({
      where: { id: req.params.id },
      include: logInclude,
    });
    if (!log) return res.status(404).json({ message: "Preparation log not found" });
    res.json(serializeLog(log));
  } catch (error) {
    console.error("getPrepLogById error:", error);
    res.status(500).json({ message: "Failed to fetch preparation log" });
  }
}

/**
 * POST /api/prep-logs
 * Body: { prepItemId, assignedStaff, preparedAt? }
 *
 * One production batch of a Master Data › Prep Items recipe. Everything
 * else is derived from that recipe: which repacked items to consume
 * (one pack each), how much output it yields (the recipe's own summed
 * output qty), and in what unit. The two inventory rules still hold —
 * the Deduction Rule (input packs decremented at current prices) and
 * the Yield Conversion Rule (output plus the pack cost consumed is
 * credited onto the recipe's own stock pool at weighted-average cost).
 */
export async function createPrepLog(req: Request, res: Response) {
  try {
    const { prepItemId, assignedStaff, preparedAt } = req.body;

    if (!prepItemId) return res.status(400).json({ message: "prepItemId is required" });
    if (!assignedStaff) return res.status(400).json({ message: "assignedStaff is required" });

    const prepItem = await prisma.prepItem.findUnique({
      where: { id: prepItemId },
      include: {
        ingredients: {
          include: {
            repackedItem: {
              select: {
                id: true,
                name: true,
                packSize: true,
                sourceIngredient: { select: { satuan: true } },
              },
            },
          },
        },
      },
    });
    if (!prepItem) return res.status(404).json({ message: "Prep item not found" });
    if (prepItem.status === "INACTIVE") {
      return res.status(400).json({
        message: `"${prepItem.name}" is inactive — reactivate it on Master Data › Prep Items before logging a batch.`,
      });
    }
    if (prepItem.ingredients.length === 0) {
      return res.status(400).json({ message: `"${prepItem.name}" has no ingredients defined.` });
    }

    // Output is the recipe's own total — same derivation the Prep Items
    // page shows, never re-entered here.
    const outputQty = prepItem.ingredients.reduce((sum, l) => sum + l.repackedItem.packSize, 0);
    const outputUnit = prepItem.ingredients[0].repackedItem.sourceIngredient.satuan;
    const preparedAtDate = preparedAt ? new Date(preparedAt) : new Date();

    const log = await prisma.$transaction(async (tx) => {
      const inputs = await resolveInputPacks(
        tx,
        prepItem.ingredients.map((l) => ({ id: l.repackedItem.id, name: l.repackedItem.name }))
      );

      const prepStock = await findOrCreatePrepStock(tx, prepItem, outputUnit);

      const { totalRawCost, breakdown, primarySourceIngredient } = await applyPrepLogInputEffect(
        tx,
        inputs,
        1
      );
      const costByPackedStockId = new Map(breakdown.map((b) => [b.packedStockId, b.costAtUse]));
      await applyPreparedIngredientYield(tx, prepStock.id, outputQty, totalRawCost, 1);

      const created = await tx.preparationLog.create({
        data: {
          prepItemId: prepItem.id,
          preparedIngredientId: prepStock.id,
          outputName: prepItem.name,
          stockCategory: primarySourceIngredient?.stockCategory ?? null,
          subKategori: primarySourceIngredient?.subKategori ?? null,
          totalOutputQuantity: outputQty,
          outputUnit,
          assignedStaff,
          status: "TERVERIFIKASI",
          createdAt: preparedAtDate,
          ingredients: {
            create: inputs.map((row) => ({
              packedStockId: row.packedStockId,
              quantity: row.quantity,
              costAtUse: costByPackedStockId.get(row.packedStockId) ?? 0,
            })),
          },
        },
        include: logInclude,
      });

      // The card mirrors its most recent batch.
      await tx.preparedIngredient.update({
        where: { id: prepStock.id },
        data: {
          name: prepItem.name,
          satuan: outputUnit,
          stockCategory: primarySourceIngredient?.stockCategory ?? null,
          subKategori: primarySourceIngredient?.subKategori ?? null,
          assignedStaff,
          lastLoggedAt: created.createdAt,
        },
      });

      return created;
    });

    res.status(201).json(serializeLog(log));
  } catch (error) {
    console.error("createPrepLog error:", error);
    res.status(400).json({
      message: error instanceof Error ? error.message : "Failed to create preparation log",
    });
  }
}

/**
 * DELETE /api/prep-logs/:id
 * Reverses the batch's full effect on both pools before deleting it.
 *
 * There's deliberately no PUT: a batch is a production event, and every
 * field on it is now derived from its recipe, so there's nothing left
 * to edit — a mis-logged batch gets deleted and re-logged.
 */
export async function deletePrepLog(req: Request, res: Response) {
  try {
    const existing = await prisma.preparationLog.findUnique({
      where: { id: req.params.id },
      include: logInclude,
    });
    if (!existing) return res.status(404).json({ message: "Preparation log not found" });

    await prisma.$transaction(async (tx) => {
      const oldInputs = existing.ingredients.map((li) => ({
        packedStockId: li.packedStockId,
        quantity: li.quantity,
      }));
      const { totalRawCost } = await applyPrepLogInputEffect(tx, oldInputs, -1);
      await applyPreparedIngredientYield(
        tx,
        existing.preparedIngredientId,
        existing.totalOutputQuantity,
        totalRawCost,
        -1
      );
      await tx.preparationLog.delete({ where: { id: existing.id } });
    });

    res.status(204).send();
  } catch (error) {
    console.error("deletePrepLog error:", error);
    res.status(500).json({ message: "Failed to delete preparation log" });
  }
}
