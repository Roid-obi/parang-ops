import { CategoryStatus } from "./category";

export type RepackedItemStatus = CategoryStatus; // ACTIVE | INACTIVE — same enum, reused rather than duplicated

/**
 * One row in Master Data › Repacked Items — the DEFINITION of a repack
 * ("Coffee Beans (200 g)"), not an actual repacking run (that's
 * PackedStock, recorded on Inventory › Repacked Stock).
 *
 * `sourceItemName`, `baseUnit`, `inventoryType` and `category` are all
 * server-flattened from the linked Stock List item and are read-only
 * here — a Repacked Item never stores inventory data of its own (see
 * schema.prisma's own comment on the model). `packSize` is always
 * expressed in `baseUnit`.
 */
export interface RepackedItem {
  id: string;
  name: string;
  packSize: number;
  status: RepackedItemStatus;
  sourceIngredientId: string;
  sourceItemName: string;
  /** The source item's Base Unit (satuan) — the unit `packSize` is in. */
  baseUnit: string;
  /** The source item's current on-hand quantity, in `baseUnit`. */
  sourceStok: number;
  /** Level 2: cost of ONE pack, derived from the source item's
   * base-unit cost × packSize. Read-only, never stored. */
  referenceCostPerUnit: number;
  currentCostPerUnit: number;
  inventoryType: string | null;
  category: string | null;
  /** How many repacking runs reference this definition — a live count,
   * never a stored number. Also what blocks deletion. */
  totalRuns: number;
  createdAt: string;
  updatedAt: string;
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

/** The "Add Repacked Items" modal's own form shape. Inventory Type and
 * Category are deliberately absent — the modal displays them, but they
 * come live off the chosen source item and are never posted. */
export interface NewRepackedItemForm {
  name: string;
  sourceIngredientId: string;
  packSize: string; // kept as a string while typing, parsed on submit
  status: RepackedItemStatus;
}

export const EMPTY_REPACKED_ITEM_FORM: NewRepackedItemForm = {
  name: "",
  sourceIngredientId: "",
  packSize: "",
  status: "ACTIVE",
};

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
