export type CountItemType = "RAW" | "PACKED" | "PREPARED";

export interface CountableItem {
  itemType: CountItemType;
  itemId: string;
  name: string;
  category: string;
  unit: string;
  /** What the system thinks is there, in `unit`. */
  stock: number;
  /** A bigger unit people may count in, e.g. 1 galon = 19 L. */
  purchaseUnit: { name: string; size: number } | null;
}

export interface CountLine {
  itemType: CountItemType;
  itemId: string;
  counted: number;
  /** The system stock when it was counted. */
  expected: number;
}

export interface StockOpname {
  id: string;
  countedAt: string;
  countedBy: string;
  note: string | null;
  /** Every item was counted. */
  isComplete: boolean;
  itemCount: number;
  valueBefore: number;
  valueAfter: number;
}

export interface StockOpnameDetail extends StockOpname {
  items: {
    id: string;
    name: string;
    unit: string;
    systemQty: number;
    countedQty: number;
    valueDelta: number;
    /** False = no price known, so the goods are valued at Rp 0. */
    hasPrice: boolean;
  }[];
}

export interface StockOpnameListResponse {
  items: StockOpname[];
  pagination: { page: number; total: number; totalPages: number };
}
