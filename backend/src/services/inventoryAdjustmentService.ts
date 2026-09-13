import { PrismaClient, InventoryItemType, AdjustmentCategory } from "@prisma/client";
import { derivePrepStockHealth, deriveStockStatus, comparableLowStockThreshold } from "../utils/stockStatus";

const prisma = new PrismaClient();

export interface CreateAdjustmentParams {
  category: AdjustmentCategory;
  itemType: InventoryItemType;
  itemId: string;
  quantity: number;
  reason?: string;
  recordedBy: string;
}

export async function createAdjustment(params: CreateAdjustmentParams) {
  return await prisma.$transaction(async (tx) => {
    let costDelta = 0;
    
    if (params.itemType === "RAW") {
      const raw = await tx.rawIngredient.findUnique({
        where: { id: params.itemId },
      });
      if (!raw) throw new Error("Raw ingredient not found");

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
          note: params.reason || `Manual ${params.category} adjustment`,
          recordedBy: params.recordedBy,
        },
      });
    } else if (params.itemType === "PACKED") {
      const packed = await tx.packedStock.findUnique({
        where: { id: params.itemId },
      });
      if (!packed) throw new Error("Packed stock not found");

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
        reason: params.reason,
        recordedBy: params.recordedBy,
      },
    });

    return adjustment;
  });
}

export async function deleteAdjustment(id: string) {
  return await prisma.$transaction(async (tx) => {
    const adj = await tx.inventoryAdjustment.findUnique({ where: { id } });
    if (!adj) throw new Error("Adjustment not found");

    if (adj.itemType === "RAW" && adj.rawIngredientId) {
      const raw = await tx.rawIngredient.findUnique({ where: { id: adj.rawIngredientId } });
      if (raw) {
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
      if (packed && packed.weightPerPack > 0) {
        const packsRestored = adj.quantity / packed.weightPerPack;
        await tx.packedStock.update({
          where: { id: packed.id },
          data: { stok: packed.stok + packsRestored },
        });
      }
    } else if (adj.itemType === "PREPARED" && adj.preparedIngredientId) {
      const prep = await tx.preparedIngredient.findUnique({ where: { id: adj.preparedIngredientId } });
      if (prep) {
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
