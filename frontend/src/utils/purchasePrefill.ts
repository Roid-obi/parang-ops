export interface PurchasePrefill {
  supplierId: string;
  rawIngredientIds: string[];
}

let pending: PurchasePrefill | null = null;

/** A restock list hands its picked items to the Belanja portal here, just
 * before navigating to it. */
export function setPurchasePrefill(prefill: PurchasePrefill) {
  pending = prefill;
}

export function takePurchasePrefill(): PurchasePrefill | null {
  const prefill = pending;
  pending = null;
  return prefill;
}
