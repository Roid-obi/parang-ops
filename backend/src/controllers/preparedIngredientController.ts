import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import { derivePrepStockHealth } from "../utils/stockStatus";
import { preparedUnitCostOf } from "../utils/recipeCost";
import { prepItemCosts, REPACK_COMPOSITION_COST_SELECT } from "../utils/costing";
import { logActivity, diffFields } from "../utils/activityLog";
import { attachNestedPrepCosts } from "../utils/nestedPrepCosts";

const PREPARED_INGREDIENT_LOG_FIELDS = [
  "name",
  "satuan",
  "yieldRatio",
  "costGroup",
  "lowStockThreshold",
  "tanggalExpired",
  "imageUrl",
] as const;

/** Included wherever a prep stock pool is returned, so the Preparation
 * Log cards can show the recipe's category and ingredient overview
 * without a second round trip. Read live off the Prep Item — never
 * copied onto the pool. */
export const PREP_ITEM_INCLUDE = {
  prepItem: {
    select: {
      id: true,
      name: true,
      expectedOutputQty: true,
      expectedOutputUnit: true,
      prepCategory: { select: { id: true, name: true } },
      ingredients: {
        include: {
          repackedItem: {
            select: {
              id: true,
              name: true,
              packSize: true,
              packUnit: true,
              sourceIngredient: {
                select: {
                  satuan: true,
                  stok: true,
                  pricePerUnit: true,
                  planningUnit: true,
                  weightPerPack: true,
                  hargaBeli: true,
                },
              },
              ingredients: REPACK_COMPOSITION_COST_SELECT,
            },
          },
          rawIngredient: {
            select: {
              id: true,
              namaBahan: true,
              satuan: true,
              stok: true,
              pricePerUnit: true,
            },
          },
          sourcePrepItem: { select: { id: true, name: true, expectedOutputUnit: true } },
        },
      },
    },
  },
} as const;

function serializePrepared(p: any) {
  return {
    id: p.id,
    name: p.name,
    prepItemId: p.prepItemId ?? null,
    // Level 3 figures carried onto the pool so Products can cost a
    // recipe line without a second round trip. Derived, never stored.
    ...(p.prepItem
      ? (() => {
          const c = prepItemCosts(p.prepItem);
          return {
            costPerBaseUnit: c.costPerBaseUnit,
            referenceCostPerBaseUnit: c.referenceCostPerBaseUnit,
          };
        })()
      : { costPerBaseUnit: 0, referenceCostPerBaseUnit: 0 }),
    prepCategoryId: p.prepItem?.prepCategory?.id ?? null,
    prepCategoryName: p.prepItem?.prepCategory?.name ?? null,
    ingredients:
      p.prepItem?.ingredients?.map((l: any) => {
        if (l.sourceType === "PREP") {
          return {
            id: l.sourcePrepItem?.id ?? l.sourcePrepItemId,
            name: l.sourcePrepItem?.name ?? "Unknown Prep Item",
            qty: l.quantity,
            unit: l.sourcePrepItem?.expectedOutputUnit ?? "unit",
          };
        }
        if (l.sourceType === "RAW" || (!l.repackedItem && l.rawIngredient)) {
          return {
            id: l.rawIngredient?.id ?? l.rawIngredientId,
            name: l.rawIngredient?.namaBahan ?? "Unknown Item",
            qty: l.quantity,
            unit: l.rawIngredient?.satuan ?? "",
          };
        }
        return {
          id: l.repackedItem?.id ?? l.repackedItemId,
          name: l.repackedItem?.name ?? "Unknown Repack",
          qty: l.repackedItem?.packSize ?? 0,
          unit: l.repackedItem?.packUnit ?? "",
        };
      }) ?? [],
    stockCategory: p.stockCategory,
    subKategori: p.subKategori,
    satuan: p.satuan,
    stok: p.stok,
    lowStockThreshold: p.lowStockThreshold,
    totalCostBasis: p.totalCostBasis,
    unitCost: Math.round(preparedUnitCostOf(p)),
    yieldRatio: p.yieldRatio,
    costGroup: p.costGroup,
    assignedStaff: p.assignedStaff,
    lastLoggedAt: p.lastLoggedAt,
    status: p.status,
    tanggalExpired: p.tanggalExpired,
    imageUrl: p.imageUrl,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

/**
 * GET /api/prepared-ingredients
 * ?search= matches name. ?stockCategory=, ?subKategori=,
 * ?assignedStaff= filter by those exact values — all three are
 * classifications synced from the New Prep Log modal's own fields
 * (Category/Sub-Category derived from the chosen ingredient,
 * Assigned Staff from Team & Attendance), used by the Prep Log page's
 * Filter panel. Powers both the merged Preparation Log page's card
 * grid and the dropdowns in the Prep Log and Product modals (via a
 * large ?limit=).
 * ?loggedFrom=&loggedTo= filters by `lastLoggedAt` — the page's
 * Year/Month/Batch (week) filter bar. Powers both the merged
 * Preparation Log page's card grid and the dropdowns in the Prep Log
 * and Product modals (via a large ?limit=, which never sets these).
 */
export async function getPreparedIngredients(req: Request, res: Response) {
  try {
    const search = (req.query.search as string) ?? "";
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "50", 10);
    const { stockCategory, subKategori, assignedStaff, loggedFrom, loggedTo, hasLogs } =
      req.query as Record<string, string | undefined>;

    const andConditions: any[] = [];
    // `hasLogs=true` is what keeps Master Data and Actual Data apart:
    // every Prep Item owns a stock pool from the moment it's created
    // (so Products can reference it before anything has been prepped),
    // but the Preparation Log page must only ever show pools that a
    // real, manually-submitted batch has been logged against. Without
    // this, defining a recipe would make a card appear on its own.
    if (hasLogs === "true") andConditions.push({ prepLogs: { some: {} } });
    if (search) andConditions.push({ name: { contains: search, mode: "insensitive" as const } });
    if (stockCategory) andConditions.push({ stockCategory });
    if (subKategori) andConditions.push({ subKategori });
    if (assignedStaff) andConditions.push({ assignedStaff });
    if (loggedFrom || loggedTo) {
      andConditions.push({
        lastLoggedAt: {
          ...(loggedFrom ? { gte: new Date(loggedFrom) } : {}),
          // +1 day so the end date is inclusive of the whole day, not
          // just midnight at its start.
          ...(loggedTo ? { lt: new Date(new Date(loggedTo).getTime() + 24 * 60 * 60 * 1000) } : {}),
        },
      });
    }

    const where = andConditions.length ? { AND: andConditions } : {};

    const [items, total] = await Promise.all([
      prisma.preparedIngredient.findMany({
        where,
        include: PREP_ITEM_INCLUDE,
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.preparedIngredient.count({ where }),
    ]);

    await attachNestedPrepCosts(prisma, items.map((p) => p.prepItem));
    res.json({
      items: items.map(serializePrepared),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getPreparedIngredients error:", error);
    res.status(500).json({ message: "Failed to fetch prepared ingredients" });
  }
}

/**
 * GET /api/prepared-ingredients/:id
 */
export async function getPreparedIngredientById(req: Request, res: Response) {
  try {
    const prepared = await prisma.preparedIngredient.findUnique({
      where: { id: req.params.id },
      include: PREP_ITEM_INCLUDE,
    });
    if (!prepared) {
      return res.status(404).json({ message: "Prepared ingredient not found" });
    }
    await attachNestedPrepCosts(prisma, [prepared.prepItem]);
    res.json(serializePrepared(prepared));
  } catch (error) {
    console.error("getPreparedIngredientById error:", error);
    res.status(500).json({ message: "Failed to fetch prepared ingredient" });
  }
}

/**
 * GET /api/prepared-ingredients/:id/usage-history
 * The detail modal's Usage History panel: what added to this pool
 * (Prep Log batches) and what drew it down (sales/waste/etc), as one
 * signed timeline in this pool's own unit — same UsageHistoryEntry
 * shape the Stock List item history already uses.
 */
export async function getPreparedUsageHistory(req: Request, res: Response) {
  try {
    const preparedIngredientId = req.params.id;
    const limit = parseInt((req.query.limit as string) ?? "20", 10);

    const [batches, saleUsages] = await Promise.all([
      prisma.preparationLog.findMany({
        where: { preparedIngredientId },
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
      prisma.transactionIngredient.findMany({
        where: { preparedIngredientId },
        include: {
          transaction: {
            select: { orderId: true, category: true, menuName: true, createdAt: true },
          },
        },
        orderBy: { transaction: { createdAt: "desc" } },
        take: limit,
      }),
    ]);

    const entries = [
      ...batches.map((b) => ({
        kind: "PREP_LOG_CONSUMPTION" as const,
        date: b.createdAt,
        // Positive: a batch ADDS to this pool (it consumes packs, which
        // show as negatives on the repacked item's own history).
        quantity: b.totalOutputQuantity,
        cost: 0,
        label: `Prep Log batch: ${b.outputName}`,
        recordedBy: b.assignedStaff || null,
      })),
      ...saleUsages.map((su) => ({
        kind: "SALE_CONSUMPTION" as const,
        date: su.transaction.createdAt,
        quantity: -su.quantity,
        cost: -su.costAtUse,
        label: `${su.transaction.category}: ${su.transaction.menuName} (${su.transaction.orderId})`,
        recordedBy: null,
      })),
    ]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, limit);

    res.json({ items: entries });
  } catch (error) {
    console.error("getPreparedUsageHistory error:", error);
    res.status(500).json({ message: "Failed to fetch usage history" });
  }
}

/**
 * POST /api/prepared-ingredients
 * Body: { name, satuan, yieldRatio?, costGroup?, lowStockThreshold?, imageUrl? }
 * Starts at stok = 0 / totalCostBasis = 0 — a prepared ingredient only
 * gets real stock once a Prep Log batch is logged against it (the
 * Yield Conversion Rule). `stockCategory`/`subKategori`/`assignedStaff`/
 * `imageUrl` are left blank here; they get filled in immediately after
 * by the first Prep Log save, which syncs them onto this row (see
 * prepLogController.ts). Used by the "New Prep Log" modal's
 * "+ Create new prepared ingredient..." option.
 */
export async function createPreparedIngredient(req: Request, res: Response) {
  try {
    const { name, satuan, yieldRatio, costGroup, lowStockThreshold, imageUrl } = req.body;

    if (!name || !satuan) {
      return res.status(400).json({ message: "name and satuan are required fields" });
    }

    const threshold =
      lowStockThreshold !== undefined && lowStockThreshold !== null
        ? Number(lowStockThreshold)
        : 2;

    const prepared = await prisma.preparedIngredient.create({
      data: {
        name,
        satuan,
        yieldRatio: yieldRatio !== undefined ? Number(yieldRatio) : 1,
        costGroup: costGroup ?? "SYRUPS_INGREDIENTS",
        lowStockThreshold: threshold,
        imageUrl: imageUrl || null,
        stok: 0,
        totalCostBasis: 0,
        status: derivePrepStockHealth(0, threshold, null),
      },
    });

    await logActivity(prisma, {
      entityType: "PreparedIngredient",
      entityId: prepared.id,
      entityName: prepared.name,
      action: "CREATE",
      changes: diffFields({}, prepared, PREPARED_INGREDIENT_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(201).json(serializePrepared(prepared));
  } catch (error) {
    console.error("createPreparedIngredient error:", error);
    res.status(500).json({
      message:
        error instanceof Error ? error.message : "Failed to create prepared ingredient",
    });
  }
}

/**
 * PUT /api/prepared-ingredients/:id
 * Edits card *metadata* only — low-stock trigger, yield ratio, cost
 * group, expiry, image. Deliberately does NOT touch
 * stok/totalCostBasis (those only ever change through a Prep Log
 * batch) NOR stockCategory/subKategori (those are derived from the
 * card's Prep Log inputs, re-synced every time a log is
 * created/edited — see prepLogController.ts). Status is recomputed
 * since the low-stock trigger may have just changed.
 */
export async function updatePreparedIngredient(req: Request, res: Response) {
  try {
    const existing = await prisma.preparedIngredient.findUnique({
      where: { id: req.params.id },
    });
    if (!existing) {
      return res.status(404).json({ message: "Prepared ingredient not found" });
    }

    const { lowStockThreshold, yieldRatio, costGroup, tanggalExpired, imageUrl } = req.body;

    const newThreshold =
      lowStockThreshold !== undefined && lowStockThreshold !== null
        ? Number(lowStockThreshold)
        : existing.lowStockThreshold;
    const newExpiry =
      tanggalExpired !== undefined
        ? tanggalExpired
          ? new Date(tanggalExpired)
          : null
        : existing.tanggalExpired;

    const prepared = await prisma.preparedIngredient.update({
      where: { id: existing.id },
      data: {
        lowStockThreshold: newThreshold,
        yieldRatio: yieldRatio !== undefined ? Number(yieldRatio) : existing.yieldRatio,
        costGroup: costGroup ?? existing.costGroup,
        tanggalExpired: newExpiry,
        imageUrl: imageUrl !== undefined ? imageUrl || null : existing.imageUrl,
        status: derivePrepStockHealth(existing.stok, newThreshold, newExpiry),
      },
    });

    await logActivity(prisma, {
      entityType: "PreparedIngredient",
      entityId: prepared.id,
      entityName: prepared.name,
      action: "UPDATE",
      changes: diffFields(existing, prepared, PREPARED_INGREDIENT_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.json(serializePrepared(prepared));
  } catch (error) {
    console.error("updatePreparedIngredient error:", error);
    res.status(500).json({
      message:
        error instanceof Error ? error.message : "Failed to update prepared ingredient",
    });
  }
}

/**
 * DELETE /api/prepared-ingredients/:id
 * Deletes the card and cascades its Prep Log history (see the
 * schema's onDelete: Cascade on that relation). Blocked with a
 * friendly message if this prepared ingredient is used in a recipe
 * (MenuIngredient) or has past sales (TransactionIngredient) — those
 * relations stay Restrict, since silently deleting either would
 * corrupt a recipe or a sales record.
 */
export async function deletePreparedIngredient(req: Request, res: Response) {
  try {
    const deleted = await prisma.preparedIngredient.delete({ where: { id: req.params.id } });

    await logActivity(prisma, {
      entityType: "PreparedIngredient",
      entityId: deleted.id,
      entityName: deleted.name,
      action: "DELETE",
      changes: diffFields(deleted, {}, PREPARED_INGREDIENT_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(204).send();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return res.status(409).json({
        message:
          "Can't delete — this prepared ingredient is used in a recipe or has past sales. Remove it from those first.",
      });
    }
    console.error("deletePreparedIngredient error:", error);
    res.status(500).json({ message: "Failed to delete prepared ingredient" });
  }
}
