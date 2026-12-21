import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import { stockTransaction } from "../utils/stockLock";
import { deriveStockStatus, comparableLowStockThreshold } from "../utils/stockStatus";
import { buildPackedStockCode } from "../utils/packedStockCode";
import { logActivity, diffFields } from "../utils/activityLog";
import { repackComposition } from "../utils/costing";

/** Stops the transaction and answers with `status`. */
class RepackError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

const PACKED_STOCK_LOG_FIELDS = [
  "packName",
  "weightPerPack",
  "weightUnit",
  "stok",
  "costPerPack",
  "packedBy",
] as const;

/** What Repacked Stock's cards and detail modal read off the source
 * item. `inventoryCategory` is the same relation Stock List's
 * "Inventory Type"/"Category" columns render — the legacy
 * `stockCategory`/`subKategori` free-text strings stay for older
 * callers that still show them. */
const SOURCE_INGREDIENT_SELECT = {
  namaBahan: true,
  stockCategory: true,
  subKategori: true,
  hargaBeli: true,
  stok: true,
  inventoryCategory: { select: { inventoryType: true, name: true } },
} as const;

/** A run's frozen composition (see PackedStockIngredient) — what the
 * cards list under a blend so it reads "Arabica 100 g + Indonesia 100 g". */
const PACKED_INCLUDE = {
  sourceIngredient: { select: SOURCE_INGREDIENT_SELECT },
  ingredients: {
    orderBy: { position: "asc" },
    select: {
      quantityPerPack: true,
      rawIngredient: {
        select: {
          id: true,
          namaBahan: true,
          satuan: true,
          hargaBeli: true,
          stok: true,
          inventoryCategory: { select: { inventoryType: true, name: true } },
        },
      },
    },
  },
} as const;

/**
 * GET /api/packed-stocks
 * ?search= matches pack name or any source ingredient's name.
 * ?page=&limit= paginate, same shape as GET /api/ingredients.
 */
export async function getPackedStocks(req: Request, res: Response) {
  try {
    const search = (req.query.search as string) ?? "";
    const page = parseInt((req.query.page as string) ?? "1", 10);
    const limit = parseInt((req.query.limit as string) ?? "6", 10);

    const where = search
      ? {
          OR: [
            { packName: { contains: search, mode: "insensitive" as const } },
            {
              sourceIngredient: {
                namaBahan: { contains: search, mode: "insensitive" as const },
              },
            },
            {
              ingredients: {
                some: {
                  rawIngredient: { namaBahan: { contains: search, mode: "insensitive" as const } },
                },
              },
            },
          ],
        }
      : {};

    const [items, total] = await Promise.all([
      prisma.packedStock.findMany({
        where,
        include: PACKED_INCLUDE,
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.packedStock.count({ where }),
    ]);

    res.json({
      items,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getPackedStocks error:", error);
    res.status(500).json({ message: "Failed to fetch repacked stock" });
  }
}

/**
 * GET /api/packed-stocks/:id
 */
export async function getPackedStockById(req: Request, res: Response) {
  try {
    const item = await prisma.packedStock.findUnique({
      where: { id: req.params.id },
      include: PACKED_INCLUDE,
    });
    if (!item) return res.status(404).json({ message: "Repacked stock item not found" });
    res.json(item);
  } catch (error) {
    console.error("getPackedStockById error:", error);
    res.status(500).json({ message: "Failed to fetch repacked stock item" });
  }
}

/**
 * POST /api/packed-stocks
 * Body: { repackedItemId, qty, packedBy, packedAt }
 *
 * A repacking RUN of an existing Master Data › Repacked Items
 * definition. Only the quantity, who did it, and when are actually
 * entered — the pack name, source stock item, pack weight and its unit
 * are all DERIVED here from the chosen definition, so a run can never
 * disagree with the definition it claims to be (and the client can't
 * be the one asserting them). They're still stored on the row rather
 * than read live: see PackedStock's schema comment on why past runs
 * must keep the size they were actually cut at.
 *
 * Deducts qty * (quantity per pack) from EACH source in the
 * definition's composition once, at creation — every line is in its
 * source's own satuan (see RepackedItemIngredient's schema comment), so
 * the deduction is unambiguous by construction. What was taken from
 * each source is frozen onto PackedStockIngredient for deletePackedStock.
 */
export async function createPackedStock(req: Request, res: Response) {
  try {
    const { repackedItemId, qty, packedBy, packedAt } = req.body;

    if (!repackedItemId) {
      return res.status(400).json({ message: "repackedItemId is required" });
    }
    if (!qty || Number(qty) <= 0) {
      return res.status(400).json({ message: "qty must be greater than 0" });
    }
    if (!packedBy) {
      return res.status(400).json({ message: "packedBy is required" });
    }

    const packed = await stockTransaction(async (tx) => {
      const repackedItem = await tx.repackedItem.findUnique({
        where: { id: repackedItemId },
        include: {
          sourceIngredient: true,
          ingredients: { orderBy: { position: "asc" }, include: { rawIngredient: true } },
        },
      });
      if (!repackedItem) throw new RepackError(404, "Repacked item not found");
      if (repackedItem.status === "INACTIVE") {
        throw new RepackError(
          400,
          `"${repackedItem.name}" is inactive — reactivate it on Master Data › Repacked Items before recording a run.`
        );
      }

      const source = repackedItem.sourceIngredient;
      const packName = repackedItem.name;
      const sourceIngredientId = source.id;
      const weightPerPack = repackedItem.packSize;
      // The definition's own hand-entered pack unit — a blend's sources
      // can each be in a different one.
      const weightUnit = repackedItem.packUnit;

      // Every source the pack is made of — one for a plain repack,
      // several for a blend — and all of them must have enough on hand
      // before anything is deducted.
      const parts = repackComposition(repackedItem);
      for (const part of parts) {
        const needed = Number(qty) * part.quantity;
        if (needed > part.rawIngredient.stok) {
          throw new RepackError(
            400,
            `Not enough stock: need ${needed} ${part.rawIngredient.satuan} of "${part.rawIngredient.namaBahan}", only ${part.rawIngredient.stok} available`
          );
        }
      }

      // Repacking doesn't re-price anything — it's the same purchased
      // material, just re-portioned (or combined) — so it must deduct the
      // SAME proportional share of hargaBeli that it deducts of stok, from
      // each source. Every downstream cost calculation (Prep Log, Product
      // COGS, the ingredient's own Avg Cost/Unit) depends on hargaBeli
      // always representing "cost basis of CURRENT stok" — skipping this
      // step would silently inflate that average every time something got
      // repacked, even though the price actually paid never changed.
      const snapshot = parts.map((part, position) => {
        const raw = part.rawIngredient;
        const unitCost = raw.stok > 0 ? (raw.hargaBeli ?? 0) / raw.stok : 0;
        const partCostPerPack = Math.round(unitCost * part.quantity);
        const newStok = raw.stok - Number(qty) * part.quantity;
        return {
          raw,
          position,
          quantityPerPack: part.quantity,
          costPerPack: partCostPerPack,
          newStok,
          newHargaBeli: Math.max(0, (raw.hargaBeli ?? 0) - partCostPerPack * Number(qty)),
        };
      });
      const costPerPack = snapshot.reduce((sum, s) => sum + s.costPerPack, 0);

      const sequence = (await tx.packedStock.count()) + 1;
      const stockCode = buildPackedStockCode(
        source.stockCategory || source.namaBahan,
        packName,
        sequence
      );

      const created = await tx.packedStock.create({
        data: {
          stockCode,
          repackedItemId,
          sourceIngredientId,
          packName,
          weightPerPack: Number(weightPerPack),
          weightUnit,
          stok: Number(qty),
          qtyProduced: Number(qty),
          costPerPack,
          packedBy,
          packedAt: packedAt ? new Date(packedAt) : new Date(),
          ingredients: {
            create: snapshot.map((s) => ({
              rawIngredientId: s.raw.id,
              quantityPerPack: s.quantityPerPack,
              costPerPack: s.costPerPack,
              position: s.position,
            })),
          },
        },
      });
      for (const s of snapshot) {
        await tx.rawIngredient.update({
          where: { id: s.raw.id },
          data: {
            stok: s.newStok,
            hargaBeli: s.newHargaBeli,
            status: deriveStockStatus(
              s.newStok,
              s.raw.tanggalExpired,
              comparableLowStockThreshold(s.raw.lowStockThreshold, s.raw)
            ),
          },
        });
      }
      return created;
    });

    await logActivity(prisma, {
      entityType: "PackedStock",
      entityId: packed.id,
      entityName: `${packed.packName} (${packed.stockCode})`,
      action: "CREATE",
      changes: diffFields({}, packed, PACKED_STOCK_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.status(201).json(packed);
  } catch (error) {
    if (error instanceof RepackError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error("createPackedStock error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to create repacked stock",
    });
  }
}

/**
 * GET /api/packed-stocks/:id/usage-history
 * The detail modal's Usage History panel: the repacking run that
 * created these packs, plus everything that has drawn them down since
 * (Prep Log batches, sales/waste/etc). One signed timeline in PACKS —
 * negative consumed, positive added — same UsageHistoryEntry shape the
 * Stock List item history already uses.
 */
export async function getPackedStockUsageHistory(req: Request, res: Response) {
  try {
    const packedStockId = req.params.id;
    const limit = parseInt((req.query.limit as string) ?? "20", 10);

    const packed = await prisma.packedStock.findUnique({ where: { id: packedStockId } });
    if (!packed) return res.status(404).json({ message: "Repacked stock item not found" });

    const [prepUsages, saleUsages] = await Promise.all([
      prisma.preparationLogIngredient.findMany({
        where: { packedStockId },
        include: { log: { select: { outputName: true, assignedStaff: true, createdAt: true } } },
        orderBy: { log: { createdAt: "desc" } },
        take: limit,
      }),
      prisma.transactionIngredient.findMany({
        where: { packedStockId },
        include: {
          transaction: {
            select: { orderId: true, category: true, menuName: true, createdAt: true },
          },
        },
        orderBy: { transaction: { createdAt: "desc" } },
        take: limit,
      }),
    ]);

    const entries = [
      {
        kind: "REPACK_CONSUMPTION" as const,
        date: packed.packedAt,
        quantity: packed.qtyProduced ?? packed.stok,
        cost: (packed.costPerPack ?? 0) * (packed.qtyProduced ?? packed.stok),
        label: `Repacked: ${packed.packName} (${packed.stockCode})`,
        recordedBy: packed.packedBy,
      },
      ...prepUsages.map((pu) => ({
        kind: "PREP_LOG_CONSUMPTION" as const,
        date: pu.log.createdAt,
        quantity: -pu.quantity,
        cost: -pu.costAtUse,
        label: `Used in Prep Log: ${pu.log.outputName}`,
        recordedBy: pu.log.assignedStaff || null,
      })),
      // A sale consumes by weight/volume, converted back to packs so
      // the whole timeline stays in one unit.
      ...saleUsages.map((su) => ({
        kind: "SALE_CONSUMPTION" as const,
        date: su.transaction.createdAt,
        quantity: packed.weightPerPack > 0 ? -(su.quantity / packed.weightPerPack) : -su.quantity,
        cost: -su.costAtUse,
        label: `${su.transaction.category}: ${su.transaction.menuName} (${su.transaction.orderId})`,
        recordedBy: null,
      })),
    ]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, limit);

    res.json({ items: entries });
  } catch (error) {
    console.error("getPackedStockUsageHistory error:", error);
    res.status(500).json({ message: "Failed to fetch usage history" });
  }
}

/**
 * PUT /api/packed-stocks/:id
 * Metadata only (packName) — weightPerPack/weightUnit/stok are fixed
 * at creation time, same "gated stock mutation" philosophy already
 * applied to RawIngredient and PreparedIngredient elsewhere in this
 * app: a pack's weight was already used to compute how much source
 * stock to deduct, so changing it after the fact would desync the two.
 */
export async function updatePackedStock(req: Request, res: Response) {
  try {
    const existing = await prisma.packedStock.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ message: "Repacked stock item not found" });

    const { packName } = req.body;
    const updated = await prisma.packedStock.update({
      where: { id: req.params.id },
      data: { packName: packName ?? existing.packName },
    });

    await logActivity(prisma, {
      entityType: "PackedStock",
      entityId: updated.id,
      entityName: `${updated.packName} (${updated.stockCode})`,
      action: "UPDATE",
      changes: diffFields(existing, updated, PACKED_STOCK_LOG_FIELDS),
      actorName: req.actorName,
    });

    res.json(updated);
  } catch (error) {
    console.error("updatePackedStock error:", error);
    res.status(500).json({ message: "Failed to update repacked stock" });
  }
}

/**
 * DELETE /api/packed-stocks/:id
 * Restores whatever packs are still on hand back onto EACH source the
 * run was cut from (stok * that source's quantity per pack, and the
 * matching stok * its cost per pack of hargaBeli — both from the
 * PackedStockIngredient snapshot, see the schema's own comment for why
 * this uses the snapshot rather than the definition or the source's
 * current rate) before removing the record — packs already given out are
 * gone in reality and can't be un-consumed, but unused ones shouldn't
 * just vanish from the books. Blocked with a friendly message if this
 * pack is used as an input in a Prep Log batch or a Product recipe
 * (those relations stay Restrict).
 */
export async function deletePackedStock(req: Request, res: Response) {
  try {
    await stockTransaction(async (tx) => {
      const existing = await tx.packedStock.findUnique({
        where: { id: req.params.id },
        include: { ingredients: true },
      });
      if (!existing) throw new RepackError(404, "Repacked stock item not found");

      // What this run took from each source, per pack. Runs recorded
      // before the snapshot existed took everything from their one source.
      const parts = existing.ingredients.length
        ? existing.ingredients
        : [
            {
              rawIngredientId: existing.sourceIngredientId,
              quantityPerPack: existing.weightPerPack,
              costPerPack: existing.costPerPack ?? 0,
            },
          ];

      for (const part of parts) {
        const restoreAmount = existing.stok * part.quantityPerPack;
        if (restoreAmount <= 0) continue;
        const source = await tx.rawIngredient.findUnique({ where: { id: part.rawIngredientId } });
        if (!source) continue;
        const newStok = source.stok + restoreAmount;
        const newHargaBeli = (source.hargaBeli ?? 0) + part.costPerPack * existing.stok;
        await tx.rawIngredient.update({
          where: { id: source.id },
          data: {
            stok: newStok,
            hargaBeli: newHargaBeli,
            status: deriveStockStatus(
              newStok,
              source.tanggalExpired,
              comparableLowStockThreshold(source.lowStockThreshold, source)
            ),
          },
        });
      }
      await tx.packedStock.delete({ where: { id: existing.id } });

      await logActivity(tx, {
        entityType: "PackedStock",
        entityId: existing.id,
        entityName: `${existing.packName} (${existing.stockCode})`,
        action: "DELETE",
        changes: diffFields(existing, {}, PACKED_STOCK_LOG_FIELDS),
        actorName: req.actorName,
      });
    });

    res.status(204).send();
  } catch (error) {
    if (error instanceof RepackError) {
      return res.status(error.status).json({ message: error.message });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return res.status(409).json({
        message:
          "Can't delete — this pack is used in a Prep Log batch or a Product recipe. Remove it from those first.",
      });
    }
    console.error("deletePackedStock error:", error);
    res.status(500).json({ message: "Failed to delete repacked stock" });
  }
}
