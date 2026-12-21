import { Request, Response } from "express";
import prisma from "../prismaClient";
import { stockTransaction } from "../utils/stockLock";
import {
  countInsidePeriodMessage,
  findCountInsidePeriod,
  lastSalesDay,
} from "../utils/countedStock";
import type { StockShortage } from "../utils/transactionStock";
import { attachMenuPrepCosts, menuInclude, serializeMenu } from "./menuController";
import {
  deleteImportWithReversal,
  importPeriodNote,
  postImportSales,
  sumShortages,
  ImportConflictError,
  ImportSaleToPost,
} from "../utils/importStockPosting";
import { deleteRunchiseImport, isRunchiseImport } from "../utils/runchiseImport";

export interface ExtraImportRowInput {
  subExtraName: string;
  extraName: string;
  quantity: number;
  quantityPercent: number;
  salesRp: number;
  salesPercent: number;
  grossProfitRp: number;
  refundQty: number;
  refundRp: number;
  hpp: number;
  hppRefund: number;
}

/** The stored columns of one imported row, rounded to whole numbers. */
export function extraRowData(r: ExtraImportRowInput) {
  return {
    subExtraName: String(r.subExtraName).trim(),
    extraName: String(r.extraName).trim(),
    quantity: Math.round(r.quantity) || 0,
    quantityPercent: r.quantityPercent || 0,
    salesRp: Math.round(r.salesRp) || 0,
    salesPercent: r.salesPercent || 0,
    grossProfitRp: Math.round(r.grossProfitRp) || 0,
    refundQty: Math.round(r.refundQty) || 0,
    refundRp: Math.round(r.refundRp) || 0,
    hpp: Math.round(r.hpp) || 0,
    hppRefund: Math.round(r.hppRefund) || 0,
  };
}

type SerializedMenu = ReturnType<typeof serializeMenu>;
export type ExtraMappingIndex = Map<string, SerializedMenu>;

/** Trimmed + lowercased — Majoo's casing drifts between groups ("HOT"
 * under ICE/HOT, "Hot" under Penyajian), and a trailing space in a name
 * shouldn't break a mapping. */
function normalizeKey(name: string) {
  return (name ?? "").trim().toLowerCase();
}

function mappingKey(extraName: string, subExtraName: string) {
  return `${normalizeKey(extraName)}\u0000${normalizeKey(subExtraName)}`;
}

function serializeImport(imp: any) {
  return {
    id: imp.id,
    periodStart: imp.periodStart,
    periodEnd: imp.periodEnd,
    totalPenjualan: imp.totalPenjualan,
    totalSubExtra: imp.totalSubExtra,
    totalRefund: imp.totalRefund,
    fileName: imp.fileName,
    importedBy: imp.importedBy,
    createdAt: imp.createdAt,
    rowCount: imp.rows?.length,
    /** Rows already posted as SALE transactions (stock deducted). Only
     * present when the caller loaded each row's `transaction`. */
    postedCount: imp.rows?.[0] && "transaction" in imp.rows[0]
      ? imp.rows.filter((r: any) => r.transaction).length
      : undefined,
  };
}

/**
 * Posts every not-yet-posted Sub Ekstra row whose option is now mapped
 * to a product — one import at a time, each all-or-nothing. Same idea
 * as salesImportController's postPendingSalesRows.
 */
export async function postPendingExtraRows(importId?: string) {
  const rows = await prisma.extraSalesImportRow.findMany({
    where: { transaction: null, quantity: { gt: 0 }, ...(importId ? { importId } : {}) },
    include: { import: { select: { periodStart: true, periodEnd: true, createdAt: true } } },
  });
  if (rows.length === 0) return { posted: 0, unmatched: 0, shortages: [] };

  const resolved = resolveExtraRows(rows, await buildExtraMappingIndex());
  const byImport = new Map<string, ImportSaleToPost[]>();
  let unmatched = 0;
  for (const row of resolved) {
    if (!row.productId || !row.productName) {
      unmatched++;
      continue;
    }
    const list = byImport.get(row.importId) ?? [];
    list.push({
      kind: "EXTRA",
      rowId: row.id,
      menuId: row.productId,
      menuName: row.productName,
      quantity: row.quantity,
      revenueAmount: row.salesRp - row.refundRp,
      date: row.import.periodEnd,
      salesDay: lastSalesDay(row.import),
      note: importPeriodNote(
        `Import Ekstra (${row.extraName} › ${row.subExtraName})`,
        row.import.periodStart,
        row.import.periodEnd
      ),
    });
    byImport.set(row.importId, list);
  }

  let posted = 0;
  const shortages: StockShortage[] = [];
  for (const items of byImport.values()) {
    const result = await postImportSales(items);
    posted += result.posted;
    shortages.push(...result.shortages);
  }
  return { posted, unmatched, shortages: sumShortages(shortages) };
}

/** (Ekstra, Sub Ekstra) → the linked Product, live-costed. Same idea as
 * salesImportController's buildSkuIndex: one read of every mapping plus
 * a re-costing of each linked recipe. */
export async function buildExtraMappingIndex(): Promise<ExtraMappingIndex> {
  const mappings = await prisma.extraOptionMapping.findMany({
    include: { menu: { include: menuInclude } },
  });
  await attachMenuPrepCosts(mappings.map((m) => m.menu));
  const index: ExtraMappingIndex = new Map();
  for (const m of mappings) {
    index.set(`${m.extraKey}\u0000${m.subExtraKey}`, serializeMenu(m.menu));
  }
  return index;
}

/**
 * Resolves each Sub Ekstra row against its mapped Product on every read
 * (never frozen onto the row), so editing that Product's recipe or
 * mapping an option later flows straight into every imported period.
 *
 * HPP and ingredient usage are quantity × the Product's recipe. An
 * unmapped row reports HPP 0 and no usage rather than falling back to
 * the file's own HPP column, which Majoo leaves at 0 anyway.
 */
export function resolveExtraRows<
  T extends {
    extraName: string;
    subExtraName: string;
    quantity: number;
    transaction?: { cogsAmount: number } | null;
  }
>(rows: T[], index: ExtraMappingIndex) {
  return rows.map((row) => {
    const match = index.get(mappingKey(row.extraName, row.subExtraName));
    return {
      ...row,
      productId: match?.id ?? null,
      productName: match?.menuName ?? null,
      mapped: Boolean(match),
      // Once posted, HPP stays what it cost then (as on Sales Log).
      hpp:
        row.transaction?.cogsAmount ?? (match ? Math.round(match.totalCogs * row.quantity) : 0),
      ingredients: match
        ? match.ingredients.map((ing: any) => ({
            key: `${ing.sourceType}:${
              ing.rawIngredientId ?? ing.repackedItemId ?? ing.preparedIngredientId ?? ing.packedStockId
            }`,
            sourceType: ing.sourceType,
            name: ing.namaBahan,
            unit: ing.satuan,
            quantityPerServing: ing.quantity,
            totalQuantity: ing.quantity * row.quantity,
            totalCost: Math.round(ing.costAtUse * row.quantity),
          }))
        : [],
    };
  });
}

/** Sums every resolved row's ingredient usage into one line per
 * ingredient — "Kirana Blend: 1.260 gram" across the whole period. */
interface IngredientUsage {
  key: string;
  name: string;
  unit: string;
  totalQuantity: number;
  totalCost: number;
  usedBy: string[];
}

function summarizeIngredientUsage(rows: ReturnType<typeof resolveExtraRows>) {
  const byKey = new Map<string, IngredientUsage>();
  for (const row of rows) {
    for (const ing of row.ingredients) {
      const entry: IngredientUsage = byKey.get(ing.key) ?? {
        key: ing.key,
        name: ing.name,
        unit: ing.unit,
        totalQuantity: 0,
        totalCost: 0,
        usedBy: [],
      };
      entry.totalQuantity += ing.totalQuantity;
      entry.totalCost += ing.totalCost;
      entry.usedBy.push(`${row.extraName} › ${row.subExtraName}`);
      byKey.set(ing.key, entry);
    }
  }
  return [...byKey.values()].sort((a, b) => b.totalCost - a.totalCost);
}

/**
 * GET /api/extra-sales
 * Every imported Sub Ekstra period, newest first.
 */
export async function getExtraSalesImports(_req: Request, res: Response) {
  try {
    const imports = await prisma.extraSalesImport.findMany({
      include: { rows: { select: { id: true, transaction: { select: { id: true } } } } },
      orderBy: { periodStart: "desc" },
    });
    res.json({ items: imports.map(serializeImport) });
  } catch (error) {
    console.error("getExtraSalesImports error:", error);
    res.status(500).json({ message: "Failed to fetch ekstra sales imports" });
  }
}

/**
 * GET /api/extra-sales/:id
 * One period with every Sub Ekstra row resolved, plus the period's
 * total ingredient usage across all mapped options.
 */
export async function getExtraSalesImportById(req: Request, res: Response) {
  try {
    const imp = await prisma.extraSalesImport.findUnique({
      where: { id: req.params.id },
      include: { rows: { include: { transaction: { select: { cogsAmount: true } } } } },
    });
    if (!imp) return res.status(404).json({ message: "Ekstra sales import not found" });

    const rows = resolveExtraRows(imp.rows, await buildExtraMappingIndex()).map(
      ({ transaction, ...row }) => ({
        ...row,
        /** True once this row's quantity has been deducted from stock. */
        stockPosted: Boolean(transaction),
      })
    );
    res.json({ ...serializeImport(imp), rows, ingredientUsage: summarizeIngredientUsage(rows) });
  } catch (error) {
    console.error("getExtraSalesImportById error:", error);
    res.status(500).json({ message: "Failed to fetch ekstra sales import" });
  }
}

/**
 * POST /api/extra-sales
 * Body: { periodStart, periodEnd, totalPenjualan, totalSubExtra,
 *         totalRefund, fileName?, importedBy?, rows: [...] }
 * The .xlsx is parsed client-side (see api/extraSales.ts). Like
 * createSalesImport, a period overlapping one already on file is
 * rejected so the same days can't be counted twice.
 */
export async function createExtraSalesImport(req: Request, res: Response) {
  try {
    const { periodStart, periodEnd, totalPenjualan, totalSubExtra, totalRefund, fileName, importedBy, rows } =
      req.body as {
        periodStart: string;
        periodEnd: string;
        totalPenjualan: number;
        totalSubExtra: number;
        totalRefund: number;
        fileName?: string;
        importedBy?: string;
        rows: ExtraImportRowInput[];
      };

    if (!periodStart || !periodEnd) {
      return res.status(400).json({ message: "periodStart and periodEnd are required" });
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ message: "This file has no Sub Ekstra rows to import" });
    }

    const newStart = new Date(periodStart);
    const newEnd = new Date(periodEnd);
    if (newEnd < newStart) {
      return res.status(400).json({ message: "The period's end date is before its start date" });
    }

    // Checked and saved under the stock lock, so sending the same file
    // twice at once can't import it twice.
    const created = await stockTransaction(async (tx) => {
      const existingImports = await tx.extraSalesImport.findMany({
        select: { id: true, periodStart: true, periodEnd: true, fileName: true },
      });
      const overlapping = existingImports.find(
        (existing) => newStart <= existing.periodEnd && newEnd >= existing.periodStart
      );
      if (overlapping) {
        const fmt = (d: Date) => d.toISOString().slice(0, 10);
        throw new ImportConflictError(
          `This period (${fmt(newStart)} – ${fmt(newEnd)}) overlaps an already-imported Ekstra period (${fmt(overlapping.periodStart)} – ${fmt(overlapping.periodEnd)}${overlapping.fileName ? `, from "${overlapping.fileName}"` : ""}). Delete that import first if you need to re-import it.`
        );
      }

      const countDay = await findCountInsidePeriod(tx, newStart, newEnd);
      if (countDay) throw new ImportConflictError(countInsidePeriodMessage(countDay));

      return tx.extraSalesImport.create({
        data: {
          periodStart: newStart,
          periodEnd: newEnd,
          totalPenjualan: Math.round(totalPenjualan) || 0,
          totalSubExtra: Math.round(totalSubExtra) || 0,
          totalRefund: Math.round(totalRefund) || 0,
          fileName: fileName || null,
          importedBy: importedBy || req.actorName || null,
          rows: {
            create: rows.map(extraRowData),
          },
        },
        include: { rows: true },
      });
    });

    // Saved either way; a posting failure can be retried via
    // POST /post-pending instead of losing the import.
    let stockPosting: {
      posted: number;
      unmatched: number;
      shortages: StockShortage[];
      error?: string;
    };
    try {
      stockPosting = await postPendingExtraRows(created.id);
    } catch (postError) {
      console.error("createExtraSalesImport stock posting error:", postError);
      stockPosting = {
        posted: 0,
        unmatched: 0,
        shortages: [],
        error: postError instanceof Error ? postError.message : "Stock deduction failed",
      };
    }

    res.status(201).json({ ...serializeImport(created), rows: created.rows, stockPosting });
  } catch (error) {
    if (error instanceof ImportConflictError) {
      return res.status(409).json({ message: error.message });
    }
    console.error("createExtraSalesImport error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to import ekstra sales data",
    });
  }
}

/**
 * DELETE /api/extra-sales/:id
 * Removes a whole imported period — gives back the stock its rows
 * deducted, removes those sales, then cascades its rows.
 */
export async function deleteExtraSalesImport(req: Request, res: Response) {
  try {
    const id = req.params.id;
    if (isRunchiseImport(id)) {
      await deleteRunchiseImport(id);
      return res.status(204).send();
    }
    await deleteImportWithReversal({ extraSalesImportRow: { importId: id } }, (tx) =>
      tx.extraSalesImport.delete({ where: { id } })
    );
    res.status(204).send();
  } catch (error) {
    console.error("deleteExtraSalesImport error:", error);
    res.status(500).json({ message: "Failed to delete ekstra sales import" });
  }
}

/**
 * POST /api/extra-sales/map
 * Body: { extraName, subExtraName, menuId }
 * Links a Sub Ekstra option to the Product whose recipe describes one
 * serving of it. Re-mapping the same option just moves it to the new
 * Product; one Product may back several options (e.g. "HOT" under
 * ICE/HOT and "Hot" under Penyajian can share one "Hot Serving" recipe).
 */
export async function mapExtraOption(req: Request, res: Response) {
  try {
    const extraKey = normalizeKey(req.body?.extraName);
    const subExtraKey = normalizeKey(req.body?.subExtraName);
    const menuId = String(req.body?.menuId ?? "").trim();

    if (!extraKey || !subExtraKey) {
      return res.status(400).json({ message: "extraName and subExtraName are required" });
    }
    if (!menuId) return res.status(400).json({ message: "menuId is required" });

    const menu = await prisma.menu.findUnique({ where: { id: menuId } });
    if (!menu) return res.status(404).json({ message: "Product not found" });

    await prisma.extraOptionMapping.upsert({
      where: { extraKey_subExtraKey: { extraKey, subExtraKey } },
      create: { extraKey, subExtraKey, menuId },
      update: { menuId },
    });

    // Rows that were waiting on this option can deduct stock now.
    // Already-posted rows keep the product they were posted with.
    const stockPosting = await postPendingExtraRows();

    res.json({
      message: `"${req.body.extraName} › ${req.body.subExtraName}" is now mapped to "${menu.menuName}".`,
      menuId: menu.id,
      menuName: menu.menuName,
      stockPosting,
    });
  } catch (error) {
    console.error("mapExtraOption error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to map Sub Ekstra",
    });
  }
}

/**
 * DELETE /api/extra-sales/map
 * Body: { extraName, subExtraName }
 * Unlinks an option — its rows go back to unmapped (HPP 0, no usage).
 * Stock already deducted for those rows stays deducted: the sales did
 * happen. Delete and re-import the period to undo it.
 */
export async function unmapExtraOption(req: Request, res: Response) {
  try {
    const extraKey = normalizeKey(req.body?.extraName);
    const subExtraKey = normalizeKey(req.body?.subExtraName);
    if (!extraKey || !subExtraKey) {
      return res.status(400).json({ message: "extraName and subExtraName are required" });
    }
    await prisma.extraOptionMapping.deleteMany({ where: { extraKey, subExtraKey } });
    res.status(204).send();
  } catch (error) {
    console.error("unmapExtraOption error:", error);
    res.status(500).json({ message: "Failed to unmap Sub Ekstra" });
  }
}

/**
 * POST /api/extra-sales/post-pending
 * Deducts stock for every imported Sub Ekstra row that's mapped but not
 * yet posted — older imports, and options mapped since.
 */
export async function postPendingExtraSales(_req: Request, res: Response) {
  try {
    res.json(await postPendingExtraRows());
  } catch (error) {
    console.error("postPendingExtraSales error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to deduct stock for imported ekstra sales",
    });
  }
}
