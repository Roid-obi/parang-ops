-- AlterTable: Pack Size's unit is now entered by hand (a blend can mix
-- g and mL). Existing items keep the unit they always implied — their
-- source item's Base Unit — before the column becomes required.
ALTER TABLE "repacked_items" ADD COLUMN "pack_unit" TEXT;

UPDATE "repacked_items" ri
SET "pack_unit" = r."satuan"
FROM "raw_ingredients" r
WHERE r."id" = ri."source_ingredient_id";

ALTER TABLE "repacked_items" ALTER COLUMN "pack_unit" SET NOT NULL;

-- CreateTable
CREATE TABLE "packed_stock_ingredients" (
    "id" TEXT NOT NULL,
    "packed_stock_id" TEXT NOT NULL,
    "raw_ingredient_id" TEXT NOT NULL,
    "quantity_per_pack" DOUBLE PRECISION NOT NULL,
    "cost_per_pack" INTEGER NOT NULL DEFAULT 0,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "packed_stock_ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repacked_item_ingredients" (
    "id" TEXT NOT NULL,
    "repacked_item_id" TEXT NOT NULL,
    "raw_ingredient_id" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "repacked_item_ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "packed_stock_ingredients_packed_stock_id_raw_ingredient_id_key" ON "packed_stock_ingredients"("packed_stock_id", "raw_ingredient_id");

-- CreateIndex
CREATE UNIQUE INDEX "repacked_item_ingredients_repacked_item_id_raw_ingredient_i_key" ON "repacked_item_ingredients"("repacked_item_id", "raw_ingredient_id");

-- AddForeignKey
ALTER TABLE "packed_stock_ingredients" ADD CONSTRAINT "packed_stock_ingredients_packed_stock_id_fkey" FOREIGN KEY ("packed_stock_id") REFERENCES "packed_stocks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "packed_stock_ingredients" ADD CONSTRAINT "packed_stock_ingredients_raw_ingredient_id_fkey" FOREIGN KEY ("raw_ingredient_id") REFERENCES "raw_ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repacked_item_ingredients" ADD CONSTRAINT "repacked_item_ingredients_repacked_item_id_fkey" FOREIGN KEY ("repacked_item_id") REFERENCES "repacked_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repacked_item_ingredients" ADD CONSTRAINT "repacked_item_ingredients_raw_ingredient_id_fkey" FOREIGN KEY ("raw_ingredient_id") REFERENCES "raw_ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Backfill: every existing Repacked Item becomes a one-line
-- composition of its current source, so nothing changes for items
-- created before blends existed.
INSERT INTO "repacked_item_ingredients" ("id", "repacked_item_id", "raw_ingredient_id", "quantity", "position")
SELECT gen_random_uuid()::text, "id", "source_ingredient_id", "pack_size", 0
FROM "repacked_items";

-- Backfill: every existing repacking run gets its one-row snapshot, so
-- deleting an old run restores its source exactly as before.
INSERT INTO "packed_stock_ingredients" ("id", "packed_stock_id", "raw_ingredient_id", "quantity_per_pack", "cost_per_pack", "position")
SELECT gen_random_uuid()::text, "id", "source_ingredient_id", "weight_per_pack", COALESCE("cost_per_pack", 0), 0
FROM "packed_stocks";
