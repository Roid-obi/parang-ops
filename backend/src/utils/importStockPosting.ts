import { Prisma } from "@prisma/client";
import { lastSalesDay, loadCountedSince, type IsCounted } from "./countedStock";
import { stockTransaction } from "./stockLock";
import {
  applyTransactionEffect,
  reverseTransactionEffect,
  type StockShortage,
  transactionIngredientRows,
} from "./transactionStock";

type TxClient = Prisma.TransactionClient;

/**
 * Turns imported Majoo sales into real stock movement.
 *
 * A Sales Log / Ekstra Tracking import is only a report until each of
 * its rows is "posted": one SALE Transaction per row, deducting that
 * row's quantity × the product's recipe through the same
 * applyTransactionEffect a manual sale uses. That Transaction is what
 * Ingredient Report and every stock figure read, so posting is what
 * makes "Americano × 50" actually take the coffee off the shelf.
 *
 * A row is posted at most once (the Transaction's row id is unique) and
 * only once it resolves to a product — rows whose name/option isn't
 * linked yet stay pending and are posted later, when the link is made.
 */

/** Long-running on purpose: a period with ~100 products × several
 * ingredients is hundreds of sequential queries through the pooler,
 * far past Prisma's 5 s default, and it must stay all-or-nothing. */
const POSTING_TX_OPTIONS = { timeout: 180_000, maxWait: 15_000 };

export interface ImportSaleToPost {
  kind: "SALES" | "EXTRA";
  rowId: string;
  menuId: string;
  menuName: string;
  quantity: number;
  revenueAmount: number;
  /** When the sale is booked — the import period's last day. */
  date: Date;
  /** Last day these sales can be from (see lastSalesDay). */
  salesDay: string;
  note: string;
}

/** The period can't be imported as it is; the message says why. */
export class ImportConflictError extends Error {}

export interface PostingResult {
  /** Rows actually posted. */
  posted: number;
  /** Ingredients the sales needed but the stock record didn't have. */
  shortages: StockShortage[];
}

/** One line per ingredient, over any number of sales. */
export function sumShortages(shortages: StockShortage[]): StockShortage[] {
  const byItem = new Map<string, StockShortage>();
  for (const s of shortages) {
    const key = `${s.name}|${s.unit}`;
    byItem.set(key, { ...s, missing: (byItem.get(key)?.missing ?? 0) + s.missing });
  }
  return [...byItem.values()].map((s) => ({ ...s, missing: Math.round(s.missing * 100) / 100 }));
}

/** Posts one batch (normally one import's pending rows) atomically.
 * Items counted after these sales keep the counted stock. */
export async function postImportSales(items: ImportSaleToPost[]): Promise<PostingResult> {
  const postable = items.filter((it) => it.quantity > 0);
  if (postable.length === 0) return { posted: 0, shortages: [] };

  return stockTransaction(async (tx) => {
    let posted = 0;
    const shortages: StockShortage[] = [];
    const countedByDay = new Map<string, IsCounted>();
    for (const it of postable) {
      const already = await tx.transaction.findUnique({
        where: it.kind === "SALES" ? { salesImportRowId: it.rowId } : { extraSalesImportRowId: it.rowId },
        select: { id: true },
      });
      if (already) continue;

      let isCounted = countedByDay.get(it.salesDay);
      if (!isCounted) {
        isCounted = await loadCountedSince(tx, it.salesDay);
        countedByDay.set(it.salesDay, isCounted);
      }
      const effect = await applyTransactionEffect(tx, it.menuId, it.quantity, isCounted);
      const { stockLowFlag, totalCogs, breakdown } = effect;
      shortages.push(...effect.shortages);

      await tx.transaction.create({
        data: {
          orderId: `IMP-${it.rowId}`,
          source: it.kind === "SALES" ? "SALES_IMPORT" : "EXTRA_IMPORT",
          category: "SALE",
          menuId: it.menuId,
          menuName: it.menuName,
          quantity: it.quantity,
          revenueAmount: Math.max(0, Math.round(it.revenueAmount)),
          cogsAmount: totalCogs,
          notes: it.note,
          stockLowFlag,
          createdAt: it.date,
          salesImportRowId: it.kind === "SALES" ? it.rowId : null,
          extraSalesImportRowId: it.kind === "EXTRA" ? it.rowId : null,
          ingredients: { create: transactionIngredientRows(breakdown) },
        },
      });
      posted++;
    }
    return { posted, shortages };
  }, POSTING_TX_OPTIONS);
}

/** Gives back the stock of every Transaction posted from one import,
 * then removes those Transactions. Runs inside the caller's
 * transaction so the import's own delete is part of the same unit. */
export async function reverseImportSales(
  tx: TxClient,
  where: Prisma.TransactionWhereInput
): Promise<number> {
  const period = { select: { import: { select: { periodEnd: true, createdAt: true } } } };
  const posted = await tx.transaction.findMany({
    where,
    include: { ingredients: true, salesImportRow: period, extraSalesImportRow: period },
  });
  const countedByDay = new Map<string, IsCounted>();
  for (const t of posted) {
    const imp = (t.salesImportRow ?? t.extraSalesImportRow)?.import;
    const day = imp ? lastSalesDay(imp) : null;
    if (day && !countedByDay.has(day)) countedByDay.set(day, await loadCountedSince(tx, day));
    await reverseTransactionEffect(tx, t.ingredients, day ? countedByDay.get(day) : undefined);
  }
  if (posted.length > 0) {
    await tx.transaction.deleteMany({ where: { id: { in: posted.map((t) => t.id) } } });
  }
  return posted.length;
}

/** Delete-an-import wrapper: reverse its postings and delete it, all
 * or nothing. */
export async function deleteImportWithReversal(
  where: Prisma.TransactionWhereInput,
  deleteImport: (tx: TxClient) => Promise<unknown>
): Promise<number> {
  return stockTransaction(async (tx) => {
    const reversed = await reverseImportSales(tx, where);
    await deleteImport(tx);
    return reversed;
  }, POSTING_TX_OPTIONS);
}

export function importPeriodNote(label: string, start: Date, end: Date) {
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return `${label} ${fmt(start)} – ${fmt(end)}`;
}
