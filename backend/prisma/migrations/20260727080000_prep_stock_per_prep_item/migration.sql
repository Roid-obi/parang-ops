-- AlterTable
ALTER TABLE "prepared_ingredients" ADD COLUMN     "prep_item_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "prepared_ingredients_prep_item_id_key" ON "prepared_ingredients"("prep_item_id");

-- AddForeignKey
ALTER TABLE "prepared_ingredients" ADD CONSTRAINT "prepared_ingredients_prep_item_id_fkey" FOREIGN KEY ("prep_item_id") REFERENCES "prep_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
