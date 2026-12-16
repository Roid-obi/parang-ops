-- Stok opname (physical stock counts) and the inventory value per day.

CREATE TABLE "stock_opnames" (
    "id" TEXT NOT NULL,
    "counted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "counted_by" TEXT NOT NULL,
    "note" TEXT,
    "is_complete" BOOLEAN NOT NULL,
    "item_count" INTEGER NOT NULL,
    "value_before" INTEGER NOT NULL,
    "value_after" INTEGER NOT NULL,

    CONSTRAINT "stock_opnames_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "stock_opnames_counted_at_idx" ON "stock_opnames"("counted_at");

CREATE TABLE "stock_opname_items" (
    "id" TEXT NOT NULL,
    "opname_id" TEXT NOT NULL,
    "item_type" "InventoryItemType" NOT NULL,
    "item_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "system_qty" DOUBLE PRECISION NOT NULL,
    "counted_qty" DOUBLE PRECISION NOT NULL,
    "value_delta" INTEGER NOT NULL,
    "has_price" BOOLEAN NOT NULL,

    CONSTRAINT "stock_opname_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "stock_opname_items_opname_id_idx" ON "stock_opname_items"("opname_id");

ALTER TABLE "stock_opname_items" ADD CONSTRAINT "stock_opname_items_opname_id_fkey"
    FOREIGN KEY ("opname_id") REFERENCES "stock_opnames"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "inventory_snapshots" (
    "day" DATE NOT NULL,
    "raw" INTEGER NOT NULL,
    "repacked" INTEGER NOT NULL,
    "prepared" INTEGER NOT NULL,
    "by_category" JSONB NOT NULL,
    "taken_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_snapshots_pkey" PRIMARY KEY ("day")
);

-- Keep money figures out of Supabase's Data API
-- (see 20261215000000_accounts_rls).
ALTER TABLE "stock_opnames" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_opname_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inventory_snapshots" ENABLE ROW LEVEL SECURITY;
