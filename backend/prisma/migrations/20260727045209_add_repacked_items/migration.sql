-- AlterTable
ALTER TABLE "packed_stocks" ADD COLUMN     "qty_produced" DOUBLE PRECISION,
ADD COLUMN     "repacked_item_id" TEXT;

-- CreateTable
CREATE TABLE "repacked_items" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "source_ingredient_id" TEXT NOT NULL,
    "pack_size" DOUBLE PRECISION NOT NULL,
    "status" "CategoryStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "repacked_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "repacked_items_source_ingredient_id_name_key" ON "repacked_items"("source_ingredient_id", "name");

-- AddForeignKey
ALTER TABLE "packed_stocks" ADD CONSTRAINT "packed_stocks_repacked_item_id_fkey" FOREIGN KEY ("repacked_item_id") REFERENCES "repacked_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repacked_items" ADD CONSTRAINT "repacked_items_source_ingredient_id_fkey" FOREIGN KEY ("source_ingredient_id") REFERENCES "raw_ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
