import { CategoryStatus } from "./category";

export type RepackedItemStatus = CategoryStatus; // ACTIVE | INACTIVE — same enum, reused rather than duplicated

/**
 * One row in Master Data › Repacked Items — the DEFINITION of a repack
 * ("Coffee Beans (200 g)"), not an actual repacking run (that's
 * PackedStock, recorded on Inventory › Repacked Stock).
 *
 * A pack can be cut from one Stock List item or blended from several
 * (`ingredients`), even ones in different units. `inventoryType` and
 * `category` are server-derived from ALL of its sources and are
 * read-only here — a Repacked Item never stores inventory data of its
 * own (see schema.prisma's own comment on the model). `packSize` and
 * its unit are entered by hand.
 */
export interface RepackedItem {
  id: string;
  name: string;
  packSize: number;
  /** The unit `packSize` is in, entered by hand. */
  packUnit: string;
  status: RepackedItemStatus;
  /** The primary source — the first ingredient. */
  sourceIngredientId: string;
  /** Every source's name, joined: "Arabica Bean + Indonesia Bean". */
  sourceItemName: string;
  /** Same as `packUnit` — kept so every "{packSize} {baseUnit}" display
   * keeps working. */
  baseUnit: string;
  /** The primary source's current on-hand quantity, in `baseUnit`. */
  sourceStok: number;
  /** What one pack is made of. */
  ingredients: RepackedItemIngredient[];
  /** True when the pack is made of more than one Stock List item. */
  isBlend: boolean;
  /** Whole packs the sources on hand could make right now — the
   * scarcest source decides. */
  maxPacksAvailable: number;
  /** Every distinct Inventory Type / Category across the sources. */
  inventoryTypes: string[];
  categories: string[];
  /** Level 2: cost of ONE pack, derived from the source item's
   * base-unit cost × packSize. Read-only, never stored. */
  referenceCostPerUnit: number;
  currentCostPerUnit: number;
  /** Those joined for display: "Raw Material + Non-Raw Material". */
  inventoryType: string | null;
  category: string | null;
  /** How many repacking runs reference this definition — a live count,
   * never a stored number. Also what blocks deletion. */
  totalRuns: number;
  createdAt: string;
  updatedAt: string;
}

/** One composition line: `quantity` of this Stock List item per pack,
 * in its Base Unit. */
export interface RepackedItemIngredient {
  rawIngredientId: string;
  name: string;
  unit: string;
  quantity: number;
  /** The source's current on-hand quantity, in `unit`. */
  stok: number;
  inventoryType: string | null;
  category: string | null;
}

/** One row of the Repacking History table on the details modal — an
 * actual run recorded from Repacked Stock. */
export interface RepackingHistoryEntry {
  id: string;
  packedAt: string;
  /** Packs made in that run, frozen at creation. */
  qtyProduced: number;
  /** Packs still on hand from that run — drops as recipes/prep logs
   * consume them. */
  qtyRemaining: number;
  packedBy: string;
  weightPerPack: number;
  weightUnit: string;
}

export interface RepackedItemDetail extends RepackedItem {
  history: RepackingHistoryEntry[];
}

/** One "ingredient" row of the Add Repacked Items modal. `quantity` is
 * typed in `inputUnit` (the source's Base Unit or a convertible
 * alternative, e.g. kg for g) and converted to the Base Unit on submit. */
export interface RepackedIngredientRow {
  rowId: string;
  rawIngredientId: string;
  quantity: string; // kept as a string while typing, parsed on submit
  inputUnit: string;
}

export function emptyRepackedIngredientRow(): RepackedIngredientRow {
  return {
    rowId: Math.random().toString(36).slice(2),
    rawIngredientId: "",
    quantity: "",
    inputUnit: "",
  };
}

/** The "Add Repacked Items" modal's own form shape. Inventory Type and
 * Category are deliberately absent — the modal displays them, but
 * they're derived from the source items and never posted. */
export interface NewRepackedItemForm {
  name: string;
  ingredients: RepackedIngredientRow[];
  packSize: string; // kept as a string while typing, parsed on submit
  packUnit: string;
  status: RepackedItemStatus;
}

export function emptyRepackedItemForm(): NewRepackedItemForm {
  return {
    name: "",
    ingredients: [emptyRepackedIngredientRow()],
    packSize: "",
    packUnit: "",
    status: "ACTIVE",
  };
}

/** What the API accepts: ingredient quantities already in each source's
 * Base Unit; packSize in packUnit. */
export interface RepackedItemPayload {
  name: string;
  ingredients: { rawIngredientId: string; quantity: number }[];
  packSize: number;
  packUnit: string;
  status: RepackedItemStatus;
}

export interface RepackedItemFilterState {
  status: RepackedItemStatus[];
  sourceIngredientId: string;
  inventoryType: string;
  category: string;
}

export const EMPTY_REPACKED_ITEM_FILTERS: RepackedItemFilterState = {
  status: [],
  sourceIngredientId: "",
  inventoryType: "",
  category: "",
};

export interface RepackedItemFilterOptions {
  inventoryTypes: string[];
  categories: string[];
  sourceItems: { id: string; name: string }[];
}
