-- AlterEnum
ALTER TYPE "PrepIngredientSourceType" ADD VALUE 'PREP';

-- AlterTable
ALTER TABLE "prep_item_ingredients" ADD COLUMN     "source_prep_item_id" TEXT;

-- AlterTable
ALTER TABLE "preparation_log_ingredients" ADD COLUMN     "prepared_ingredient_id" TEXT;

-- AddForeignKey
ALTER TABLE "preparation_log_ingredients" ADD CONSTRAINT "preparation_log_ingredients_prepared_ingredient_id_fkey" FOREIGN KEY ("prepared_ingredient_id") REFERENCES "prepared_ingredients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prep_item_ingredients" ADD CONSTRAINT "prep_item_ingredients_source_prep_item_id_fkey" FOREIGN KEY ("source_prep_item_id") REFERENCES "prep_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
