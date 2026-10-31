-- CreateTable
CREATE TABLE "extra_sales_imports" (
    "id" TEXT NOT NULL,
    "period_start" TIMESTAMP(3) NOT NULL,
    "period_end" TIMESTAMP(3) NOT NULL,
    "total_penjualan" INTEGER NOT NULL,
    "total_sub_extra" INTEGER NOT NULL,
    "total_refund" INTEGER NOT NULL,
    "file_name" TEXT,
    "imported_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "extra_sales_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "extra_sales_import_rows" (
    "id" TEXT NOT NULL,
    "import_id" TEXT NOT NULL,
    "sub_extra_name" TEXT NOT NULL,
    "extra_name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "quantity_percent" DOUBLE PRECISION NOT NULL,
    "sales_rp" INTEGER NOT NULL,
    "sales_percent" DOUBLE PRECISION NOT NULL,
    "gross_profit_rp" INTEGER NOT NULL,
    "refund_qty" INTEGER NOT NULL,
    "refund_rp" INTEGER NOT NULL,
    "hpp" INTEGER NOT NULL,
    "hpp_refund" INTEGER NOT NULL,

    CONSTRAINT "extra_sales_import_rows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "extra_option_mappings" (
    "id" TEXT NOT NULL,
    "extra_key" TEXT NOT NULL,
    "sub_extra_key" TEXT NOT NULL,
    "menu_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "extra_option_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "extra_option_mappings_extra_key_sub_extra_key_key" ON "extra_option_mappings"("extra_key", "sub_extra_key");

-- AddForeignKey
ALTER TABLE "extra_sales_import_rows" ADD CONSTRAINT "extra_sales_import_rows_import_id_fkey" FOREIGN KEY ("import_id") REFERENCES "extra_sales_imports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extra_option_mappings" ADD CONSTRAINT "extra_option_mappings_menu_id_fkey" FOREIGN KEY ("menu_id") REFERENCES "menus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

