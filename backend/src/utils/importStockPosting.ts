import { Prisma } from "@prisma/client";
import prisma from "../prismaClient";
import {
  applyTransactionEffect,
  reverseTransactionEffect,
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
  note: string;
}

/** Posts one batch (normally one import's pending rows) atomically.
 * Returns how many rows were actually posted. */
export async function postImportSales(items: ImportSaleToPost[]): Promise<number> {
  const postable = items.filter((it) => it.quantity > 0);
  if (postable.length === 0) return 0;

  return prisma.$transaction(async (tx) => {
    let posted = 0;
    for (const it of postable) {
      const already = await tx.transaction.findUnique({
        where: it.kind === "SALES" ? { salesImportRowId: it.rowId } : { extraSalesImportRowId: it.rowId },
        select: { id: true },
      });
      if (already) continue;

      const { stockLowFlag, totalCogs, breakdown } = await applyTransactionEffect(
        tx,
        it.menuId,
        it.quantity
      );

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
    return posted;
  }, POSTING_TX_OPTIONS);
}

/** Gives back the stock of every Transaction posted from one import,
 * then removes those Transactions. Runs inside the caller's
 * transaction so the import's own delete is part of the same unit. */
export async function reverseImportSales(
  tx: TxClient,
  where: Prisma.TransactionWhereInput
): Promise<number> {
  const posted = await tx.transaction.findMany({ where, include: { ingredients: true } });
  for (const t of posted) {
    await reverseTransactionEffect(tx, t.ingredients);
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
  return prisma.$transaction(async (tx) => {
    const reversed = await reverseImportSales(tx, where);
    await deleteImport(tx);
    return reversed;
  }, POSTING_TX_OPTIONS);
}

export function importPeriodNote(label: string, start: Date, end: Date) {
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return `${label} ${fmt(start)} – ${fmt(end)}`;
}
