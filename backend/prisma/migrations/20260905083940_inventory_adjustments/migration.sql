-- Rebuilt from the database: the original file was never committed, but
-- the databases in use have already applied it.

-- DropForeignKey
ALTER TABLE "inventory_adjustments" DROP CONSTRAINT "inventory_adjustments_raw_ingredient_id_fkey";
ALTER TABLE "inventory_adjustments" DROP CONSTRAINT "inventory_adjustments_packed_stock_id_fkey";
ALTER TABLE "inventory_adjustments" DROP CONSTRAINT "inventory_adjustments_prepared_ingredient_id_fkey";

-- AlterTable
ALTER TABLE "inventory_adjustments" ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL;

-- AddForeignKey
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_raw_ingredient_id_fkey" FOREIGN KEY ("raw_ingredient_id") REFERENCES "raw_ingredients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_packed_stock_id_fkey" FOREIGN KEY ("packed_stock_id") REFERENCES "packed_stocks"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_prepared_ingredient_id_fkey" FOREIGN KEY ("prepared_ingredient_id") REFERENCES "prepared_ingredients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
