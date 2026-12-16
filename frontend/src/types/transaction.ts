import { WasteReason } from "./waste";

export type TransactionSource = "MANUAL" | "POS_WEBHOOK" | "POS_MANUAL_SYNC";
export type TransactionCategory = "SALE" | "CALIBRATION" | "INTERNAL" | "WASTE";
export type PaymentMethod = "QRIS" | "CASH" | "EDC" | "TRANSFER";

export interface Transaction {
  id: string;
  orderId: string;
  source: TransactionSource;
  category: TransactionCategory;
  menuId: string | null;
  menuName: string;
  quantity: number;
  revenueAmount: number;
  cogsAmount: number;
  paymentMethod: PaymentMethod | null;
  wasteReason: WasteReason | null;
  notes: string | null;
  /** Null on older rows and imported sales. */
  recordedBy: string | null;
  stockLowFlag: boolean;
  createdAt: string;
}

/** Form state for the Add Manual Transaction modal. Kept as strings
 * while typing, parsed to numbers on submit — same convention as the
 * other New___Form types in this app. */
export interface NewTransactionForm {
  category: TransactionCategory | "";
  menuId: string;
  quantity: string;
  price: string; // only meaningful when category === "SALE"
  paymentMethod: PaymentMethod | "";
  wasteReason: WasteReason | ""; // only meaningful when category === "WASTE"
  notes: string;
}

export const TRANSACTION_CATEGORY_LABELS: Record<TransactionCategory, string> = {
  SALE: "Manual Sales Backup",
  CALIBRATION: "Calibration & Testing",
  INTERNAL: "Internal Consumption / Owner",
  WASTE: "Wasted / Spillage",
};

/** Status-badge text + color shown in the Recent Sales Logs table,
 * per category. SALE additionally gets overridden to the "LOW
 * INGREDIENT" variant when stockLowFlag is true (see StockStatusBadge). */
export const TRANSACTION_STATUS_BADGE: Record<
  TransactionCategory,
  { label: string; dotClassName: string; className: string }
> = {
  SALE: {
    label: "STOK REDUCED",
    dotClassName: "bg-status-instock",
    className: "bg-status-instockBg text-status-instock",
  },
  CALIBRATION: {
    label: "CALIBRATION",
    dotClassName: "bg-gray-400",
    className: "bg-gray-100 text-gray-600",
  },
  INTERNAL: {
    label: "INTERNAL",
    dotClassName: "bg-blue-500",
    className: "bg-blue-50 text-blue-700",
  },
  WASTE: {
    label: "WASTE DETECTED",
    dotClassName: "bg-status-low",
    className: "bg-status-lowBg text-status-low",
  },
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  QRIS: "QRIS",
  CASH: "Cash",
  EDC: "EDC",
  TRANSFER: "Transfer",
};

export interface PaginatedTransactions {
  items: Transaction[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
