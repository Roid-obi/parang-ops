import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import { stockTransaction } from "../utils/stockLock";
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
async function resolveInputs(
  tx: Prisma.TransactionClient,
  ingredients: any[],
  multiplier = 1
) {
  const inputs: {
    sourceType: "REPACKED" | "RAW" | "PREP";
    packedStockId?: string;
    rawIngredientId?: string;
    preparedIngredientId?: string;
    quantity: number;
  }[] = [];

  for (const item of ingredients) {
    if (item.sourceType === "RAW" || (!item.repackedItem && !item.sourcePrepItem && item.rawIngredient)) {
      const raw = item.rawIngredient;
      const needed = (item.quantity ?? 1) * multiplier;
      const current = await tx.rawIngredient.findUnique({
        where: { id: raw.id },
        select: { id: true, namaBahan: true, satuan: true, stok: true },
      });
      if (!current || current.stok < needed) {
        throw new Error(
          `Not enough stock for "${raw.namaBahan}" — need ${needed} ${raw.satuan}, currently on hand: ${current?.stok ?? 0} ${raw.satuan}.`
        );
      }
      inputs.push({
        sourceType: "RAW",
        rawIngredientId: raw.id,
        quantity: needed,
      });
    } else if (item.sourceType === "PREP" || item.sourcePrepItem) {
      const prep = item.sourcePrepItem;
      const needed = (item.quantity ?? 1) * multiplier;
      const current = await tx.preparedIngredient.findUnique({
        where: { prepItemId: prep.id },
        select: { id: true, name: true, satuan: true, stok: true },
      });
      if (!current || current.stok < needed) {
        throw new Error(
          `Not enough prep stock for "${prep.name}" — need ${needed} ${current?.satuan ?? prep.expectedOutputUnit ?? "unit"}, currently on hand: ${current?.stok ?? 0} ${current?.satuan ?? prep.expectedOutputUnit ?? "unit"}. Log a batch for "${prep.name}" first.`
        );
      }
      inputs.push({
        sourceType: "PREP",
        preparedIngredientId: current.id,
        quantity: needed,
      });
    } else {
      const repacked = item.repackedItem;
      const neededTotal = (item.quantity ?? 1) * multiplier;
      const batches = await tx.packedStock.findMany({
        where: { repackedItemId: repacked.id, stok: { gt: 0 } },
        orderBy: { packedAt: "asc" },
      });

      let needed = neededTotal;
      for (const batch of batches) {
        if (needed <= 0) break;
        const take = Math.min(needed, batch.stok);
        inputs.push({
          sourceType: "REPACKED",
          packedStockId: batch.id,
          quantity: take,
        });
        needed -= take;
      }

      if (needed > 0) {
        throw new Error(
          `Not enough repacked stock for "${repacked.name}" — need ${neededTotal} pack(s), short by ${needed}. Record a repacking run on Repacked Stock first.`
        );
      }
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
      rawIngredient: {
        select: {
          id: true,
          namaBahan: true,
          satuan: true,
        },
      },
      preparedIngredient: {
        select: {
          id: true,
          name: true,
          satuan: true,
        },
      },
    },
  },
  preparedIngredient: { select: { id: true, name: true, satuan: true, stok: true } },
  prepBatch: {
    select: { id: true, year: true, month: true, batchNumber: true, startDate: true, endDate: true },
  },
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
    prepBatchId: log.prepBatchId ?? null,
    prepBatch: log.prepBatch
      ? {
          id: log.prepBatch.id,
          year: log.prepBatch.year,
          month: log.prepBatch.month,
          batchNumber: log.prepBatch.batchNumber,
          startDate: log.prepBatch.startDate.toISOString().slice(0, 10),
          endDate: log.prepBatch.endDate.toISOString().slice(0, 10),
        }
      : null,
    outputName: log.outputName,
    outputUnit: log.outputUnit,
    totalOutputQuantity: log.totalOutputQuantity,
    assignedStaff: log.assignedStaff,
    status: log.status,
    createdAt: log.createdAt,
    updatedAt: log.updatedAt,
    ingredients: log.ingredients.map((li: any) => {
      if (li.sourceType === "RAW" || (!li.packedStock && !li.preparedIngredient && li.rawIngredient)) {
        return {
          id: li.id,
          sourceType: "RAW",
          rawIngredientId: li.rawIngredientId,
          packedStockId: null,
          preparedIngredientId: null,
          packName: null,
          namaBahan: li.rawIngredient?.namaBahan ?? "Unknown Item",
          quantity: li.quantity,
          weightPerPack: null,
          weightUnit: li.rawIngredient?.satuan ?? "",
          costAtUse: li.costAtUse,
        };
      } else if (li.sourceType === "PREP" || li.preparedIngredient) {
        return {
          id: li.id,
          sourceType: "PREP",
          preparedIngredientId: li.preparedIngredientId,
          packedStockId: null,
          rawIngredientId: null,
          packName: null,
          namaBahan: li.preparedIngredient?.name ?? "Unknown Prep Item",
          quantity: li.quantity,
          weightPerPack: null,
          weightUnit: li.preparedIngredient?.satuan ?? "",
          costAtUse: li.costAtUse,
        };
      } else {
        return {
          id: li.id,
          sourceType: "REPACKED",
          packedStockId: li.packedStockId,
          rawIngredientId: null,
          preparedIngredientId: null,
          packName: li.packedStock?.packName ?? "Unknown Pack",
          namaBahan: li.packedStock?.sourceIngredient?.namaBahan ?? "",
          quantity: li.quantity, // packs
          weightPerPack: li.packedStock?.weightPerPack ?? 0,
          weightUnit: li.packedStock?.weightUnit ?? "",
          costAtUse: li.costAtUse,
        };
      }
    }),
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
    const { prepItemId, prepCategoryId, preparedIngredientId, prepBatchId, loggedFrom, loggedTo } =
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
    if (prepBatchId) and.push({ prepBatchId });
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
 * Body: { prepItemId, prepBatchId, assignedStaff, preparedAt?, quantity? }
 * `preparedAt` is free — it need not fall inside the chosen batch's
 * date range (see PrepBatch).
 * `quantity` = how many pcs of the recipe were prepared (whole number,
 * default 1). Every ingredient and the yield are multiplied by it, and
 * the scaled figures are what's stored — so deleting the log reverses
 * exactly what was taken and added.
 */
export async function createPrepLog(req: Request, res: Response) {
  try {
    const { prepItemId, prepBatchId, assignedStaff, preparedAt } = req.body;
    const quantity = req.body.quantity == null || req.body.quantity === "" ? 1 : Number(req.body.quantity);

    if (!prepItemId) return res.status(400).json({ message: "prepItemId is required" });
    if (!Number.isInteger(quantity) || quantity < 1) {
      return res.status(400).json({ message: "Quantity must be a whole number of at least 1 pcs." });
    }
    if (!prepBatchId) return res.status(400).json({ message: "Select a batch for this prep log." });
    if (!assignedStaff) return res.status(400).json({ message: "assignedStaff is required" });

    const prepBatch = await prisma.prepBatch.findUnique({
      where: { id: prepBatchId },
      select: { id: true },
    });
    if (!prepBatch) return res.status(404).json({ message: "Selected batch no longer exists." });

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
            rawIngredient: {
              select: {
                id: true,
                namaBahan: true,
                satuan: true,
              },
            },
            sourcePrepItem: {
              select: {
                id: true,
                name: true,
                expectedOutputUnit: true,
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

    const outputQty = (prepItem.expectedOutputQty ?? 1) * quantity;
    const outputUnit = prepItem.expectedOutputUnit ?? "unit";

    const preparedAtDate = preparedAt ? new Date(preparedAt) : new Date();

    const log = await stockTransaction(async (tx) => {
      const inputs = await resolveInputs(tx, prepItem.ingredients, quantity);

      const prepStock = await findOrCreatePrepStock(tx, prepItem, outputUnit);

      const { totalRawCost, breakdown, primarySourceIngredient } = await applyPrepLogInputEffect(
        tx,
        inputs,
        1
      );
      const costByPackedStockId = new Map(
        breakdown.filter((b) => b.packedStockId).map((b) => [b.packedStockId!, b.costAtUse])
      );
      const costByRawId = new Map(
        breakdown.filter((b) => b.rawIngredientId).map((b) => [b.rawIngredientId!, b.costAtUse])
      );
      const costByPreparedId = new Map(
        breakdown.filter((b) => b.preparedIngredientId).map((b) => [b.preparedIngredientId!, b.costAtUse])
      );

      await applyPreparedIngredientYield(tx, prepStock.id, outputQty, totalRawCost, 1);

      const created = await tx.preparationLog.create({
        data: {
          prepItemId: prepItem.id,
          prepBatchId: prepBatch.id,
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
              sourceType: row.sourceType,
              packedStockId: row.packedStockId ?? null,
              rawIngredientId: row.rawIngredientId ?? null,
              preparedIngredientId: row.preparedIngredientId ?? null,
              quantity: row.quantity,
              costAtUse: (row.packedStockId
                ? costByPackedStockId.get(row.packedStockId)
                : row.rawIngredientId
                ? costByRawId.get(row.rawIngredientId)
                : row.preparedIngredientId
                ? costByPreparedId.get(row.preparedIngredientId)
                : 0) ?? 0,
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
 */
export async function deletePrepLog(req: Request, res: Response) {
  try {
    const existing = await prisma.preparationLog.findUnique({
      where: { id: req.params.id },
      include: logInclude,
    });
    if (!existing) return res.status(404).json({ message: "Preparation log not found" });

    await stockTransaction(async (tx) => {
      const oldInputs = existing.ingredients.map((li) => ({
        sourceType: li.sourceType,
        packedStockId: li.packedStockId ?? undefined,
        rawIngredientId: li.rawIngredientId ?? undefined,
        preparedIngredientId: li.preparedIngredientId ?? undefined,
        quantity: li.quantity,
        costAtUse: li.costAtUse,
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
