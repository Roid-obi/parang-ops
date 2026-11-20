-- AlterEnum
ALTER TYPE "TransactionSource" ADD VALUE 'SALES_IMPORT';
ALTER TYPE "TransactionSource" ADD VALUE 'EXTRA_IMPORT';

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN "sales_import_row_id" TEXT,
ADD COLUMN "extra_sales_import_row_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "transactions_sales_import_row_id_key" ON "transactions"("sales_import_row_id");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_extra_sales_import_row_id_key" ON "transactions"("extra_sales_import_row_id");

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_sales_import_row_id_fkey" FOREIGN KEY ("sales_import_row_id") REFERENCES "sales_import_rows"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_extra_sales_import_row_id_fkey" FOREIGN KEY ("extra_sales_import_row_id") REFERENCES "extra_sales_import_rows"("id") ON DELETE SET NULL ON UPDATE CASCADE;
