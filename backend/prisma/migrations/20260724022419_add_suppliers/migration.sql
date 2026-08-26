-- CreateTable
CREATE TABLE "suppliers" (
    "id" TEXT NOT NULL,
    "supplierName" TEXT NOT NULL,
    "contact_person" TEXT,
    "phone" TEXT,
    "notes" TEXT,
    "status" "CategoryStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_inventory" (
    "id" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "raw_ingredient_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_inventory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_supplierName_key" ON "suppliers"("supplierName");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_inventory_supplier_id_raw_ingredient_id_key" ON "supplier_inventory"("supplier_id", "raw_ingredient_id");

-- AddForeignKey
ALTER TABLE "supplier_inventory" ADD CONSTRAINT "supplier_inventory_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_inventory" ADD CONSTRAINT "supplier_inventory_raw_ingredient_id_fkey" FOREIGN KEY ("raw_ingredient_id") REFERENCES "raw_ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
