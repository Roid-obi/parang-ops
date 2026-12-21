-- AlterTable: what a sale really took from stock, so deleting an import
-- gives back exactly that. NULL on older rows.
ALTER TABLE "transaction_ingredients" ADD COLUMN "stock_taken" DOUBLE PRECISION;
ALTER TABLE "transaction_ingredients" ADD COLUMN "cost_taken" INTEGER;
