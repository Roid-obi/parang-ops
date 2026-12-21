import { PurchasePaymentMethod } from "./purchase";

export type JobType = "PREP" | "REPACK";

export interface PurchaseOptions {
  suppliers: { id: string; name: string; ingredientIds: string[] }[];
  ingredients: BuyableItem[];
}

export interface BuyableItem {
  id: string;
  name: string;
  unit: string;
  /** What the shopper counts, e.g. "karton". Equals `unit` for loose goods. */
  buyUnit: string;
  /** How many `unit` one `buyUnit` holds. */
  buyUnitSize: number;
  stock: number;
  isLow: boolean;
}

export interface IntakeItem {
  id: string;
  name: string;
  unit: string;
  buyUnit: string;
  buyUnitSize: number;
  quantity: number;
  /** Null when this account may not see prices. */
  lineTotal: number | null;
  receivedQty: number | null;
  note: string | null;
}

export interface Intake {
  id: string;
  status: "WAITING" | "RECEIVED" | "CANCELLED";
  supplier: string;
  paymentMethod: PurchasePaymentMethod;
  invoiceNo: string | null;
  hasReceipt: boolean;
  purchasedAt: string;
  purchasedById: string;
  purchasedBy: string;
  createdAt: string;
  receivedById: string | null;
  receivedBy: string | null;
  receivedAt: string | null;
  checkedBy: string | null;
  checkedAt: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  totalPrice: number | null;
  items: IntakeItem[];
}

export interface NewIntake {
  clientKey: string;
  supplierId: string;
  purchasedAt: string;
  paymentMethod: PurchasePaymentMethod | "";
  invoiceNo: string;
  receiptPhoto: string;
  items: { rawIngredientId: string; quantity: number; lineTotal: number }[];
}

export interface RecipeLine {
  sourceType: "RAW" | "REPACKED" | "PREP";
  sourceId: string;
  name: string;
  unit: string;
  unitHint: string | null;
  /** For one recipe, or one pack. */
  quantity: number;
  stock: number;
}

export interface Recipe {
  id: string;
  name: string;
  outputQty: number;
  outputUnit: string;
  stock: number;
  lines: RecipeLine[];
}

export interface JobInput {
  id: string;
  sourceType: RecipeLine["sourceType"];
  name: string;
  unit: string;
  unitHint: string | null;
  standardQty: number;
  takenQty: number;
  returnedQty: number;
}

export interface JobIssue {
  id: string;
  inputId: string | null;
  quantity: number;
  label: string;
  note: string | null;
  recordedBy: string;
  createdAt: string;
}

export interface Job {
  id: string;
  type: JobType;
  status: "IN_PROGRESS" | "DONE" | "CANCELLED";
  name: string;
  outputUnit: string;
  plannedQty: number;
  standardOutput: number;
  actualOutput: number | null;
  reason: string | null;
  flags: string[];
  operatorId: string;
  operatorName: string;
  startedAt: string;
  finishedById: string | null;
  finishedBy: string | null;
  finishedAt: string | null;
  checkedBy: string | null;
  checkedAt: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  inputs: JobInput[];
  issues: JobIssue[];
}

/** A record with its transaction number, e.g. "PB-20261221-001". */
export type Numbered<T> = T & { number: string };
