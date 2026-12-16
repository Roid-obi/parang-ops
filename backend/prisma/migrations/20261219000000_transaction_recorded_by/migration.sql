-- AlterTable: NULL on older rows and on sales posted from an import.
ALTER TABLE "transactions" ADD COLUMN "recorded_by" TEXT;
