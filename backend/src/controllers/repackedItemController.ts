import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import { repackedItemCosts } from "../utils/costing";
import { logActivity, diffFields } from "../utils/activityLog";

/** Same convention as every other Master Data menu's Reset — see
 * ResetConfirmModal on the frontend. */
const RESET_CONFIRMATION_PHRASE = "confirm reset repacked items";

const REPACKED_ITEM_LOG_FIELDS = ["name", "sourceIngredientId", "packSize", "status"] as const;

/** A Repacked Item never stores Inventory Type/Category/Base Unit of
 * its own — they're always read live off the source Stock List item,
 * so every response shape includes exactly this much of it. */
const SOURCE_SELECT = {
  select: {
    id: true,
    namaBahan: true,
    satuan: true,
    stok: true,
    // Cost inputs — level 2 of the hierarchy is derived from these on
    // every read rather than stored here. See utils/costing.ts.
    pricePerUnit: true,
    planningUnit: true,
    weightPerPack: true,
    hargaBeli: true,
    inventoryCategory: { select: { id: true, inventoryType: true, name: true } },
  },
} as const;

/**
 * GET /api/repacked-items
 * ?search= matches the repack's own name or its source item's name.
 * ?page=&limit= paginate, same shape as every other list endpoint.
 * ?status=ACTIVE,INACTIVE  ?inventoryType=  ?category=  ?sourceIngredientId=
 * back the page's Filter panel — the last three all resolve through
 * the source ingredient, since that's where that data actually lives.
 */
export async function getRepackedItems(req: Request, res: Response) {
  try {
    const search = (req.query.search as string) ?? "";
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "20", 10);
    const { status, inventoryType, category, sourceIngredientId } = req.query as Record<
      string,
      string | undefined
    >;

    const and: Prisma.RepackedItemWhereInput[] = [];

    if (search) {
      and.push({
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { sourceIngredient: { namaBahan: { contains: search, mode: "insensitive" } } },
        ],
      });
    }
    if (status) {
      const values = status
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s === "ACTIVE" || s === "INACTIVE") as ("ACTIVE" | "INACTIVE")[];
      if (values.length) and.push({ status: { in: values } });
    }
    if (sourceIngredientId) and.push({ sourceIngredientId });
    if (inventoryType) {
      and.push({ sourceIngredient: { inventoryCategory: { inventoryType } } });
    }
    if (category) {
      and.push({ sourceIngredient: { inventoryCategory: { name: category } } });
    }

    const where: Prisma.RepackedItemWhereInput = and.length ? { AND: and } : {};

    const [items, total] = await Promise.all([
      prisma.repackedItem.findMany({
        where,
        include: {
          sourceIngredient: SOURCE_SELECT,
          _count: { select: { packedStocks: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.repackedItem.count({ where }),
    ]);

    res.json({
      items: items.map(toListShape),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getRepackedItems error:", error);
    res.status(500).json({ message: "Failed to fetch repacked items" });
  }
}

/** Flattens the live source-ingredient lookup into the flat fields the
 * table/modals actually render, so no client has to re-derive
 * "inventory type comes from the source's category" for itself. */
function toListShape(item: {
  id: string;
  name: string;
  packSize: number;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  sourceIngredientId: string;
  sourceIngredient: {
    id: string;
    namaBahan: string;
    satuan: string;
    stok: number;
    pricePerUnit: number | null;
    planningUnit: string | null;
    weightPerPack: number | null;
    hargaBeli: number | null;
    inventoryCategory: { id: string; inventoryType: string; name: string } | null;
  };
  _count?: { packedStocks: number };
}) {
  // Level 2: cost of ONE pack = the source item's base-unit cost ×
  // pack size. Read-only and never stored — editing the source item's
  // price re-prices every repack of it on the next read.
  const cost = repackedItemCosts(item as any);

  return {
    id: item.id,
    name: item.name,
    packSize: item.packSize,
    referenceCostPerUnit: cost.reference,
    currentCostPerUnit: cost.current,
    status: item.status,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    sourceIngredientId: item.sourceIngredientId,
    sourceItemName: item.sourceIngredient.namaBahan,
    baseUnit: item.sourceIngredient.satuan,
    sourceStok: item.sourceIngredient.stok,
    inventoryType: item.sourceIngredient.inventoryCategory?.inventoryType ?? null,
    category: item.sourceIngredient.inventoryCategory?.name ?? null,
    totalRuns: item._count?.packedStocks ?? 0,
  };
}

/**
 * GET /api/repacked-items/filter-options
 * Distinct values actually in use, for the Filter panel's dropdowns —
 * same pattern as the Suppliers module's own filter-options endpoint.
 */
export async function getRepackedItemFilterOptions(_req: Request, res: Response) {
  try {
    const items = await prisma.repackedItem.findMany({
      include: { sourceIngredient: SOURCE_SELECT },
    });

    const inventoryTypes = new Set<string>();
    const categories = new Set<string>();
    const sourceItems = new Map<string, string>();

    for (const item of items) {
      const cat = item.sourceIngredient.inventoryCategory;
      if (cat?.inventoryType) inventoryTypes.add(cat.inventoryType);
      if (cat?.name) categories.add(cat.name);
      sourceItems.set(item.sourceIngredientId, item.sourceIngredient.namaBahan);
    }

    res.json({
      inventoryTypes: [...inventoryTypes].sort(),
      categories: [...categories].sort(),
      sourceItems: [...sourceItems.entries()]
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    });
  } catch (error) {
    console.error("getRepackedItemFilterOptions error:", error);
    res.status(500).json({ message: "Failed to fetch filter options" });
  }
}

/**
 * GET /api/repacked-items/:id
 * The Repacked Item Details modal: the definition itself plus its
 * Repacking History — every actual run recorded on the Repacked Stock
 * page, newest first. ?historyLimit= caps the rows returned (the modal
 * shows a preview and a "View All" toggle).
 */
export async function getRepackedItemById(req: Request, res: Response) {
  try {
    const historyLimit = parseInt((req.query.historyLimit as string) ?? "50", 10);

    const item = await prisma.repackedItem.findUnique({
      where: { id: req.params.id },
      include: {
        sourceIngredient: SOURCE_SELECT,
        _count: { select: { packedStocks: true } },
        packedStocks: {
          orderBy: { packedAt: "desc" },
          take: historyLimit,
          select: {
            id: true,
            packedAt: true,
            qtyProduced: true,
            stok: true,
            packedBy: true,
            weightPerPack: true,
            weightUnit: true,
          },
        },
      },
    });
    if (!item) return res.status(404).json({ message: "Repacked item not found" });

    res.json({
      ...toListShape(item),
      history: item.packedStocks.map((run) => ({
        id: run.id,
        packedAt: run.packedAt,
        // Pre-Repacked-Items rows never recorded their original run
        // size; `stok` (what's left) is the only number they have, so
        // it stands in rather than showing nothing at all.
        qtyProduced: run.qtyProduced ?? run.stok,
        qtyRemaining: run.stok,
        packedBy: run.packedBy,
        weightPerPack: run.weightPerPack,
        weightUnit: run.weightUnit,
      })),
    });
  } catch (error) {
    console.error("getRepackedItemById error:", error);
    res.status(500).json({ message: "Failed to fetch repacked item" });
  }
}

interface RepackedItemBody {
  name?: string;
  sourceIngredientId?: string;
  packSize?: number | string;
  status?: "ACTIVE" | "INACTIVE";
}

/** Shared validation for create/update. Inventory Type and Category
 * are deliberately NOT accepted from the client even though the modal
 * displays them — they're the source item's, read live, and letting
 * them be posted would be the exact data duplication this model exists
 * to avoid. */
async function validate(body: RepackedItemBody) {
  const name = (body.name ?? "").trim();
  const sourceIngredientId = body.sourceIngredientId ?? "";
  const packSize = Number(body.packSize);

  if (!name) return { error: "Repacked item name is required" };
  if (!sourceIngredientId) return { error: "Source stock item is required" };
  if (!Number.isFinite(packSize) || packSize <= 0) {
    return { error: "Pack size must be a number greater than 0" };
  }

  const source = await prisma.rawIngredient.findUnique({ where: { id: sourceIngredientId } });
  if (!source) return { error: "Source stock item not found" };

  return { data: { name, sourceIngredientId, packSize, status: body.status ?? "ACTIVE" } };
}

/** POST /api/repacked-items */
export async function createRepackedItem(req: Request, res: Response) {
  try {
    const result = await validate(req.body);
    if (result.error) return res.status(400).json({ message: result.error });

    const created = await prisma.repackedItem.create({
      data: result.data!,
      include: { sourceIngredient: SOURCE_SELECT, _count: { select: { packedStocks: true } } },
    });

    await logActivity(prisma, {
      entityType: "RepackedItem",
      entityId: created.id,
      entityName: created.name,
      action: "CREATE",
      changes: diffFields({}, created, REPACKED_ITEM_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(201).json(toListShape(created));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({
        message: "A repacked item with this name already exists for that source stock item.",
      });
    }
    console.error("createRepackedItem error:", error);
    res.status(500).json({ message: "Failed to create repacked item" });
  }
}

/**
 * PUT /api/repacked-items/:id
 * Edits the definition going forward only — past runs on Repacked
 * Stock keep the pack name/size they were actually cut at (see
 * PackedStock's own comment on why those columns are stored rather
 * than read live).
 */
export async function updateRepackedItem(req: Request, res: Response) {
  try {
    const existing = await prisma.repackedItem.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ message: "Repacked item not found" });

    const result = await validate({
      name: req.body.name ?? existing.name,
      sourceIngredientId: req.body.sourceIngredientId ?? existing.sourceIngredientId,
      packSize: req.body.packSize ?? existing.packSize,
      status: req.body.status ?? existing.status,
    });
    if (result.error) return res.status(400).json({ message: result.error });

    const updated = await prisma.repackedItem.update({
      where: { id: req.params.id },
      data: result.data!,
      include: { sourceIngredient: SOURCE_SELECT, _count: { select: { packedStocks: true } } },
    });

    await logActivity(prisma, {
      entityType: "RepackedItem",
      entityId: updated.id,
      entityName: updated.name,
      action: "UPDATE",
      changes: diffFields(existing, updated, REPACKED_ITEM_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.json(toListShape(updated));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({
        message: "A repacked item with this name already exists for that source stock item.",
      });
    }
    console.error("updateRepackedItem error:", error);
    res.status(500).json({ message: "Failed to update repacked item" });
  }
}

/**
 * DELETE /api/repacked-items/:id
 * Refused while any repacking run references it. The FK itself is
 * SetNull (Prisma's only option for an optional relation), so without
 * this explicit check a delete would silently orphan real stock
 * history instead of refusing — see the schema's own comment.
 */
export async function deleteRepackedItem(req: Request, res: Response) {
  try {
    const existing = await prisma.repackedItem.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { packedStocks: true } } },
    });
    if (!existing) return res.status(404).json({ message: "Repacked item not found" });

    if (existing._count.packedStocks > 0) {
      return res.status(409).json({
        message: `Can't delete — "${existing.name}" has ${existing._count.packedStocks} repacking run(s) on Repacked Stock. Set it to Inactive instead to stop new runs.`,
      });
    }

    await prisma.repackedItem.delete({ where: { id: req.params.id } });

    await logActivity(prisma, {
      entityType: "RepackedItem",
      entityId: existing.id,
      entityName: existing.name,
      action: "DELETE",
      changes: diffFields(existing, {}, REPACKED_ITEM_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(204).send();
  } catch (error) {
    console.error("deleteRepackedItem error:", error);
    res.status(500).json({ message: "Failed to delete repacked item" });
  }
}

/**
 * POST /api/repacked-items/reset
 * Wipes every definition, but only the ones with no repacking runs
 * behind them — a definition with real stock history is kept, for the
 * same reason the per-row delete above refuses. Same typed-phrase gate
 * as every other Master Data reset.
 */
export async function resetRepackedItems(req: Request, res: Response) {
  try {
    const { confirmationText } = req.body;
    if (
      typeof confirmationText !== "string" ||
      confirmationText.trim().toLowerCase() !== RESET_CONFIRMATION_PHRASE
    ) {
      return res.status(400).json({
        message: `Type "${RESET_CONFIRMATION_PHRASE}" exactly to confirm.`,
      });
    }

    const kept = await prisma.repackedItem.count({ where: { packedStocks: { some: {} } } });
    const { count: deleted } = await prisma.repackedItem.deleteMany({
      where: { packedStocks: { none: {} } },
    });

    await logActivity(prisma, {
      entityType: "RepackedItem",
      entityId: "bulk-reset",
      entityName: "Repacked Items (bulk reset)",
      action: "DELETE",
      changes: [{ field: "deleted", from: null, to: deleted }],
      actorName: req.actorName,
    });

    res.json({
      message:
        kept > 0
          ? `Reset complete. ${deleted} repacked item(s) removed; ${kept} kept because they still have repacking history.`
          : `Reset complete. ${deleted} repacked item(s) removed.`,
      deleted,
      kept,
    });
  } catch (error) {
    console.error("resetRepackedItems error:", error);
    res.status(500).json({ message: "Failed to reset repacked items" });
  }
}
