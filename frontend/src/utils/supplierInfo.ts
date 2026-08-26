import { RawIngredient } from "../types/ingredient";

export interface DisplaySupplierInfo {
  name: string;
  contactPerson: string | null;
  phone: string | null;
  /** How many suppliers are actually linked — >1 means `name` is only
   * the first one, so callers can show "+N more" if useful. */
  count: number;
}

/**
 * "Auto update Supplier, Contact Person, dan Phone pada details stock
 * list" — Stock List's table/detail view no longer let a user type
 * Supplier/Contact by hand (see NewIngredientModal's own comment);
 * instead they read live off whichever real Supplier(s) (Master Data
 * › Suppliers) are linked to this item via `supplierLinks`. Falls back
 * to the legacy `supplier`/`supplierContact` free-text fields only
 * when nothing is linked at all (old data, or an item nobody has
 * linked to a Supplier yet) — Phone has no legacy equivalent, so it's
 * simply empty in that fallback case.
 */
export function displaySupplierInfo(ingredient: RawIngredient): DisplaySupplierInfo {
  const links = ingredient.supplierLinks ?? [];
  if (links.length > 0) {
    const first = links[0].supplier;
    return {
      name: first.supplierName,
      contactPerson: first.contactPerson,
      phone: first.phone,
      count: links.length,
    };
  }
  return {
    name: ingredient.supplier ?? "",
    contactPerson: ingredient.supplierContact ?? null,
    phone: null,
    count: 0,
  };
}
