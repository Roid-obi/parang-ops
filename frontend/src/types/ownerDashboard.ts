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

/** HPP between the two stock counts closest to the start and end of the
 * month. */
export type MaterialUsage =
  | {
      ready: false;
      /** The one complete count there is so far. Null = none. */
      firstCountedAt: string | null;
    }
  | {
      ready: true;
      opening: { countedAt: string; value: number };
      closing: { countedAt: string; value: number };
      /** The trading days the two counts enclose, "YYYY-MM-DD". */
      period: { firstDay: string; lastDay: string };
      purchases: number;
      /** opening + purchases - closing */
      actual: number;
      unpricedItemCount: number;
      /** Null = no sales import falls between the two counts. The counts
       * below each make `cost` too low. */
      theoretical: {
        cost: number;
        revenue: number;
        unmappedCount: number;
        unpricedCount: number;
      } | null;
      daysWithoutImport: number;
    };

/** Pendapatan bersih Kopi Parang Keuangan recorded for some days. */
export interface KeuanganRevenue {
  /** "YYYY-MM-DD" */
  from: string;
  to: string;
  /** Takings after cash and EDC differences, less PBJT. */
  netRevenue: number;
  pbjt: number;
  days: number;
  daysWithRevenue: number;
  notOkDays: number;
  /** 0.35 = 35% */
  foodCostLimit: number;
  /** Last day of the last closed month. Null = nothing closed yet. */
  closedThrough: string | null;
}

/** HPP aktual divided by Keuangan's revenue for the same days. */
export type FoodCost =
  | { status: "WAITING_USAGE" }
  | { status: "NOT_CONFIGURED" }
  | { status: "UNAVAILABLE"; reason: string }
  | {
      status: "READY";
      cost: number;
      revenue: KeuanganRevenue;
      /** Null = no revenue recorded for those days. */
      ratio: number | null;
    };

export interface OwnerDashboard {
  /** "YYYY-MM" */
  month: string;
  /** When "now" figures were read: the restock list and idle stock
   * always, the inventory value unless `inventoryBasis` is MONTH_END. */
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
  materialUsage: MaterialUsage;
  foodCost: FoodCost;
  priceIncreases: {
    /** Items bought this month that also have an earlier purchase. */
    comparedCount: number;
    /** Over 5% more expensive than the purchase before, steepest first. */
    items: {
      id: string;
      name: string;
      /** Prices are Rp per `priceUnit`. */
      previousPrice: number;
      latestPrice: number;
      priceUnit: string;
      previousAt: string;
      latestAt: string;
      /** 0.06 = 6% more expensive. */
      increase: number;
      menus: string[];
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
  /** Goods on hand that weren't used for 30 days, most valuable first. */
  idleStock: {
    total: number;
    items: {
      itemType: "RAW" | "PACKED" | "PREPARED";
      id: string;
      name: string;
      stock: number;
      unit: string;
      value: number;
      since: string;
      /** What happened on `since`. RECORDED = found by a stock
       * correction, never bought or used since. */
      sinceEvent: "USED" | "RECEIVED" | "RECORDED";
      idleDays: number;
    }[];
  };
  compliance: ComplianceCheck[];
}
