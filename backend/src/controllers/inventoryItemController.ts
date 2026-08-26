import { Request, Response } from "express";
import prisma from "../prismaClient";
import { deriveInventoryStats } from "../utils/inventoryDerivation";

/**
 * GET /api/inventory-items?search=&category=&status=&page=&limit=
 * Every derived field (currentStock, weightedAverageUnitCost,
 * totalValue, status) is computed server-side from the batch set —
 * never read from a stored column (spec §1.3).
 */
export async function getInventoryItems(req: Request, res: Response) {
  try {
    const search = (req.query.search as string) ?? "";
    const category = req.query.category as string | undefined;
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "20", 10);

    const where: any = {};
    if (search) where.name = { contains: search, mode: "insensitive" };
    if (category) where.category = category;

    const items = await prisma.inventoryItem.findMany({
      where,
      include: { batches: true, defaultSupplier: true },
      orderBy: { updatedAt: "desc" },
    });

    const withStats = items.map((item) => {
      const stats = deriveInventoryStats(item.batches, item.lowStockThreshold);
      return {
        id: item.id,
        name: item.name,
        category: item.category,
        subCategory: item.subCategory,
        purchaseUnit: item.purchaseUnit,
        consumptionUnit: item.consumptionUnit,
        lowStockThreshold: item.lowStockThreshold,
        supplier: item.defaultSupplier
          ? { id: item.defaultSupplier.id, name: item.defaultSupplier.name }
          : null,
        imageUrl: item.imageUrl,
        isPerishable: item.isPerishable,
        ...stats,
        updatedAt: item.updatedAt,
      };
    });

    // Optional status filter applied after derivation, since status is computed
    const statusFilter = req.query.status as string | undefined;
    const filtered = statusFilter
      ? withStats.filter((i) => i.status === statusFilter)
      : withStats;

    const total = filtered.length;
    const paginated = filtered.slice((page - 1) * limit, page * limit);

    res.json({
      items: paginated,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getInventoryItems error:", error);
    res.status(500).json({ message: "Failed to fetch inventory items" });
  }
}

/** GET /api/inventory-items/dropdown?search= — lightweight list for Select Item dropdowns */
export async function getInventoryItemsForDropdown(req: Request, res: Response) {
  try {
    const search = (req.query.search as string) ?? "";
    const items = await prisma.inventoryItem.findMany({
      where: search ? { name: { contains: search, mode: "insensitive" } } : undefined,
      select: { id: true, name: true, purchaseUnit: true, category: true },
      orderBy: { name: "asc" },
      take: 50,
    });
    res.json(items);
  } catch (error) {
    console.error("getInventoryItemsForDropdown error:", error);
    res.status(500).json({ message: "Failed to fetch items" });
  }
}

/** GET /api/inventory-items/:id — includes batch breakdown for drill-down */
export async function getInventoryItemById(req: Request, res: Response) {
  try {
    const item = await prisma.inventoryItem.findUnique({
      where: { id: req.params.id },
      include: { batches: { orderBy: { receivedAt: "desc" } }, defaultSupplier: true },
    });
    if (!item) return res.status(404).json({ message: "Item not found" });

    const stats = deriveInventoryStats(item.batches, item.lowStockThreshold);
    res.json({ ...item, ...stats });
  } catch (error) {
    console.error("getInventoryItemById error:", error);
    res.status(500).json({ message: "Failed to fetch item" });
  }
}

/**
 * POST /api/inventory-items — creates an item with ZERO batches.
 * Distinct from the Unplanned Purchase inline-creation path, which
 * creates the item AND its first batch atomically (see
 * purchaseOrderController.ts) — this endpoint is for pre-registering
 * a SKU ahead of its first delivery.
 */
export async function createInventoryItem(req: Request, res: Response) {
  try {
    const {
      name,
      category,
      subCategory,
      purchaseUnit,
      consumptionUnit,
      unitConversionFactor,
      lowStockThreshold,
      defaultSupplierId,
      imageUrl,
      isPerishable,
    } = req.body;

    if (!name || !category || !purchaseUnit || !consumptionUnit || lowStockThreshold === undefined) {
      return res.status(400).json({
        message: "name, category, purchaseUnit, consumptionUnit, and lowStockThreshold are required",
      });
    }
    if (Number(lowStockThreshold) <= 0) {
      return res.status(400).json({ message: "lowStockThreshold must be > 0" });
    }

    const existing = await prisma.inventoryItem.findFirst({
      where: { name: { equals: name.trim(), mode: "insensitive" } },
    });
    if (existing) {
      return res.status(409).json({
        message: `This item may already exist: "${existing.name}" — add stock to it instead?`,
        existingItemId: existing.id,
      });
    }

    const item = await prisma.inventoryItem.create({
      data: {
        name: name.trim(),
        category,
        subCategory,
        purchaseUnit,
        consumptionUnit,
        unitConversionFactor: unitConversionFactor ? Number(unitConversionFactor) : 1.0,
        lowStockThreshold: Number(lowStockThreshold),
        defaultSupplierId: defaultSupplierId || null,
        imageUrl: imageUrl || null,
        isPerishable: isPerishable ?? true,
      },
    });

    res.status(201).json(item);
  } catch (error) {
    console.error("createInventoryItem error:", error);
    res.status(500).json({ message: "Failed to create item" });
  }
}
