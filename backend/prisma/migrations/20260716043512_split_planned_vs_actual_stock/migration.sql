-- AlterTable
ALTER TABLE "raw_ingredients" ADD COLUMN     "price_per_unit" INTEGER,
ADD COLUMN     "stock_planned" DOUBLE PRECISION NOT NULL DEFAULT 0;
