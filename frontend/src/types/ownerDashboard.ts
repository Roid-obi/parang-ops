import { WasteReason } from "./waste";

export interface RestockItem {
  id: string;
  name: string;
  category: string | null;
  stock: number;
  minimum: number;
  unit: string;
  tier: "LOW_STOCK" | "OUT_OF_STOCK";
  /** Null = no linked supplier, so the purchase form can't offer it. */
  supplier: { id: string; name: string } | null;
  /** Null = never bought through a purchase. */
  lastPurchase: {
    supplier: string;
    purchasedAt: string;
    /** Rp per `priceUnit`. */
    price: number;
    priceUnit: string;
  } | null;
}

export type ComplianceStatus = "SESUAI" | "PERLU_CEK" | "TERLAMBAT" | "BELUM";

export interface ComplianceCheck {
  key: "salesImport" | "stockOpname" | "unmappedProducts" | "waste" | "invoiceNo";
  label: string;
  /** Null = nothing to judge yet, as `detail` explains. */
  status: ComplianceStatus | null;
  detail: string;
}

export interface OwnerDashboard {
  /** "YYYY-MM" */
  month: string;
  /** When "now" figures were read: the restock list always, the inventory
   * value unless `inventoryBasis` is MONTH_END. */
  asOf: string;
  purchases: {
    total: number;
    transactionCount: number;
    purchaseDays: number;
    missingInvoiceCount: number;
    unpaid: { count: number; total: number };
    unrecordedPaymentCount: number;
    bySupplier: { supplier: string; total: number }[];
    byInventoryType: { inventoryType: string; total: number }[];
    byStaff: { name: string; count: number }[];
  };
  previousPurchases: { total: number; transactionCount: number };
  /** Lists are largest first. A null reason predates the reason field. */
  waste: {
    total: number;
    count: number;
    byReason: { reason: WasteReason | null; total: number }[];
    topItems: {
      name: string;
      quantity: number;
      unit: string;
      total: number;
      reasons: (WasteReason | null)[];
    }[];
  };
  inventory: {
    value: { raw: number; repacked: number; prepared: number; total: number };
    byCategory: { name: string; inventoryType: string; total: number }[];
  };
  /** NOW_NO_HISTORY = the month is over but its value was never saved, so
   * this is today's value. */
  inventoryBasis: "NOW" | "MONTH_END" | "NOW_NO_HISTORY";
  /** The last count that covered every item. */
  lastOpname: { countedAt: string; daysAgo: number } | null;
  restock: RestockItem[];
  compliance: ComplianceCheck[];
}
