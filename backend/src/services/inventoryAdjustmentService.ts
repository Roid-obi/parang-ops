import { InventoryItemType, AdjustmentCategory, WasteReason } from "@prisma/client";
import { derivePrepStockHealth, deriveStockStatus, comparableLowStockThreshold } from "../utils/stockStatus";
import prisma from "../prismaClient";
import { stockTransaction } from "../utils/stockLock";
import { logActivity } from "../utils/activityLog";
import { describeWasteReason } from "../utils/wasteReason";

const ADJUSTMENT_CATEGORY_LABELS: Record<AdjustmentCategory, string> = {
  USAGE: "Usage",
  WASTE: "Waste",
};

/** Material lost during a portal job had already left stock, so deleting
 * the record would put back stock that is gone. */
export class PortalWasteError extends Error {
  constructor() {
    super("Catatan ini berasal dari portal kerja sehingga tidak dapat dihapus. Pembatalan dilakukan melalui Pemeriksaan Harian.");
  }
}

export interface CreateAdjustmentParams {
  category: AdjustmentCategory;
  itemType: InventoryItemType;
  itemId: string;
  quantity: number;
  /** Null for USAGE. */
  wasteReason: WasteReason | null;
  reason?: string;
  recordedBy: string;
  actorName?: string;
}

export async function createAdjustment(params: CreateAdjustmentParams) {
  return await stockTransaction(async (tx) => {
    let costDelta = 0;
    let itemName = "";

    if (params.itemType === "RAW") {
      const raw = await tx.rawIngredient.findUnique({
        where: { id: params.itemId },
      });
      if (!raw) throw new Error("Raw ingredient not found");
      itemName = raw.namaBahan;

      if (params.quantity > raw.stok) {
        throw new Error(`Insufficient stock: only ${raw.stok} ${raw.satuan} available`);
      }

      const unitCost = raw.stok > 0 ? (raw.hargaBeli ?? 0) / raw.stok : 0;
      costDelta = Math.round(unitCost * params.quantity);

      const newStok = Math.max(0, raw.stok - params.quantity);
      const newHargaBeli = Math.max(0, (raw.hargaBeli ?? 0) - costDelta);
      const newStatus = deriveStockStatus(
        newStok,
        raw.tanggalExpired,
        comparableLowStockThreshold(raw.lowStockThreshold, raw)
      );

      await tx.rawIngredient.update({
        where: { id: raw.id },
        data: { stok: newStok, hargaBeli: newHargaBeli, status: newStatus },
      });

      await tx.rawIngredientStockEvent.create({
        data: {
          rawIngredientId: raw.id,
          type: "ADJUSTMENT",
          quantityDelta: -params.quantity,
          costDelta: -costDelta,
          note:
            describeWasteReason(params.wasteReason, params.reason) ??
            `Manual ${params.category} adjustment`,
          recordedBy: params.recordedBy,
        },
      });
    } else if (params.itemType === "PACKED") {
      const packed = await tx.packedStock.findUnique({
        where: { id: params.itemId },
      });
      if (!packed) throw new Error("Packed stock not found");
      itemName = packed.packName;

      if (!packed.weightPerPack || packed.weightPerPack <= 0) {
        throw new Error("Packed stock has an invalid weight per pack");
      }

      const packsConsumed = params.quantity / packed.weightPerPack;
      if (packsConsumed > packed.stok) {
        const availableQuantity = packed.stok * packed.weightPerPack;
        throw new Error(`Insufficient stock: only ${availableQuantity} ${packed.weightUnit} available`);
      }

      costDelta = Math.round((packed.costPerPack ?? 0) * packsConsumed);

      const newStok = Math.max(0, packed.stok - packsConsumed);
      await tx.packedStock.update({
        where: { id: packed.id },
        data: { stok: newStok },
      });
    } else if (params.itemType === "PREPARED") {
      const prep = await tx.preparedIngredient.findUnique({
        where: { id: params.itemId },
      });
      if (!prep) throw new Error("Prepared ingredient not found");
      itemName = prep.name;

      if (params.quantity > prep.stok) {
        throw new Error(`Insufficient stock: only ${prep.stok} ${prep.satuan} available`);
      }

      const unitCost = prep.stok > 0 ? prep.totalCostBasis / prep.stok : 0;
      costDelta = Math.round(unitCost * params.quantity);
      
      const newStok = Math.max(0, prep.stok - params.quantity);
      const newCostBasis = Math.max(0, prep.totalCostBasis - costDelta);
      
      const newStatus = derivePrepStockHealth(
        newStok,
        prep.lowStockThreshold,
        prep.tanggalExpired
      );

      await tx.preparedIngredient.update({
        where: { id: prep.id },
        data: { stok: newStok, totalCostBasis: newCostBasis, status: newStatus },
      });
    }

    const adjustment = await tx.inventoryAdjustment.create({
      data: {
        category: params.category,
        itemType: params.itemType,
        rawIngredientId: params.itemType === "RAW" ? params.itemId : null,
        packedStockId: params.itemType === "PACKED" ? params.itemId : null,
        preparedIngredientId: params.itemType === "PREPARED" ? params.itemId : null,
        quantity: params.quantity,
        cost: costDelta,
        wasteReason: params.wasteReason,
        reason: params.reason,
        recordedBy: params.recordedBy,
      },
    });

    await logActivity(tx, {
      entityType: "InventoryAdjustment",
      entityId: adjustment.id,
      entityName: `${itemName} (${ADJUSTMENT_CATEGORY_LABELS[params.category]})`,
      action: "CREATE",
      changes: [
        { field: "category", from: null, to: params.category },
        { field: "itemType", from: null, to: params.itemType },
        { field: "quantity", from: null, to: params.quantity },
        { field: "cost", from: null, to: costDelta },
        {
          field: "reason",
          from: null,
          to: describeWasteReason(params.wasteReason, params.reason),
        },
      ],
      actorName: params.actorName || params.recordedBy,
    });

    return adjustment;
  });
}

export async function deleteAdjustment(id: string, actorName?: string) {
  return await stockTransaction(async (tx) => {
    const adj = await tx.inventoryAdjustment.findUnique({ where: { id } });
    if (!adj) throw new Error("Adjustment not found");
    if (adj.workJobId) throw new PortalWasteError();

    let itemName = "Unknown item";

    if (adj.itemType === "RAW" && adj.rawIngredientId) {
      const raw = await tx.rawIngredient.findUnique({ where: { id: adj.rawIngredientId } });
      if (raw) {
        itemName = raw.namaBahan;
        const newStok = raw.stok + adj.quantity;
        const newHargaBeli = (raw.hargaBeli ?? 0) + adj.cost;
        const newStatus = deriveStockStatus(
          newStok,
          raw.tanggalExpired,
          comparableLowStockThreshold(raw.lowStockThreshold, raw)
        );

        await tx.rawIngredient.update({
          where: { id: raw.id },
          data: { stok: newStok, hargaBeli: newHargaBeli, status: newStatus },
        });

        await tx.rawIngredientStockEvent.create({
          data: {
            rawIngredientId: raw.id,
            type: "ADJUSTMENT",
            quantityDelta: adj.quantity,
            costDelta: adj.cost,
            note: `Reverted ${adj.category} adjustment`,
            recordedBy: "System",
          },
        });
      }
    } else if (adj.itemType === "PACKED" && adj.packedStockId) {
      const packed = await tx.packedStock.findUnique({ where: { id: adj.packedStockId } });
      if (packed) {
        itemName = packed.packName;
        if (packed.weightPerPack > 0) {
          const packsRestored = adj.quantity / packed.weightPerPack;
          await tx.packedStock.update({
            where: { id: packed.id },
            data: { stok: packed.stok + packsRestored },
          });
        }
      }
    } else if (adj.itemType === "PREPARED" && adj.preparedIngredientId) {
      const prep = await tx.preparedIngredient.findUnique({ where: { id: adj.preparedIngredientId } });
      if (prep) {
        itemName = prep.name;
        const newStok = prep.stok + adj.quantity;
        const newCostBasis = prep.totalCostBasis + adj.cost;
        const newStatus = derivePrepStockHealth(
          newStok,
          prep.lowStockThreshold,
          prep.tanggalExpired
        );
        await tx.preparedIngredient.update({
          where: { id: prep.id },
          data: { stok: newStok, totalCostBasis: newCostBasis, status: newStatus },
        });
      }
    }

    await tx.inventoryAdjustment.delete({ where: { id } });

    await logActivity(tx, {
      entityType: "InventoryAdjustment",
      entityId: adj.id,
      entityName: `${itemName} (${ADJUSTMENT_CATEGORY_LABELS[adj.category]})`,
      action: "DELETE",
      changes: [
        { field: "category", from: adj.category, to: null },
        { field: "itemType", from: adj.itemType, to: null },
        { field: "quantity", from: adj.quantity, to: null },
        { field: "cost", from: adj.cost, to: null },
        { field: "reason", from: describeWasteReason(adj.wasteReason, adj.reason), to: null },
      ],
      actorName: actorName,
    });

    return { success: true };
  });
}

export async function getAdjustments(category: AdjustmentCategory) {
  return await prisma.inventoryAdjustment.findMany({
    where: { category },
    include: {
      rawIngredient: true,
      packedStock: { include: { repackedItem: true, sourceIngredient: true } },
      preparedIngredient: { include: { prepItem: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}
