import { CountableItem } from "../../types/stockOpname";

/** One item's count as typed: whole purchase units plus loose base units. */
export interface CountEntry {
  packs: string;
  loose: string;
  /** System stock when the count was typed. */
  expected: number;
}

export type CountDraft = Record<string, CountEntry>;

const STORAGE_KEY = "parang-stock-opname-draft";

export function itemKey(item: Pick<CountableItem, "itemType" | "itemId">) {
  return `${item.itemType}:${item.itemId}`;
}

/** Stock moved after this was counted, so the count can't be trusted. */
export function isStale(item: CountableItem, entry?: CountEntry) {
  return entry !== undefined && entry.expected !== item.stock;
}

/** Null = not counted, or must be recounted. An entered 0 is a count. */
export function countedQuantity(item: CountableItem, entry?: CountEntry): number | null {
  if (!entry || isStale(item, entry)) return null;
  const total = Number(entry.packs) * (item.purchaseUnit?.size ?? 0) + Number(entry.loose);
  // Drops float noise such as 0.1 + 0.2.
  return Math.round(total * 1e6) / 1e6;
}

/* Kept on the device: counting a whole store takes long enough for a
 * phone to lock, log out or reload in between. */
export function readDraft(): CountDraft {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
  } catch {
    return {};
  }
}

export function writeDraft(draft: CountDraft) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Storage blocked or full: the count still works, it just isn't kept.
  }
}
