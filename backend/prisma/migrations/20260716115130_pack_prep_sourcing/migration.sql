/*
  Warnings:

  - The values [RAW] on the enum `IngredientSourceType` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `raw_ingredient_id` on the `menu_ingredients` table. All the data in the column will be lost.
  - You are about to drop the column `ingredient_id` on the `preparation_log_ingredients` table. All the data in the column will be lost.
  - You are about to drop the column `category` on the `preparation_logs` table. All the data in the column will be lost.
  - You are about to drop the column `category` on the `prepared_ingredients` table. All the data in the column will be lost.
  - You are about to drop the column `raw_ingredient_id` on the `transaction_ingredients` table. All the data in the column will be lost.
  - Added the required column `packed_stock_id` to the `preparation_log_ingredients` table without a default value. This is not possible if the table is not empty.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "IngredientSourceType_new" AS ENUM ('PACKED', 'PREPARED');
ALTER TABLE "menu_ingredients" ALTER COLUMN "source_type" TYPE "IngredientSourceType_new" USING ("source_type"::text::"IngredientSourceType_new");
ALTER TABLE "transaction_ingredients" ALTER COLUMN "source_type" TYPE "IngredientSourceType_new" USING ("source_type"::text::"IngredientSourceType_new");
ALTER TYPE "IngredientSourceType" RENAME TO "IngredientSourceType_old";
ALTER TYPE "IngredientSourceType_new" RENAME TO "IngredientSourceType";
DROP TYPE "IngredientSourceType_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "menu_ingredients" DROP CONSTRAINT "menu_ingredients_raw_ingredient_id_fkey";

-- DropForeignKey
ALTER TABLE "preparation_log_ingredients" DROP CONSTRAINT "preparation_log_ingredients_ingredient_id_fkey";

-- DropForeignKey
ALTER TABLE "transaction_ingredients" DROP CONSTRAINT "transaction_ingredients_raw_ingredient_id_fkey";

-- AlterTable
ALTER TABLE "menu_ingredients" DROP COLUMN "raw_ingredient_id",
ADD COLUMN     "packed_stock_id" TEXT;

-- AlterTable
ALTER TABLE "packed_stocks" ALTER COLUMN "stok" SET DEFAULT 0,
ALTER COLUMN "stok" SET DATA TYPE DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "preparation_log_ingredients" DROP COLUMN "ingredient_id",
ADD COLUMN     "packed_stock_id" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "preparation_logs" DROP COLUMN "category",
ADD COLUMN     "stock_category" TEXT,
ADD COLUMN     "sub_kategori" TEXT;

-- AlterTable
ALTER TABLE "prepared_ingredients" DROP COLUMN "category",
ADD COLUMN     "stock_category" TEXT,
ADD COLUMN     "sub_kategori" TEXT;

-- AlterTable
ALTER TABLE "transaction_ingredients" DROP COLUMN "raw_ingredient_id",
ADD COLUMN     "packed_stock_id" TEXT;

-- AddForeignKey
ALTER TABLE "menu_ingredients" ADD CONSTRAINT "menu_ingredients_packed_stock_id_fkey" FOREIGN KEY ("packed_stock_id") REFERENCES "packed_stocks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preparation_log_ingredients" ADD CONSTRAINT "preparation_log_ingredients_packed_stock_id_fkey" FOREIGN KEY ("packed_stock_id") REFERENCES "packed_stocks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_ingredients" ADD CONSTRAINT "transaction_ingredients_packed_stock_id_fkey" FOREIGN KEY ("packed_stock_id") REFERENCES "packed_stocks"("id") ON DELETE SET NULL ON UPDATE CASCADE;
