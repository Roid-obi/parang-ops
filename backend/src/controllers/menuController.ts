import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import { computeProfitability, preparedUnitCostOf } from "../utils/recipeCost";
import {
  packedStockCosts,
  prepItemCosts,
  repackedItemCosts,
  stockItemCosts,
  REPACK_COMPOSITION_COST_SELECT,
} from "../utils/costing";
import { attachNestedPrepCosts } from "../utils/nestedPrepCosts";
import { logActivity, diffFields } from "../utils/activityLog";
import { productNameKey } from "../utils/productName";

/**
 * Product names are how sales are tracked from Majoo (see
 * salesImportController's resolveProductsForRows), so two products may
 * not share a name under `productNameKey` — otherwise a Majoo row
 * couldn't tell which one it belongs to. Returns the other product
 * already holding `name`, if any. Compared in JS rather than SQL
 * because the key also folds spacing and Unicode form, which a plain
 * case-insensitive DB filter wouldn't.
 */
export async function findProductNameClash(name: string, excludeId?: string) {
  const key = productNameKey(name);
  if (!key) return null;
  const menus = await prisma.menu.findMany({
    where: excludeId ? { NOT: { id: excludeId } } : undefined,
    select: { id: true, menuName: true },
  });
  return menus.find((m) => productNameKey(m.menuName) === key) ?? null;
}

/** Trims and collapses inner spaces, so what's stored is exactly what
 * should be typed into Majoo too. */
function cleanProductName(name: unknown): string {
  return String(name ?? "").trim().replace(/\s+/g, " ");
}

function nameClashMessage(name: string) {
  return `A product named "${name}" already exists. Product names must be unique — they are how sales from Majoo are matched.`;
}

const MENU_LOG_FIELDS = [
  "menuName",
  "majooSku",
  "segment",
  "productCategoryId",
  "sellingPrice",
  "wasteBufferMode",
  "wasteBufferValue",
] as const;

/** Distinguishes "the caller sent an unusable recipe" (400) from a real
 * server fault (500) — buildIngredientRows throws for both a rejected
 * ingredient source and a dangling id. */
function isRecipeInputError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message.includes("not found") || error.message.includes("ingredient"))
  );
}

export const menuInclude = {
  // Sales Log shows a matched row's category straight off the product,
  // so it travels with every serialized menu.
  productCategory: { select: { id: true, name: true } },
  ingredients: {
    include: {
      rawIngredient: {
        select: {
          id: true,
          namaBahan: true,
          satuan: true,
          pricePerUnit: true,
          planningUnit: true,
          weightPerPack: true,
          stok: true,
          hargaBeli: true,
        },
      },
      repackedItem: {
        select: {
          id: true,
          name: true,
          packSize: true,
          sourceIngredient: {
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
          ingredients: REPACK_COMPOSITION_COST_SELECT,
        },
      },
      packedStock: {
        select: {
          id: true,
          packName: true,
          weightUnit: true,
          weightPerPack: true,
          sourceIngredient: {
            select: { id: true, namaBahan: true, hargaBeli: true, stok: true },
          },
          // A blend's frozen composition — costed per source by
          // packedStockCosts. Same cost fields as sourceIngredient above.
          ingredients: {
            select: {
              quantityPerPack: true,
              rawIngredient: { select: { hargaBeli: true, stok: true } },
            },
          },
        },
      },
      preparedIngredient: {
        select: {
          id: true,
          name: true,
          satuan: true,
          totalCostBasis: true,
          stok: true,
          // The Prep Item recipe behind this pool — level 4's cost is
          // derived down this chain (prep item → repacked items →
          // stock list), never from a stored figure.
          prepItem: {
            select: {
              id: true,
              name: true,
              expectedOutputQty: true,
              expectedOutputUnit: true,
              ingredients: {
                include: {
                  rawIngredient: {
                    select: {
                      stok: true,
                      pricePerUnit: true,
                      planningUnit: true,
                      weightPerPack: true,
                      hargaBeli: true,
                    },
                  },
                  repackedItem: {
                    select: {
                      packSize: true,
                      sourceIngredient: {
                        select: {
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
                },
              },
            },
          },
        },
      },
    },
  },
} as const;

/**
 * Computes the Waste Buffer amount from a menu's own mode/value
 * against a given ingredient cost — PERCENTAGE is a % of that cost
 * (e.g. 5 = 5%), FIXED is a flat Rp amount regardless of it. No mode
 * (or no value) means no buffer at all.
 */
function computeWasteBuffer(
  mode: "PERCENTAGE" | "FIXED" | null | undefined,
  value: number | null | undefined,
  ingredientCost: number
): number {
  if (!mode || !value) return 0;
  if (mode === "PERCENTAGE") return Math.round(ingredientCost * (value / 100));
  return Math.round(value);
}

/**
 * Recomputes each ingredient's cost LIVE from its current packed/prep
 * source, and sums those into the menu's ingredientCost — rather than
 * trusting the stored snapshot fields (which only update when the
 * recipe itself is next saved). This is what makes "Total COGS" on
 * the Products page an always-accurate, automatically-calculated
 * number: if a raw ingredient's purchase price changes, or a Prep Log
 * batch shifts a PreparedIngredient's weighted-average cost, every
 * product using it reflects that the next time it's viewed — no
 * re-save required.
 *
 * `totalCogs` = `ingredientCost` + the manual Waste Buffer (see
 * computeWasteBuffer) — the buffer is a deliberate safety-net
 * estimate for spillage/failed shots/etc, kept as its own line here
 * (never silently merged into ingredientCost) so it stays auditable —
 * distinct from the Sales Log's own WASTE transaction category, which
 * tracks *real* waste event-by-event as it actually happens.
 *
 * The stored `costAtUse`/`totalCogs`/`margin`/`costPercentage`
 * columns are left untouched on disk (still written at create/update
 * time) — they're just no longer what gets served here. They remain
 * useful as a creation-time reference and aren't read by anything
 * else (Transaction costing is entirely independent — see
 * transactionStock.ts, which always computes its own live cost at
 * sale time regardless of what a Menu's row says, and deliberately
 * does NOT apply the Waste Buffer — a per-sale ingredient cost
 * snapshot isn't the place for a planning-side estimate).
 */
/** Fills in nested Prep Item costs for every PREPARED line — call before serializeMenu. */
export async function attachMenuPrepCosts(menus: any[]) {
  await attachNestedPrepCosts(
    prisma,
    menus.flatMap((m) => m.ingredients.map((mi: any) => mi.preparedIngredient?.prepItem))
  );
}

export function serializeMenu(menu: any) {
  const ingredients = menu.ingredients.map((mi: any) => {
    // Defensive: a recipe row can end up pointing at a source that no
    // longer exists — treat a "dangling" row as zero-cost/unnamed rather
    // than crashing the whole menu over one bad row.
    const missingSource =
      mi.sourceType === "RAW"
        ? !mi.rawIngredient
        : mi.sourceType === "REPACKED"
        ? !mi.repackedItem
        : mi.sourceType === "PACKED"
        ? !mi.packedStock
        : !mi.preparedIngredient;

    let referenceCostAtUse = 0;
    let currentCostAtUse = 0;
    let namaBahan = "(ingredient removed)";
    let satuan = "";

    if (!missingSource) {
      if (mi.sourceType === "RAW") {
        const costs = stockItemCosts(mi.rawIngredient);
        referenceCostAtUse = Math.round(costs.reference * mi.quantity);
        currentCostAtUse = Math.round(costs.current * mi.quantity);
        namaBahan = mi.rawIngredient.namaBahan;
        satuan = mi.rawIngredient.satuan;
      } else if (mi.sourceType === "REPACKED") {
        const costs = repackedItemCosts(mi.repackedItem);
        referenceCostAtUse = Math.round(costs.reference * mi.quantity);
        currentCostAtUse = Math.round(costs.current * mi.quantity);
        namaBahan = mi.repackedItem.name;
        satuan = "pack";
      } else if (mi.sourceType === "PACKED") {
        const costs = packedStockCosts(mi.packedStock);
        referenceCostAtUse = Math.round(costs.reference * mi.quantity);
        currentCostAtUse = Math.round(costs.current * mi.quantity);
        namaBahan = `${mi.packedStock.sourceIngredient?.namaBahan ?? ""} — ${mi.packedStock.packName}`;
        satuan = mi.packedStock.weightUnit;
      } else {
        // PREPARED
        const prep = mi.preparedIngredient?.prepItem
          ? prepItemCosts(mi.preparedIngredient.prepItem)
          : null;
        referenceCostAtUse = prep
          ? Math.round(prep.referenceCostPerBaseUnit * mi.quantity)
          : 0;
        currentCostAtUse = prep
          ? Math.round(prep.costPerBaseUnit * mi.quantity)
          : Math.round(preparedUnitCostOf(mi.preparedIngredient) * mi.quantity);
        namaBahan = mi.preparedIngredient?.name ?? "(ingredient removed)";
        satuan = mi.preparedIngredient?.satuan ?? "";
      }
    }

    const liveCostAtUse = referenceCostAtUse || currentCostAtUse;

    return {
      referenceCostAtUse,
      currentCostAtUse,
      id: mi.id,
      sourceType: mi.sourceType,
      packedStockId: mi.packedStockId,
      preparedIngredientId: mi.preparedIngredientId,
      repackedItemId: mi.repackedItemId,
      rawIngredientId: mi.rawIngredientId,
      namaBahan,
      satuan,
      quantity: mi.quantity,
      costAtUse: liveCostAtUse,
    };
  });

  // ingredientCost IS the reference-priced total (see costAtUse above);
  // currentCost is the actual-cost comparison.
  const ingredientCost = ingredients.reduce((sum: number, mi: any) => sum + mi.costAtUse, 0);
  const currentCost = ingredients.reduce((sum: number, mi: any) => sum + mi.currentCostAtUse, 0);
  const wasteBufferAmount = computeWasteBuffer(
    menu.wasteBufferMode,
    menu.wasteBufferValue,
    ingredientCost
  );
  // `currentCost` is the live ingredient cost; `totalRecipeCost` adds
  // the manual Waste Buffer on top. totalCogs is kept as an alias of
  // totalRecipeCost so existing callers (Sales Import, Dashboard,
  // Products cards) keep working unchanged.
  const totalCogs = ingredientCost + wasteBufferAmount;
  const { margin, costPercentage } = computeProfitability(menu.sellingPrice, totalCogs);

  return {
    id: menu.id,
    menuName: menu.menuName,
    majooSku: menu.majooSku,
    segment: menu.segment,
    productCategoryId: menu.productCategoryId,
    productCategoryName: menu.productCategory?.name ?? null,
    sellingPrice: menu.sellingPrice,
    wasteBufferMode: menu.wasteBufferMode,
    wasteBufferValue: menu.wasteBufferValue,
    ingredientCost,
    wasteBufferAmount,
    // The three figures the Products view shows, all derived:
    referenceCost: ingredientCost,
    currentCost,
    totalRecipeCost: totalCogs,
    totalCogs,
    margin,
    costPercentage,
    createdAt: menu.createdAt,
    updatedAt: menu.updatedAt,
    ingredients,
  };
}

/**
 * Builds recipe ingredient rows for create/update, resolving each row
 * against Stock List (RAW), Repacked Items (REPACKED), Prep Items
 * (PREPARED), or legacy Repacked Stock (PACKED).
 */
async function buildIngredientRows(
  rows: { sourceType: "PACKED" | "PREPARED" | "REPACKED" | "RAW"; ingredientId: string; quantity: number }[]
) {
  const packedIds = rows.filter((r) => r.sourceType === "PACKED").map((r) => r.ingredientId);
  const preparedIds = rows.filter((r) => r.sourceType === "PREPARED").map((r) => r.ingredientId);
  const repackedIds = rows.filter((r) => r.sourceType === "REPACKED").map((r) => r.ingredientId);
  const rawIds = rows.filter((r) => r.sourceType === "RAW").map((r) => r.ingredientId);

  const [packedStocks, preparedIngredients, repackedItems, rawIngredients] = await Promise.all([
    packedIds.length
      ? prisma.packedStock.findMany({
          where: { id: { in: packedIds } },
          include: { sourceIngredient: true, ingredients: { include: { rawIngredient: true } } },
        })
      : [],
    preparedIds.length
      ? prisma.preparedIngredient.findMany({ where: { id: { in: preparedIds } } })
      : [],
    repackedIds.length
      ? prisma.repackedItem.findMany({
          where: { id: { in: repackedIds } },
          include: {
            sourceIngredient: true,
            ingredients: { orderBy: { position: "asc" }, include: { rawIngredient: true } },
          },
        })
      : [],
    rawIds.length
      ? prisma.rawIngredient.findMany({ where: { id: { in: rawIds } } })
      : [],
  ]);

  const packedById = new Map(packedStocks.map((p) => [p.id, p]));
  const preparedById = new Map(preparedIngredients.map((i) => [i.id, i]));
  const repackedById = new Map(repackedItems.map((r) => [r.id, r]));
  const rawById = new Map(rawIngredients.map((r) => [r.id, r]));

  const built = rows.map((row) => {
    if (row.sourceType === "RAW") {
      const raw = rawById.get(row.ingredientId);
      if (!raw) throw new Error(`Stock list item ${row.ingredientId} not found`);
      const costs = stockItemCosts(raw);
      return {
        sourceType: "RAW" as const,
        packedStockId: null,
        preparedIngredientId: null,
        repackedItemId: null,
        rawIngredientId: raw.id,
        quantity: row.quantity,
        costAtUse: Math.round(costs.reference * row.quantity),
      };
    }

    if (row.sourceType === "REPACKED") {
      const repacked = repackedById.get(row.ingredientId);
      if (!repacked) throw new Error(`Repacked item ${row.ingredientId} not found`);
      const costs = repackedItemCosts(repacked);
      return {
        sourceType: "REPACKED" as const,
        packedStockId: null,
        preparedIngredientId: null,
        repackedItemId: repacked.id,
        rawIngredientId: null,
        quantity: row.quantity,
        costAtUse: Math.round(costs.reference * row.quantity),
      };
    }

    if (row.sourceType === "PACKED") {
      const packedStock = packedById.get(row.ingredientId);
      if (!packedStock) {
        throw new Error(`Repacked stock item ${row.ingredientId} not found`);
      }
      return {
        sourceType: "PACKED" as const,
        packedStockId: packedStock.id,
        preparedIngredientId: null,
        repackedItemId: null,
        rawIngredientId: null,
        quantity: row.quantity,
        costAtUse: Math.round(packedStockCosts(packedStock).current * row.quantity),
      };
    }

    const ingredient = preparedById.get(row.ingredientId);
    if (!ingredient) {
      throw new Error(`Prepared ingredient ${row.ingredientId} not found`);
    }
    return {
      sourceType: "PREPARED" as const,
      packedStockId: null,
      preparedIngredientId: ingredient.id,
      repackedItemId: null,
      rawIngredientId: null,
      quantity: row.quantity,
      costAtUse: Math.round(preparedUnitCostOf(ingredient) * row.quantity),
    };
  });

  const ingredientCost = built.reduce((sum, r) => sum + r.costAtUse, 0);
  return { built, ingredientCost };
}

/**
 * GET /api/menus
 * Supports ?search= (matches menuName), ?segment= (exact
 * match), pagination via ?page=&limit=. Also returns a `summary`
 * computed over the full filtered set (not just the current page):
 * total menu count, avg selling price, avg COGS, avg margin.
 */
export async function getMenus(req: Request, res: Response) {
  try {
    const search = (req.query.search as string) ?? "";
    const segment = req.query.segment as string | undefined;
    const productCategoryId = req.query.productCategoryId as string | undefined;
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "6", 10);

    const andConditions: any[] = [];
    if (search) {
      andConditions.push({
        menuName: { contains: search, mode: "insensitive" as const },
      });
    }
    if (segment) andConditions.push({ segment });
    // Used by Category List's Product Category Detail modal in place
    // of GET /api/product-categories/:id's own bundled `products` list
    // when a caller wants pagination/search over a large category —
    // the Detail modal itself uses the bundled list for simplicity at
    // this app's scale.
    if (productCategoryId) andConditions.push({ productCategoryId });
    const where = andConditions.length ? { AND: andConditions } : {};

    const [pageItems, total, allMatching] = await Promise.all([
      prisma.menu.findMany({
        where,
        include: menuInclude,
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.menu.count({ where }),
      // Summary is averaged over live-computed costs across the WHOLE
      // filtered set, not just the current page — and not from the
      // stored totalCogs/margin columns (see serializeMenu's comment
      // on why those can be stale). Fine at this app's scale; would
      // need a different approach if the menu count grew large.
      prisma.menu.findMany({ where, include: menuInclude }),
    ]);

    await attachMenuPrepCosts([...pageItems, ...allMatching]);
    const items = pageItems.map(serializeMenu);
    const allSerialized = allMatching.map(serializeMenu);
    const avg = (values: number[]) =>
      values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0;

    res.json({
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      summary: {
        totalMenu: total,
        avgSellingPrice: Math.round(avg(allSerialized.map((m) => m.sellingPrice))),
        avgCogs: Math.round(avg(allSerialized.map((m) => m.totalCogs))),
        avgMargin: Math.round(avg(allSerialized.map((m) => m.margin))),
      },
    });
  } catch (error) {
    console.error("getMenus error:", error);
    res.status(500).json({ message: "Failed to fetch menus" });
  }
}

/**
 * GET /api/menus/:id
 */
export async function getMenuById(req: Request, res: Response) {
  try {
    const menu = await prisma.menu.findUnique({
      where: { id: req.params.id },
      include: menuInclude,
    });

    if (!menu) {
      return res.status(404).json({ message: "Menu not found" });
    }

    await attachMenuPrepCosts([menu]);
    res.json(serializeMenu(menu));
  } catch (error) {
    console.error("getMenuById error:", error);
    res.status(500).json({ message: "Failed to fetch menu" });
  }
}

/**
 * POST /api/menus
 * Body: { menuName, segment, sellingPrice,
 *         wasteBufferMode?, wasteBufferValue?,
 *         ingredients: [{ sourceType, ingredientId, quantity }] }
 */
export async function createMenu(req: Request, res: Response) {
  try {
    const {
      menuName,
      majooSku,
      segment,
      productCategoryId,
      sellingPrice,
      wasteBufferMode,
      wasteBufferValue,
      ingredients,
    } = req.body;

    const cleanName = cleanProductName(menuName);
    if (!cleanName || sellingPrice === undefined) {
      return res.status(400).json({
        message: "menuName and sellingPrice are required fields",
      });
    }
    const clash = await findProductNameClash(cleanName);
    if (clash) {
      return res.status(409).json({ message: nameClashMessage(clash.menuName) });
    }
    if (!Array.isArray(ingredients) || ingredients.length === 0) {
      return res.status(400).json({
        message: "At least one recipe ingredient is required",
      });
    }
    if (wasteBufferMode && !["PERCENTAGE", "FIXED"].includes(wasteBufferMode)) {
      return res.status(400).json({ message: "wasteBufferMode must be PERCENTAGE or FIXED" });
    }

    const { built, ingredientCost } = await buildIngredientRows(ingredients);
    const wasteBufferAmount = computeWasteBuffer(wasteBufferMode, wasteBufferValue, ingredientCost);
    const totalCogs = ingredientCost + wasteBufferAmount;
    const { margin, costPercentage } = computeProfitability(
      Number(sellingPrice),
      totalCogs
    );

    const menu = await prisma.menu.create({
      data: {
        menuName: cleanName,
        majooSku: majooSku || null,
        segment: segment ?? "ESPRESSO_BASED",
        // Optional link into the new Category List module (Product
        // Categories tab) — independent of `segment` above. See
        // schema.prisma's comment on this field.
        productCategoryId: productCategoryId || null,
        sellingPrice: Number(sellingPrice),
        wasteBufferMode: wasteBufferMode || null,
        wasteBufferValue: wasteBufferValue ? Number(wasteBufferValue) : null,
        totalCogs,
        margin,
        costPercentage,
        ingredients: { create: built },
      },
      include: menuInclude,
    });

    await logActivity(prisma, {
      entityType: "Menu",
      entityId: menu.id,
      entityName: menu.menuName,
      action: "CREATE",
      changes: diffFields({}, menu, MENU_LOG_FIELDS),
      actorName: req.actorName,
    });

    await attachMenuPrepCosts([menu]);
    res.status(201).json(serializeMenu(menu));
  } catch (error) {
    console.error("createMenu error:", error);
    res.status(isRecipeInputError(error) ? 400 : 500).json({
      message: error instanceof Error ? error.message : "Failed to create menu",
    });
  }
}

/**
 * PUT /api/menus/:id
 * Replaces the full ingredient list and recomputes cost fields, since
 * a recipe's ingredient set is edited as a whole in the modal rather
 * than incrementally.
 */
export async function updateMenu(req: Request, res: Response) {
  try {
    const existing = await prisma.menu.findUnique({
      where: { id: req.params.id },
    });
    if (!existing) {
      return res.status(404).json({ message: "Menu not found" });
    }

    const {
      menuName,
      majooSku,
      segment,
      productCategoryId,
      sellingPrice,
      wasteBufferMode,
      wasteBufferValue,
      ingredients,
    } = req.body;

    if (!Array.isArray(ingredients) || ingredients.length === 0) {
      return res.status(400).json({
        message: "At least one recipe ingredient is required",
      });
    }
    if (wasteBufferMode && !["PERCENTAGE", "FIXED"].includes(wasteBufferMode)) {
      return res.status(400).json({ message: "wasteBufferMode must be PERCENTAGE or FIXED" });
    }

    let newMenuName = existing.menuName;
    if (menuName !== undefined) {
      newMenuName = cleanProductName(menuName);
      if (!newMenuName) {
        return res.status(400).json({ message: "menuName cannot be empty" });
      }
      const clash = await findProductNameClash(newMenuName, existing.id);
      if (clash) {
        return res.status(409).json({ message: nameClashMessage(clash.menuName) });
      }
    }

    const newSellingPrice =
      sellingPrice !== undefined ? Number(sellingPrice) : existing.sellingPrice;
    const newWasteBufferMode =
      wasteBufferMode !== undefined ? wasteBufferMode || null : existing.wasteBufferMode;
    const newWasteBufferValue =
      wasteBufferValue !== undefined
        ? wasteBufferValue
          ? Number(wasteBufferValue)
          : null
        : existing.wasteBufferValue;

    const { built, ingredientCost } = await buildIngredientRows(ingredients);
    const wasteBufferAmount = computeWasteBuffer(newWasteBufferMode, newWasteBufferValue, ingredientCost);
    const totalCogs = ingredientCost + wasteBufferAmount;
    const { margin, costPercentage } = computeProfitability(
      newSellingPrice,
      totalCogs
    );

    const menu = await prisma.$transaction(async (tx) => {
      await tx.menuIngredient.deleteMany({ where: { menuId: existing.id } });
      return tx.menu.update({
        where: { id: existing.id },
        data: {
          menuName: newMenuName,
          majooSku: majooSku !== undefined ? majooSku || null : existing.majooSku,
          segment: segment ?? existing.segment,
          productCategoryId:
            productCategoryId !== undefined
              ? productCategoryId || null
              : existing.productCategoryId,
          sellingPrice: newSellingPrice,
          wasteBufferMode: newWasteBufferMode,
          wasteBufferValue: newWasteBufferValue,
          totalCogs,
          margin,
          costPercentage,
          ingredients: { create: built },
        },
        include: menuInclude,
      });
    });

    await logActivity(prisma, {
      entityType: "Menu",
      entityId: menu.id,
      entityName: menu.menuName,
      action: "UPDATE",
      changes: diffFields(existing, menu, MENU_LOG_FIELDS),
      actorName: req.actorName,
    });

    await attachMenuPrepCosts([menu]);
    res.json(serializeMenu(menu));
  } catch (error) {
    console.error("updateMenu error:", error);
    res.status(isRecipeInputError(error) ? 400 : 500).json({
      message: error instanceof Error ? error.message : "Failed to update menu",
    });
  }
}

/**
 * DELETE /api/menus/:id
 * MenuIngredient rows cascade automatically; any Transaction that
 * used this product has its menuId set to null rather than being
 * blocked or deleted (a past sale's own record shouldn't disappear
 * just because the product later did) — so this should always
 * succeed. The P2003 catch below is a safety net, not a normally-hit
 * path.
 */
export async function deleteMenu(req: Request, res: Response) {
  try {
    const deleted = await prisma.menu.delete({ where: { id: req.params.id } });

    await logActivity(prisma, {
      entityType: "Menu",
      entityId: deleted.id,
      entityName: deleted.menuName,
      action: "DELETE",
      changes: diffFields(deleted, {}, MENU_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(204).send();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return res.status(409).json({
        message: "Can't delete — this product is still referenced elsewhere.",
      });
    }
    console.error("deleteMenu error:", error);
    res.status(500).json({ message: "Failed to delete menu" });
  }
}

const PRODUCTS_RESET_PHRASE = "confirm reset products";

/**
 * POST /api/menus/reset
 * Wipes every Product (Menu) — recipe lines (MenuIngredient) cascade
 * with it, and past Sales Log history is untouched: `Transaction.menu`
 * is `onDelete: SetNull` with `menuName` snapshotted at sale time (see
 * schema.prisma's comment on that relation), so old sales keep
 * showing the product name they sold under even after the product
 * itself is gone. Same "detach, don't block" precedent as Stock
 * List's own reset.
 */
export async function resetProductsData(req: Request, res: Response) {
  try {
    const { confirmationText } = req.body;
    if (
      typeof confirmationText !== "string" ||
      confirmationText.trim().toLowerCase() !== PRODUCTS_RESET_PHRASE
    ) {
      return res.status(400).json({
        message: `Type "${PRODUCTS_RESET_PHRASE}" exactly to confirm.`,
      });
    }

    const affectedSales = await prisma.transaction.count({ where: { menuId: { not: null } } });
    const { count: deleted } = await prisma.menu.deleteMany({});

    await logActivity(prisma, {
      entityType: "Menu",
      entityId: "bulk-reset",
      entityName: "Products (bulk reset)",
      action: "DELETE",
      changes: [{ field: "deleted", from: null, to: deleted }],
      actorName: req.actorName,
    });

    res.json({
      message:
        affectedSales > 0
          ? `Reset complete. ${deleted} product(s) removed. ${affectedSales} past Sales Log entr${affectedSales === 1 ? "y keeps" : "ies keep"} its recorded product name.`
          : `Reset complete. ${deleted} product(s) removed.`,
    });
  } catch (error) {
    console.error("resetProductsData error:", error);
    res.status(500).json({ message: "Failed to reset Products" });
  }
}
