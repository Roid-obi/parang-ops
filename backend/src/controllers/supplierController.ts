import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import { logActivity, diffFields } from "../utils/activityLog";

const VALID_STATUSES = ["ACTIVE", "INACTIVE"];

const SUPPLIERS_RESET_PHRASE = "confirm reset suppliers";

const SUPPLIER_LOG_FIELDS = ["supplierName", "contactPerson", "phone", "notes", "status"] as const;

/**
 * POST /api/suppliers/reset
 * Wipes every Supplier — `SupplierInventory` cascades automatically
 * (`onDelete: Cascade` on both sides), so this only ever removes the
 * links themselves, never the Stock List items they pointed at.
 */
export async function resetSuppliersData(req: Request, res: Response) {
  try {
    const { confirmationText } = req.body;
    if (
      typeof confirmationText !== "string" ||
      confirmationText.trim().toLowerCase() !== SUPPLIERS_RESET_PHRASE
    ) {
      return res.status(400).json({
        message: `Type "${SUPPLIERS_RESET_PHRASE}" exactly to confirm.`,
      });
    }

    const { count: deleted } = await prisma.supplier.deleteMany({});

    await logActivity(prisma, {
      entityType: "Supplier",
      entityId: "bulk-reset",
      entityName: "Suppliers (bulk reset)",
      action: "DELETE",
      changes: [{ field: "deleted", from: null, to: deleted }],
      actorName: req.actorName,
    });

    res.json({
      message: `Reset complete. ${deleted} supplier(s) removed. Linked Stock List items were kept.`,
    });
  } catch (error) {
    console.error("resetSuppliersData error:", error);
    res.status(500).json({ message: "Failed to reset Suppliers" });
  }
}

function serializeSupplier(supplier: any) {
  return {
    id: supplier.id,
    supplierName: supplier.supplierName,
    contactPerson: supplier.contactPerson,
    phone: supplier.phone,
    notes: supplier.notes,
    status: supplier.status,
    // Live count, never a stored number — same convention as
    // InventoryCategory/ProductCategory's own totalItems/totalProducts.
    totalItems: supplier._count?.items ?? undefined,
    createdAt: supplier.createdAt,
    updatedAt: supplier.updatedAt,
  };
}

/**
 * GET /api/suppliers
 * ?search= matches Supplier Name, Contact Person, or Phone (the
 * spec's own "Search should filter supplier table by" list).
 * ?status=, ?contactPerson= filter exactly; ?inventoryType=,
 * ?category= narrow to suppliers with at least one linked Stock List
 * item matching that Inventory Type/Category — "Inventory Type and
 * Inventory Category are retrieved from linked Stock Items", so this
 * is a relation filter, not a column on Supplier itself.
 */
export async function getSuppliers(req: Request, res: Response) {
  try {
    const search = (req.query.search as string) ?? "";
    const status = req.query.status as string | undefined;
    const contactPerson = req.query.contactPerson as string | undefined;
    const inventoryType = req.query.inventoryType as string | undefined;
    const category = req.query.category as string | undefined;
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "20", 10);

    const andConditions: any[] = [];
    if (search) {
      andConditions.push({
        OR: [
          { supplierName: { contains: search, mode: "insensitive" as const } },
          { contactPerson: { contains: search, mode: "insensitive" as const } },
          { phone: { contains: search, mode: "insensitive" as const } },
        ],
      });
    }
    if (status) {
      const statuses = status.split(",").filter((s) => VALID_STATUSES.includes(s));
      if (statuses.length) andConditions.push({ status: { in: statuses as any } });
    }
    if (contactPerson) {
      andConditions.push({ contactPerson: { equals: contactPerson, mode: "insensitive" as const } });
    }
    if (inventoryType || category) {
      andConditions.push({
        items: {
          some: {
            rawIngredient: {
              inventoryCategory: {
                ...(inventoryType ? { inventoryType: { equals: inventoryType, mode: "insensitive" as const } } : {}),
                ...(category ? { name: { equals: category, mode: "insensitive" as const } } : {}),
              },
            },
          },
        },
      });
    }
    const where = andConditions.length ? { AND: andConditions } : {};

    const [items, total] = await Promise.all([
      prisma.supplier.findMany({
        where,
        include: { _count: { select: { items: true } } },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.supplier.count({ where }),
    ]);

    res.json({
      items: items.map(serializeSupplier),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getSuppliers error:", error);
    res.status(500).json({ message: "Failed to fetch suppliers" });
  }
}

/**
 * GET /api/suppliers/filter-options
 * "Filter options for Inventory Type and Category are generated
 * dynamically from linked Stock Items" — so these come from
 * RawIngredient rows that currently have at least one supplier link,
 * not the full Category List (an Inventory Category with no supplier
 * linked to any of its items shouldn't show up as a filter choice
 * here). Contact Person options come straight off Supplier rows.
 */
export async function getSupplierFilterOptions(_req: Request, res: Response) {
  try {
    const [contactPersonRows, linkedIngredients] = await Promise.all([
      prisma.supplier.findMany({
        where: { contactPerson: { not: null } },
        distinct: ["contactPerson"],
        select: { contactPerson: true },
        orderBy: { contactPerson: "asc" },
      }),
      prisma.rawIngredient.findMany({
        where: { supplierLinks: { some: {} }, inventoryCategoryId: { not: null } },
        distinct: ["inventoryCategoryId"],
        select: { inventoryCategory: { select: { inventoryType: true, name: true } } },
      }),
    ]);

    const inventoryTypes = Array.from(
      new Set(linkedIngredients.map((i) => i.inventoryCategory?.inventoryType).filter(Boolean))
    ) as string[];
    const categories = Array.from(
      new Set(linkedIngredients.map((i) => i.inventoryCategory?.name).filter(Boolean))
    ) as string[];

    res.json({
      contactPersons: contactPersonRows.map((r) => r.contactPerson).filter(Boolean),
      inventoryTypes,
      categories,
    });
  } catch (error) {
    console.error("getSupplierFilterOptions error:", error);
    res.status(500).json({ message: "Failed to fetch supplier filter options" });
  }
}

/**
 * GET /api/suppliers/:id
 * Powers the Supplier Details modal: info, live stats, notes, and the
 * Linked Stock List table (optionally narrowed by ?search= against
 * the item's own name, matching the modal's own "Search..." box).
 *
 * "Total Purchases"/"Last Purchase Date" are derived by matching
 * `Purchase.supplier` (a free-text field set per purchase — see
 * schema.prisma's comment on this model) against this supplier's own
 * `supplierName` — the closest honest bridge to real purchase history
 * without a dedicated supplierId FK on Purchase, which nothing asked
 * for. A purchase recorded under a differently-typed supplier name
 * won't be picked up by this match.
 */
export async function getSupplierById(req: Request, res: Response) {
  try {
    const itemSearch = (req.query.search as string) ?? "";
    const supplier = await prisma.supplier.findUnique({
      where: { id: req.params.id },
      include: {
        _count: { select: { items: true } },
        items: {
          where: itemSearch
            ? { rawIngredient: { namaBahan: { contains: itemSearch, mode: "insensitive" as const } } }
            : undefined,
          include: {
            rawIngredient: {
              select: { id: true, namaBahan: true, satuan: true, inventoryCategory: true },
            },
          },
        },
      },
    });

    if (!supplier) {
      return res.status(404).json({ message: "Supplier not found" });
    }

    const [totalPurchases, lastPurchase] = await Promise.all([
      prisma.purchase.count({
        where: { supplier: { equals: supplier.supplierName, mode: "insensitive" as const } },
      }),
      prisma.purchase.findFirst({
        where: { supplier: { equals: supplier.supplierName, mode: "insensitive" as const } },
        orderBy: { purchasedAt: "desc" },
        select: { purchasedAt: true },
      }),
    ]);

    res.json({
      ...serializeSupplier(supplier),
      stats: {
        totalLinkedItems: supplier._count.items,
        totalPurchases,
        lastPurchaseDate: lastPurchase?.purchasedAt ?? null,
      },
      items: supplier.items.map((link) => ({
        id: link.rawIngredient.id,
        namaBahan: link.rawIngredient.namaBahan,
        satuan: link.rawIngredient.satuan,
        inventoryType: link.rawIngredient.inventoryCategory?.inventoryType ?? null,
        category: link.rawIngredient.inventoryCategory?.name ?? null,
      })),
    });
  } catch (error) {
    console.error("getSupplierById error:", error);
    res.status(500).json({ message: "Failed to fetch supplier" });
  }
}

/**
 * One item, one supplier — enforced by a unique index on
 * SupplierInventory.rawIngredientId. That index alone would surface as
 * a bare P2002, so this checks first and names both the item and the
 * supplier already holding it. Returns null when everything's free.
 */
async function findClaimedElsewhere(rawIngredientIds: string[], excludeSupplierId?: string) {
  if (rawIngredientIds.length === 0) return null;

  const claimed = await prisma.supplierInventory.findMany({
    where: {
      rawIngredientId: { in: rawIngredientIds },
      ...(excludeSupplierId ? { supplierId: { not: excludeSupplierId } } : {}),
    },
    include: {
      rawIngredient: { select: { namaBahan: true } },
      supplier: { select: { supplierName: true } },
    },
  });
  if (claimed.length === 0) return null;

  const detail = claimed
    .map((c) => `"${c.rawIngredient.namaBahan}" (${c.supplier.supplierName})`)
    .join(", ");
  return `Already supplied by another supplier: ${detail}. An item can only be supplied by one supplier — remove it there first.`;
}

/**
 * POST /api/suppliers
 * Body: { supplierName, contactPerson?, phone?, notes?, status?,
 * stockItemIds?: string[] }
 * `stockItemIds` are RawIngredient ids picked via the Select Stock
 * Items modal — never a manually-typed item ("This modal references
 * Stock List. Do NOT allow manual item creation").
 */
export async function createSupplier(req: Request, res: Response) {
  try {
    const { supplierName, contactPerson, phone, notes, status, stockItemIds } = req.body;

    if (!supplierName || !String(supplierName).trim()) {
      return res.status(400).json({ message: "Supplier Name is required" });
    }
    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ message: `status must be one of ${VALID_STATUSES.join(", ")}` });
    }

    const ids: string[] = Array.isArray(stockItemIds) ? stockItemIds : [];
    const claimed = await findClaimedElsewhere(ids);
    if (claimed) return res.status(409).json({ message: claimed });

    const supplier = await prisma.supplier.create({
      data: {
        supplierName: String(supplierName).trim(),
        contactPerson: contactPerson || null,
        phone: phone || null,
        notes: notes || null,
        status: status ?? "ACTIVE",
        items: ids.length ? { create: ids.map((rawIngredientId) => ({ rawIngredientId })) } : undefined,
      },
      include: { _count: { select: { items: true } } },
    });

    await logActivity(prisma, {
      entityType: "Supplier",
      entityId: supplier.id,
      entityName: supplier.supplierName,
      action: "CREATE",
      changes: diffFields({}, supplier, SUPPLIER_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(201).json(serializeSupplier(supplier));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({ message: "A supplier with this name already exists." });
    }
    console.error("createSupplier error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to create supplier",
    });
  }
}

/**
 * PUT /api/suppliers/:id
 * Same body shape as create. `stockItemIds` fully replaces the linked
 * item set — reconciled with a diff (add newly-picked ones, drop
 * removed ones) rather than delete-everything-then-recreate, so
 * `SupplierInventory.createdAt` on unchanged links is preserved.
 */
export async function updateSupplier(req: Request, res: Response) {
  try {
    const existing = await prisma.supplier.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ message: "Supplier not found" });

    const { supplierName, contactPerson, phone, notes, status, stockItemIds } = req.body;

    if (!supplierName || !String(supplierName).trim()) {
      return res.status(400).json({ message: "Supplier Name is required" });
    }
    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ message: `status must be one of ${VALID_STATUSES.join(", ")}` });
    }

    const nextIds = new Set<string>(Array.isArray(stockItemIds) ? stockItemIds : []);
    const claimed = await findClaimedElsewhere([...nextIds], req.params.id);
    if (claimed) return res.status(409).json({ message: claimed });

    const existingLinks = await prisma.supplierInventory.findMany({
      where: { supplierId: req.params.id },
      select: { id: true, rawIngredientId: true },
    });
    const existingIds = new Set(existingLinks.map((l) => l.rawIngredientId));

    const toRemove = existingLinks.filter((l) => !nextIds.has(l.rawIngredientId)).map((l) => l.id);
    const toAdd = [...nextIds].filter((id) => !existingIds.has(id));

    const [supplier] = await prisma.$transaction([
      prisma.supplier.update({
        where: { id: req.params.id },
        data: {
          supplierName: String(supplierName).trim(),
          contactPerson: contactPerson !== undefined ? contactPerson || null : undefined,
          phone: phone !== undefined ? phone || null : undefined,
          notes: notes !== undefined ? notes || null : undefined,
          status: status ?? undefined,
        },
        include: { _count: { select: { items: true } } },
      }),
      ...(toRemove.length
        ? [prisma.supplierInventory.deleteMany({ where: { id: { in: toRemove } } })]
        : []),
      ...(toAdd.length
        ? [
            prisma.supplierInventory.createMany({
              data: toAdd.map((rawIngredientId) => ({ supplierId: req.params.id, rawIngredientId })),
            }),
          ]
        : []),
    ]);

    // Re-fetch for an accurate post-reconciliation totalItems count.
    const refreshed = await prisma.supplier.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { items: true } } },
    });

    const afterSupplier = refreshed ?? supplier;
    const fieldChanges = diffFields(existing, afterSupplier, SUPPLIER_LOG_FIELDS);
    if (toAdd.length || toRemove.length) {
      fieldChanges.push({
        field: "linkedStockItems",
        from: existingIds.size,
        to: nextIds.size,
      });
    }
    await logActivity(prisma, {
      entityType: "Supplier",
      entityId: req.params.id,
      entityName: afterSupplier.supplierName,
      action: "UPDATE",
      changes: fieldChanges,
      actorName: req.actorName,
    });

    res.json(serializeSupplier(afterSupplier));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({ message: "A supplier with this name already exists." });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return res.status(404).json({ message: "Supplier not found" });
    }
    console.error("updateSupplier error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to update supplier",
    });
  }
}

/**
 * DELETE /api/suppliers/:id
 * No "in use" block here, unlike Inventory/Product Categories — a
 * Supplier's links are a pure join table (`onDelete: Cascade` in the
 * schema), so deleting a supplier just removes its links, not any
 * Stock List items themselves.
 */
export async function deleteSupplier(req: Request, res: Response) {
  try {
    const deleted = await prisma.supplier.delete({ where: { id: req.params.id } });

    await logActivity(prisma, {
      entityType: "Supplier",
      entityId: deleted.id,
      entityName: deleted.supplierName,
      action: "DELETE",
      changes: diffFields(deleted, {}, SUPPLIER_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(204).send();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return res.status(404).json({ message: "Supplier not found" });
    }
    console.error("deleteSupplier error:", error);
    res.status(500).json({ message: "Failed to delete supplier" });
  }
}
