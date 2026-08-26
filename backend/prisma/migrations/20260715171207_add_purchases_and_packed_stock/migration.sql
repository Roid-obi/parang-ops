-- AlterTable
ALTER TABLE "raw_ingredients" ADD COLUMN     "stock_category" TEXT,
ADD COLUMN     "supplier" TEXT,
ADD COLUMN     "supplier_contact" TEXT;

-- CreateTable
CREATE TABLE "purchases" (
    "id" TEXT NOT NULL,
    "supplier" TEXT NOT NULL,
    "purchased_by" TEXT NOT NULL,
    "purchased_at" TIMESTAMP(3) NOT NULL,
    "total_price" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_items" (
    "id" TEXT NOT NULL,
    "purchase_id" TEXT NOT NULL,
    "raw_ingredient_id" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "price_per_unit" INTEGER NOT NULL,

    CONSTRAINT "purchase_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "packed_stocks" (
    "id" TEXT NOT NULL,
    "stock_code" TEXT NOT NULL,
    "source_ingredient_id" TEXT NOT NULL,
    "pack_name" TEXT NOT NULL,
    "weight_per_pack" DOUBLE PRECISION NOT NULL,
    "weight_unit" TEXT NOT NULL,
    "stok" INTEGER NOT NULL DEFAULT 0,
    "packed_by" TEXT NOT NULL,
    "packed_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "packed_stocks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "packed_stocks_stock_code_key" ON "packed_stocks"("stock_code");

-- AddForeignKey
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_raw_ingredient_id_fkey" FOREIGN KEY ("raw_ingredient_id") REFERENCES "raw_ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "packed_stocks" ADD CONSTRAINT "packed_stocks_source_ingredient_id_fkey" FOREIGN KEY ("source_ingredient_id") REFERENCES "raw_ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
