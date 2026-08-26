import { Request, Response } from "express";
import prisma from "../prismaClient";
import { findOrCreateSupplier } from "./supplierController";
import { generateStockId } from "../utils/stockIdGenerator";
import { deriveInventoryStats } from "../utils/inventoryDerivation";

interface IncomingLine {
  /** Planned: references an existing item. */
  itemId?: string;
  /** Unplanned: free-typed name — resolved to an existing item (case-insensitive
   * match) or used to draft a brand-new one. */
  itemName?: string;
  newItemDraft?: {
    category: string;
    subCategory?: string;
    purchaseUnit: string;
    consumptionUnit: string;
    unitConversionFactor?: number;
    lowStockThreshold: number;
  };
  orderedQty: number;
  unitPrice: number;
  isComplimentary?: boolean;
  batchExpiryDate?: string | null;
}

/**
 * POST /api/purchase-orders
 * Handles BOTH Planned and Unplanned purchase flows. Since the
 * mockups only expose a single "Save" / "Save Log" action (no
 * separate receiving step), this posts the PurchaseOrder AND its
 * GoodsReceipt in one atomic transaction — the simplification the
 * spec explicitly allows for small-cafe use (§2.2.1), while still
 * writing the full two-record model underneath so a "mark as
 * ordered, receive later" flow can be added without a schema change.
 */
export async function createAndReceivePurchase(req: Request, res: Response) {
  try {
    const {
      type,
      supplierId,
      supplierName,
      orderedById,
      orderedAt,
      lines,
    }: {
      type: "PLANNED" | "UNPLANNED";
      supplierId?: string;
      supplierName?: string;
      orderedById: string;
      orderedAt: string;
      lines: IncomingLine[];
    } = req.body;

    if (!type || !orderedById || !orderedAt || !lines?.length) {
      return res.status(400).json({
        message: "type, orderedById, orderedAt, and at least one line are required",
      });
    }

    // Validate every line before touching the database.
    for (const line of lines) {
      if (!line.orderedQty || line.orderedQty <= 0) {
        return res.status(400).json({ message: "Every line needs a positive quantity" });
      }
      if ((!line.unitPrice || line.unitPrice <= 0) && !line.isComplimentary) {
        return res.status(400).json({
          message:
            "unitPrice must be > 0 unless the line is marked as complimentary (isComplimentary)",
        });
      }
      if (type === "PLANNED" && !line.itemId) {
        return res.status(400).json({ message: "Planned purchase lines require itemId" });
      }
      if (type === "UNPLANNED" && !line.itemName) {
        return res.status(400).json({ message: "Unplanned purchase lines require itemName" });
      }
    }

    // Resolve the supplier — Planned uses an existing Supplier row directly;
    // Unplanned's free-text field always resolves to one via find-or-create.
    let resolvedSupplierId = supplierId;
    if (!resolvedSupplierId) {
      if (!supplierName) {
        return res.status(400).json({ message: "supplierId or supplierName is required" });
      }
      resolvedSupplierId = await findOrCreateSupplier(supplierName);
    }

    const duplicateWarnings: string[] = [];

    const result = await prisma.$transaction(async (tx) => {
      const purchaseOrder = await tx.purchaseOrder.create({
        data: {
          type,
          supplierId: resolvedSupplierId!,
          status: "RECEIVED",
          orderedById,
          orderedAt: new Date(orderedAt),
        },
      });

      const goodsReceipt = await tx.goodsReceipt.create({
        data: {
          purchaseOrderId: purchaseOrder.id,
          receivedById: orderedById, // same actor in the combined flow
        },
      });

      const createdBatches = [];

      for (const line of lines) {
        let itemId = line.itemId;

        // Unplanned: resolve itemName to an existing item (duplicate-name
        // guard, spec §2.2.2) or create a new one from newItemDraft.
        if (type === "UNPLANNED" && !itemId) {
          const existing = await tx.inventoryItem.findFirst({
            where: { name: { equals: line.itemName!.trim(), mode: "insensitive" } },
          });

          if (existing) {
            itemId = existing.id;
            duplicateWarnings.push(
              `"${line.itemName}" matched an existing item ("${existing.name}") — stock was added to it instead of creating a duplicate.`
            );
          } else {
            if (!line.newItemDraft) {
              throw new Error(
                `"${line.itemName}" is a new item but is missing category/unit/low-stock-trigger details`
              );
            }
            const newItem = await tx.inventoryItem.create({
              data: {
                name: line.itemName!.trim(),
                category: line.newItemDraft.category,
                subCategory: line.newItemDraft.subCategory,
                purchaseUnit: line.newItemDraft.purchaseUnit,
                consumptionUnit: line.newItemDraft.consumptionUnit,
                unitConversionFactor: line.newItemDraft.unitConversionFactor ?? 1.0,
                lowStockThreshold: line.newItemDraft.lowStockThreshold,
                defaultSupplierId: resolvedSupplierId,
              },
            });
            itemId = newItem.id;
          }
        }

        if (!itemId) {
          throw new Error("Could not resolve an item for one of the purchase lines");
        }

        const item = await tx.inventoryItem.findUniqueOrThrow({ where: { id: itemId } });

        const poLine = await tx.purchaseOrderLine.create({
          data: {
            purchaseOrderId: purchaseOrder.id,
            itemId,
            orderedQty: line.orderedQty,
            unitPrice: line.isComplimentary ? 0 : line.unitPrice,
            isComplimentary: line.isComplimentary ?? false,
          },
        });

        const stockId = await generateStockId(item.category, item.name, new Date());

        const batch = await tx.batch.create({
          data: {
            itemId,
            sourceType: "GOODS_RECEIPT",
            sourceReferenceId: goodsReceipt.id,
            quantityReceived: line.orderedQty,
            quantityRemaining: line.orderedQty,
            unitCost: line.isComplimentary ? 0 : line.unitPrice,
            expiryDate: line.batchExpiryDate ? new Date(line.batchExpiryDate) : null,
            stockId,
          },
        });

        await tx.goodsReceiptLine.create({
          data: {
            goodsReceiptId: goodsReceipt.id,
            purchaseOrderLineId: poLine.id,
            receivedQty: line.orderedQty,
            batchExpiryDate: line.batchExpiryDate ? new Date(line.batchExpiryDate) : null,
            batchId: batch.id,
          },
        });

        await tx.stockLedgerEntry.create({
          data: {
            batchId: batch.id,
            itemId,
            eventType: "PURCHASE_RECEIVED",
            quantityDelta: line.orderedQty,
            costDelta: line.isComplimentary ? 0 : Math.round(line.orderedQty * line.unitPrice),
            referenceType: "GOODS_RECEIPT",
            referenceId: goodsReceipt.id,
            recordedById: orderedById,
          },
        });

        createdBatches.push(batch);
      }

      return { purchaseOrder, goodsReceipt, createdBatches };
    });

    res.status(201).json({
      purchaseOrderId: result.purchaseOrder.id,
      goodsReceiptId: result.goodsReceipt.id,
      batchesCreated: result.createdBatches.map((b) => b.stockId),
      duplicateWarnings,
    });
  } catch (error) {
    console.error("createAndReceivePurchase error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to save purchase",
    });
  }
}

/** GET /api/purchase-orders?status=&type=&page=&limit= */
export async function getPurchaseOrders(req: Request, res: Response) {
  try {
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "6", 10);
    const status = req.query.status as string | undefined;
    const type = req.query.type as string | undefined;

    const where: any = {};
    if (status) where.status = status;
    if (type) where.type = type;

    const [orders, total] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where,
        include: {
          supplier: true,
          orderedBy: true,
          lines: { include: { item: true } },
          goodsReceipts: { include: { lines: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.purchaseOrder.count({ where }),
    ]);

    res.json({
      items: orders,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getPurchaseOrders error:", error);
    res.status(500).json({ message: "Failed to fetch purchase orders" });
  }
}

/** GET /api/purchase-orders/:id */
export async function getPurchaseOrderById(req: Request, res: Response) {
  try {
    const order = await prisma.purchaseOrder.findUnique({
      where: { id: req.params.id },
      include: {
        supplier: true,
        orderedBy: true,
        lines: { include: { item: true } },
        goodsReceipts: { include: { lines: true, receivedBy: true } },
      },
    });
    if (!order) return res.status(404).json({ message: "Purchase order not found" });
    res.json(order);
  } catch (error) {
    console.error("getPurchaseOrderById error:", error);
    res.status(500).json({ message: "Failed to fetch purchase order" });
  }
}
