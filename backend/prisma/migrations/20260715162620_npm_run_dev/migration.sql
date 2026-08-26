/*
  Warnings:

  - You are about to drop the column `expiry_date` on the `raw_ingredient_stock_events` table. All the data in the column will be lost.
  - You are about to drop the column `supplier_id` on the `raw_ingredient_stock_events` table. All the data in the column will be lost.
  - You are about to drop the `raw_ingredient_batches` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `suppliers` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "raw_ingredient_batches" DROP CONSTRAINT "raw_ingredient_batches_raw_ingredient_id_fkey";

-- DropForeignKey
ALTER TABLE "raw_ingredient_batches" DROP CONSTRAINT "raw_ingredient_batches_stock_event_id_fkey";

-- DropForeignKey
ALTER TABLE "raw_ingredient_stock_events" DROP CONSTRAINT "raw_ingredient_stock_events_supplier_id_fkey";

-- AlterTable
ALTER TABLE "raw_ingredient_stock_events" DROP COLUMN "expiry_date",
DROP COLUMN "supplier_id";

-- DropTable
DROP TABLE "raw_ingredient_batches";

-- DropTable
DROP TABLE "suppliers";
