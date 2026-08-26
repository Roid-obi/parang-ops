-- DropIndex
DROP INDEX "supplier_inventory_supplier_id_raw_ingredient_id_key";

-- CreateIndex
CREATE UNIQUE INDEX "supplier_inventory_raw_ingredient_id_key" ON "supplier_inventory"("raw_ingredient_id");
