import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import { repackedItemCosts, STOCK_COST_SELECT } from "../utils/costing";
import { logActivity, diffFields } from "../utils/activityLog";

/** Same convention as every other Master Data menu's Reset — see
 * ResetConfirmModal on the frontend. */
const RESET_CONFIRMATION_PHRASE = "confirm reset repacked items";

const REPACKED_ITEM_LOG_FIELDS = [
  "name",
  "sourceIngredientId",
  "packSize",
  "packUnit",
  "composition",
  "status",
] as const;

/** A Repacked Item never stores Inventory Type/Category of its own —
 * they're always read live off its source Stock List items (the union
 * across a blend), so every response shape includes exactly this much
 * of each. */
const SOURCE_SELECT = {
  select: {
    id: true,
    namaBahan: true,
    satuan: true,
    // Cost inputs — level 2 of the hierarchy is derived from these on
    // every read rather than stored here. See utils/costing.ts.
    ...STOCK_COST_SELECT,
    inventoryCategory: { select: { id: true, inventoryType: true, name: true } },
  },
} as const;

/** The full composition — every Stock List item one pack is made of. */
const INGREDIENTS_INCLUDE = {
  orderBy: { position: "asc" },
  include: {
    rawIngredient: {
      select: {
        id: true,
        namaBahan: true,
        satuan: true,
        ...STOCK_COST_SELECT,
        inventoryCategory: { select: { id: true, inventoryType: true, name: true } },
      },
    },
  },
} as const;

const ITEM_INCLUDE = {
  sourceIngredient: SOURCE_SELECT,
  ingredients: INGREDIENTS_INCLUDE,
  _count: { select: { packedStocks: true } },
} as const;

/**
 * GET /api/repacked-items
 * ?search= matches the repack's own name or any of its source items' names.
 * ?page=&limit= paginate, same shape as every other list endpoint.
 * ?status=ACTIVE,INACTIVE  ?inventoryType=  ?category=  ?sourceIngredientId=
 * back the page's Filter panel. All three resolve through the source
 * items, since that's where that data actually lives, and match an
 * item if ANY line of its composition matches.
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
          {
            ingredients: {
              some: { rawIngredient: { namaBahan: { contains: search, mode: "insensitive" } } },
            },
          },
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
    if (sourceIngredientId) {
      and.push({
        OR: [{ sourceIngredientId }, { ingredients: { some: { rawIngredientId: sourceIngredientId } } }],
      });
    }
    if (inventoryType) {
      and.push({
        OR: [
          { ingredients: { some: { rawIngredient: { inventoryCategory: { inventoryType } } } } },
          { sourceIngredient: { inventoryCategory: { inventoryType } } },
        ],
      });
    }
    if (category) {
      and.push({
        OR: [
          { ingredients: { some: { rawIngredient: { inventoryCategory: { name: category } } } } },
          { sourceIngredient: { inventoryCategory: { name: category } } },
        ],
      });
    }

    const where: Prisma.RepackedItemWhereInput = and.length ? { AND: and } : {};

    const [items, total] = await Promise.all([
      prisma.repackedItem.findMany({
        where,
        include: ITEM_INCLUDE,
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

type SourceRow = {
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

type ItemWithComposition = {
  id: string;
  name: string;
  packSize: number;
  packUnit: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  sourceIngredientId: string;
  sourceIngredient: SourceRow;
  ingredients: { rawIngredientId: string; quantity: number; rawIngredient: SourceRow }[];
  _count?: { packedStocks: number };
};

/** The composition as the client sees it. Items saved before blends
 * existed have no lines yet — they read as one line of their source. */
function compositionOf(item: ItemWithComposition) {
  const lines = item.ingredients.length
    ? item.ingredients
    : [
        {
          rawIngredientId: item.sourceIngredientId,
          quantity: item.packSize,
          rawIngredient: item.sourceIngredient,
        },
      ];
  return lines.map((line) => ({
    rawIngredientId: line.rawIngredientId,
    name: line.rawIngredient.namaBahan,
    unit: line.rawIngredient.satuan,
    quantity: line.quantity,
    stok: line.rawIngredient.stok,
    inventoryType: line.rawIngredient.inventoryCategory?.inventoryType ?? null,
    category: line.rawIngredient.inventoryCategory?.name ?? null,
  }));
}

/** Distinct non-empty values, in composition order — a blend of a Raw
 * Material and a Non-Raw Material reports both, not just the first. */
function distinct(values: (string | null)[]) {
  return [...new Set(values.filter((v): v is string => Boolean(v)))];
}

/** "Arabica 100 g + Indonesia 100 g" — what the Activity Log records
 * as the `composition` field. */
function compositionLabel(lines: { name: string; quantity: number; unit: string }[]) {
  return lines.map((l) => `${l.name} ${l.quantity} ${l.unit}`).join(" + ");
}

/** Flattens the live source lookups into the flat fields the
 * table/modals actually render, so no client has to re-derive
 * "inventory type comes from the source's category" for itself. */
function toListShape(item: ItemWithComposition) {
  // Level 2: cost of ONE pack = Σ each source's base-unit cost × its
  // quantity per pack. Read-only and never stored — editing any
  // source's price re-prices every repack of it on the next read.
  const cost = repackedItemCosts(item);
  const ingredients = compositionOf(item);

  // How many whole packs the sources on hand could make right now —
  // the scarcest source decides.
  const maxPacksAvailable = Math.min(
    ...ingredients.map((l) => (l.quantity > 0 ? Math.floor(l.stok / l.quantity) : 0))
  );
  const inventoryTypes = distinct(ingredients.map((l) => l.inventoryType));
  const categories = distinct(ingredients.map((l) => l.category));

  return {
    id: item.id,
    name: item.name,
    packSize: item.packSize,
    packUnit: item.packUnit,
    referenceCostPerUnit: cost.reference,
    currentCostPerUnit: cost.current,
    status: item.status,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    sourceIngredientId: item.sourceIngredientId,
    sourceItemName: ingredients.map((l) => l.name).join(" + "),
    // The unit packSize is in — kept under its old name so every
    // "{packSize} {baseUnit}" display keeps working unchanged.
    baseUnit: item.packUnit,
    sourceStok: item.sourceIngredient.stok,
    ingredients,
    isBlend: ingredients.length > 1,
    maxPacksAvailable,
    inventoryTypes,
    categories,
    inventoryType: inventoryTypes.join(" + ") || null,
    category: categories.join(" + ") || null,
    totalRuns: item._count?.packedStocks ?? 0,
  };
}

/**
 * GET /api/repacked-items/filter-options
 * Distinct values actually in use, for the Filter panel's dropdowns —
 * same pattern as the Suppliers module's own filter-options endpoint.
 * The source list covers every item used anywhere in a composition.
 */
export async function getRepackedItemFilterOptions(_req: Request, res: Response) {
  try {
    const items = await prisma.repackedItem.findMany({
      include: {
        sourceIngredient: SOURCE_SELECT,
        ingredients: {
          include: {
            rawIngredient: {
              select: {
                id: true,
                namaBahan: true,
                inventoryCategory: { select: { inventoryType: true, name: true } },
              },
            },
          },
        },
      },
    });

    const inventoryTypes = new Set<string>();
    const categories = new Set<string>();
    const sourceItems = new Map<string, string>();

    for (const item of items) {
      const cat = item.sourceIngredient.inventoryCategory;
      if (cat?.inventoryType) inventoryTypes.add(cat.inventoryType);
      if (cat?.name) categories.add(cat.name);
      sourceItems.set(item.sourceIngredientId, item.sourceIngredient.namaBahan);
      for (const line of item.ingredients) {
        sourceItems.set(line.rawIngredient.id, line.rawIngredient.namaBahan);
        const lineCat = line.rawIngredient.inventoryCategory;
        if (lineCat?.inventoryType) inventoryTypes.add(lineCat.inventoryType);
        if (lineCat?.name) categories.add(lineCat.name);
      }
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
        ...ITEM_INCLUDE,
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
  /** The composition — one line per Stock List item, `quantity` per
   * pack in that item's Base Unit. */
  ingredients?: { rawIngredientId?: string; quantity?: number | string }[];
  /** Legacy single-source shape, still accepted when `ingredients` is
   * absent: one line of `packSize` of this item. */
  sourceIngredientId?: string;
  /** Size of one pack, in `packUnit` — only read for a blend; a single
   * ingredient's pack size is its own amount. */
  packSize?: number | string;
  /** Free unit for a blend's packSize ("g", "mL", "pcs"…). */
  packUnit?: string;
  status?: "ACTIVE" | "INACTIVE";
}

/** Shared validation for create/update. Inventory Type and Category
 * are deliberately NOT accepted from the client even though the modal
 * displays them — they're the source items', read live, and letting
 * them be posted would be the exact data duplication this model exists
 * to avoid. Lines may use different Base Units (a blend of g and mL is
 * fine) because Pack Size and its unit are entered separately. */
async function validate(body: RepackedItemBody) {
  const name = (body.name ?? "").trim();
  if (!name) return { error: "Repacked item name is required" };

  const rawLines = body.ingredients?.length
    ? body.ingredients
    : body.sourceIngredientId
      ? [{ rawIngredientId: body.sourceIngredientId, quantity: body.packSize }]
      : [];
  if (!rawLines.length) return { error: "At least one source stock item is required" };

  const lines: { rawIngredientId: string; quantity: number }[] = [];
  for (const line of rawLines) {
    const rawIngredientId = line.rawIngredientId ?? "";
    const quantity = Number(line.quantity);
    if (!rawIngredientId) return { error: "Every ingredient row needs a source stock item" };
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return { error: "Every ingredient quantity must be a number greater than 0" };
    }
    if (lines.some((l) => l.rawIngredientId === rawIngredientId)) {
      return { error: "The same stock item can't be added twice — combine it into one row" };
    }
    lines.push({ rawIngredientId, quantity });
  }

  const sources = await prisma.rawIngredient.findMany({
    where: { id: { in: lines.map((l) => l.rawIngredientId) } },
    select: { id: true, namaBahan: true, satuan: true },
  });
  if (sources.length !== lines.length) return { error: "Source stock item not found" };

  // Primary source = the first line. With mixed units there's no
  // meaningful "largest share", and the modal lists it first anyway.
  const primary = lines[0];
  const primarySource = sources.find((s) => s.id === primary.rawIngredientId)!;

  // One ingredient: Pack Size is that ingredient's own amount, in its
  // Base Unit — never taken from the client. A blend's is entered by
  // hand, since its lines may be in different units.
  let packSize = primary.quantity;
  let packUnit = primarySource.satuan;
  if (lines.length > 1) {
    packSize = Number(body.packSize);
    if (!Number.isFinite(packSize) || packSize <= 0) {
      return { error: "A blend needs a Pack Size greater than 0" };
    }
    packUnit = (body.packUnit ?? "").trim();
    if (!packUnit) return { error: "A blend needs the unit its Pack Size is measured in" };
  }

  return {
    data: {
      name,
      sourceIngredientId: primary.rawIngredientId,
      packSize,
      packUnit,
      status: body.status ?? "ACTIVE",
    },
    lines,
  };
}

function withComposition(item: ItemWithComposition) {
  return { ...item, composition: compositionLabel(compositionOf(item)) };
}

const DUPLICATE_NAME_MESSAGE =
  "A repacked item with this name already exists for that main source stock item.";

/** POST /api/repacked-items */
export async function createRepackedItem(req: Request, res: Response) {
  try {
    const result = await validate(req.body);
    if (result.error) return res.status(400).json({ message: result.error });

    const created = await prisma.repackedItem.create({
      data: {
        ...result.data!,
        ingredients: {
          create: result.lines!.map((l, position) => ({ ...l, position })),
        },
      },
      include: ITEM_INCLUDE,
    });

    await logActivity(prisma, {
      entityType: "RepackedItem",
      entityId: created.id,
      entityName: created.name,
      action: "CREATE",
      changes: diffFields({}, withComposition(created), REPACKED_ITEM_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(201).json(toListShape(created));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({ message: DUPLICATE_NAME_MESSAGE });
    }
    console.error("createRepackedItem error:", error);
    res.status(500).json({ message: "Failed to create repacked item" });
  }
}

/**
 * PUT /api/repacked-items/:id
 * Edits the definition going forward only — past runs on Repacked
 * Stock keep the pack name/size/composition they were actually cut at
 * (see PackedStock's and PackedStockIngredient's own comments on why
 * those are stored rather than read live). Sending `ingredients`
 * replaces the whole composition.
 */
export async function updateRepackedItem(req: Request, res: Response) {
  try {
    const existing = await prisma.repackedItem.findUnique({
      where: { id: req.params.id },
      include: ITEM_INCLUDE,
    });
    if (!existing) return res.status(404).json({ message: "Repacked item not found" });

    const keepComposition = !req.body.ingredients && !req.body.sourceIngredientId;
    const result = await validate({
      name: req.body.name ?? existing.name,
      ingredients: keepComposition
        ? compositionOf(existing).map((l) => ({ rawIngredientId: l.rawIngredientId, quantity: l.quantity }))
        : req.body.ingredients,
      sourceIngredientId: req.body.sourceIngredientId,
      packSize: req.body.packSize ?? existing.packSize,
      packUnit: req.body.packUnit ?? existing.packUnit,
      status: req.body.status ?? existing.status,
    });
    if (result.error) return res.status(400).json({ message: result.error });

    const updated = await prisma.$transaction(async (tx) => {
      await tx.repackedItemIngredient.deleteMany({ where: { repackedItemId: existing.id } });
      return tx.repackedItem.update({
        where: { id: existing.id },
        data: {
          ...result.data!,
          ingredients: {
            create: result.lines!.map((l, position) => ({ ...l, position })),
          },
        },
        include: ITEM_INCLUDE,
      });
    });

    await logActivity(prisma, {
      entityType: "RepackedItem",
      entityId: updated.id,
      entityName: updated.name,
      action: "UPDATE",
      changes: diffFields(
        withComposition(existing),
        withComposition(updated),
        REPACKED_ITEM_LOG_FIELDS
      ),
      actorName: req.actorName,
    });

    res.json(toListShape(updated));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({ message: DUPLICATE_NAME_MESSAGE });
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
 * history instead of refusing — see the schema's own comment. The
 * composition lines cascade with it.
 */
export async function deleteRepackedItem(req: Request, res: Response) {
  try {
    const existing = await prisma.repackedItem.findUnique({
      where: { id: req.params.id },
      include: ITEM_INCLUDE,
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
      changes: diffFields(withComposition(existing), {}, REPACKED_ITEM_LOG_FIELDS),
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
