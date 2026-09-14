import { API_URL } from "./config";
import {
  FilterState,
  IngredientTaxonomy,
  NewIngredientForm,
  PaginatedResponse,
  RawIngredient,
} from "../types/ingredient";
import { PurchaseFilterState } from "../types/purchase";
import { RecordAdjustmentForm, UsageHistoryEntry } from "../types/rawIngredientStock";

const BASE_URL = `${API_URL}/api/ingredients`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

function buildCreatePayload(form: NewIngredientForm) {
  return {
    namaBahan: form.namaBahan,
    brand: form.brand || null,
    stockCategory: form.stockCategory || null,
    subKategori: form.subKategori || null,
    inventoryCategoryId: form.inventoryCategoryId || null,
    costGroup: form.costGroup,
    satuan: form.satuan,
    planningUnit: form.planningUnit || null,
    weightPerPack: form.weightPerPack ? Number(form.weightPerPack) : null,
    weightPerPackUnit: form.weightPerPackUnit || null,
    stockPlanned: Number(form.stockPlanned),
    lowStockThreshold:
      form.lowStockThreshold !== "" ? Number(form.lowStockThreshold) : null,
    lowStockThresholdUnit: form.lowStockThresholdUnit,
    pricePerUnit: form.pricePerUnit ? Number(form.pricePerUnit) : null,
    supplier: form.supplier || null,
    supplierContact: form.supplierContact || null,
    tanggalExpired: form.tanggalExpired || null,
    imageUrl: form.imageUrl || null,
  };
}

/** Same planning fields as create, plus everything else metadata-only.
 * Still deliberately omits stok/hargaBeli/tanggalBeli/dibeliOleh: those
 * only move through a real Purchase (New/Unplanned Purchase) or
 * recordAdjustment. stockPlanned and pricePerUnit, unlike those, ARE
 * included here — revising a plan isn't a real stock movement, so
 * it's freely editable. */
function buildUpdatePayload(form: NewIngredientForm) {
  return {
    namaBahan: form.namaBahan,
    brand: form.brand || null,
    stockCategory: form.stockCategory || null,
    subKategori: form.subKategori || null,
    inventoryCategoryId: form.inventoryCategoryId || null,
    costGroup: form.costGroup,
    satuan: form.satuan,
    planningUnit: form.planningUnit || null,
    weightPerPack: form.weightPerPack ? Number(form.weightPerPack) : null,
    weightPerPackUnit: form.weightPerPackUnit || null,
    stockPlanned: Number(form.stockPlanned),
    lowStockThreshold:
      form.lowStockThreshold !== "" ? Number(form.lowStockThreshold) : null,
    lowStockThresholdUnit: form.lowStockThresholdUnit,
    pricePerUnit: form.pricePerUnit ? Number(form.pricePerUnit) : null,
    supplier: form.supplier || null,
    supplierContact: form.supplierContact || null,
    tanggalExpired: form.tanggalExpired || null,
    imageUrl: form.imageUrl || null,
  };
}

export async function fetchIngredients(
  search = "",
  page = 1,
  limit = 6,
  filters?: FilterState
): Promise<PaginatedResponse<RawIngredient>> {
  const params = new URLSearchParams({
    search,
    page: String(page),
    limit: String(limit),
  });

  if (filters) {
    if (filters.brand) params.set("brand", filters.brand);
    if (filters.stockCategory) params.set("stockCategory", filters.stockCategory);
    if (filters.subKategori) params.set("subKategori", filters.subKategori);
    if (filters.status.length) params.set("status", filters.status.join(","));
    if (filters.dibeliOleh) params.set("dibeliOleh", filters.dibeliOleh);
    if (filters.minHarga) params.set("minHarga", filters.minHarga);
    if (filters.maxHarga) params.set("maxHarga", filters.maxHarga);
    if (filters.tanggalBeliFrom) params.set("tanggalBeliFrom", filters.tanggalBeliFrom);
    if (filters.tanggalBeliTo) params.set("tanggalBeliTo", filters.tanggalBeliTo);
    if (filters.tanggalExpiredFrom)
      params.set("tanggalExpiredFrom", filters.tanggalExpiredFrom);
    if (filters.tanggalExpiredTo) params.set("tanggalExpiredTo", filters.tanggalExpiredTo);
    if (filters.month) {
      const [year, month] = filters.month.split("-").map(Number);
      const from = new Date(year, month - 1, 1);
      const to = new Date(year, month, 0); // last day of that month
      params.set("updatedFrom", from.toISOString().slice(0, 10));
      params.set("updatedTo", to.toISOString().slice(0, 10));
    }
  }

  const res = await fetch(`${BASE_URL}?${params.toString()}`);
  return handleResponse(res);
}

/** Fetches the full ingredient list (no pagination) for use in
 * dropdowns, e.g. the ingredient picker in the New/Edit Recipe modal. */
/** Fetches every ingredient matching the current search + filters (no
 * pagination) — used both to populate dropdowns elsewhere (called with
 * no arguments) and to export Stock List's entire filtered list rather
 * than just the current page. */
export async function fetchAllIngredients(
  search = "",
  filters?: FilterState
): Promise<RawIngredient[]> {
  const data = await fetchIngredients(search, 1, 1000, filters);
  return data.items;
}

/** Stock Purchase page's own Filter panel — supplier/item/type/
 * category/stock-tier/month, distinct from Stock List's FilterState.
 * `month` ("YYYY-MM") is converted to a tanggalBeliFrom/To range here
 * since the backend already supports that date-range pair.
 *
 * Always sends `hasPurchase=true`: Stock Purchase is an independent
 * page now — adding an item on Stock List no longer makes it appear
 * here automatically, only a real New Purchase/Unplanned Purchase
 * does. Stock List's own data still feeds the New Purchase dropdown
 * (see fetchAllIngredients), so the two pages stay partially, not
 * fully, connected. */
export async function fetchIngredientsForPurchase(
  search = "",
  page = 1,
  limit = 6,
  filters?: PurchaseFilterState
): Promise<PaginatedResponse<RawIngredient>> {
  const params = new URLSearchParams({
    search,
    page: String(page),
    limit: String(limit),
    hasPurchase: "true",
  });

  if (filters) {
    if (filters.supplier) params.set("supplier", filters.supplier);
    if (filters.itemName) params.set("itemName", filters.itemName);
    if (filters.stockCategory) params.set("stockCategory", filters.stockCategory);
    if (filters.subKategori) params.set("subKategori", filters.subKategori);
    if (filters.stockTier) params.set("stockTier", filters.stockTier);
    if (filters.month) {
      const [year, month] = filters.month.split("-").map(Number);
      const from = new Date(year, month - 1, 1);
      const to = new Date(year, month, 0); // last day of that month
      params.set("tanggalBeliFrom", from.toISOString().slice(0, 10));
      params.set("tanggalBeliTo", to.toISOString().slice(0, 10));
    }
  }

  const res = await fetch(`${BASE_URL}?${params.toString()}`);
  return handleResponse(res);
}

/** Fetches every ingredient with real purchase history (no pagination)
 * matching the current search + filters — feeds Stock Purchase's own
 * (paginationless, 4-column) card grid directly, and is reused to
 * export the entire filtered list. */
export async function fetchAllIngredientsForPurchase(
  filters?: PurchaseFilterState,
  search = ""
): Promise<RawIngredient[]> {
  const data = await fetchIngredientsForPurchase(search, 1, 1000, filters);
  return data.items;
}

export async function createIngredient(
  form: NewIngredientForm
): Promise<RawIngredient> {
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildCreatePayload(form)),
  });
  return handleResponse(res);
}

export async function updateIngredient(
  id: string,
  form: NewIngredientForm
): Promise<RawIngredient> {
  const res = await fetch(`${BASE_URL}/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildUpdatePayload(form)),
  });
  return handleResponse(res);
}

export async function deleteIngredient(id: string): Promise<void> {
  const res = await fetch(`${BASE_URL}/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? "Failed to delete ingredient");
  }
}

export async function recordAdjustment(
  id: string,
  form: RecordAdjustmentForm
): Promise<RawIngredient> {
  const res = await fetch(`${BASE_URL}/${id}/adjustment`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      quantityDelta: Number(form.quantityDelta),
      recordedBy: form.recordedBy,
      note: form.note,
    }),
  });
  return handleResponse(res);
}

export async function fetchUsageHistory(
  id: string,
  limit = 20
): Promise<UsageHistoryEntry[]> {
  const res = await fetch(`${BASE_URL}/${id}/usage-history?limit=${limit}`);
  const data = await handleResponse<{ items: UsageHistoryEntry[] }>(res);
  return data.items;
}

/** Distinct Category/Sub-Category values already in use, for the Add
 * New Stock form's dropdowns. */
export async function fetchIngredientTaxonomy(): Promise<IngredientTaxonomy> {
  const res = await fetch(`${BASE_URL}/taxonomy`);
  return handleResponse(res);
}

/** How many RawIngredient rows still have `value` in `field` — powers
 * the delete button on Add New Stock's custom Base/Purchase Unit
 * options (see UnitSelect in NewIngredientModal.tsx): a unit can only
 * be removed from the per-device suggestion list once nothing on
 * Stock List still uses it. */
export async function fetchUnitUsageCount(
  field: "satuan" | "planningUnit",
  value: string
): Promise<number> {
  const res = await fetch(
    `${BASE_URL}/unit-usage?field=${field}&value=${encodeURIComponent(value)}`
  );
  const data = await handleResponse<{ count: number }>(res);
  return data.count;
}

/** Powers the "Stock Status Overview" modal (Available vs Critical
 * Depletion), shared by Stock List and Stock Purchase. */
export async function fetchStockStatusOverview(): Promise<{
  available: RawIngredient[];
  critical: RawIngredient[];
}> {
  const res = await fetch(`${BASE_URL}/stock-status`);
  return handleResponse(res);
}

/** The Stock List "Reset" button — wipes all stock-planning data once
 * the user types the exact confirmation phrase (see
 * ResetConfirmModal's RESET_CONFIRMATION_PHRASE). Throws with the
 * server's message if the phrase doesn't match so the modal can show
 * it inline. */
export async function resetStockData(
  confirmationText: string,
  /** Which page's Reset button opened the dialog. Both wipe exactly
   * the same data (Stock List and Stock Purchase are two views over
   * it) — this only decides which confirmation phrase the server
   * expects, so the dialog can name the menu the user is actually in.
   * See RESET_CONFIRMATION_PHRASES in ingredientController.ts. */
  module: "stock-list" | "stock-purchase" = "stock-list"
): Promise<{
  message: string;
  deleted: number;
  skipped: number;
  detachedRecipeLines: number;
  detachedPrepLogLines: number;
}> {
  const res = await fetch(`${BASE_URL}/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirmationText, module }),
  });
  return handleResponse(res);
}
