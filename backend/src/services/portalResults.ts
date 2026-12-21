import { InventoryItemType, Prisma } from "@prisma/client";
import { jakartaDay } from "../utils/jakartaDate";
import { buildPackedStockCode } from "../utils/packedStockCode";
import { PortalError } from "../utils/portal";
import { applyPreparedIngredientYield } from "../utils/prepLogStock";
import { derivePrepStockHealth } from "../utils/stockStatus";
import type { Job, SettledInput } from "./portalJobs";
import { EPSILON, totalOf } from "./portalStock";

type Tx = Prisma.TransactionClient;

interface Output {
  quantity: number;
  by: string;
  at: Date;
}

const ALREADY_USED = "Sebagian hasil sudah digunakan sehingga tidak dapat dibatalkan. Lakukan koreksi melalui stok opname.";

/** The prep batch running today; a new one until month end when there is none. */
async function currentPrepBatch(tx: Tx, now: Date) {
  const today = new Date(`${jakartaDay(now)}T00:00:00.000Z`);
  const current = await tx.prepBatch.findFirst({
    where: { startDate: { lte: today }, endDate: { gte: today } },
    orderBy: { startDate: "desc" },
  });
  if (current) return current;

  const year = today.getUTCFullYear();
  const month = today.getUTCMonth() + 1;
  const last = await tx.prepBatch.findFirst({ where: { year, month }, orderBy: { batchNumber: "desc" } });
  return tx.prepBatch.create({
    data: {
      year,
      month,
      batchNumber: (last?.batchNumber ?? 0) + 1,
      startDate: today,
      endDate: new Date(Date.UTC(year, month, 0)),
      createdBy: "Portal Prep",
    },
  });
}

export async function storePrepResult(tx: Tx, job: Job, settled: SettledInput[], output: Output) {
  const prepStock =
    (await tx.preparedIngredient.findUnique({ where: { prepItemId: job.prepItemId! } })) ??
    (await tx.preparedIngredient.create({
      data: {
        prepItemId: job.prepItemId,
        name: job.name,
        satuan: job.outputUnit,
        status: derivePrepStockHealth(0),
      },
    }));
  const cost = settled.reduce((sum, { used }) => sum + totalOf(used).cost, 0);
  await applyPreparedIngredientYield(tx, prepStock.id, output.quantity, cost);
  await tx.preparedIngredient.update({
    where: { id: prepStock.id },
    data: { assignedStaff: output.by, lastLoggedAt: output.at },
  });

  const batch = await currentPrepBatch(tx, output.at);
  const log = await tx.preparationLog.create({
    data: {
      prepItemId: job.prepItemId,
      prepBatchId: batch.id,
      preparedIngredientId: prepStock.id,
      outputName: job.name,
      stockCategory: prepStock.stockCategory,
      subKategori: prepStock.subKategori,
      totalOutputQuantity: output.quantity,
      outputUnit: job.outputUnit,
      assignedStaff: output.by,
      createdAt: output.at,
      ingredients: {
        create: settled.flatMap(({ input: { sourceType }, used }) =>
          used.map(({ itemId, quantity, cost: costAtUse }) => ({
            sourceType,
            rawIngredientId: sourceType === "RAW" ? itemId : null,
            packedStockId: sourceType === "REPACKED" ? itemId : null,
            preparedIngredientId: sourceType === "PREP" ? itemId : null,
            quantity,
            costAtUse,
          }))
        ),
      },
    },
  });
  return log.id;
}

export async function storeRepackResult(tx: Tx, job: Job, settled: SettledInput[], output: Output) {
  const packs = output.quantity;
  const item = await tx.repackedItem.findUniqueOrThrow({
    where: { id: job.repackedItemId! },
    include: { sourceIngredient: true },
  });
  const source = item.sourceIngredient;
  const parts = settled
    .map(({ input, used }) => ({ position: input.position, itemId: used[0]?.itemId, ...totalOf(used) }))
    .filter((part) => part.quantity > EPSILON);

  const code = buildPackedStockCode(
    source.stockCategory || source.namaBahan,
    item.name,
    (await tx.packedStock.count()) + 1
  );
  // The number is a row count, so it can repeat after a pack was cancelled.
  const isTaken = await tx.packedStock.findUnique({ where: { stockCode: code }, select: { id: true } });
  const pack = await tx.packedStock.create({
    data: {
      stockCode: isTaken ? `${code}-${job.id.slice(0, 4)}` : code,
      repackedItemId: item.id,
      sourceIngredientId: source.id,
      packName: item.name,
      weightPerPack: item.packSize,
      weightUnit: item.packUnit,
      stok: packs,
      qtyProduced: packs,
      costPerPack: Math.round(parts.reduce((sum, part) => sum + part.cost, 0) / packs),
      packedBy: output.by,
      packedAt: output.at,
      ingredients: {
        create: parts.map(({ itemId, quantity, cost, position }) => ({
          rawIngredientId: itemId,
          quantityPerPack: quantity / packs,
          costPerPack: Math.round(cost / packs),
          position,
        })),
      },
    },
  });
  return pack.id;
}

interface UndoneResult {
  itemType: InventoryItemType;
  itemId: string;
}

export async function undoPrepResult(tx: Tx, job: Job, cost: number): Promise<UndoneResult> {
  const log = await tx.preparationLog.findUnique({
    where: { id: job.preparationLogId ?? "" },
    include: { preparedIngredient: true },
  });
  if (!log) throw new PortalError("Catatan prep aslinya sudah tidak ada.", 409);
  if (log.preparedIngredient.stok + EPSILON < log.totalOutputQuantity) throw new PortalError(ALREADY_USED, 409);
  await applyPreparedIngredientYield(tx, log.preparedIngredientId, log.totalOutputQuantity, cost, -1);
  await tx.preparationLog.delete({ where: { id: log.id } });
  return { itemType: "PREPARED", itemId: log.preparedIngredientId };
}

export async function undoRepackResult(tx: Tx, job: Job): Promise<UndoneResult> {
  const pack = await tx.packedStock.findUnique({
    where: { id: job.packedStockId ?? "" },
    include: {
      _count: {
        select: { preparationLogIngredients: true, transactionIngredients: true, InventoryAdjustment: true },
      },
    },
  });
  if (!pack) throw new PortalError("Catatan repack aslinya sudah tidak ada.", 409);
  const isUsed = pack.stok !== pack.qtyProduced || Object.values(pack._count).some((count) => count > 0);
  if (isUsed) throw new PortalError(ALREADY_USED, 409);
  await tx.packedStock.delete({ where: { id: pack.id } });
  return { itemType: "PACKED", itemId: pack.id };
}
