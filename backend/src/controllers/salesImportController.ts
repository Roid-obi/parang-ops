import { Request, Response } from "express";
import prisma from "../prismaClient";
import { attachMenuPrepCosts, menuInclude, serializeMenu } from "./menuController";

interface ImportRowInput {
  productName: string;
  sku: string;
  outlet?: string;
  department?: string;
  category?: string;
  productType?: string;
  quantitySold: number;
  quantitySoldPercent: number;
  salesRp: number;
  salesPercent: number;
  hpp: number;
  refundQty: number;
  refundRp: number;
  hppRefund: number;
  grossProfitRp: number;
}

function serializeImport(imp: any) {
  return {
    id: imp.id,
    periodStart: imp.periodStart,
    periodEnd: imp.periodEnd,
    totalPenjualan: imp.totalPenjualan,
    totalLabaKotor: imp.totalLabaKotor,
    totalProdukTerjual: imp.totalProdukTerjual,
    fileName: imp.fileName,
    importedBy: imp.importedBy,
    createdAt: imp.createdAt,
    rowCount: imp.rows?.length,
  };
}

/**
 * Resolves every imported row against Product Master **by SKU, and
 * only by SKU**.
 *
 * SKU is the single source of truth for this link: Majoo's product
 * names can differ from this app's, and either side can be renamed at
 * any time, so a name match would silently attach a sale to the wrong
 * product — or break an existing link the moment someone edits a
 * title. `Menu.majooSku` is unique precisely so this lookup can never
 * be ambiguous.
 *
 * The match is resolved on every READ rather than frozen onto the row
 * at import time. That is what makes a later rename or re-categorise
 * flow through to historical sales automatically, and it means a row
 * imported before its product existed starts matching the moment that
 * product is given the SKU — no re-import, no backfill.
 *
 * A matched row reports Product Master's own name and category (the
 * file's own values are kept on the row as an import snapshot, but are
 * not what gets shown). An unmatched row is flagged rather than
 * guessed at: no product is ever created automatically, and its HPP
 * resolves to 0 rather than falling back to the file's own HPP column,
 * which Majoo frequently leaves at 0 anyway — silently mixing "real"
 * and "file-reported" HPP in one table would make the totals
 * meaningless.
 */
export type SkuIndex = Map<string, ReturnType<typeof serializeMenu>>;

/**
 * The SKU → Product Master lookup `resolveProductsForRows` runs on. Costs
 * one read of every menu plus a full live re-costing of each recipe, so
 * callers that resolve SEVERAL row sets in one request (the Dashboard
 * resolves the current window, the comparison window, and each recent
 * import) should build it once and pass it in, rather than paying for it
 * per call.
 */
export async function buildSkuIndex(): Promise<SkuIndex> {
  const menus = await prisma.menu.findMany({ include: menuInclude });
  await attachMenuPrepCosts(menus);
  const bySku: SkuIndex = new Map();
  for (const menu of menus.map(serializeMenu)) {
    if (menu.majooSku && menu.majooSku.trim()) {
      bySku.set(menu.majooSku.trim().toLowerCase(), menu);
    }
  }
  return bySku;
}

export async function resolveProductsForRows<
  T extends { sku: string; productName: string; quantitySold: number }
>(rows: T[], index?: SkuIndex) {
  const bySku = index ?? (await buildSkuIndex());

  return rows.map((row) => {
    const sku = (row.sku ?? "").trim();
    const match = sku ? bySku.get(sku.toLowerCase()) : undefined;

    return {
      ...row,
      // Product Master wins for everything displayed; the file's own
      // productName stays on the row untouched as the import snapshot.
      productId: match?.id ?? null,
      productName: match ? match.menuName : row.productName,
      productCategory: match?.productCategoryName ?? null,
      /** The FK behind `productCategory` — the Dashboard groups sales
       * by Product Category (Sankey, Avg Product Margin) and filters on
       * it, which a display name alone can't do safely. */
      productCategoryId: match?.productCategoryId ?? null,
      /** False = this SKU isn't in Product Master. The row is shown
       * with an Unmatched badge so it can be mapped by hand. */
      skuMatched: Boolean(match),
      /** The name exactly as Majoo sent it, so an unmatched row can
       * still be recognised while being mapped. */
      importedProductName: row.productName,
      hpp: match ? Math.round(match.totalCogs * row.quantitySold) : 0,
      hppMatched: Boolean(match),
    };
  });
}

/**
 * GET /api/sales-imports
 * Every imported period, newest first — powers the period-selector
 * button on Sales Log (there's no daily/weekly toggle anymore; the
 * data itself only ever arrives one period at a time).
 */
export async function getSalesImports(req: Request, res: Response) {
  try {
    const imports = await prisma.salesImport.findMany({
      include: { rows: { select: { id: true } } },
      orderBy: { periodStart: "desc" },
    });
    res.json({ items: imports.map(serializeImport) });
  } catch (error) {
    console.error("getSalesImports error:", error);
    res.status(500).json({ message: "Failed to fetch sales imports" });
  }
}

/**
 * GET /api/sales-imports/:id
 * Full detail for one imported period, including every product row —
 * what the Sales Log page actually renders once a period is selected.
 * HPP on every row is resolved live from Product data (see
 * resolveProductsForRows) rather than the file's own HPP column — this
 * also means grossProfitRp is recomputed to match, so it isn't
 * quietly inconsistent with an HPP figure that's no longer being
 * shown.
 */
export async function getSalesImportById(req: Request, res: Response) {
  try {
    const imp = await prisma.salesImport.findUnique({
      where: { id: req.params.id },
      include: { rows: true },
    });
    if (!imp) return res.status(404).json({ message: "Sales import not found" });

    const resolvedRows = (await resolveProductsForRows(imp.rows)).map((row) => ({
      ...row,
      grossProfitRp: row.salesRp - row.refundRp - row.hpp + row.hppRefund,
    }));

    res.json({ ...serializeImport(imp), rows: resolvedRows });
  } catch (error) {
    console.error("getSalesImportById error:", error);
    res.status(500).json({ message: "Failed to fetch sales import" });
  }
}

/**
 * POST /api/sales-imports
 * Body: { periodStart, periodEnd, totalPenjualan, totalLabaKotor,
 *         totalProdukTerjual, fileName?, importedBy?, rows: [...] }
 * The .xlsx itself is parsed entirely client-side (same pattern as
 * StockListImportButton) — this endpoint receives already-structured
 * JSON and is responsible for the one thing that actually needs a
 * database round-trip: rejecting an import whose period OVERLAPS any
 * existing one, so the same days can never be double-counted across
 * two imports. Overlap is a simple interval check — two ranges
 * [aStart,aEnd] and [bStart,bEnd] overlap unless one ends before the
 * other starts.
 */
export async function createSalesImport(req: Request, res: Response) {
  try {
    const {
      periodStart,
      periodEnd,
      totalPenjualan,
      totalLabaKotor,
      totalProdukTerjual,
      fileName,
      importedBy,
      rows,
    } = req.body as {
      periodStart: string;
      periodEnd: string;
      totalPenjualan: number;
      totalLabaKotor: number;
      totalProdukTerjual: number;
      fileName?: string;
      importedBy?: string;
      rows: ImportRowInput[];
    };

    if (!periodStart || !periodEnd) {
      return res.status(400).json({ message: "periodStart and periodEnd are required" });
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ message: "This file has no product rows to import" });
    }

    const newStart = new Date(periodStart);
    const newEnd = new Date(periodEnd);
    if (newEnd < newStart) {
      return res.status(400).json({ message: "The period's end date is before its start date" });
    }

    const existingImports = await prisma.salesImport.findMany({
      select: { id: true, periodStart: true, periodEnd: true, fileName: true },
    });
    const overlapping = existingImports.find(
      (existing) => newStart <= existing.periodEnd && newEnd >= existing.periodStart
    );
    if (overlapping) {
      const fmt = (d: Date) => d.toISOString().slice(0, 10);
      return res.status(409).json({
        message: `This period (${fmt(newStart)} – ${fmt(newEnd)}) overlaps an already-imported period (${fmt(overlapping.periodStart)} – ${fmt(overlapping.periodEnd)}${overlapping.fileName ? `, from "${overlapping.fileName}"` : ""}). Delete that import first if you need to re-import it.`,
      });
    }

    const created = await prisma.salesImport.create({
      data: {
        periodStart: newStart,
        periodEnd: newEnd,
        totalPenjualan: Math.round(totalPenjualan) || 0,
        totalLabaKotor: Math.round(totalLabaKotor) || 0,
        totalProdukTerjual: Math.round(totalProdukTerjual) || 0,
        fileName: fileName || null,
        importedBy: importedBy || null,
        rows: {
          create: rows.map((r) => ({
            productName: r.productName,
            sku: r.sku,
            outlet: r.outlet || null,
            department: r.department || null,
            category: r.category || null,
            productType: r.productType || null,
            quantitySold: Math.round(r.quantitySold) || 0,
            quantitySoldPercent: r.quantitySoldPercent || 0,
            salesRp: Math.round(r.salesRp) || 0,
            salesPercent: r.salesPercent || 0,
            hpp: Math.round(r.hpp) || 0,
            refundQty: Math.round(r.refundQty) || 0,
            refundRp: Math.round(r.refundRp) || 0,
            hppRefund: Math.round(r.hppRefund) || 0,
            grossProfitRp: Math.round(r.grossProfitRp) || 0,
          })),
        },
      },
      include: { rows: true },
    });

    res.status(201).json({ ...serializeImport(created), rows: created.rows });
  } catch (error) {
    console.error("createSalesImport error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to import sales data",
    });
  }
}

/**
 * DELETE /api/sales-imports/:id
 * Removes a whole imported period (e.g. to fix a mistaken import) —
 * cascades its rows, and frees up that period to be re-imported.
 */
export async function deleteSalesImport(req: Request, res: Response) {
  try {
    await prisma.salesImport.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (error) {
    console.error("deleteSalesImport error:", error);
    res.status(500).json({ message: "Failed to delete sales import" });
  }
}

/**
 * POST /api/sales-imports/map-sku
 * Body: { sku, menuId }
 *
 * Manually links an unmatched Majoo SKU to an existing product, by
 * writing that SKU onto the product itself. There is deliberately no
 * per-row mapping table: SKU is the link, so recording it in the one
 * place that owns it makes every row carrying that SKU resolve at
 * once — across every imported period, past and future — instead of
 * needing the same correction repeated per row.
 *
 * Refuses to steal a SKU already claimed by a different product; the
 * unique index on Menu.majooSku would reject it anyway, but a named
 * conflict is far more useful than a constraint violation.
 */
export async function mapSkuToProduct(req: Request, res: Response) {
  try {
    const sku = String(req.body?.sku ?? "").trim();
    const menuId = String(req.body?.menuId ?? "").trim();

    if (!sku) return res.status(400).json({ message: "sku is required" });
    if (!menuId) return res.status(400).json({ message: "menuId is required" });

    const menu = await prisma.menu.findUnique({ where: { id: menuId } });
    if (!menu) return res.status(404).json({ message: "Product not found" });

    const claimed = await prisma.menu.findFirst({
      where: { majooSku: sku, NOT: { id: menuId } },
    });
    if (claimed) {
      return res.status(409).json({
        message: `SKU "${sku}" is already mapped to "${claimed.menuName}". Remove it there first, or pick that product instead.`,
      });
    }

    const updated = await prisma.menu.update({
      where: { id: menuId },
      data: { majooSku: sku },
    });

    res.json({
      message: `SKU "${sku}" is now mapped to "${updated.menuName}". Every sales row with this SKU resolves to it from now on.`,
      menuId: updated.id,
      menuName: updated.menuName,
      sku,
    });
  } catch (error) {
    console.error("mapSkuToProduct error:", error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Failed to map SKU",
    });
  }
}
