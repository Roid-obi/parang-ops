-- CreateEnum
CREATE TYPE "AdjustmentCategory" AS ENUM ('USAGE', 'WASTE');

-- CreateEnum
CREATE TYPE "InventoryItemType" AS ENUM ('RAW', 'PACKED', 'PREPARED');

-- CreateTable
CREATE TABLE "inventory_adjustments" (
    "id" TEXT NOT NULL,
    "category" "AdjustmentCategory" NOT NULL,
    "item_type" "InventoryItemType" NOT NULL,
    "raw_ingredient_id" TEXT,
    "packed_stock_id" TEXT,
    "prepared_ingredient_id" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL,
    "cost" INTEGER NOT NULL,
    "reason" TEXT,
    "recorded_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_adjustments_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_raw_ingredient_id_fkey" FOREIGN KEY ("raw_ingredient_id") REFERENCES "raw_ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_packed_stock_id_fkey" FOREIGN KEY ("packed_stock_id") REFERENCES "packed_stocks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_prepared_ingredient_id_fkey" FOREIGN KEY ("prepared_ingredient_id") REFERENCES "prepared_ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
