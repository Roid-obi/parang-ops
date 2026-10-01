import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import {
  prepItemCosts,
  repackedItemCosts,
  stockItemCosts,
  REPACK_COMPOSITION_COST_SELECT,
} from "../utils/costing";
import { logActivity, diffFields } from "../utils/activityLog";
import { attachNestedPrepCosts } from "../utils/nestedPrepCosts";

const VALID_STATUSES = ["ACTIVE", "INACTIVE"];
const PREP_ITEMS_RESET_PHRASE = "confirm reset prep items";

const PREP_CATEGORY_LOG_FIELDS = ["name", "description", "status"] as const;
const PREP_ITEM_LOG_FIELDS = [
  "name",
  "prepCategoryId",
  "status",
  "expectedOutputQty",
  "expectedOutputUnit",
] as const;

/* ------------------------------------------------------------------ */
/* Prep Categories — Category List's third tab                         */
/* ------------------------------------------------------------------ */
// Same shape as Product Categories (name/description/status + a live
// Total Items count), just grouping PrepItems instead of Menus. Kept
// in this file rather than categoryController so the whole Prep domain
// — categories and items — lives in one place.

function serializePrepCategory(c: {
  id: string;
  name: string;
  description: string | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  _count?: { prepItems: number };
}) {
  return { ...c, totalItems: c._count?.prepItems ?? 0, _count: undefined };
}

export async function getPrepCategories(req: Request, res: Response) {
  try {
    const search = (req.query.search as string) ?? "";
    const status = req.query.status as string | undefined;
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "20", 10);

    const and: Prisma.PrepCategoryWhereInput[] = [];
    if (search) {
      and.push({
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
        ],
      });
    }
    if (status) {
      const statuses = status.split(",").filter((s) => VALID_STATUSES.includes(s));
      if (statuses.length) and.push({ status: { in: statuses as any } });
    }
    const where = and.length ? { AND: and } : {};

    const [items, total] = await Promise.all([
      prisma.prepCategory.findMany({
        where,
        include: { _count: { select: { prepItems: true } } },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.prepCategory.count({ where }),
    ]);

    res.json({
      items: items.map(serializePrepCategory),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getPrepCategories error:", error);
    res.status(500).json({ message: "Failed to fetch prep categories" });
  }
}

/** GET /api/prep-categories/:id — the read-only Category detail modal:
 * description, live total, and every Prep Item in this category. */
export async function getPrepCategoryById(req: Request, res: Response) {
  try {
    const itemSearch = (req.query.search as string) ?? "";
    const category = await prisma.prepCategory.findUnique({
      where: { id: req.params.id },
      include: {
        _count: { select: { prepItems: true } },
        prepItems: {
          where: itemSearch ? { name: { contains: itemSearch, mode: "insensitive" } } : undefined,
          include: PREP_ITEM_INCLUDE,
          orderBy: { name: "asc" },
        },
      },
    });
    if (!category) return res.status(404).json({ message: "Prep category not found" });

    await attachNestedPrepCosts(prisma, category.prepItems);
    res.json({
      ...serializePrepCategory(category),
      prepItems: category.prepItems.map(serializePrepItem),
    });
  } catch (error) {
    console.error("getPrepCategoryById error:", error);
    res.status(500).json({ message: "Failed to fetch prep category" });
  }
}

export async function createPrepCategory(req: Request, res: Response) {
  try {
    const { name, description, status } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ message: "Category Name is required" });
    }
    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ message: `status must be one of ${VALID_STATUSES.join(", ")}` });
    }

    const category = await prisma.prepCategory.create({
      data: {
        name: String(name).trim(),
        description: description || null,
        status: status ?? "ACTIVE",
      },
      include: { _count: { select: { prepItems: true } } },
    });

    await logActivity(prisma, {
      entityType: "PrepCategory",
      entityId: category.id,
      entityName: category.name,
      action: "CREATE",
      changes: diffFields({}, category, PREP_CATEGORY_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(201).json(serializePrepCategory(category));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({ message: "A prep category with this name already exists." });
    }
    console.error("createPrepCategory error:", error);
    res.status(500).json({ message: "Failed to create prep category" });
  }
}

export async function updatePrepCategory(req: Request, res: Response) {
  try {
    const existing = await prisma.prepCategory.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ message: "Prep category not found" });

    const { name, description, status } = req.body;
    if (name !== undefined && !String(name).trim()) {
      return res.status(400).json({ message: "Category Name is required" });
    }
    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ message: `status must be one of ${VALID_STATUSES.join(", ")}` });
    }

    const category = await prisma.prepCategory.update({
      where: { id: req.params.id },
      data: {
        name: name !== undefined ? String(name).trim() : existing.name,
        description: description !== undefined ? description || null : existing.description,
        status: status ?? existing.status,
      },
      include: { _count: { select: { prepItems: true } } },
    });

    await logActivity(prisma, {
      entityType: "PrepCategory",
      entityId: category.id,
      entityName: category.name,
      action: "UPDATE",
      changes: diffFields(existing, category, PREP_CATEGORY_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.json(serializePrepCategory(category));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({ message: "A prep category with this name already exists." });
    }
    console.error("updatePrepCategory error:", error);
    res.status(500).json({ message: "Failed to update prep category" });
  }
}

/** Refused while Prep Items still point at it — same rule Product
 * Categories use (a category in use isn't deletable out from under
 * whatever it groups). */
export async function deletePrepCategory(req: Request, res: Response) {
  try {
    const inUse = await prisma.prepItem.count({ where: { prepCategoryId: req.params.id } });
    if (inUse > 0) {
      return res.status(409).json({
        message: `Can't delete — ${inUse} prep item(s) still use this category. Reassign them first.`,
      });
    }
    const deleted = await prisma.prepCategory.delete({ where: { id: req.params.id } });

    await logActivity(prisma, {
      entityType: "PrepCategory",
      entityId: deleted.id,
      entityName: deleted.name,
      action: "DELETE",
      changes: diffFields(deleted, {}, PREP_CATEGORY_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(204).send();
  } catch (error) {
    console.error("deletePrepCategory error:", error);
    res.status(500).json({ message: "Failed to delete prep category" });
  }
}

/* ------------------------------------------------------------------ */
/* Prep Items                                                          */
/* ------------------------------------------------------------------ */

const PREP_ITEM_INCLUDE = {
  prepCategory: { select: { id: true, name: true } },
  // The stock pool every batch of this recipe accumulates into. A
  // Product recipe line stores that pool's id, so exposing it here
  // lets the Create Product modal offer Prep Items directly instead of
  // going through Preparation Log.
  prepStock: { select: { id: true, stok: true, totalCostBasis: true, satuan: true } },
  ingredients: {
    include: {
      repackedItem: {
        select: {
          id: true,
          name: true,
          packSize: true,
          packUnit: true,
          // Cost inputs for level 3 — derived per read, never stored.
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
          planningUnit: true,
          weightPerPack: true,
          hargaBeli: true,
        },
      },
      // Only what the line shows — its cost is filled in by
      // attachNestedPrepCosts, which can follow nesting to any depth.
      sourcePrepItem: {
        select: { id: true, name: true, expectedOutputUnit: true },
      },
    },
  },
} as const;

/**
 * Output Qty and Base Unit are DERIVED here, never stored: the total is
 * the sum of the linked repacked items' pack sizes and stock list quantities,
 * and the unit is the first ingredient's own base unit.
 */
function serializePrepItem(item: any) {
  const ingredients = item.ingredients.map((line: any) => {
    if (line.sourceType === "RAW" || (!line.repackedItem && line.sourceType !== "PREP" && line.rawIngredient)) {
      const raw = line.rawIngredient;
      const cost = stockItemCosts(raw);
      const qty = line.quantity ?? 1;
      return {
        id: line.id,
        sourceType: "RAW" as const,
        rawIngredientId: raw?.id ?? null,
        repackedItemId: null,
        sourcePrepItemId: null,
        name: raw?.namaBahan ?? "Unknown Item",
        qty,
        unit: raw?.satuan ?? "",
        referenceCost: cost.reference * qty,
        currentCost: cost.current * qty,
      };
    } else if (line.sourceType === "PREP") {
      const prep = line.sourcePrepItem;
      const qty = line.quantity ?? 1;
      // Same figures prepItemCosts sums below, so the lines add up to the total.
      const subCosts = line.sourcePrepItemCosts ?? { costPerBaseUnit: 0, referenceCostPerBaseUnit: 0 };
      return {
        id: line.id,
        sourceType: "PREP" as const,
        sourcePrepItemId: prep?.id ?? null,
        repackedItemId: null,
        rawIngredientId: null,
        name: prep?.name ?? "Unknown Prep Item",
        qty,
        unit: prep?.expectedOutputUnit ?? "unit",
        referenceCost: subCosts.referenceCostPerBaseUnit * qty,
        currentCost: subCosts.costPerBaseUnit * qty,
      };
    } else {
      const repacked = line.repackedItem;
      const cost = repackedItemCosts(repacked);
      const packs = line.quantity ?? 1;
      return {
        id: line.id,
        sourceType: "REPACKED" as const,
        repackedItemId: repacked?.id ?? null,
        rawIngredientId: null,
        sourcePrepItemId: null,
        name: repacked?.name ?? "Unknown Repack",
        qty: (repacked?.packSize ?? 0) * packs,
        packCount: packs,
        packSize: repacked?.packSize ?? 0,
        unit: repacked?.packUnit ?? repacked?.sourceIngredient?.satuan ?? "",
        referenceCost: cost.reference * packs,
        currentCost: cost.current * packs,
      };
    }
  });

  // Level 3: the whole recipe costed from its Repacked Item, Raw Ingredient, and Prep Item lines.
  const costs = prepItemCosts(item);

  return {
    id: item.id,
    name: item.name,
    status: item.status,
    prepCategoryId: item.prepCategoryId,
    prepCategoryName: item.prepCategory?.name ?? null,
    prepStockId: item.prepStock?.id ?? null,
    ingredients,
    outputQty: item.expectedOutputQty ?? 1,
    baseUnit: item.expectedOutputUnit ?? "unit",
    referenceCost: costs.referenceCost,
    currentCost: costs.currentCost,
    costPerYield: costs.costPerYield,
    costPerBaseUnit: costs.costPerBaseUnit,
    referenceCostPerBaseUnit: costs.referenceCostPerBaseUnit,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export async function getPrepItems(req: Request, res: Response) {
  try {
    const search = (req.query.search as string) ?? "";
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "20", 10);
    const { status, prepCategoryId, repackedItemId } = req.query as Record<string, string | undefined>;

    const and: Prisma.PrepItemWhereInput[] = [];
    if (search) {
      and.push({
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { prepCategory: { name: { contains: search, mode: "insensitive" } } },
          { ingredients: { some: { repackedItem: { name: { contains: search, mode: "insensitive" } } } } },
          { ingredients: { some: { rawIngredient: { namaBahan: { contains: search, mode: "insensitive" } } } } },
          { ingredients: { some: { sourcePrepItem: { name: { contains: search, mode: "insensitive" } } } } },
        ],
      });
    }
    if (status) {
      const statuses = status.split(",").filter((s) => VALID_STATUSES.includes(s));
      if (statuses.length) and.push({ status: { in: statuses as any } });
    }
    if (prepCategoryId) and.push({ prepCategoryId });
    if (repackedItemId) and.push({ ingredients: { some: { repackedItemId } } });

    const where = and.length ? { AND: and } : {};

    const [items, total] = await Promise.all([
      prisma.prepItem.findMany({
        where,
        include: PREP_ITEM_INCLUDE,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.prepItem.count({ where }),
    ]);

    await attachNestedPrepCosts(prisma, items);
    res.json({
      items: items.map(serializePrepItem),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getPrepItems error:", error);
    res.status(500).json({ message: "Failed to fetch prep items" });
  }
}

/**
 * GET /api/prep-items/:id
 * Definition plus its history — every Preparation Log batch made from
 * this recipe, newest first.
 */
export async function getPrepItemById(req: Request, res: Response) {
  try {
    const item = await prisma.prepItem.findUnique({
      where: { id: req.params.id },
      include: {
        ...PREP_ITEM_INCLUDE,
        prepLogs: {
          orderBy: { createdAt: "desc" },
          take: parseInt((req.query.historyLimit as string) ?? "50", 10),
          select: {
            id: true,
            createdAt: true,
            totalOutputQuantity: true,
            outputUnit: true,
            assignedStaff: true,
            preparedIngredient: { select: { stok: true } },
          },
        },
      },
    });
    if (!item) return res.status(404).json({ message: "Prep item not found" });

    await attachNestedPrepCosts(prisma, [item]);
    res.json({
      ...serializePrepItem(item),
      history: item.prepLogs.map((log) => ({
        id: log.id,
        preparedAt: log.createdAt,
        qtyProduced: log.totalOutputQuantity,
        unit: log.outputUnit,
        preparedBy: log.assignedStaff,
        qtyRemaining: log.preparedIngredient?.stok ?? 0,
      })),
    });
  } catch (error) {
    console.error("getPrepItemById error:", error);
    res.status(500).json({ message: "Failed to fetch prep item" });
  }
}

/** Distinct values in use, for the page's Filter panel. */
export async function getPrepItemFilterOptions(_req: Request, res: Response) {
  try {
    const [categories, repackedItems, rawIngredients] = await Promise.all([
      prisma.prepCategory.findMany({
        where: { prepItems: { some: {} } },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.repackedItem.findMany({
        where: { prepItemUses: { some: {} } },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.rawIngredient.findMany({
        where: { prepItemUses: { some: {} } },
        select: { id: true, namaBahan: true },
        orderBy: { namaBahan: "asc" },
      }),
    ]);
    res.json({ categories, repackedItems, rawIngredients });
  } catch (error) {
    console.error("getPrepItemFilterOptions error:", error);
    res.status(500).json({ message: "Failed to fetch filter options" });
  }
}

interface PrepItemIngredientInput {
  sourceType?: "REPACKED" | "RAW" | "PREP";
  repackedItemId?: string | null;
  rawIngredientId?: string | null;
  sourcePrepItemId?: string | null;
  quantity?: number;
}

async function wouldCreateCycle(targetPrepItemId: string, candidateSourcePrepItemId: string): Promise<boolean> {
  if (targetPrepItemId === candidateSourcePrepItemId) return true;
  const visited = new Set<string>();
  const queue = [candidateSourcePrepItemId];
  while (queue.length > 0) {
    const currentId = queue.shift()!;
    if (currentId === targetPrepItemId) return true;
    if (visited.has(currentId)) continue;
    visited.add(currentId);

    const currentItem = await prisma.prepItem.findUnique({
      where: { id: currentId },
      select: {
        ingredients: {
          where: { sourceType: "PREP" },
          select: { sourcePrepItemId: true },
        },
      },
    });

    if (currentItem) {
      for (const ing of currentItem.ingredients) {
        if (ing.sourcePrepItemId) {
          if (ing.sourcePrepItemId === targetPrepItemId) return true;
          queue.push(ing.sourcePrepItemId);
        }
      }
    }
  }
  return false;
}

async function validatePrepItem(body: any, editingPrepItemId?: string) {
  const name = String(body.name ?? "").trim();
  const prepCategoryId = body.prepCategoryId ?? "";

  let rawIngredientsList: PrepItemIngredientInput[] = [];
  if (Array.isArray(body.ingredients) && body.ingredients.length > 0) {
    rawIngredientsList = body.ingredients;
  } else if (Array.isArray(body.repackedItemIds) && body.repackedItemIds.length > 0) {
    rawIngredientsList = body.repackedItemIds.map((id: string) => ({
      sourceType: "REPACKED",
      repackedItemId: id,
      quantity: 1,
    }));
  }

  if (!name) return { error: "Prep item name is required" };
  if (!prepCategoryId) return { error: "Prep category is required" };
  if (rawIngredientsList.length === 0) return { error: "Pick at least one source ingredient" };

  const parsedIngredients: {
    sourceType: "REPACKED" | "RAW" | "PREP";
    repackedItemId: string | null;
    rawIngredientId: string | null;
    sourcePrepItemId: string | null;
    quantity: number;
  }[] = [];

  const seenRepacked = new Set<string>();
  const seenRaw = new Set<string>();
  const seenPrep = new Set<string>();

  for (const ing of rawIngredientsList) {
    const sourceType = ing.sourceType === "RAW" ? "RAW" : ing.sourceType === "PREP" ? "PREP" : "REPACKED";
    const qty = Number(ing.quantity ?? 1);
    if (isNaN(qty) || qty <= 0) {
      return { error: "Ingredient quantity must be a positive number" };
    }

    if (sourceType === "RAW") {
      const rawId = ing.rawIngredientId?.trim() ?? "";
      if (!rawId) return { error: "Stock list ingredient is required for RAW source" };
      if (seenRaw.has(rawId)) return { error: "The same stock list item can't be added twice" };
      seenRaw.add(rawId);
      parsedIngredients.push({
        sourceType: "RAW",
        rawIngredientId: rawId,
        repackedItemId: null,
        sourcePrepItemId: null,
        quantity: qty,
      });
    } else if (sourceType === "PREP") {
      const prepId = ing.sourcePrepItemId?.trim() ?? "";
      if (!prepId) return { error: "Prep item ingredient is required for PREP source" };
      if (editingPrepItemId && prepId === editingPrepItemId) {
        return { error: "A prep item cannot use itself as an ingredient" };
      }
      if (seenPrep.has(prepId)) return { error: "The same prep item can't be added twice" };
      if (editingPrepItemId) {
        const isCycle = await wouldCreateCycle(editingPrepItemId, prepId);
        if (isCycle) {
          return { error: "Circular dependency detected: selecting this prep item would create a circular loop." };
        }
      }
      seenPrep.add(prepId);
      parsedIngredients.push({
        sourceType: "PREP",
        sourcePrepItemId: prepId,
        repackedItemId: null,
        rawIngredientId: null,
        quantity: qty,
      });
    } else {
      const repackedId = ing.repackedItemId?.trim() ?? "";
      if (!repackedId) return { error: "Repacked item is required for REPACKED source" };
      if (seenRepacked.has(repackedId)) return { error: "The same repacked item can't be added twice" };
      seenRepacked.add(repackedId);
      parsedIngredients.push({
        sourceType: "REPACKED",
        repackedItemId: repackedId,
        rawIngredientId: null,
        sourcePrepItemId: null,
        quantity: qty,
      });
    }
  }

  if (body.status && !VALID_STATUSES.includes(body.status)) {
    return { error: `status must be one of ${VALID_STATUSES.join(", ")}` };
  }

  const category = await prisma.prepCategory.findUnique({ where: { id: prepCategoryId } });
  if (!category) return { error: "Prep category not found" };

  if (seenRepacked.size > 0) {
    const foundRepacked = await prisma.repackedItem.count({
      where: { id: { in: Array.from(seenRepacked) } },
    });
    if (foundRepacked !== seenRepacked.size) {
      return { error: "One or more repacked items no longer exist" };
    }
  }

  if (seenRaw.size > 0) {
    const foundRaw = await prisma.rawIngredient.count({
      where: { id: { in: Array.from(seenRaw) } },
    });
    if (foundRaw !== seenRaw.size) {
      return { error: "One or more stock list items no longer exist" };
    }
  }

  if (seenPrep.size > 0) {
    const foundPrep = await prisma.prepItem.count({
      where: { id: { in: Array.from(seenPrep) } },
    });
    if (foundPrep !== seenPrep.size) {
      return { error: "One or more prep items no longer exist" };
    }
  }

  const parsedOutputQty = Number(body.outputQty ?? 1);
  if (isNaN(parsedOutputQty) || parsedOutputQty <= 0) {
    return { error: "Output quantity must be a positive number" };
  }
  const parsedOutputUnit = String(body.outputUnit ?? "unit").trim();
  if (!parsedOutputUnit) {
    return { error: "Output unit is required" };
  }

  return {
    data: {
      name,
      prepCategoryId,
      ingredients: parsedIngredients,
      status: body.status ?? "ACTIVE",
      expectedOutputQty: parsedOutputQty,
      expectedOutputUnit: parsedOutputUnit,
    },
  };
}

/**
 * Every Prep Item owns a stock pool from the moment it exists, at
 * stok 0 — not lazily on its first logged batch.
 */
async function ensurePrepStock(
  tx: Prisma.TransactionClient,
  prepItem: { id: string; name: string },
  satuan: string
) {
  const existing = await tx.preparedIngredient.findUnique({ where: { prepItemId: prepItem.id } });
  if (existing) {
    return tx.preparedIngredient.update({
      where: { id: existing.id },
      data: { name: prepItem.name, satuan },
    });
  }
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
      status: "CRITICAL", // nothing on hand yet
    },
  });
}



export async function createPrepItem(req: Request, res: Response) {
  try {
    const result = await validatePrepItem(req.body);
    if (result.error) return res.status(400).json({ message: result.error });
    const { name, prepCategoryId, ingredients, status, expectedOutputQty, expectedOutputUnit } = result.data!;

    const created = await prisma.$transaction(async (tx) => {
      const created = await tx.prepItem.create({
        data: {
          name,
          prepCategoryId,
          status,
          expectedOutputQty,
          expectedOutputUnit,
          ingredients: {
            create: ingredients.map((ing) => ({
              sourceType: ing.sourceType,
              repackedItemId: ing.repackedItemId,
              rawIngredientId: ing.rawIngredientId,
              sourcePrepItemId: ing.sourcePrepItemId,
              quantity: ing.quantity,
            })),
          },
        },
      });
      await ensurePrepStock(tx, created, expectedOutputUnit);

      await logActivity(tx, {
        entityType: "PrepItem",
        entityId: created.id,
        entityName: created.name,
        action: "CREATE",
        changes: diffFields({}, created, PREP_ITEM_LOG_FIELDS),
        actorName: req.actorName,
      });

      return tx.prepItem.findUniqueOrThrow({
        where: { id: created.id },
        include: PREP_ITEM_INCLUDE,
      });
    });
    await attachNestedPrepCosts(prisma, [created]);
    res.status(201).json(serializePrepItem(created));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({
        message: "A prep item with this name already exists in that category.",
      });
    }
    console.error("createPrepItem error:", error);
    res.status(500).json({ message: "Failed to create prep item" });
  }
}

/** Ingredients are replaced wholesale rather than diffed */
export async function updatePrepItem(req: Request, res: Response) {
  try {
    const existing = await prisma.prepItem.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ message: "Prep item not found" });

    const result = await validatePrepItem(
      {
        name: req.body.name ?? existing.name,
        prepCategoryId: req.body.prepCategoryId ?? existing.prepCategoryId,
        ingredients: req.body.ingredients,
        repackedItemIds: req.body.repackedItemIds,
        status: req.body.status ?? existing.status,
        outputQty: req.body.outputQty ?? existing.expectedOutputQty,
        outputUnit: req.body.outputUnit ?? existing.expectedOutputUnit,
      },
      existing.id
    );
    if (result.error) return res.status(400).json({ message: result.error });
    const { name, prepCategoryId, ingredients, status, expectedOutputQty, expectedOutputUnit } = result.data!;

    // Stock and every recipe line pointing at this item are bare numbers
    // in its output unit — relabelling the unit would silently rescale
    // them all (500 ml on hand becomes "500 L"). Only allow it while
    // nothing depends on the old unit.
    if (expectedOutputUnit !== (existing.expectedOutputUnit ?? "unit").trim()) {
      const [pool, prepUses] = await Promise.all([
        prisma.preparedIngredient.findUnique({
          where: { prepItemId: existing.id },
          select: { stok: true, satuan: true, _count: { select: { menuIngredients: true } } },
        }),
        prisma.prepItemIngredient.count({ where: { sourcePrepItemId: existing.id } }),
      ]);
      const blockers: string[] = [];
      if (pool && pool.stok > 0) blockers.push(`${pool.stok} ${pool.satuan} still in stock`);
      if (prepUses > 0) blockers.push(`used in ${prepUses} other prep item recipe(s)`);
      if (pool && pool._count.menuIngredients > 0) {
        blockers.push(`used in ${pool._count.menuIngredients} product recipe(s)`);
      }
      if (blockers.length > 0) {
        return res.status(409).json({
          message: `Can't change the output unit of "${existing.name}" from ${existing.expectedOutputUnit} to ${expectedOutputUnit} — ${blockers.join(", ")}. Quantities are stored in the current unit, so changing it would rescale them.`,
        });
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.prepItemIngredient.deleteMany({ where: { prepItemId: req.params.id } });
      const edited = await tx.prepItem.update({
        where: { id: req.params.id },
        data: {
          name,
          prepCategoryId,
          status,
          expectedOutputQty,
          expectedOutputUnit,
          ingredients: {
            create: ingredients.map((ing) => ({
              sourceType: ing.sourceType,
              repackedItemId: ing.repackedItemId,
              rawIngredientId: ing.rawIngredientId,
              sourcePrepItemId: ing.sourcePrepItemId,
              quantity: ing.quantity,
            })),
          },
        },
      });
      await ensurePrepStock(tx, edited, expectedOutputUnit);

      await logActivity(tx, {
        entityType: "PrepItem",
        entityId: edited.id,
        entityName: edited.name,
        action: "UPDATE",
        changes: diffFields(existing, edited, PREP_ITEM_LOG_FIELDS),
        actorName: req.actorName,
      });

      return tx.prepItem.findUniqueOrThrow({
        where: { id: edited.id },
        include: PREP_ITEM_INCLUDE,
      });
    });
    await attachNestedPrepCosts(prisma, [updated]);
    res.json(serializePrepItem(updated));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({
        message: "A prep item with this name already exists in that category.",
      });
    }
    console.error("updatePrepItem error:", error);
    res.status(500).json({ message: "Failed to update prep item" });
  }
}

/** Refused while Prep Log batches reference it — the FK is SetNull
 * (Prisma's only option for an optional relation), so without this a
 * delete would silently orphan real production history. */
export async function deletePrepItem(req: Request, res: Response) {
  try {
    const existing = await prisma.prepItem.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { prepLogs: true } } },
    });
    if (!existing) return res.status(404).json({ message: "Prep item not found" });

    if (existing._count.prepLogs > 0) {
      return res.status(409).json({
        message: `Can't delete — "${existing.name}" has ${existing._count.prepLogs} prep log batch(es) behind it. Set it to Inactive instead.`,
      });
    }

    const prepUsesCount = await prisma.prepItemIngredient.count({
      where: { sourcePrepItemId: existing.id },
    });
    if (prepUsesCount > 0) {
      return res.status(409).json({
        message: `Can't delete — "${existing.name}" is used as an ingredient in ${prepUsesCount} other prep item recipe(s). Remove it there first.`,
      });
    }

    // Its stock pool goes with it (created alongside the item — see
    // ensurePrepStock), unless a Product recipe still points at that
    // pool, in which case neither may vanish.
    const pool = await prisma.preparedIngredient.findUnique({
      where: { prepItemId: existing.id },
      include: { _count: { select: { menuIngredients: true } } },
    });
    if (pool && pool._count.menuIngredients > 0) {
      return res.status(409).json({
        message: `Can't delete — "${existing.name}" is used as an ingredient in ${pool._count.menuIngredients} product recipe(s). Remove it there first.`,
      });
    }

    await prisma.$transaction(async (tx) => {
      if (pool) await tx.preparedIngredient.delete({ where: { id: pool.id } });
      await tx.prepItem.delete({ where: { id: req.params.id } });

      await logActivity(tx, {
        entityType: "PrepItem",
        entityId: existing.id,
        entityName: existing.name,
        action: "DELETE",
        changes: diffFields(existing, {}, PREP_ITEM_LOG_FIELDS),
        actorName: req.actorName,
      });
    });
    res.status(204).send();
  } catch (error) {
    console.error("deletePrepItem error:", error);
    res.status(500).json({ message: "Failed to delete prep item" });
  }
}

/** Wipes every prep item with no prep-log history, same rule the
 * per-row delete above enforces. */
export async function resetPrepItems(req: Request, res: Response) {
  try {
    const { confirmationText } = req.body;
    if (
      typeof confirmationText !== "string" ||
      confirmationText.trim().toLowerCase() !== PREP_ITEMS_RESET_PHRASE
    ) {
      return res.status(400).json({ message: `Type "${PREP_ITEMS_RESET_PHRASE}" exactly to confirm.` });
    }

    const kept = await prisma.prepItem.count({ where: { prepLogs: { some: {} } } });
    const { count: deleted } = await prisma.prepItem.deleteMany({ where: { prepLogs: { none: {} } } });

    await logActivity(prisma, {
      entityType: "PrepItem",
      entityId: "bulk-reset",
      entityName: "Prep Items (bulk reset)",
      action: "DELETE",
      changes: [{ field: "deleted", from: null, to: deleted }],
      actorName: req.actorName,
    });

    res.json({
      message:
        kept > 0
          ? `Reset complete. ${deleted} prep item(s) removed; ${kept} kept because they still have prep log history.`
          : `Reset complete. ${deleted} prep item(s) removed.`,
      deleted,
      kept,
    });
  } catch (error) {
    console.error("resetPrepItems error:", error);
    res.status(500).json({ message: "Failed to reset prep items" });
  }
}
