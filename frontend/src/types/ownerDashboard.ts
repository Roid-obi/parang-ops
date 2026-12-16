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
  /** When the stock figures were read; they don't follow `month`. */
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
  inventory: {
    value: { raw: number; repacked: number; prepared: number; total: number };
    byCategory: { name: string; inventoryType: string; total: number }[];
  };
  restock: RestockItem[];
  compliance: ComplianceCheck[];
}
