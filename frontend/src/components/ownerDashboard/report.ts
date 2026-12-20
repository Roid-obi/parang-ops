import { OwnerDashboard } from "../../types/ownerDashboard";
import { wasteReasonLabel } from "../../types/waste";
import { formatPurchaseDate, formatRupiah } from "../purchases/format";
import { formatDateTime, formatQuantity } from "../stockOpname/format";
import {
  ACTUAL_USAGE_TITLE,
  actualUsageWarnings,
  COMPLIANCE_BADGES,
  dateLabel,
  FOOD_COST_TITLE,
  foodCostView,
  formatPercent,
  IDLE_EVENT_LABELS,
  inventoryTypeTotals,
  isUsageComplete,
  monthLabel,
  NO_IMPORT_WAITING_FOR,
  stockDateNote,
  todayNote,
  USAGE_VARIANCE_TITLE,
  usagePeriodNote,
  usageVariance,
  usageWaitingFor,
} from "./figures";

export type Tone = "success" | "warning" | "danger";

/** Numbers keep their kind, so Excel gets real numbers it can add up. A
 * status has a colour besides its text. */
export type ReportCell =
  | string
  | { value: number; kind: "rupiah" | "number" | "percent" }
  | { text: string; tone: Tone };

export interface ReportTable {
  title: string;
  notes: string[];
  head: string[];
  /** Empty = `emptyText` is written instead of the table. */
  rows: ReportCell[][];
  /** Indexes of the rows that stand out: totals and main figures. */
  boldRows?: number[];
  emptyText?: string;
}

export interface OwnerReport {
  title: string;
  period: string;
  /** When the figures were read. */
  readAt: string;
  filename: string;
  /** Excel allows 31 characters in a sheet name. */
  sheets: { name: string; tables: ReportTable[] }[];
}

export function isNumberCell(cell: ReportCell): cell is Extract<ReportCell, { value: number }> {
  return typeof cell !== "string" && "value" in cell;
}

export function cellText(cell: ReportCell) {
  if (typeof cell === "string") return cell;
  if (!isNumberCell(cell)) return cell.text;
  if (cell.kind === "rupiah") return formatRupiah(cell.value);
  if (cell.kind === "percent") return formatPercent(cell.value);
  return formatQuantity(cell.value);
}

const SUMMARY_HEAD = ["Keterangan", "Nilai"];

const rupiah = (value: number): ReportCell => ({ value: Math.round(value), kind: "rupiah" });
const number = (value: number): ReportCell => ({ value, kind: "number" });
const percent = (value: number): ReportCell => ({ value, kind: "percent" });
const share = (part: number, whole: number) => (whole > 0 ? percent(part / whole) : "-");

/** A section without data says why, never 0. */
const pending = (title: string, waitingFor: string, notes: string[] = []): ReportTable => ({
  title,
  notes,
  head: [],
  rows: [],
  emptyText: `[${waitingFor}]`,
});

/** Everything on Dashboard Owner, with the lists written out in full. */
export function buildOwnerReport(data: OwnerDashboard): OwnerReport {
  const period = monthLabel(data.month);
  return {
    title: "Dashboard Owner: Pembelian & Persediaan",
    period,
    readAt: `${formatDateTime(data.asOf)} WIB`,
    filename: `Dashboard-Owner-${data.month}`,
    sheets: [
      {
        name: "Ringkasan",
        tables: [
          purchaseSummary(data, period),
          inventorySummary(data),
          restockSummary(data),
          ...usageSummaries(data),
          foodCostSummary(data),
        ],
      },
      { name: "Persediaan per Kategori", tables: [inventoryByCategory(data)] },
      { name: "Pembelian per Supplier", tables: [purchasesBySupplier(data, period)] },
      { name: "Daftar Belanja", tables: [restockTable(data)] },
      { name: "Kepatuhan Admin", tables: complianceTables(data, period) },
      { name: "Kenaikan Harga", tables: [priceIncreaseTable(data, period)] },
      { name: "Tidak Bergerak", tables: [idleStockTable(data)] },
      { name: "Waste", tables: wasteTables(data, period) },
    ],
  };
}

function purchaseSummary(
  { purchases, previousPurchases }: OwnerDashboard,
  period: string
): ReportTable {
  const { transactionCount, unpaid, unrecordedPaymentCount } = purchases;
  const rows: ReportCell[][] = [];
  if (transactionCount === 0) {
    rows.push(["Total pembelian", "Belum ada pembelian yang dicatat"]);
  } else {
    rows.push(
      ["Total pembelian", rupiah(purchases.total)],
      ["Jumlah transaksi", number(transactionCount)],
      ["Jumlah hari belanja", number(purchases.purchaseDays)]
    );
    for (const { inventoryType, total } of purchases.byInventoryType) {
      rows.push([inventoryType, rupiah(total)]);
    }
    rows.push(["Belum lunas", unpaid.count > 0 ? rupiah(unpaid.total) : "Tidak ada"]);
    if (unpaid.count > 0) rows.push(["Transaksi belum lunas", number(unpaid.count)]);
    if (unrecordedPaymentCount > 0) {
      rows.push(["Transaksi tanpa catatan status bayar", number(unrecordedPaymentCount)]);
    }
  }
  rows.push([
    "Total pembelian bulan sebelumnya",
    previousPurchases.transactionCount > 0 ? rupiah(previousPurchases.total) : "Tidak ada catatan",
  ]);
  return { title: "Total Pembelian", notes: [period], head: SUMMARY_HEAD, rows, boldRows: [0] };
}

function inventorySummary(data: OwnerDashboard): ReportTable {
  return {
    title: "Nilai Persediaan",
    notes: [stockDateNote(data)],
    head: SUMMARY_HEAD,
    rows: [
      ["Nilai persediaan", rupiah(data.inventory.value.total)],
      ...inventoryTypeTotals(data).map(([type, total]) => [type, rupiah(total)]),
      [
        "Stok opname terakhir",
        data.lastOpname ? dateLabel(data.lastOpname.countedAt) : "Belum pernah lengkap",
      ],
    ],
    boldRows: [0],
  };
}

function restockSummary(data: OwnerDashboard): ReportTable {
  const outCount = data.restock.filter((item) => item.tier === "OUT_OF_STOCK").length;
  return {
    title: "Peringatan Stok",
    notes: [todayNote(data)],
    head: SUMMARY_HEAD,
    rows: [
      ["Barang habis", number(outCount)],
      ["Barang di bawah minimum", number(data.restock.length - outCount)],
    ],
  };
}

function usageSummaries({ materialUsage: usage }: OwnerDashboard): ReportTable[] {
  if (!usage.ready) {
    const waitingFor = usageWaitingFor(usage);
    return [pending(ACTUAL_USAGE_TITLE, waitingFor), pending(USAGE_VARIANCE_TITLE, waitingFor)];
  }

  const note = usagePeriodNote(usage);
  const actual: ReportTable = {
    title: ACTUAL_USAGE_TITLE,
    notes: [note, ...actualUsageWarnings(usage)],
    head: SUMMARY_HEAD,
    rows: [
      ["Persediaan awal", rupiah(usage.opening.value)],
      ["Ditambah pembelian", rupiah(usage.purchases)],
      ["Dikurangi persediaan akhir", rupiah(usage.closing.value)],
      ["HPP aktual", rupiah(usage.actual)],
    ],
    boldRows: [3],
  };

  const result = usageVariance(usage);
  if (!result) return [actual, pending(USAGE_VARIANCE_TITLE, NO_IMPORT_WAITING_FOR, [note])];

  const { variance, theoreticalCost, ofTheoretical, ofRevenue, badge, warning } = result;
  return [
    actual,
    {
      title: USAGE_VARIANCE_TITLE,
      notes: warning ? [note, warning] : [note],
      head: SUMMARY_HEAD,
      rows: [
        ["HPP aktual", rupiah(usage.actual)],
        ["HPP teoritis (resep)", rupiah(theoreticalCost)],
        ["Selisih", rupiah(variance)],
        [
          "Selisih dari teoritis",
          ofTheoretical === null ? "Belum bisa dihitung" : percent(ofTheoretical),
        ],
        [
          "Selisih dari pendapatan (batas 2%)",
          ofRevenue === null ? "Belum ada pendapatan" : percent(ofRevenue),
        ],
        ["Status", badge ?? "Belum bisa dinilai"],
      ],
      boldRows: [2],
    },
  ];
}

function foodCostSummary(data: OwnerDashboard): ReportTable {
  const view = foodCostView(data);
  if (!view.ready) return pending(FOOD_COST_TITLE, view.waitingFor);

  const { ratio, cost, revenue, badge, warnings, note } = view;
  return {
    title: FOOD_COST_TITLE,
    notes: [
      note,
      `Pendapatan bersih = omzet setelah selisih kas dan EDC, dikurangi PBJT ${formatRupiah(revenue.pbjt)}.`,
      ...warnings,
    ],
    head: SUMMARY_HEAD,
    rows: [
      ["Food cost", ratio === null ? "Belum ada pendapatan" : percent(ratio)],
      ["HPP aktual", rupiah(cost)],
      ["Pendapatan bersih", rupiah(revenue.netRevenue)],
      ["Batas dari Keuangan", percent(revenue.foodCostLimit)],
      ["Status", badge ?? "Belum bisa dinilai"],
    ],
    boldRows: [0],
  };
}

function inventoryByCategory(data: OwnerDashboard): ReportTable {
  const { byCategory, value } = data.inventory;
  const rows: ReportCell[][] = byCategory.map(({ name, inventoryType, total }) => [
    name,
    inventoryType,
    rupiah(total),
    share(total, value.total),
  ]);
  if (rows.length > 0) rows.push(["Total", "", rupiah(value.total), ""]);
  return {
    title: "Nilai Persediaan per Kategori",
    notes: [stockDateNote(data)],
    head: ["Kategori", "Jenis", "Nilai", "Porsi"],
    rows,
    boldRows: [rows.length - 1],
    emptyText: "Tidak ada stok yang bernilai.",
  };
}

function purchasesBySupplier({ purchases }: OwnerDashboard, period: string): ReportTable {
  const rows: ReportCell[][] = purchases.bySupplier.map(({ supplier, total }) => [
    supplier,
    rupiah(total),
    share(total, purchases.total),
  ]);
  if (rows.length > 0) rows.push(["Total", rupiah(purchases.total), ""]);
  return {
    title: "Pembelian per Supplier",
    notes: [period],
    head: ["Supplier", "Nilai", "Porsi"],
    rows,
    boldRows: [rows.length - 1],
    emptyText: "Belum ada pembelian yang dicatat.",
  };
}

function restockTable(data: OwnerDashboard): ReportTable {
  // Grouped by supplier like the shopping list; items without one go last.
  const items = [...data.restock].sort((a, b) => {
    if (!a.supplier || !b.supplier) return Number(!a.supplier) - Number(!b.supplier);
    return a.supplier.name.localeCompare(b.supplier.name, "id");
  });
  return {
    title: "Daftar Belanja",
    notes: [todayNote(data)],
    head: [
      "Supplier",
      "Barang",
      "Kategori",
      "Stok",
      "Minimum",
      "Satuan",
      "Status",
      "Harga terakhir",
      "Harga per",
      "Dibeli dari",
      "Tanggal beli",
    ],
    rows: items.map(({ supplier, lastPurchase, ...item }) => [
      supplier?.name ?? "Belum ada supplier",
      item.name,
      item.category ?? "Tanpa kategori",
      number(item.stock),
      number(item.minimum),
      item.unit,
      item.tier === "OUT_OF_STOCK"
        ? { text: "Habis", tone: "danger" }
        : { text: "Di bawah minimum", tone: "warning" },
      ...(lastPurchase
        ? [
            rupiah(lastPurchase.price),
            lastPurchase.priceUnit,
            lastPurchase.supplier,
            formatPurchaseDate(lastPurchase.purchasedAt),
          ]
        : ["Belum ada", "-", "-", "-"]),
    ]),
    emptyText: "Semua stok di atas batas minimum.",
  };
}

function complianceTables(
  { compliance, purchases }: OwnerDashboard,
  period: string
): ReportTable[] {
  return [
    {
      title: "Kepatuhan Laporan Admin",
      notes: [`Waste, nota, dan pencatatan pembelian: ${period}. Lainnya per hari ini.`],
      head: ["Laporan", "Status", "Keterangan"],
      rows: compliance.map(({ label, status, detail }) => [
        label,
        status ? COMPLIANCE_BADGES[status] : "Belum bisa dinilai",
        detail,
      ]),
    },
    {
      title: "Pencatatan Pembelian per Staf",
      notes: [period],
      head: ["Staf", "Transaksi"],
      rows: purchases.byStaff.map(({ name, count }) => [name, number(count)]),
      emptyText: "Tidak ada pembelian di bulan ini.",
    },
  ];
}

function priceIncreaseTable({ priceIncreases }: OwnerDashboard, period: string): ReportTable {
  const { items, comparedCount } = priceIncreases;
  return {
    title: "Kenaikan Harga Beli",
    notes: [`Pembelian terakhir di ${period} dibanding pembelian sebelumnya, naik lebih dari 5%.`],
    head: [
      "Barang",
      "Harga sebelumnya",
      "Harga terakhir",
      "Harga per",
      "Naik",
      "Tanggal sebelumnya",
      "Tanggal terakhir",
      "Menu terdampak",
    ],
    rows: items.map((item) => [
      item.name,
      rupiah(item.previousPrice),
      rupiah(item.latestPrice),
      item.priceUnit,
      percent(item.increase),
      formatPurchaseDate(item.previousAt),
      formatPurchaseDate(item.latestAt),
      item.menus.join(", ") || "Tidak dipakai di resep menu mana pun",
    ]),
    emptyText:
      comparedCount === 0
        ? "Belum ada barang yang dibeli lebih dari sekali, jadi harganya belum bisa dibandingkan."
        : `Tidak ada kenaikan di atas 5% dari ${comparedCount} barang yang bisa dibandingkan.`,
  };
}

function idleStockTable(data: OwnerDashboard): ReportTable {
  const notes = [`${todayNote(data)}. Tidak dipakai 30 hari atau lebih.`];
  if (!isUsageComplete(data)) {
    notes.push("Data pemakaian belum lengkap. Barang yang sebenarnya terpakai bisa ikut muncul.");
  }
  const rows: ReportCell[][] = data.idleStock.items.map((item) => [
    item.name,
    number(item.stock),
    item.unit,
    item.value > 0 ? rupiah(item.value) : "Belum ada harga",
    IDLE_EVENT_LABELS[item.sinceEvent],
    formatPurchaseDate(item.since),
    number(item.idleDays),
  ]);
  if (rows.length > 0) rows.push(["Total", "", "", rupiah(data.idleStock.total), "", "", ""]);
  return {
    title: "Persediaan Tidak Bergerak",
    notes,
    head: ["Barang", "Stok", "Satuan", "Nilai", "Kejadian terakhir", "Tanggal", "Lama (hari)"],
    rows,
    boldRows: [rows.length - 1],
    emptyText: "Tidak ada barang yang diam.",
  };
}

function wasteTables({ waste, purchases }: OwnerDashboard, period: string): ReportTable[] {
  const title = "Waste (Barang Terbuang)";
  if (waste.count === 0) {
    const emptyText = "Belum ada waste yang dicatat.";
    return [{ title, notes: [period], head: [], rows: [], emptyText }];
  }
  return [
    {
      title,
      notes: [period],
      head: SUMMARY_HEAD,
      rows: [
        ["Total waste", rupiah(waste.total)],
        [
          "Dari total pembelian",
          purchases.total > 0 ? percent(waste.total / purchases.total) : "Belum ada pembelian",
        ],
        ...waste.byReason.map(({ reason, total }) => [wasteReasonLabel(reason), rupiah(total)]),
      ],
      boldRows: [0],
    },
    {
      title: "Waste: Barang Terbesar",
      notes: [period],
      head: ["Barang", "Jumlah", "Satuan", "Nilai", "Alasan"],
      rows: waste.topItems.map((item) => [
        item.name,
        number(item.quantity),
        item.unit,
        rupiah(item.total),
        item.reasons.map(wasteReasonLabel).join(", "),
      ]),
    },
  ];
}
