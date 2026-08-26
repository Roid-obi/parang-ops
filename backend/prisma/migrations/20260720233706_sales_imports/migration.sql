/*
  Warnings:

  - You are about to drop the column `login_pin` on the `staff` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "staff" DROP COLUMN "login_pin";

-- CreateTable
CREATE TABLE "sales_imports" (
    "id" TEXT NOT NULL,
    "period_start" TIMESTAMP(3) NOT NULL,
    "period_end" TIMESTAMP(3) NOT NULL,
    "total_penjualan" INTEGER NOT NULL,
    "total_laba_kotor" INTEGER NOT NULL,
    "total_produk_terjual" INTEGER NOT NULL,
    "file_name" TEXT,
    "imported_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_import_rows" (
    "id" TEXT NOT NULL,
    "import_id" TEXT NOT NULL,
    "product_name" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "outlet" TEXT,
    "departemen" TEXT,
    "kategori" TEXT,
    "product_type" TEXT,
    "quantity_sold" INTEGER NOT NULL,
    "quantity_sold_percent" DOUBLE PRECISION NOT NULL,
    "sales_rp" INTEGER NOT NULL,
    "sales_percent" DOUBLE PRECISION NOT NULL,
    "hpp" INTEGER NOT NULL,
    "refund_qty" INTEGER NOT NULL,
    "refund_rp" INTEGER NOT NULL,
    "hpp_refund" INTEGER NOT NULL,
    "gross_profit_rp" INTEGER NOT NULL,

    CONSTRAINT "sales_import_rows_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "sales_import_rows" ADD CONSTRAINT "sales_import_rows_import_id_fkey" FOREIGN KEY ("import_id") REFERENCES "sales_imports"("id") ON DELETE CASCADE ON UPDATE CASCADE;
