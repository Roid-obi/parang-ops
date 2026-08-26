-- CreateIndex
-- SKU is the key Sales Log rows resolve their product by, so it must
-- identify at most one product. NULL stays allowed (a product never
-- sold through Majoo has no SKU) — Postgres permits many NULLs here.
CREATE UNIQUE INDEX "menus_majoo_sku_key" ON "menus"("majoo_sku");
