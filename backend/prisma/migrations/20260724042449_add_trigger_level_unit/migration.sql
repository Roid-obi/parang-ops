-- CreateEnum
CREATE TYPE "LowStockThresholdUnit" AS ENUM ('BASE', 'PURCHASE');

-- AlterTable
ALTER TABLE "raw_ingredients" ADD COLUMN     "low_stock_threshold_unit" "LowStockThresholdUnit" NOT NULL DEFAULT 'PURCHASE';
