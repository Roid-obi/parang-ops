-- CreateEnum
CREATE TYPE "WasteReason" AS ENUM ('EXPIRED', 'SPOILED', 'SPILLED', 'FAILED_PRODUCTION', 'OTHER');

-- AlterTable: NULL on a WASTE row means "recorded before a reason was
-- required". The API requires one for new rows.
ALTER TABLE "inventory_adjustments" ADD COLUMN "waste_reason" "WasteReason";
ALTER TABLE "transactions" ADD COLUMN "waste_reason" "WasteReason";
