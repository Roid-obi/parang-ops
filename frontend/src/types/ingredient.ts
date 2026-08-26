export type StockStatus = "IN_STOCK" | "LOW_STOCK" | "EXPIRED";
export type IngredientCategory = "RAW" | "PREP";
export type RawIngredientCostGroup = "COFFEE_DAIRY" | "SYRUPS_INGREDIENTS";
/** Which unit Trigger Level is currently expressed in — toggled by
 * clicking the unit label itself in the Add New Stock modal (not a
 * dropdown). See schema.prisma's comment on this field. */
export type LowStockThresholdUnit = "BASE" | "PURCHASE";

export const COST_GROUP_LABELS: Record<RawIngredientCostGroup, string> = {
  COFFEE_DAIRY: "Coffee Beans & Dairy/Milk",
  SYRUPS_INGREDIENTS: "Syrups & Ingredients",
};

export interface RawIngredient {
  id: string;
  namaBahan: string;
  brand?: string | null;
  kategori: IngredientCategory;
  /** Free-form top-level grouping shown as "Category" on Stock List
   * (e.g. "Coffee", "Dairy") — distinct from `subKategori` ("Sub-
   * Category") and from the fixed `costGroup` enum. */
  stockCategory?: string | null;
  subKategori?: string | null;
  /** Optional link into the new Category List module (Inventory
   * Categories tab) — independent of `stockCategory` above (a free
   * string). Null until tagged via the Add New Stock / Edit Stock
   * modal's own "Inventory Type"/"Category" dropdowns. */
  inventoryCategoryId?: string | null;
  /** The linked InventoryCategory itself (server includes it on every
   * ingredient response) — Stock List's table reads `inventoryType`/
   * `name` straight off this instead of the old `stockCategory`/
   * `subKategori` strings for its "Inventory Type"/"Category" columns.
   * Undefined/null when `inventoryCategoryId` is unset. */
  inventoryCategory?: { id: string; inventoryType: string; name: string } | null;
  costGroup: RawIngredientCostGroup;
  /** The WEIGHT/VOLUME unit — always what `stok` (Actual Stock),
   * Repacked Stock, Prep Log, and Product recipes are denominated in,
   * regardless of `planningUnit` below. */
  satuan: string;
  /** Overrides the unit `stockPlanned`/`lowStockThreshold`/
   * `pricePerUnit` are shown/stored in — null means "same as satuan"
   * (the normal case). Set to "pack" by "Buying by pack instead?" on
   * Add New Stock. See the schema's own comment on this field for the
   * full reasoning. */
  planningUnit?: string | null;
  /** The physical size of one pack (e.g. 250) — paired with
   * `weightPerPackUnit` (e.g. "gram"). The stored conversion factor
   * back to `satuan`; both null unless `planningUnit` is set. */
  weightPerPack?: number | null;
  /** The unit `weightPerPack` is measured in — independently
   * selectable from `satuan`, though the low-stock trigger can only
   * auto-convert when the two happen to match exactly. */
  weightPerPackUnit?: string | null;
  /** Stock List's monthly target quantity, in `planningUnit ?? satuan`
   * — a PLAN, not actual stock on hand. Freely editable. Never
   * confuse this with `stok`. */
  stockPlanned: number;
  /** Stock List's reference/budget price, per `planningUnit ?? satuan`
   * — a PLAN price for computing Total Value, not the actual
   * weighted-average cost basis (`hargaBeli`, always per `satuan`).
   * Freely editable. */
  pricePerUnit?: number | null;
  /** ACTUAL quantity physically on hand right now, always in `satuan`.
   * Only ever changes via a real Purchase (Stock Purchase page) or
   * Adjustment — never set directly from Stock List's plan. */
  stok: number;
  /** In `planningUnit ?? satuan`, same as stockPlanned. */
  lowStockThreshold: number;
  /** Which unit the number above is expressed in — see the type
   * alias's own comment. Defaults to "PURCHASE". */
  lowStockThresholdUnit: LowStockThresholdUnit;
  /** ACTUAL running cost basis of `stok`, from real purchases only.
   * unitCostOf-style: divide by `stok` for the current average unit
   * cost. Starts null until the first real purchase. */
  hargaBeli?: number | null;
  tanggalBeli?: string | null;
  dibeliOleh?: string | null;
  /** Legacy free-text fields — kept only because Import Data (Excel)
   * still maps a "Supplier"/"Contact" column straight into these; the
   * Add New Stock modal no longer has input fields for them. Stock
   * List's own display now prefers `supplierLinks` (the real,
   * normalized Suppliers module) wherever available — see
   * `supplierLinks`'s own comment. */
  supplier?: string | null;
  supplierContact?: string | null;
  /** The real, normalized Supplier(s) linked to this item via the
   * Suppliers module (Master Data › Suppliers) — server includes this
   * on every ingredient response. Stock List's table/detail view read
   * Supplier/Contact Person/Phone from here now ("auto update"),
   * falling back to the legacy `supplier`/`supplierContact` strings
   * above only when no Supplier is linked at all. A stock item can
   * have zero, one, or several linked suppliers. */
  supplierLinks?: {
    supplier: { id: string; supplierName: string; contactPerson: string | null; phone: string | null };
  }[];
  tanggalExpired?: string | null;
  status: StockStatus;
  /** Level 1 of the cost hierarchy, both per BASE unit and both
   * derived server-side on every read (never stored — see
   * backend/src/utils/costing.ts). `reference` comes from the editable
   * planned price, `current` from real purchase history. */
  referenceCostPerBaseUnit: number;
  currentCostPerBaseUnit: number;
  imageUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Shape of the "Add New Stock" modal form before it's sent to the
 * API. This is Stock List's own planning form — it only ever writes
 * stockPlanned/pricePerUnit; actual stok/hargaBeli/tanggalBeli/
 * dibeliOleh aren't collected here at all, since nothing has actually
 * been purchased yet (those populate later, from a real Purchase). */
export interface NewIngredientForm {
  namaBahan: string;
  brand: string;
  stockCategory: string;
  subKategori: string;
  /** "" = not tagged with an Inventory Category yet — optional, see
   * RawIngredient.inventoryCategoryId's own comment. */
  inventoryCategoryId: string;
  costGroup: RawIngredientCostGroup;
  satuan: string;
  /** "" = normal (Stock Planned/Trigger Level/Price share `satuan`);
   * "pack" = the "Buying by pack instead?" toggle is on. */
  planningUnit: string;
  /** The physical size of one pack (e.g. "250") — kept as a string
   * while typing, parsed to a number on submit. Empty unless
   * planningUnit is set. */
  weightPerPack: string;
  /** The unit weightPerPack is measured in (e.g. "gram") — defaults
   * to satuan when pack mode is toggled on, but independently
   * editable. */
  weightPerPackUnit: string;
  stockPlanned: string; // "Stock Planned" — kept as string while typing, parsed to number on submit
  lowStockThreshold: string; // "Trigger Level" — manual per-ingredient low-stock trigger
  /** Which unit `lowStockThreshold` above is expressed in — toggled by
   * clicking the unit label in the modal (not a dropdown). */
  lowStockThresholdUnit: LowStockThresholdUnit;
  pricePerUnit: string; // "Price per Unit" — Stock List's reference/budget price
  /** No longer editable from the Add New Stock modal's own UI (see
   * RawIngredient.supplier's comment) — kept in the form/payload only
   * so Import Data's Excel-column mapping keeps compiling/working
   * unchanged; always "" when the modal itself builds this form. */
  supplier: string;
  supplierContact: string;
  tanggalExpired: string;
  imageUrl: string; // data URL preview / uploaded image reference
}

/** Distinct stockCategory/subKategori/supplier/satuan values already
 * in use, for the various dropdown-plus-add-new controls — see
 * GET /api/ingredients/taxonomy. */
export interface IngredientTaxonomy {
  categories: string[];
  subCategories: string[];
  suppliers: string[];
  units: string[];
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

/** Filter fields mirror the New Ingredient form so users filter on the
 * same data they entered when creating an ingredient. */
export interface FilterState {
  brand: string;
  stockCategory: string;
  subKategori: string;
  status: StockStatus[];
  dibeliOleh: string;
  minHarga: string;
  maxHarga: string;
  tanggalBeliFrom: string;
  tanggalBeliTo: string;
  tanggalExpiredFrom: string;
  tanggalExpiredTo: string;
  /** "YYYY-MM" — the header's month/year picker. Stock List has no
   * real dated monthly snapshots (Stock Planned is a single current
   * value, not versioned per month), so this filters by `updatedAt`:
   * which items were actually touched/set during that month. Empty
   * string means no month filter (show everything, any date). */
  month: string;
}

export const EMPTY_FILTERS: FilterState = {
  brand: "",
  stockCategory: "",
  subKategori: "",
  status: [],
  dibeliOleh: "",
  minHarga: "",
  maxHarga: "",
  tanggalBeliFrom: "",
  tanggalBeliTo: "",
  tanggalExpiredFrom: "",
  tanggalExpiredTo: "",
  month: "",
};

function formatShortDate(iso?: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** Distinguishing label for a raw ingredient in a selection dropdown
 * (Prep Log inputs, Recipe Management's raw ingredient picker) —
 * e.g. "Susu UHT — sisa 5.2L, beli 10 Jul, exp 20 Jul". Without this,
 * two batches of the same ingredient (or two similarly-named ones)
 * are indistinguishable in a plain name-only dropdown. Parts with no
 * data are simply omitted rather than showing an empty placeholder. */
export function formatIngredientOptionLabel(ingredient: RawIngredient): string {
  const parts: string[] = [`sisa ${ingredient.stok}${ingredient.satuan}`];
  const beli = formatShortDate(ingredient.tanggalBeli);
  if (beli) parts.push(`beli ${beli}`);
  const exp = formatShortDate(ingredient.tanggalExpired);
  if (exp) parts.push(`exp ${exp}`);
  return `${ingredient.namaBahan} — ${parts.join(", ")}`;
}
