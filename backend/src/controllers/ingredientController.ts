import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import { deriveStockStatus, comparableLowStockThreshold } from "../utils/stockStatus";
import { applyPurchase, applyAdjustment } from "../utils/rawIngredientStock";
import { stockItemCosts } from "../utils/costing";
import { logActivity, diffFields } from "../utils/activityLog";

/** Definitional fields logged by the RawIngredient activity trail —
 * deliberately excludes stok/hargaBeli/tanggalBeli/dibeliOleh, which
 * already have their own history via RawIngredientStockEvent (see
 * purchaseIngredient/adjustIngredient below). */
const RAW_INGREDIENT_LOG_FIELDS = [
  "namaBahan",
  "brand",
  "stockCategory",
  "subKategori",
  "inventoryCategoryId",
  "costGroup",
  "satuan",
  "planningUnit",
  "weightPerPack",
  "weightPerPackUnit",
  "stockPlanned",
  "pricePerUnit",
  "lowStockThreshold",
  "lowStockThresholdUnit",
  "supplier",
  "supplierContact",
  "tanggalExpired",
  "imageUrl",
] as const;

/**
 * Level 1 of the cost hierarchy — attaches each item's reference and
 * current cost PER BASE UNIT to the response. Derived on every read,
 * never stored: `pricePerUnit` (editable, per purchase unit) and
 * `hargaBeli`/`stok` (from real purchases) are the only inputs, and
 * everything downstream — Repacked Items, Prep Items, Products — is
 * built on top of these two numbers. See utils/costing.ts.
 */
function withStockCosts<T extends Parameters<typeof stockItemCosts>[0]>(item: T) {
  const { reference, current } = stockItemCosts(item);
  return { ...item, referenceCostPerBaseUnit: reference, currentCostPerBaseUnit: current };
}

/**
 * GET /api/ingredients/taxonomy
 * Distinct stockCategory/subKategori/supplier/satuan values already in
 * use, for the various dropdown-plus-add-new controls across the Add
 * New Stock, New Purchase, and Unplanned Purchase forms — same "pick
 * an existing one or add new" pattern as Prep Log's category field /
 * GET /api/prep-logs/categories.
 */
export async function getIngredientTaxonomy(_req: Request, res: Response) {
  try {
    const [categories, subCategories, suppliers, units] = await Promise.all([
      prisma.rawIngredient.findMany({
        where: { stockCategory: { not: null } },
        distinct: ["stockCategory"],
        select: { stockCategory: true },
      }),
      prisma.rawIngredient.findMany({
        where: { subKategori: { not: null } },
        distinct: ["subKategori"],
        select: { subKategori: true },
      }),
      prisma.rawIngredient.findMany({
        where: { supplier: { not: null } },
        distinct: ["supplier"],
        select: { supplier: true },
      }),
      prisma.rawIngredient.findMany({
        distinct: ["satuan"],
        select: { satuan: true },
      }),
    ]);

    res.json({
      categories: categories.map((c) => c.stockCategory).filter(Boolean),
      subCategories: subCategories.map((c) => c.subKategori).filter(Boolean),
      suppliers: suppliers.map((s) => s.supplier).filter(Boolean),
      units: units.map((u) => u.satuan).filter(Boolean),
    });
  } catch (error) {
    console.error("getIngredientTaxonomy error:", error);
    res.status(500).json({ message: "Failed to fetch category list" });
  }
}

/**
 * GET /api/ingredients/unit-usage?field=satuan|planningUnit&value=X
 * Powers the "delete custom unit" control on Add New Stock's Base/
 * Purchase Unit dropdowns (see UnitSelect in NewIngredientModal.tsx).
 * Those units are just plain strings on RawIngredient — no separate
 * Unit table — so "is this unit still in use" means "does any
 * ingredient still have this value in this field," counted the same
 * way deleteInventoryCategory/deletePrepCategory guard their deletes
 * (categoryController.ts) before letting the frontend remove it from
 * the per-device custom-units list.
 */
export async function getUnitUsage(req: Request, res: Response) {
  try {
    const { field, value } = req.query;

    if (field !== "satuan" && field !== "planningUnit") {
      return res.status(400).json({ message: "field must be 'satuan' or 'planningUnit'" });
    }
    if (typeof value !== "string" || !value.trim()) {
      return res.status(400).json({ message: "value is required" });
    }

    const where = field === "satuan" ? { satuan: value } : { planningUnit: value };
    const count = await prisma.rawIngredient.count({ where });

    res.json({ count });
  } catch (error) {
    console.error("getUnitUsage error:", error);
    res.status(500).json({ message: "Failed to check unit usage" });
  }
}

/**
 * GET /api/ingredients/stock-status
 * Powers the "Stock Status Overview" modal shared by the Stock List
 * and Stock Purchase pages: every ingredient split into two buckets —
 * "critical" (literally zero on hand, or expired) vs "available"
 * (everything else, including LOW_STOCK — that tier already has its
 * own warning elsewhere, this modal is specifically about what's
 * actually depleted).
 */
export async function getStockStatusOverview(_req: Request, res: Response) {
  try {
    const ingredients = await prisma.rawIngredient.findMany({
      orderBy: { updatedAt: "desc" },
      // The overview lists each item's Inventory Type / Category under
      // its name, same as Stock List's first two columns — without this
      // include those rows had nothing to show but a placeholder.
      include: { inventoryCategory: { select: { inventoryType: true, name: true } } },
    });

    const critical = ingredients.filter((i) => i.stok <= 0 || i.status === "EXPIRED");
    const available = ingredients.filter((i) => !(i.stok <= 0 || i.status === "EXPIRED"));

    res.json({ available, critical });
  } catch (error) {
    console.error("getStockStatusOverview error:", error);
    res.status(500).json({ message: "Failed to fetch stock status overview" });
  }
}

/** The exact phrase a user must type to confirm this reset — see
 * resetStockData below and the `confirmationPhrase` each page passes
 * to frontend/src/components/ResetConfirmModal.tsx, which must stay in
 * sync with these.
 *
 * Two phrases for ONE endpoint because two pages open the same reset:
 * Stock List and Stock Purchase are views over the same
 * RawIngredient/Purchase data, so the wipe is identical either way —
 * but the dialog has to name the menu the user actually clicked Reset
 * in, not the other one. `module` says which page asked, so the
 * rejection message quotes the phrase that page told them to type. */
const RESET_CONFIRMATION_PHRASES = {
  "stock-list": "confirm reset stock list",
  "stock-purchase": "confirm reset stock purchase",
} as const;

type ResetModule = keyof typeof RESET_CONFIRMATION_PHRASES;

/**
 * POST /api/ingredients/reset
 * Body: { confirmationText }
 * The Stock List page's "Reset" button — wipes Stock List, Stock
 * Purchase, AND Repacked Stock once the user types the exact
 * confirmation phrase (replacing the earlier 4-digit CEO PIN check,
 * which was easy to tap through without really registering what's
 * about to be deleted).
 *
 * Two things are deliberately protected from this, by design:
 *  - Products: if a Repacked Stock pack being wiped is used in a
 *    Product's recipe, only that one recipe LINE is removed — the
 *    Product itself (name, price, other ingredients) is untouched.
 *    A product can end up with fewer ingredients (or, in the
 *    unlikely case its whole recipe was that one pack, zero) as a
 *    result, but it never disappears.
 *  - Prep Log / Prep Stock: same treatment — only the specific
 *    logged-input line referencing a deleted pack is removed; the
 *    Prep Log batch and its linked Prep Stock card stay intact.
 *  - Past sales: untouched regardless — TransactionIngredient uses
 *    onDelete: SetNull on its packedStock relation (see schema), so
 *    a sale's own cost snapshot survives no matter what happens
 *    upstream.
 *
 * This Reset-specific "detach the line, keep the parent" behavior is
 * implemented here in application code rather than as a schema-wide
 * Cascade, deliberately: the individual trash-icon "Delete" button on
 * a single Repacked Stock card (see packedStockController.ts) keeps
 * its existing protective behavior — blocking with a clear message if
 * it's still in use — since that's a small, easy-to-misclick everyday
 * action, unlike Reset's deliberate typed-confirmation bulk wipe.
 */
export async function resetStockData(req: Request, res: Response) {
  try {
    const { confirmationText } = req.body;
    const module: ResetModule =
      req.body.module in RESET_CONFIRMATION_PHRASES ? req.body.module : "stock-list";
    const phrase = RESET_CONFIRMATION_PHRASES[module];
    if (
      typeof confirmationText !== "string" ||
      confirmationText.trim().toLowerCase() !== phrase
    ) {
      return res.status(400).json({
        message: `Type "${phrase}" exactly to confirm.`,
      });
    }

    await prisma.purchase.deleteMany({}); // cascades PurchaseItem; nothing else references a Purchase

    // Detach (not block) Products/Prep Log from every pack about to be
    // wiped, before actually deleting the packs — see the function
    // comment above for why this is scoped to Reset specifically.
    const { count: detachedRecipeLines } = await prisma.menuIngredient.deleteMany({
      where: { packedStockId: { not: null } },
    });
    const { count: detachedPrepLogLines } = await prisma.preparationLogIngredient.deleteMany({});
    // TransactionIngredient needs no manual step — its packedStock
    // relation is onDelete: SetNull, so the delete below detaches it
    // automatically while keeping each sale's own cost snapshot intact.
    await prisma.packedStock.deleteMany({});
    // Repacked Items (Master Data) reference RawIngredient with
    // Restrict, so they have to go before the ingredient loop below or
    // every repacked source item would silently land in `skipped`.
    // Safe to wipe unconditionally here for the same reason PackedStock
    // is: their only dependants are the packs just deleted above.
    await prisma.repackedItem.deleteMany({});

    const allIngredients = await prisma.rawIngredient.findMany({ select: { id: true } });
    let deleted = 0;
    let skipped = 0;
    for (const { id } of allIngredients) {
      try {
        await prisma.rawIngredient.delete({ where: { id } });
        deleted++;
      } catch {
        skipped++; // shouldn't normally happen now that Purchase/PackedStock are already cleared — kept as a safety net
      }
    }

    const notes: string[] = [];
    if (detachedRecipeLines > 0) {
      notes.push(
        `${detachedRecipeLines} product recipe line${detachedRecipeLines === 1 ? "" : "s"} lost its repacked-stock ingredient (the product itself was kept)`
      );
    }
    if (detachedPrepLogLines > 0) {
      notes.push(
        `${detachedPrepLogLines} prep log input line${detachedPrepLogLines === 1 ? "" : "s"} lost its repacked-stock reference (the prep stock card was kept)`
      );
    }
    if (skipped > 0) {
      notes.push(`${skipped} item(s) kept because they're still referenced somewhere unexpected`);
    }

    await logActivity(prisma, {
      entityType: "RawIngredient",
      entityId: "bulk-reset",
      entityName: "Stock List (bulk reset)",
      action: "DELETE",
      changes: [{ field: "deleted", from: null, to: deleted }],
      actorName: req.actorName,
    });

    res.json({
      message:
        notes.length > 0
          ? `Reset complete. ${deleted} item(s) removed. ${notes.join("; ")}.`
          : `Reset complete. ${deleted} item(s) removed.`,
      deleted,
      skipped,
      detachedRecipeLines,
      detachedPrepLogLines,
    });
  } catch (error) {
    console.error("resetStockData error:", error);
    res.status(500).json({ message: "Failed to reset stock data" });
  }
}

/**
 * GET /api/ingredients
 * Supports optional ?search=, pagination via ?page=&limit=, and filters:
 * ?brand=, ?stockCategory=, ?subKategori=, ?status=IN_STOCK,LOW_STOCK,
 * ?supplier=, ?itemName=, ?stockTier=IN_STOCK|LOW_STOCK|OUT_OF_STOCK,
 * ?dibeliOleh=, ?minHarga=, ?maxHarga=, ?tanggalBeliFrom=,
 * ?tanggalBeliTo=, ?tanggalExpiredFrom=, ?tanggalExpiredTo=,
 * ?updatedFrom=, ?updatedTo=, ?hasPurchase=true
 *
 * `updatedFrom`/`updatedTo` back Stock List's header month/year picker
 * — there's no real dated monthly snapshot of a plan (stockPlanned is
 * a single current value, not versioned per month), so this filters
 * by `updatedAt`: which items were actually touched/set during that
 * month.
 *
 * `hasPurchase=true` is Stock Purchase's own "independent page" filter
 * (tanggalBeli is only ever set by a real PURCHASE event — see
 * applyPurchase in utils/rawIngredientStock.ts) — it excludes anything
 * still sitting on Stock List that's never actually been bought, so
 * adding a plan on Stock List doesn't make it silently appear as a
 * purchase-ready card. Stock List's own fetch never sets this.
 */
export async function getIngredients(req: Request, res: Response) {
  try {
    const search = (req.query.search as string) ?? "";
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "6", 10);

    const {
      brand,
      stockCategory,
      subKategori,
      status,
      supplier,
      itemName,
      stockTier,
      dibeliOleh,
      minHarga,
      maxHarga,
      tanggalBeliFrom,
      tanggalBeliTo,
      tanggalExpiredFrom,
      tanggalExpiredTo,
      updatedFrom,
      updatedTo,
      hasPurchase,
    } = req.query as Record<string, string | undefined>;

    const andConditions: any[] = [];

    if (hasPurchase === "true") {
      andConditions.push({ tanggalBeli: { not: null } });
    }

    if (search) {
      andConditions.push({
        OR: [
          { namaBahan: { contains: search, mode: "insensitive" as const } },
          { brand: { contains: search, mode: "insensitive" as const } },
          { supplier: { contains: search, mode: "insensitive" as const } },
        ],
      });
    }
    if (brand) {
      andConditions.push({ brand: { contains: brand, mode: "insensitive" as const } });
    }
    if (stockCategory) {
      andConditions.push({
        stockCategory: { contains: stockCategory, mode: "insensitive" as const },
      });
    }
    if (subKategori) {
      andConditions.push({
        subKategori: { contains: subKategori, mode: "insensitive" as const },
      });
    }
    if (supplier) {
      andConditions.push({ supplier: { contains: supplier, mode: "insensitive" as const } });
    }
    if (itemName) {
      andConditions.push({ namaBahan: { contains: itemName, mode: "insensitive" as const } });
    }
    if (status) {
      const statuses = status.split(",").filter(Boolean);
      if (statuses.length) {
        andConditions.push({ status: { in: statuses as any } });
      }
    }
    if (dibeliOleh) {
      andConditions.push({
        dibeliOleh: { contains: dibeliOleh, mode: "insensitive" as const },
      });
    }
    if (minHarga || maxHarga) {
      andConditions.push({
        pricePerUnit: {
          ...(minHarga ? { gte: Number(minHarga) } : {}),
          ...(maxHarga ? { lte: Number(maxHarga) } : {}),
        },
      });
    }
    if (tanggalBeliFrom || tanggalBeliTo) {
      andConditions.push({
        tanggalBeli: {
          ...(tanggalBeliFrom ? { gte: new Date(tanggalBeliFrom) } : {}),
          ...(tanggalBeliTo ? { lte: new Date(tanggalBeliTo) } : {}),
        },
      });
    }
    if (tanggalExpiredFrom || tanggalExpiredTo) {
      andConditions.push({
        tanggalExpired: {
          ...(tanggalExpiredFrom ? { gte: new Date(tanggalExpiredFrom) } : {}),
          ...(tanggalExpiredTo ? { lte: new Date(tanggalExpiredTo) } : {}),
        },
      });
    }
    if (updatedFrom || updatedTo) {
      andConditions.push({
        updatedAt: {
          ...(updatedFrom ? { gte: new Date(updatedFrom) } : {}),
          // +1 day so the end date is inclusive of the whole day, not
          // just midnight at its start.
          ...(updatedTo
            ? { lt: new Date(new Date(updatedTo).getTime() + 24 * 60 * 60 * 1000) }
            : {}),
        },
      });
    }

    const where = andConditions.length ? { AND: andConditions } : {};

    // stockTier (In Stock / Low Stock / Out of Stock, purely
    // quantity-vs-trigger — see frontend/src/utils/stockTier.ts) compares
    // two columns of the same row (stok vs lowStockThreshold), which
    // Prisma's `where` can't express directly without raw SQL. Since
    // this filter is only used on the Stock Purchase page (a small,
    // prototype-scale dataset), it's simplest and clearest to fetch
    // every row matching the *other* filters, apply the tier filter in
    // application code, then paginate the already-filtered array —
    // rather than reach for $queryRaw for one filter dimension.
    if (stockTier) {
      const all = await prisma.rawIngredient.findMany({
        where,
        include: { inventoryCategory: true, supplierLinks: { include: { supplier: true } } },
        orderBy: { updatedAt: "desc" },
      });
      const filtered = all.filter((i) => {
        if (stockTier === "OUT_OF_STOCK") return i.stok <= 0;
        if (stockTier === "LOW_STOCK") return i.stok > 0 && i.stok <= i.lowStockThreshold;
        return i.stok > i.lowStockThreshold;
      });
      const total = filtered.length;
      const items = filtered.slice((page - 1) * limit, (page - 1) * limit + limit);
      return res.json({
        items: items.map(withStockCosts),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      });
    }

    const [items, total] = await Promise.all([
      prisma.rawIngredient.findMany({
        where,
        include: { inventoryCategory: true, supplierLinks: { include: { supplier: true } } },
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.rawIngredient.count({ where }),
    ]);

    res.json({
      items: items.map(withStockCosts),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("getIngredients error:", error);
    res.status(500).json({ message: "Failed to fetch ingredients" });
  }
}

/**
 * GET /api/ingredients/:id
 */
export async function getIngredientById(req: Request, res: Response) {
  try {
    const ingredient = await prisma.rawIngredient.findUnique({
      where: { id: req.params.id },
      include: { inventoryCategory: true, supplierLinks: { include: { supplier: true } } },
    });

    if (!ingredient) {
      return res.status(404).json({ message: "Ingredient not found" });
    }

    res.json(withStockCosts(ingredient));
  } catch (error) {
    console.error("getIngredientById error:", error);
    res.status(500).json({ message: "Failed to fetch ingredient" });
  }
}

/**
 * POST /api/ingredients
 * Body: { namaBahan, brand, stockCategory, subKategori, satuan,
 *         stockPlanned, pricePerUnit, lowStockThreshold, supplier,
 *         supplierContact, tanggalExpired }
 *
 * This is Stock List's "Add New Stock" — a planning record, not a
 * purchase. `stockPlanned`/`pricePerUnit` capture the plan; actual
 * `stok`/`hargaBeli` always start at 0/null here regardless of what's
 * sent, since nothing has actually been bought yet — those only move
 * once a real Purchase (New Purchase/Unplanned Purchase on Stock
 * Purchase, or Record Purchase on the detail view) is recorded. See
 * the RawIngredient model comment for the full planned-vs-actual split.
 */
export async function createIngredient(req: Request, res: Response) {
  try {
    const {
      namaBahan,
      brand,
      kategori,
      stockCategory,
      subKategori,
      inventoryCategoryId,
      costGroup,
      satuan,
      planningUnit,
      weightPerPack,
      weightPerPackUnit,
      stockPlanned,
      pricePerUnit,
      lowStockThreshold,
      lowStockThresholdUnit,
      supplier,
      supplierContact,
      tanggalExpired,
      imageUrl,
    } = req.body;

    if (!namaBahan || !satuan || stockPlanned === undefined) {
      return res.status(400).json({
        message: "namaBahan, satuan, and stockPlanned are required fields",
      });
    }

    const parsedExpiry = tanggalExpired ? new Date(tanggalExpired) : null;
    const parsedThreshold =
      lowStockThreshold !== undefined && lowStockThreshold !== null
        ? Number(lowStockThreshold)
        : undefined;
    // Actual stok starts at 0 — status reflects that nothing has
    // actually been purchased yet (correctly showing as needing
    // restock on Stock Purchase until a real purchase happens).
    const status = deriveStockStatus(
      0,
      parsedExpiry,
      comparableLowStockThreshold(parsedThreshold, {
        planningUnit,
        weightPerPack: weightPerPack ? Number(weightPerPack) : null,
        weightPerPackUnit,
        satuan,
        lowStockThresholdUnit,
      })
    );

    const ingredient = await prisma.rawIngredient.create({
      data: {
        namaBahan,
        brand,
        kategori: kategori ?? "RAW",
        stockCategory: stockCategory || null,
        subKategori,
        // Optional link into the new Category List module — see
        // schema.prisma's comment on this field. Left unset (null) if
        // the caller doesn't pass one, same as every other optional
        // field here.
        inventoryCategoryId: inventoryCategoryId || null,
        costGroup: costGroup ?? "SYRUPS_INGREDIENTS",
        satuan,
        planningUnit: planningUnit || null,
        weightPerPack: weightPerPack ? Number(weightPerPack) : null,
        weightPerPackUnit: weightPerPackUnit || null,
        stockPlanned: Number(stockPlanned),
        pricePerUnit: pricePerUnit ? Number(pricePerUnit) : null,
        stok: 0,
        hargaBeli: null,
        lowStockThreshold: parsedThreshold ?? undefined,
        lowStockThresholdUnit: lowStockThresholdUnit ?? undefined,
        supplier: supplier || null,
        supplierContact: supplierContact || null,
        tanggalExpired: parsedExpiry,
        status,
        imageUrl: imageUrl ?? null,
      },
      include: { inventoryCategory: true, supplierLinks: { include: { supplier: true } } },
    });

    await logActivity(prisma, {
      entityType: "RawIngredient",
      entityId: ingredient.id,
      entityName: ingredient.namaBahan,
      action: "CREATE",
      changes: diffFields({}, ingredient, RAW_INGREDIENT_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(201).json(ingredient);
  } catch (error) {
    console.error("createIngredient error:", error);
    res.status(500).json({ message: "Failed to create ingredient" });
  }
}

/**
 * PUT /api/ingredients/:id
 * Metadata only — namaBahan, brand, kategori, subKategori, costGroup,
 * satuan, lowStockThreshold, tanggalExpired, imageUrl, plus the
 * planning fields stockPlanned/pricePerUnit (freely revisable — a
 * plan isn't a real stock movement). Deliberately ignores
 * stok/hargaBeli/tanggalBeli/dibeliOleh even if sent: those only move
 * through POST /:id/purchase or POST /:id/adjustment, a recorded
 * RawIngredientStockEvent — never a silent overwrite here.
 */
export async function updateIngredient(req: Request, res: Response) {
  try {
    const existing = await prisma.rawIngredient.findUnique({
      where: { id: req.params.id },
    });

    if (!existing) {
      return res.status(404).json({ message: "Ingredient not found" });
    }

    const {
      namaBahan,
      brand,
      kategori,
      stockCategory,
      subKategori,
      inventoryCategoryId,
      costGroup,
      satuan,
      planningUnit,
      weightPerPack,
      weightPerPackUnit,
      stockPlanned,
      pricePerUnit,
      lowStockThreshold,
      lowStockThresholdUnit,
      supplier,
      supplierContact,
      tanggalExpired,
      imageUrl,
    } = req.body;

    const parsedExpiry =
      tanggalExpired !== undefined
        ? tanggalExpired
          ? new Date(tanggalExpired)
          : null
        : existing.tanggalExpired;

    const newThreshold =
      lowStockThreshold !== undefined && lowStockThreshold !== null
        ? Number(lowStockThreshold)
        : existing.lowStockThreshold;
    const effectiveThresholdUnit = lowStockThresholdUnit ?? existing.lowStockThresholdUnit;
    const effectivePlanningUnit =
      planningUnit !== undefined ? planningUnit || null : existing.planningUnit;
    const effectiveWeightPerPack =
      weightPerPack !== undefined
        ? weightPerPack
          ? Number(weightPerPack)
          : null
        : existing.weightPerPack;
    const effectiveWeightPerPackUnit =
      weightPerPackUnit !== undefined ? weightPerPackUnit || null : existing.weightPerPackUnit;
    const effectiveSatuan = satuan ?? existing.satuan;
    // Status still derives from the *actual* stok, never stockPlanned.
    const status = deriveStockStatus(
      existing.stok,
      parsedExpiry,
      comparableLowStockThreshold(newThreshold, {
        planningUnit: effectivePlanningUnit,
        weightPerPack: effectiveWeightPerPack,
        weightPerPackUnit: effectiveWeightPerPackUnit,
        satuan: effectiveSatuan,
        lowStockThresholdUnit: effectiveThresholdUnit,
      })
    );

    const ingredient = await prisma.rawIngredient.update({
      where: { id: req.params.id },
      data: {
        namaBahan: namaBahan ?? existing.namaBahan,
        brand: brand ?? existing.brand,
        kategori: kategori ?? existing.kategori,
        stockCategory: stockCategory !== undefined ? stockCategory || null : existing.stockCategory,
        subKategori: subKategori ?? existing.subKategori,
        inventoryCategoryId:
          inventoryCategoryId !== undefined
            ? inventoryCategoryId || null
            : existing.inventoryCategoryId,
        costGroup: costGroup ?? existing.costGroup,
        satuan: effectiveSatuan,
        planningUnit: effectivePlanningUnit,
        weightPerPack: effectiveWeightPerPack,
        weightPerPackUnit: effectiveWeightPerPackUnit,
        stockPlanned:
          stockPlanned !== undefined && stockPlanned !== null
            ? Number(stockPlanned)
            : existing.stockPlanned,
        pricePerUnit:
          pricePerUnit !== undefined ? (pricePerUnit ? Number(pricePerUnit) : null) : existing.pricePerUnit,
        lowStockThreshold: newThreshold,
        lowStockThresholdUnit: effectiveThresholdUnit,
        supplier: supplier !== undefined ? supplier || null : existing.supplier,
        supplierContact:
          supplierContact !== undefined ? supplierContact || null : existing.supplierContact,
        tanggalExpired: parsedExpiry,
        status,
        imageUrl: imageUrl !== undefined ? imageUrl : existing.imageUrl,
      },
      include: { inventoryCategory: true, supplierLinks: { include: { supplier: true } } },
    });

    await logActivity(prisma, {
      entityType: "RawIngredient",
      entityId: ingredient.id,
      entityName: ingredient.namaBahan,
      action: "UPDATE",
      changes: diffFields(existing, ingredient, RAW_INGREDIENT_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.json(ingredient);
  } catch (error) {
    console.error("updateIngredient error:", error);
    res.status(500).json({ message: "Failed to update ingredient" });
  }
}

/**
 * POST /api/ingredients/:id/purchase
 * Body: { quantity, totalPrice, purchasedBy, note? }
 * The only way to add stock/increase cost basis after creation.
 */
export async function purchaseIngredient(req: Request, res: Response) {
  try {
    const { quantity, totalPrice, purchasedBy, note } = req.body;

    if (!quantity || Number(quantity) <= 0) {
      return res.status(400).json({ message: "quantity must be greater than 0" });
    }
    if (totalPrice === undefined || Number(totalPrice) < 0) {
      return res.status(400).json({ message: "totalPrice is required" });
    }
    if (!purchasedBy) {
      return res.status(400).json({ message: "purchasedBy is required" });
    }

    const ingredient = await prisma.$transaction((tx) =>
      applyPurchase(tx, req.params.id, {
        quantity: Number(quantity),
        totalPrice: Number(totalPrice),
        purchasedBy,
        note,
      })
    );

    res.json(ingredient);
  } catch (error) {
    console.error("purchaseIngredient error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to record purchase",
    });
  }
}

/**
 * POST /api/ingredients/:id/adjustment
 * Body: { quantityDelta, recordedBy, note? }
 * quantityDelta may be positive or negative. The only way to correct
 * stock outside of a purchase or automatic consumption.
 */
export async function adjustIngredient(req: Request, res: Response) {
  try {
    const { quantityDelta, recordedBy, note } = req.body;

    if (quantityDelta === undefined || Number(quantityDelta) === 0) {
      return res.status(400).json({ message: "quantityDelta must be a non-zero number" });
    }
    if (!recordedBy) {
      return res.status(400).json({ message: "recordedBy is required" });
    }
    if (!note) {
      return res.status(400).json({
        message: "note is required — explain the reason for this adjustment",
      });
    }

    const ingredient = await prisma.$transaction((tx) =>
      applyAdjustment(tx, req.params.id, {
        quantityDelta: Number(quantityDelta),
        recordedBy,
        note,
      })
    );

    res.json(ingredient);
  } catch (error) {
    console.error("adjustIngredient error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to record adjustment",
    });
  }
}

/**
 * GET /api/ingredients/:id/usage-history
 * Merges every recorded movement of this ingredient into one
 * chronological list: consumption via Prep Log batches
 * (PreparationLogIngredient, joined through PackedStock since Prep Log
 * inputs are packs, not this ingredient directly), consumption via
 * being repacked into Repacked Stock (PackedStock itself), consumption
 * via sales/waste/etc (TransactionIngredient, also joined through
 * PackedStock), and inbound/correction events (RawIngredientStockEvent).
 * Each entry carries a signed quantity (negative = consumed, positive
 * = added), in THIS ingredient's own unit, so the frontend can render
 * one unified timeline without needing to know the source shape.
 */
export async function getIngredientUsageHistory(req: Request, res: Response) {
  try {
    const rawIngredientId = req.params.id;
    const limit = parseInt((req.query.limit as string) ?? "20", 10);

    const [prepUsages, repackUsages, saleUsages, stockEvents] = await Promise.all([
      // Prep Log consumes PACKS, not this ingredient directly — joined
      // through packedStock.sourceIngredientId, and converted back to
      // this ingredient's own unit via weightPerPack for a consistent
      // timeline.
      prisma.preparationLogIngredient.findMany({
        where: {
          OR: [
            { rawIngredientId },
            { packedStock: { sourceIngredientId: rawIngredientId } },
          ],
        },
        include: {
          log: { select: { outputName: true, assignedStaff: true, createdAt: true } },
          packedStock: { select: { packName: true, weightPerPack: true } },
        },
        orderBy: { log: { createdAt: "desc" } },
        take: limit,
      }),
      // createPackedStock() deducts stok directly at creation time and
      // never writes a RawIngredientStockEvent (a repack isn't a
      // PURCHASE or ADJUSTMENT) — so without reading PackedStock rows
      // directly here, this consumption would be invisible on the
      // ingredient's own usage history despite really having happened.
      // A blend draws on several sources, so this goes through the run's
      // composition snapshot rather than its primary source alone.
      prisma.packedStock.findMany({
        where: {
          OR: [
            { ingredients: { some: { rawIngredientId } } },
            { sourceIngredientId: rawIngredientId, ingredients: { none: {} } },
          ],
        },
        include: { ingredients: { where: { rawIngredientId } } },
        orderBy: { packedAt: "desc" },
        take: limit,
      }),
      // A sale/waste/etc consumes a PackedStock by weight/volume
      // (already in this ingredient's own unit, no conversion needed)
      // — also joined through packedStock.sourceIngredientId.
      prisma.transactionIngredient.findMany({
        where: { packedStock: { sourceIngredientId: rawIngredientId } },
        include: {
          transaction: {
            select: { orderId: true, category: true, menuName: true, createdAt: true },
          },
        },
        orderBy: { transaction: { createdAt: "desc" } },
        take: limit,
      }),
      prisma.rawIngredientStockEvent.findMany({
        where: { rawIngredientId },
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
    ]);

    // Repacking has no per-event cost snapshot (PackedStock carries no
    // costAtUse field, unlike prep/sale consumption) — approximated
    // here from the ingredient's *current* weighted-average unit cost,
    // the same "reference, not historical" approximation already used
    // elsewhere in this app (see recipeCost.ts's own comment on this).
    const sourceIngredient =
      repackUsages.length > 0
        ? await prisma.rawIngredient.findUnique({ where: { id: rawIngredientId } })
        : null;
    const currentUnitCost =
      sourceIngredient && sourceIngredient.stok > 0
        ? (sourceIngredient.hargaBeli ?? 0) / sourceIngredient.stok
        : 0;

    const entries = [
      ...prepUsages.map((pu) => {
        const quantity = pu.packedStock ? pu.quantity * pu.packedStock.weightPerPack : pu.quantity;
        const via = pu.packedStock ? ` (via ${pu.packedStock.packName})` : "";
        return {
          kind: "PREP_LOG_CONSUMPTION" as const,
          date: pu.log.createdAt,
          quantity: -quantity,
          cost: -pu.costAtUse,
          label: `Used in Prep Log: ${pu.log.outputName}${via}`,
          recordedBy: pu.log.assignedStaff || null,
        };
      }),
      ...repackUsages.map((ru) => {
        // This item's own share of each pack — the whole pack unless the
        // run was a blend.
        const perPack = ru.ingredients[0]?.quantityPerPack ?? ru.weightPerPack;
        const quantity = ru.stok * perPack;
        return {
          kind: "REPACK_CONSUMPTION" as const,
          date: ru.packedAt,
          quantity: -quantity,
          cost: -Math.round(quantity * currentUnitCost),
          label: `Repacked into: ${ru.packName} (${ru.stockCode})`,
          recordedBy: ru.packedBy,
        };
      }),
      ...saleUsages.map((su) => ({
        kind: "SALE_CONSUMPTION" as const,
        date: su.transaction.createdAt,
        quantity: -su.quantity,
        cost: -su.costAtUse,
        label: `${su.transaction.category}: ${su.transaction.menuName} (${su.transaction.orderId})`,
        recordedBy: null,
      })),
      ...stockEvents.map((se) => ({
        kind: se.type as "PURCHASE" | "ADJUSTMENT",
        date: se.createdAt,
        quantity: se.quantityDelta,
        cost: se.costDelta,
        label: se.note || (se.type === "PURCHASE" ? "Stock purchased" : "Manual adjustment"),
        recordedBy: se.recordedBy,
      })),
    ].sort((a, b) => b.date.getTime() - a.date.getTime());

    res.json({ items: entries.slice(0, limit) });
  } catch (error) {
    console.error("getIngredientUsageHistory error:", error);
    res.status(500).json({ message: "Failed to fetch usage history" });
  }
}

/**
 * DELETE /api/ingredients/:id
 * Blocked with a friendly message if this raw ingredient has ever been
 * repacked (PackedStock) or has a purchase/adjustment history
 * (RawIngredientStockEvent/PurchaseItem) — those relations stay
 * Restrict, since silently deleting either would corrupt Repacked
 * Stock or Stock Purchase's own records. A freshly-added item with no
 * such history yet deletes cleanly.
 */
export async function deleteIngredient(req: Request, res: Response) {
  try {
    const deleted = await prisma.rawIngredient.delete({ where: { id: req.params.id } });

    await logActivity(prisma, {
      entityType: "RawIngredient",
      entityId: deleted.id,
      entityName: deleted.namaBahan,
      action: "DELETE",
      changes: diffFields(deleted, {}, RAW_INGREDIENT_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(204).send();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return res.status(409).json({
        message:
          "Can't delete — this item has purchase history or has been repacked. Those records need to be removed first.",
      });
    }
    console.error("deleteIngredient error:", error);
    res.status(500).json({ message: "Failed to delete ingredient" });
  }
}
