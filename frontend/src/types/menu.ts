export type MenuSegment = "ESPRESSO_BASED" | "NON_COFFEE" | "PASTRY_FOOD";

export const MENU_SEGMENT_LABELS: Record<MenuSegment, string> = {
  ESPRESSO_BASED: "Espresso-Based",
  NON_COFFEE: "Non-Coffee & Mocktails",
  PASTRY_FOOD: "Pastry & Food",
};

/** Card badge text per segment, matching the Products page reference
 * screenshot ("COFFEE BASED" / "NON-COFFEE" pills). */
export const MENU_SEGMENT_BADGE_LABELS: Record<MenuSegment, string> = {
  ESPRESSO_BASED: "Coffee Based",
  NON_COFFEE: "Non-Coffee",
  PASTRY_FOOD: "Pastry & Food",
};

/** A recipe ingredient can draw from either "finished" stock pool —
 * the dual-source framework. PACKED = a PackedStock (Repacked Stock)
 * item, e.g. a repacked bag of Fresh Milk. PREPARED = a
 * PreparedIngredient, a Prep Log output (e.g. Vanilla Espresso Base).
 * A RawIngredient is never picked directly — "it is not allowed to
 * type an ingredient that are not on the Prep Log and Repacked Stock
 * datas." */
export type IngredientSourceType = "PACKED" | "PREPARED" | "REPACKED" | "RAW";

export const SOURCE_TYPE_LABELS: Record<IngredientSourceType, string> = {
  PACKED: "Pack",
  PREPARED: "Prep",
  REPACKED: "Repack",
  RAW: "Stock",
};

export interface MenuIngredientRow {
  id: string;
  sourceType: IngredientSourceType;
  packedStockId: string | null;
  preparedIngredientId: string | null;
  repackedItemId?: string | null;
  rawIngredientId?: string | null;
  namaBahan: string;
  satuan: string;
  quantity: number;
  costAtUse: number;
}

/** "Buying by pack" style choice for the Waste Buffer — PERCENTAGE
 * means the value is a % of ingredient cost (e.g. 5 = 5%), FIXED means
 * it's a flat Rp amount regardless of ingredient cost. */
export type WasteBufferMode = "PERCENTAGE" | "FIXED";

export const WASTE_BUFFER_MODE_LABELS: Record<WasteBufferMode, string> = {
  PERCENTAGE: "% of ingredient cost",
  FIXED: "Fixed Rp amount",
};

export interface Menu {
  id: string;
  menuName: string;
  majooSku?: string | null;
  segment: MenuSegment;
  /** Optional link into the new Category List module (Product
   * Categories tab) — independent of `segment` above, which still
   * drives the Sales Log donuts unchanged. Null until tagged via the
   * New/Edit Product modal's own "Product Category" dropdown. */
  productCategoryId?: string | null;
  /** Name of that Product Category, served alongside the id. */
  productCategoryName?: string | null;
  sellingPrice: number;
  /** Manual safety-net buffer on top of ingredientCost (e.g.
   * "+5% for spillage/failed shots") — null wasteBufferMode means no
   * buffer. Kept as its own visible line everywhere COGS is shown,
   * never silently folded into ingredientCost. Distinct from the
   * Sales Log's own WASTE transaction category, which tracks real
   * waste event-by-event as it happens. */
  wasteBufferMode: WasteBufferMode | null;
  wasteBufferValue: number | null;
  /** Live-computed sum of every recipe ingredient's current cost —
   * "Ingredient Cost" in Profitability Analysis. */
  ingredientCost: number;
  /** Live-computed from wasteBufferMode/wasteBufferValue against
   * ingredientCost — "Waste Buffer" in Profitability Analysis. */
  wasteBufferAmount: number;
  /** ingredientCost + wasteBufferAmount — "Total COGS". */
  /** Level 4, derived from the linked Prep Items. `totalRecipeCost`
   * is `currentCost` plus the manual Waste Buffer; `totalCogs` is its
   * long-standing alias. No cost here is ever manually entered. */
  referenceCost: number;
  currentCost: number;
  totalRecipeCost: number;
  totalCogs: number;
  margin: number;
  costPercentage: number;
  ingredients: MenuIngredientRow[];
  createdAt: string;
  updatedAt: string;
}

/** One ingredient row while the New/Edit Product modal is being filled
 * in. `ingredientId` refers to whichever pool `sourceType` points at —
 * always derived from which merged-dropdown option was picked, never
 * chosen independently. Kept as strings while typing, parsed to
 * numbers on submit — same convention as NewIngredientForm. */
export interface NewMenuIngredientInput {
  rowId: string; // client-side key for React lists, not sent to the API
  sourceType: IngredientSourceType;
  ingredientId: string;
  quantity: string;
  inputUnit?: string; // the display unit chosen by the user in the UI, if different from the base unit
}

export interface NewMenuForm {
  menuName: string;
  majooSku: string;
  segment: MenuSegment;
  /** "" = not tagged with a Product Category yet — optional, see
   * Menu.productCategoryId's own comment. */
  productCategoryId: string;
  sellingPrice: string;
  /** "" = no Waste Buffer at all. */
  wasteBufferMode: WasteBufferMode | "";
  wasteBufferValue: string;
  ingredients: NewMenuIngredientInput[];
}

export interface MenuSummary {
  totalMenu: number;
  avgSellingPrice: number;
  avgCogs: number;
  avgMargin: number;
}

export interface PaginatedMenus {
  items: Menu[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  summary: MenuSummary;
}
