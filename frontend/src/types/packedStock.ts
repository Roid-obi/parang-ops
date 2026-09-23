export interface PackedStock {
  id: string;
  stockCode: string;
  sourceIngredientId: string;
  sourceIngredient?: {
    namaBahan: string;
    stockCategory?: string | null;
    subKategori?: string | null;
    /** The linked InventoryCategory — the same relation Stock List's
     * "Inventory Type"/"Category" columns read, and what the Repacked
     * Stock cards show under the pack name. */
    inventoryCategory?: { inventoryType: string; name: string } | null;
    /** Needed to compute this pack's per-unit cost client-side (a
     * repack doesn't re-price anything — see packedUnitCostOf on the
     * backend) for the New Prep Log / New Product modals' live preview. */
    hargaBeli?: number | null;
    stok?: number;
  };
  /** What this run was actually cut from, frozen at packing time — one
   * line for a plain repack, several for a blend. Each source carries
   * its LIVE hargaBeli/stok for the same cost preview as above. */
  ingredients?: {
    quantityPerPack: number;
    rawIngredient: {
      id: string;
      namaBahan: string;
      satuan: string;
      hargaBeli?: number | null;
      stok?: number;
      inventoryCategory?: { inventoryType: string; name: string } | null;
    };
  }[];
  packName: string;
  weightPerPack: number;
  weightUnit: string;
  stok: number; // packs on hand — can be fractional once a recipe/prep log consumes by weight/volume
  /** Rp cost of one pack, snapshotted from the source's unit cost AT
   * CREATION TIME — internal bookkeeping so a later delete restores
   * the source's hargaBeli accurately. NOT what should be shown as
   * "current cost" anywhere — Prep Log/Product always cost against
   * the source's LIVE hargaBeli/stok (via sourceIngredient above), so
   * displays should keep computing from that instead, to stay
   * consistent with what downstream actually uses. */
  costPerPack?: number | null;
  packedBy: string;
  packedAt: string;
  createdAt: string;
  updatedAt: string;
}

/** Shape of the "New Packed Stock" modal form before it's sent to the
 * API — one repacking RUN of an existing Master Data › Repacked Items
 * definition.
 *
 * Deliberately tiny: pack name, source stock item, weight per pack and
 * its unit are all derived server-side from `repackedItemId` (see
 * createPackedStock), so they're neither collected nor posted. The
 * modal still DISPLAYS the derived source item and weight per pack,
 * read-only, straight off the chosen RepackedItem. */
export interface NewPackedStockForm {
  repackedItemId: string;
  /** How many packs this run produced — the only quantity typed by
   * hand, in packs (pcs). */
  qty: string;
  /** Auto-filled from the PIN-unlocked staff member; sent as
   * `packedBy`. */
  repackedBy: string;
  repackedAt: string;
}
