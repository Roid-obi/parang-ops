import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import { logActivity, diffFields } from "../utils/activityLog";

const VALID_STATUSES = ["ACTIVE", "INACTIVE"];

const INVENTORY_CATEGORY_LOG_FIELDS = ["inventoryType", "name", "description", "status"] as const;
const PRODUCT_CATEGORY_LOG_FIELDS = ["name", "description", "status"] as const;

const CATEGORY_LIST_RESET_PHRASE = "confirm reset category list";

/**
 * POST /api/inventory-categories/reset
 * Wipes both Inventory Categories AND Product Categories in one go —
 * "Category List" is one menu with two tabs, so its Reset button
 * resets the whole menu, not just whichever tab happens to be open.
 * Same "detach, don't block" precedent as Stock List's own reset
 * (ingredientController.ts): every RawIngredient/Menu currently
 * tagged with a category has that link cleared first (so the
 * category rows can actually be deleted despite the normal
 * onDelete: Restrict), then every category row is removed. The
 * items/products themselves are always kept.
 */
export async function resetCategoryListData(req: Request, res: Response) {
  try {
    const { confirmationText } = req.body;
    if (
      typeof confirmationText !== "string" ||
      confirmationText.trim().toLowerCase() !== CATEGORY_LIST_RESET_PHRASE
    ) {
      return res.status(400).json({
        message: `Type "${CATEGORY_LIST_RESET_PHRASE}" exactly to confirm.`,
      });
    }

    const [{ count: detachedItems }, { count: detachedProducts }] = await Promise.all([
      prisma.rawIngredient.updateMany({
        where: { inventoryCategoryId: { not: null } },
        data: { inventoryCategoryId: null },
      }),
      prisma.menu.updateMany({
        where: { productCategoryId: { not: null } },
        data: { productCategoryId: null },
      }),
    ]);

    // Prep Categories can't be detached the way the two above are —
    // PrepItem.prepCategoryId is required, not nullable — so the ones
    // still in use are kept rather than blocking the whole reset. Same
    // rule deletePrepCategory enforces per-row.
    const keptPrepCategories = await prisma.prepCategory.count({
      where: { prepItems: { some: {} } },
    });

    const [{ count: deletedInventoryCategories }, { count: deletedProductCategories }] =
      await Promise.all([
        prisma.inventoryCategory.deleteMany({}),
        prisma.productCategory.deleteMany({}),
        prisma.prepCategory.deleteMany({ where: { prepItems: { none: {} } } }),
      ]);

    const notes: string[] = [];
    if (keptPrepCategories > 0) {
      notes.push(
        `${keptPrepCategories} Prep Categor${keptPrepCategories === 1 ? "y was" : "ies were"} kept because prep items still use them`
      );
    }
    if (detachedItems > 0) {
      notes.push(`${detachedItems} Stock List item${detachedItems === 1 ? "" : "s"} lost its Inventory Category tag (the item itself was kept)`);
    }
    if (detachedProducts > 0) {
      notes.push(`${detachedProducts} product${detachedProducts === 1 ? "" : "s"} lost its Product Category tag (the product itself was kept)`);
    }

    await logActivity(prisma, {
      entityType: "CategoryList",
      entityId: "bulk-reset",
      entityName: "Category List (bulk reset)",
      action: "DELETE",
      changes: [
        { field: "inventoryCategoriesDeleted", from: null, to: deletedInventoryCategories },
        { field: "productCategoriesDeleted", from: null, to: deletedProductCategories },
      ],
      actorName: req.actorName,
    });

    res.json({
      message:
        notes.length > 0
          ? `Reset complete. ${deletedInventoryCategories} Inventory Categor${deletedInventoryCategories === 1 ? "y" : "ies"} and ${deletedProductCategories} Product Categor${deletedProductCategories === 1 ? "y" : "ies"} removed. ${notes.join("; ")}.`
          : `Reset complete. ${deletedInventoryCategories} Inventory Categories and ${deletedProductCategories} Product Categories removed.`,
    });
  } catch (error) {
    console.error("resetCategoryListData error:", error);
    res.status(500).json({ message: "Failed to reset Category List" });
  }
}

/* ------------------------------------------------------------------ */
/* Inventory Categories                                                */
/* ------------------------------------------------------------------ */

function serializeInventoryCategory(category: any) {
  return {
    id: category.id,
    inventoryType: category.inventoryType,
    name: category.name,
    description: category.description,
    status: category.status,
    // Live count, never a stored number — see schema.prisma's comment
    // on this model. `_count` is only present when the query actually
    // asked for it (see getInventoryCategories/getInventoryCategoryById
    // below), so this falls back gracefully if it wasn't included.
    totalItems: category._count?.items ?? undefined,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

/**
 * GET /api/inventory-categories/types
 * Distinct `inventoryType` values already in use, for the "Add New
 * Category" modal's Inventory Type dropdown-plus-add-new control —
 * same pattern as GET /api/ingredients/taxonomy. Registered before
 * "/:id" in the router so Express doesn't match "types" as an :id
 * param.
 */
export async function getInventoryCategoryTypes(_req: Request, res: Response) {
  try {
    const rows = await prisma.inventoryCategory.findMany({
      distinct: ["inventoryType"],
      select: { inventoryType: true },
      orderBy: { inventoryType: "asc" },
    });
    res.json({ types: rows.map((r) => r.inventoryType) });
  } catch (error) {
    console.error("getInventoryCategoryTypes error:", error);
    res.status(500).json({ message: "Failed to fetch inventory types" });
  }
}

/**
 * GET /api/inventory-categories
 * ?search= matches Inventory Type, Category Name, or Description (the
 * spec's own "Search is performed against" list). ?inventoryType= and
 * ?status= filter exactly (?status= accepts a comma-separated list,
 * same convention as ?status= on GET /api/ingredients).
 */
export async function getInventoryCategories(req: Request, res: Response) {
  try {
    const search = (req.query.search as string) ?? "";
    const inventoryType = req.query.inventoryType as string | undefined;
    const status = req.query.status as string | undefined;
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "20", 10);

    const andConditions: any[] = [];
    if (search) {
      andConditions.push({
        OR: [
          { inventoryType: { contains: search, mode: "insensitive" as const } },
          { name: { contains: search, mode: "insensitive" as const } },
          { description: { contains: search, mode: "insensitive" as const } },
        ],
      });
    }
    if (inventoryType) {
      andConditions.push({ inventoryType: { equals: inventoryType, mode: "insensitive" as const } });
    }
    if (status) {
      const statuses = status.split(",").filter((s) => VALID_STATUSES.includes(s));
      if (statuses.length) andConditions.push({ status: { in: statuses as any } });
    }
    const where = andConditions.length ? { AND: andConditions } : {};

    const [items, total] = await Promise.all([
      prisma.inventoryCategory.findMany({
        where,
        include: { _count: { select: { items: true } } },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.inventoryCategory.count({ where }),
    ]);

    res.json({
      items: items.map(serializeInventoryCategory),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getInventoryCategories error:", error);
    res.status(500).json({ message: "Failed to fetch inventory categories" });
  }
}

/**
 * GET /api/inventory-categories/:id
 * Powers the read-only Inventory Category Detail modal: description +
 * live Total Items, plus every Stock List item in this category
 * (optionally narrowed by ?search= against the item's own name — the
 * modal's own "Search only inside the selected category"). Equivalent
 * to the spec's own `SELECT * FROM stock_items WHERE
 * inventory_category = ...` — done here as a real relation query
 * instead of a string match.
 */
export async function getInventoryCategoryById(req: Request, res: Response) {
  try {
    const itemSearch = (req.query.search as string) ?? "";
    const category = await prisma.inventoryCategory.findUnique({
      where: { id: req.params.id },
      include: {
        _count: { select: { items: true } },
        items: {
          where: itemSearch
            ? { namaBahan: { contains: itemSearch, mode: "insensitive" as const } }
            : undefined,
          select: { id: true, namaBahan: true, satuan: true, stok: true, status: true },
          orderBy: { namaBahan: "asc" },
        },
      },
    });

    if (!category) {
      return res.status(404).json({ message: "Inventory category not found" });
    }

    res.json({
      ...serializeInventoryCategory(category),
      items: category.items.map((i) => ({
        id: i.id,
        namaBahan: i.namaBahan,
        satuan: i.satuan,
        stok: i.stok,
        status: i.status,
      })),
    });
  } catch (error) {
    console.error("getInventoryCategoryById error:", error);
    res.status(500).json({ message: "Failed to fetch inventory category" });
  }
}

/**
 * POST /api/inventory-categories
 * Body: { inventoryType, name, description?, status? }
 * Validation mirrors the spec exactly: Inventory Type and Category
 * Name are both required, and Category Name can't duplicate another
 * category within the SAME Inventory Type (a name is free to repeat
 * across different types — see schema.prisma's @@unique comment).
 */
export async function createInventoryCategory(req: Request, res: Response) {
  try {
    const { inventoryType, name, description, status } = req.body;

    if (!inventoryType || !String(inventoryType).trim()) {
      return res.status(400).json({ message: "Inventory Type is required" });
    }
    if (!name || !String(name).trim()) {
      return res.status(400).json({ message: "Category Name is required" });
    }
    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ message: `status must be one of ${VALID_STATUSES.join(", ")}` });
    }

    const category = await prisma.inventoryCategory.create({
      data: {
        inventoryType: String(inventoryType).trim(),
        name: String(name).trim(),
        description: description || null,
        status: status ?? "ACTIVE",
      },
      include: { _count: { select: { items: true } } },
    });

    await logActivity(prisma, {
      entityType: "InventoryCategory",
      entityId: category.id,
      entityName: category.name,
      action: "CREATE",
      changes: diffFields({}, category, INVENTORY_CATEGORY_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(201).json(serializeInventoryCategory(category));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({
        message: "This Category Name already exists under this Inventory Type.",
      });
    }
    console.error("createInventoryCategory error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to create inventory category",
    });
  }
}

/**
 * PUT /api/inventory-categories/:id
 * Same fields/validation as create — a full metadata edit (this
 * module has no separate "stock" to protect the way RawIngredient
 * does, so unlike Stock List there's no gated-vs-free-edit split
 * needed here).
 */
export async function updateInventoryCategory(req: Request, res: Response) {
  try {
    const existing = await prisma.inventoryCategory.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ message: "Inventory category not found" });
    }

    const { inventoryType, name, description, status } = req.body;

    if (!inventoryType || !String(inventoryType).trim()) {
      return res.status(400).json({ message: "Inventory Type is required" });
    }
    if (!name || !String(name).trim()) {
      return res.status(400).json({ message: "Category Name is required" });
    }
    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ message: `status must be one of ${VALID_STATUSES.join(", ")}` });
    }

    const category = await prisma.inventoryCategory.update({
      where: { id: req.params.id },
      data: {
        inventoryType: String(inventoryType).trim(),
        name: String(name).trim(),
        description: description || null,
        status: status ?? "ACTIVE",
      },
      include: { _count: { select: { items: true } } },
    });

    await logActivity(prisma, {
      entityType: "InventoryCategory",
      entityId: category.id,
      entityName: category.name,
      action: "UPDATE",
      changes: diffFields(existing, category, INVENTORY_CATEGORY_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.json(serializeInventoryCategory(category));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({
        message: "This Category Name already exists under this Inventory Type.",
      });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return res.status(404).json({ message: "Inventory category not found" });
    }
    console.error("updateInventoryCategory error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to update inventory category",
    });
  }
}

/**
 * DELETE /api/inventory-categories/:id
 * Blocked with a friendly, count-specific message while any Stock
 * List item still references this category — the spec's own
 * recommended rule ("cannot be deleted until those relationships are
 * removed"). The P2003 catch is a safety net for anything that
 * slips past the explicit count check (e.g. a concurrent insert).
 */
export async function deleteInventoryCategory(req: Request, res: Response) {
  try {
    const itemCount = await prisma.rawIngredient.count({
      where: { inventoryCategoryId: req.params.id },
    });
    if (itemCount > 0) {
      return res.status(409).json({
        message: `Can't delete — ${itemCount} Stock List item${
          itemCount === 1 ? "" : "s"
        } still use this category. Remove or reassign them first.`,
      });
    }

    const deleted = await prisma.inventoryCategory.delete({ where: { id: req.params.id } });

    await logActivity(prisma, {
      entityType: "InventoryCategory",
      entityId: deleted.id,
      entityName: deleted.name,
      action: "DELETE",
      changes: diffFields(deleted, {}, INVENTORY_CATEGORY_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(204).send();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return res.status(409).json({
        message: "Can't delete — this category is still in use.",
      });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return res.status(404).json({ message: "Inventory category not found" });
    }
    console.error("deleteInventoryCategory error:", error);
    res.status(500).json({ message: "Failed to delete inventory category" });
  }
}

/* ------------------------------------------------------------------ */
/* Product Categories                                                  */
/* ------------------------------------------------------------------ */

function serializeProductCategory(category: any) {
  return {
    id: category.id,
    name: category.name,
    description: category.description,
    status: category.status,
    totalProducts: category._count?.menus ?? undefined,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

/**
 * GET /api/product-categories
 * ?search= matches Category Name or Description; ?status= filters
 * exactly (comma-separated) — same conventions as Inventory
 * Categories above.
 */
export async function getProductCategories(req: Request, res: Response) {
  try {
    const search = (req.query.search as string) ?? "";
    const status = req.query.status as string | undefined;
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "20", 10);

    const andConditions: any[] = [];
    if (search) {
      andConditions.push({
        OR: [
          { name: { contains: search, mode: "insensitive" as const } },
          { description: { contains: search, mode: "insensitive" as const } },
        ],
      });
    }
    if (status) {
      const statuses = status.split(",").filter((s) => VALID_STATUSES.includes(s));
      if (statuses.length) andConditions.push({ status: { in: statuses as any } });
    }
    const where = andConditions.length ? { AND: andConditions } : {};

    const [items, total] = await Promise.all([
      prisma.productCategory.findMany({
        where,
        include: { _count: { select: { menus: true } } },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.productCategory.count({ where }),
    ]);

    res.json({
      items: items.map(serializeProductCategory),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getProductCategories error:", error);
    res.status(500).json({ message: "Failed to fetch product categories" });
  }
}

/**
 * GET /api/product-categories/:id
 * Read-only Product Category Detail modal: description + live Total
 * Products, plus every Product (Menu) in this category, optionally
 * narrowed by ?search= against the product's own name.
 */
export async function getProductCategoryById(req: Request, res: Response) {
  try {
    const productSearch = (req.query.search as string) ?? "";
    const category = await prisma.productCategory.findUnique({
      where: { id: req.params.id },
      include: {
        _count: { select: { menus: true } },
        menus: {
          where: productSearch
            ? { menuName: { contains: productSearch, mode: "insensitive" as const } }
            : undefined,
          select: { id: true, menuName: true, sellingPrice: true, segment: true },
          orderBy: { menuName: "asc" },
        },
      },
    });

    if (!category) {
      return res.status(404).json({ message: "Product category not found" });
    }

    res.json({
      ...serializeProductCategory(category),
      products: category.menus.map((m) => ({
        id: m.id,
        menuName: m.menuName,
        sellingPrice: m.sellingPrice,
        segment: m.segment,
      })),
    });
  } catch (error) {
    console.error("getProductCategoryById error:", error);
    res.status(500).json({ message: "Failed to fetch product category" });
  }
}

/**
 * POST /api/product-categories
 * Body: { name, description?, status? }
 * No Inventory Type dimension here — just a required, unique-across-
 * the-whole-table Category Name (the spec's own validation: "Cannot
 * duplicate another Product Category", with no type to scope it to).
 */
export async function createProductCategory(req: Request, res: Response) {
  try {
    const { name, description, status } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ message: "Category Name is required" });
    }
    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ message: `status must be one of ${VALID_STATUSES.join(", ")}` });
    }

    const category = await prisma.productCategory.create({
      data: {
        name: String(name).trim(),
        description: description || null,
        status: status ?? "ACTIVE",
      },
      include: { _count: { select: { menus: true } } },
    });

    await logActivity(prisma, {
      entityType: "ProductCategory",
      entityId: category.id,
      entityName: category.name,
      action: "CREATE",
      changes: diffFields({}, category, PRODUCT_CATEGORY_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(201).json(serializeProductCategory(category));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({ message: "This Product Category name already exists." });
    }
    console.error("createProductCategory error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to create product category",
    });
  }
}

/**
 * PUT /api/product-categories/:id
 */
export async function updateProductCategory(req: Request, res: Response) {
  try {
    const existing = await prisma.productCategory.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ message: "Product category not found" });
    }

    const { name, description, status } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ message: "Category Name is required" });
    }
    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ message: `status must be one of ${VALID_STATUSES.join(", ")}` });
    }

    const category = await prisma.productCategory.update({
      where: { id: req.params.id },
      data: {
        name: String(name).trim(),
        description: description || null,
        status: status ?? "ACTIVE",
      },
      include: { _count: { select: { menus: true } } },
    });

    await logActivity(prisma, {
      entityType: "ProductCategory",
      entityId: category.id,
      entityName: category.name,
      action: "UPDATE",
      changes: diffFields(existing, category, PRODUCT_CATEGORY_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.json(serializeProductCategory(category));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({ message: "This Product Category name already exists." });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return res.status(404).json({ message: "Product category not found" });
    }
    console.error("updateProductCategory error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to update product category",
    });
  }
}

/**
 * DELETE /api/product-categories/:id
 * Same count-first, friendly-message rule as Inventory Categories.
 */
export async function deleteProductCategory(req: Request, res: Response) {
  try {
    const productCount = await prisma.menu.count({
      where: { productCategoryId: req.params.id },
    });
    if (productCount > 0) {
      return res.status(409).json({
        message: `Can't delete — ${productCount} product${
          productCount === 1 ? "" : "s"
        } still use this category. Remove or reassign them first.`,
      });
    }

    const deleted = await prisma.productCategory.delete({ where: { id: req.params.id } });

    await logActivity(prisma, {
      entityType: "ProductCategory",
      entityId: deleted.id,
      entityName: deleted.name,
      action: "DELETE",
      changes: diffFields(deleted, {}, PRODUCT_CATEGORY_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(204).send();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return res.status(409).json({ message: "Can't delete — this category is still in use." });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return res.status(404).json({ message: "Product category not found" });
    }
    console.error("deleteProductCategory error:", error);
    res.status(500).json({ message: "Failed to delete product category" });
  }
}
