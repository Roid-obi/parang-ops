import { Request, Response } from "express";
import { countInsidePeriodMessage, findCountInsidePeriod } from "../utils/countedStock";
import { ImportConflictError, sumShortages } from "../utils/importStockPosting";
import { jakartaDay } from "../utils/jakartaDate";
import { newRunchiseImportId } from "../utils/runchiseImport";
import { stockTransaction } from "../utils/stockLock";
import type { StockShortage } from "../utils/transactionStock";
import { ExtraImportRowInput, extraRowData, postPendingExtraRows } from "./extraSalesController";
import { ImportRowInput, postPendingSalesRows, salesRowData } from "./salesImportController";

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

interface RunchiseImportBody {
  sales?: {
    periodStart: string;
    periodEnd: string;
    totalPenjualan: number;
    totalProdukTerjual: number;
    fileName?: string;
    rows: ImportRowInput[];
  };
  extras?: { totalSubExtra: number; rows: ExtraImportRowInput[] } | null;
}

/**
 * POST /api/sales-imports/runchise
 * Products and options of one Runchise "Daftar Penjualan" file, parsed
 * client-side (frontend api/runchiseReport.ts). Both are saved or neither
 * is. Stock is deducted afterwards, like the Majoo imports: what fails or
 * isn't linked yet stays pending.
 */
export async function createRunchiseImport(req: Request, res: Response) {
  try {
    const { sales, extras } = req.body as RunchiseImportBody;
    if (!sales || !DAY_PATTERN.test(sales.periodStart) || !DAY_PATTERN.test(sales.periodEnd)) {
      return res.status(400).json({ message: "periodStart and periodEnd are required" });
    }
    if (!Array.isArray(sales.rows) || sales.rows.length === 0) {
      return res.status(400).json({ message: "This file has no product rows to import" });
    }
    if (sales.periodEnd < sales.periodStart) {
      return res.status(400).json({ message: "The period's end date is before its start date" });
    }
    if (sales.periodEnd >= jakartaDay(new Date())) {
      return res.status(400).json({
        message: `${sales.periodEnd} isn't over yet, so later sales would be missing. Import it the day after.`,
      });
    }

    const id = newRunchiseImportId();
    const period = { periodStart: new Date(sales.periodStart), periodEnd: new Date(sales.periodEnd) };
    const importedBy = req.actorName || null;
    const extraRows = extras?.rows ?? [];

    // Checked and saved under the stock lock, so sending the same file
    // twice at once can't import it twice.
    await stockTransaction(async (tx) => {
      const overlapping = {
        where: { periodStart: { lte: period.periodEnd }, periodEnd: { gte: period.periodStart } },
        select: { periodStart: true, periodEnd: true },
      };
      const sale = await tx.salesImport.findFirst(overlapping);
      const clash = sale ?? (await tx.extraSalesImport.findFirst(overlapping));
      if (clash) {
        const fmt = (d: Date) => d.toISOString().slice(0, 10);
        throw new ImportConflictError(
          `This period overlaps ${fmt(clash.periodStart)} – ${fmt(clash.periodEnd)}, already imported in ${sale ? "Sales Log" : "Ekstra Tracking"}. Delete that import first if you need to re-import it.`
        );
      }

      const countDay = await findCountInsidePeriod(tx, period.periodStart, period.periodEnd);
      if (countDay) throw new ImportConflictError(countInsidePeriodMessage(countDay));

      await tx.salesImport.create({
        data: {
          id,
          ...period,
          totalPenjualan: Math.round(sales.totalPenjualan) || 0,
          totalLabaKotor: 0,
          totalProdukTerjual: Math.round(sales.totalProdukTerjual) || 0,
          fileName: sales.fileName || null,
          importedBy,
          rows: { create: sales.rows.map(salesRowData) },
        },
      });
      if (extraRows.length > 0) {
        await tx.extraSalesImport.create({
          data: {
            id,
            ...period,
            totalPenjualan: 0,
            totalSubExtra: Math.round(extras?.totalSubExtra ?? 0) || 0,
            totalRefund: 0,
            fileName: sales.fileName || null,
            importedBy,
            rows: { create: extraRows.map(extraRowData) },
          },
        });
      }
    });

    let stockPosting: {
      posted: number;
      unmatched: number;
      shortages: StockShortage[];
      error?: string;
    };
    try {
      const products = await postPendingSalesRows(id);
      const options = await postPendingExtraRows(id);
      stockPosting = {
        posted: products.posted + options.posted,
        unmatched: products.unmatched + options.unmatched,
        shortages: sumShortages([...products.shortages, ...options.shortages]),
      };
    } catch (postError) {
      console.error("createRunchiseImport stock posting error:", postError);
      stockPosting = {
        posted: 0,
        unmatched: 0,
        shortages: [],
        error: postError instanceof Error ? postError.message : "Stock deduction failed",
      };
    }
    res.status(201).json({ id, stockPosting });
  } catch (error) {
    if (error instanceof ImportConflictError) {
      return res.status(409).json({ message: error.message });
    }
    console.error("createRunchiseImport error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to import the Runchise file",
    });
  }
}
