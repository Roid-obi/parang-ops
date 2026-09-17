import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import { deriveStockStatus, comparableLowStockThreshold } from "../utils/stockStatus";
import { buildPackedStockCode } from "../utils/packedStockCode";
import { logActivity, diffFields } from "../utils/activityLog";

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

/**
 * GET /api/packed-stocks
 * ?search= matches pack name or the source ingredient's name.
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
          ],
        }
      : {};

    const [items, total] = await Promise.all([
      prisma.packedStock.findMany({
        where,
        include: { sourceIngredient: { select: SOURCE_INGREDIENT_SELECT } },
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
      include: { sourceIngredient: { select: SOURCE_INGREDIENT_SELECT } },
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
 * Deducts qty * packSize from the source ingredient's stok once, at
 * creation — a definition's pack size is always in the source's own
 * satuan (see RepackedItem's schema comment), so the deduction is
 * unambiguous by construction.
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

    const repackedItem = await prisma.repackedItem.findUnique({
      where: { id: repackedItemId },
      include: { sourceIngredient: true },
    });
    if (!repackedItem) return res.status(404).json({ message: "Repacked item not found" });
    if (repackedItem.status === "INACTIVE") {
      return res.status(400).json({
        message: `"${repackedItem.name}" is inactive — reactivate it on Master Data › Repacked Items before recording a run.`,
      });
    }

    const source = repackedItem.sourceIngredient;
    const packName = repackedItem.name;
    const sourceIngredientId = source.id;
    const weightPerPack = repackedItem.packSize;
    const weightUnit = source.satuan;

    const totalWeight = Number(qty) * Number(weightPerPack);
    if (totalWeight > source.stok) {
      return res.status(400).json({
        message: `Not enough stock: only ${source.stok} ${source.satuan} of "${source.namaBahan}" available`,
      });
    }

    // Repacking doesn't re-price anything — it's the same purchased
    // material, just re-portioned — so it must deduct the SAME
    // proportional share of hargaBeli that it deducts of stok. Every
    // downstream cost calculation (Prep Log, Product COGS, this
    // ingredient's own Avg Cost/Unit) depends on hargaBeli always
    // representing "cost basis of CURRENT stok" — skipping this step
    // would silently inflate that average every time something got
    // repacked, even though the price actually paid never changed.
    const currentUnitCost = source.stok > 0 ? (source.hargaBeli ?? 0) / source.stok : 0;
    const costPerPack = Math.round(currentUnitCost * Number(weightPerPack));
    const totalCostRemoved = costPerPack * Number(qty);
    const newSourceStok = source.stok - totalWeight;
    const newSourceHargaBeli = Math.max(0, (source.hargaBeli ?? 0) - totalCostRemoved);

    const sequence = (await prisma.packedStock.count()) + 1;
    const stockCode = buildPackedStockCode(
      source.stockCategory || source.namaBahan,
      packName,
      sequence
    );

    const [packed] = await prisma.$transaction([
      prisma.packedStock.create({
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
        },
      }),
      prisma.rawIngredient.update({
        where: { id: sourceIngredientId },
        data: {
          stok: newSourceStok,
          hargaBeli: newSourceHargaBeli,
          status: deriveStockStatus(
            newSourceStok,
            source.tanggalExpired,
            comparableLowStockThreshold(source.lowStockThreshold, source)
          ),
        },
      }),
    ]);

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
 * Restores whatever packs are still on hand (stok * weightPerPack, and
 * the matching stok * costPerPack of hargaBeli — see the schema's own
 * comment on costPerPack for why this uses the snapshotted per-pack
 * cost rather than the source's current rate) back onto the source
 * ingredient before removing the record — packs already given out are
 * gone in reality and can't be un-consumed, but unused ones shouldn't
 * just vanish from the books. Blocked with a friendly message if this
 * pack is used as an input in a Prep Log batch or a Product recipe
 * (those relations stay Restrict).
 */
export async function deletePackedStock(req: Request, res: Response) {
  try {
    const existing = await prisma.packedStock.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ message: "Repacked stock item not found" });

    const restoreAmount = existing.stok * existing.weightPerPack;
    const restoreCost = (existing.costPerPack ?? 0) * existing.stok;

    await prisma.$transaction(async (tx) => {
      const source = await tx.rawIngredient.findUnique({ where: { id: existing.sourceIngredientId } });
      if (source && restoreAmount > 0) {
        const newStok = source.stok + restoreAmount;
        const newHargaBeli = (source.hargaBeli ?? 0) + restoreCost;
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
