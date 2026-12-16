import prisma from "../prismaClient";
import { jakartaDay } from "../utils/jakartaDate";

export interface PurchaseTotals {
  total: number;
  transactionCount: number;
  /** Distinct calendar days with at least one purchase. */
  purchaseDays: number;
  /** Purchases without an invoice number. */
  missingInvoiceCount: number;
  unpaid: { count: number; total: number };
  /** Payment status never recorded, so it may or may not still be owed. */
  unrecordedPaymentCount: number;
  /** These three are largest first; the first two add up to `total`. */
  bySupplier: { supplier: string; total: number }[];
  byInventoryType: { inventoryType: string; total: number }[];
  byStaff: { name: string; count: number }[];
}

function addTo(map: Map<string, number>, key: string, amount: number) {
  map.set(key, (map.get(key) ?? 0) + amount);
}

function largestFirst(map: Map<string, number>) {
  return [...map].sort((a, b) => b[1] - a[1]);
}

/**
 * Total Pembelian: the ONE source for what was spent on stock between
 * two moments (inclusive), by purchase date. Every page that shows a
 * purchase total must call this.
 *
 * Uses the purchase header's totalPrice, the amount actually paid. Do
 * not re-derive it from PurchaseItem.pricePerUnit, which is stored in
 * whole Rp, so quantity × price drifts from the real total.
 */
export async function getPurchaseTotals(from: Date, to: Date): Promise<PurchaseTotals> {
  const purchases = await prisma.purchase.findMany({
    where: { purchasedAt: { gte: from, lte: to } },
    select: {
      supplier: true,
      totalPrice: true,
      purchasedAt: true,
      purchasedBy: true,
      invoiceNo: true,
      isPaid: true,
      supplierRef: { select: { supplierName: true } },
      items: {
        select: {
          lineTotal: true,
          rawIngredient: {
            select: { inventoryCategory: { select: { inventoryType: true } } },
          },
        },
      },
    },
  });

  const suppliers = new Map<string, number>();
  const types = new Map<string, number>();
  const staff = new Map<string, number>();
  for (const purchase of purchases) {
    // The linked supplier's current name, so a renamed supplier stays one
    // row instead of splitting into its old and new names.
    const supplier = purchase.supplierRef?.supplierName ?? purchase.supplier;
    addTo(suppliers, supplier, purchase.totalPrice);
    addTo(staff, purchase.purchasedBy, 1);

    let itemised = 0;
    for (const line of purchase.items) {
      const type = line.rawIngredient.inventoryCategory?.inventoryType ?? "Tanpa kategori";
      addTo(types, type, line.lineTotal);
      itemised += line.lineTotal;
    }
    // Older purchases had their line totals reconstructed, which can fall
    // short of the amount actually paid.
    const rest = purchase.totalPrice - itemised;
    if (rest !== 0) addTo(types, "Tanpa rincian barang", rest);
  }

  const unpaid = purchases.filter((p) => p.isPaid === false);
  return {
    total: purchases.reduce((sum, p) => sum + p.totalPrice, 0),
    transactionCount: purchases.length,
    purchaseDays: new Set(purchases.map((p) => jakartaDay(p.purchasedAt))).size,
    missingInvoiceCount: purchases.filter((p) => !p.invoiceNo).length,
    unpaid: {
      count: unpaid.length,
      total: unpaid.reduce((sum, p) => sum + p.totalPrice, 0),
    },
    unrecordedPaymentCount: purchases.filter((p) => p.isPaid === null).length,
    bySupplier: largestFirst(suppliers).map(([supplier, total]) => ({ supplier, total })),
    byInventoryType: largestFirst(types).map(([inventoryType, total]) => ({
      inventoryType,
      total,
    })),
    byStaff: largestFirst(staff).map(([name, count]) => ({ name, count })),
  };
}
