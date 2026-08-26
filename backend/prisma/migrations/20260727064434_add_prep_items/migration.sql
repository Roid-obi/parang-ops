-- AlterTable
ALTER TABLE "preparation_logs" ADD COLUMN     "prep_item_id" TEXT;

-- CreateTable
CREATE TABLE "prep_categories" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "CategoryStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prep_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prep_items" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "prep_category_id" TEXT NOT NULL,
    "status" "CategoryStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prep_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prep_item_ingredients" (
    "id" TEXT NOT NULL,
    "prep_item_id" TEXT NOT NULL,
    "repacked_item_id" TEXT NOT NULL,

    CONSTRAINT "prep_item_ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "prep_categories_name_key" ON "prep_categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "prep_items_prep_category_id_name_key" ON "prep_items"("prep_category_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "prep_item_ingredients_prep_item_id_repacked_item_id_key" ON "prep_item_ingredients"("prep_item_id", "repacked_item_id");

-- AddForeignKey
ALTER TABLE "preparation_logs" ADD CONSTRAINT "preparation_logs_prep_item_id_fkey" FOREIGN KEY ("prep_item_id") REFERENCES "prep_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prep_items" ADD CONSTRAINT "prep_items_prep_category_id_fkey" FOREIGN KEY ("prep_category_id") REFERENCES "prep_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prep_item_ingredients" ADD CONSTRAINT "prep_item_ingredients_prep_item_id_fkey" FOREIGN KEY ("prep_item_id") REFERENCES "prep_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prep_item_ingredients" ADD CONSTRAINT "prep_item_ingredients_repacked_item_id_fkey" FOREIGN KEY ("repacked_item_id") REFERENCES "repacked_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
