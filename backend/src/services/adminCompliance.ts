import prisma from "../prismaClient";
import { daysBetween, jakartaDay } from "../utils/jakartaDate";
import { productNameKey } from "../utils/productName";
import { PurchaseTotals } from "./purchaseTotals";
import { LastOpname } from "./stockOpname";

export type ComplianceStatus = "SESUAI" | "PERLU_CEK" | "TERLAMBAT" | "BELUM";

export interface ComplianceCheck {
  key: "salesImport" | "stockOpname" | "unmappedProducts" | "waste" | "invoiceNo";
  label: string;
  /** Null = nothing to judge yet, as `detail` explains. */
  status: ComplianceStatus | null;
  detail: string;
}

function formatDay(day: string): string {
  return new Date(day).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function salesImportCheck(
  imports: { periodEnd: Date; createdAt: Date }[],
  today: string
): ComplianceCheck {
  const base = { key: "salesImport" as const, label: "Impor penjualan Majoo" };
  // A report exported mid-month can claim to run until the end of it, but
  // can't hold sales from after it was imported.
  const coveredUntil = imports
    .map((i) => [jakartaDay(i.periodEnd), jakartaDay(i.createdAt)].sort()[0])
    .sort()
    .at(-1);
  if (!coveredUntil) return { ...base, status: "BELUM", detail: "Belum pernah impor" };

  const days = daysBetween(coveredUntil, today);
  return {
    ...base,
    status: days <= 1 ? "SESUAI" : days === 2 ? "PERLU_CEK" : "TERLAMBAT",
    detail: `Data penjualan sampai ${formatDay(coveredUntil)}${
      days > 1 ? ` (${days} hari lalu)` : ""
    }`,
  };
}

function stockOpnameCheck(last: LastOpname | null): ComplianceCheck {
  const base = { key: "stockOpname" as const, label: "Stok opname" };
  if (!last) return { ...base, status: "BELUM", detail: "Belum pernah lengkap" };

  const { daysAgo } = last;
  return {
    ...base,
    status: daysAgo <= 7 ? "SESUAI" : daysAgo <= 14 ? "PERLU_CEK" : "TERLAMBAT",
    detail: `Terakhir ${formatDay(jakartaDay(last.countedAt))}${
      daysAgo > 0 ? ` (${daysAgo} hari lalu)` : ""
    }`,
  };
}

/**
 * Kepatuhan Laporan Admin: has the admin recorded everything the other
 * numbers depend on? Import, stock opname and product mapping are judged
 * as of today; waste and invoice numbers follow the chosen month.
 */
export async function getAdminCompliance(
  from: Date,
  to: Date,
  purchases: PurchaseTotals,
  lastOpname: LastOpname | null
): Promise<ComplianceCheck[]> {
  const [imports, soldNames, menus, wasteCount] = await Promise.all([
    prisma.salesImport.findMany({ select: { periodEnd: true, createdAt: true } }),
    prisma.salesImportRow.findMany({
      distinct: ["productName"],
      select: { productName: true },
    }),
    prisma.menu.findMany({ select: { menuName: true } }),
    prisma.inventoryAdjustment.count({
      where: { category: "WASTE", createdAt: { gte: from, lte: to } },
    }),
  ]);

  // Same name matching as Sales Log.
  const known = new Set(menus.map((menu) => productNameKey(menu.menuName)));
  const unmapped = new Set(
    soldNames.map((row) => productNameKey(row.productName)).filter((key) => !known.has(key))
  );
  const { transactionCount, missingInvoiceCount } = purchases;

  return [
    salesImportCheck(imports, jakartaDay(new Date())),
    stockOpnameCheck(lastOpname),
    {
      key: "unmappedProducts",
      label: "Produk belum dipetakan",
      status: imports.length === 0 ? null : unmapped.size === 0 ? "SESUAI" : "PERLU_CEK",
      detail:
        imports.length === 0
          ? "Belum ada impor penjualan"
          : unmapped.size === 0
            ? "Semua produk terjual sudah dikenali"
            : `${unmapped.size} nama produk dari Majoo belum dikenali`,
    },
    {
      key: "waste",
      label: "Pencatatan waste",
      status: wasteCount > 0 ? "SESUAI" : "PERLU_CEK",
      detail: wasteCount > 0 ? `${wasteCount} catatan di bulan ini` : "Tidak ada catatan di bulan ini",
    },
    {
      key: "invoiceNo",
      label: "Nomor nota pembelian",
      status: transactionCount === 0 ? null : missingInvoiceCount === 0 ? "SESUAI" : "PERLU_CEK",
      detail:
        transactionCount === 0
          ? "Tidak ada pembelian di bulan ini"
          : missingInvoiceCount === 0
            ? `${transactionCount} pembelian, semua terisi`
            : `${missingInvoiceCount} dari ${transactionCount} pembelian belum terisi`,
    },
  ];
}
