-- CreateEnum
CREATE TYPE "WasteBufferMode" AS ENUM ('PERCENTAGE', 'FIXED');

-- AlterTable
ALTER TABLE "menus" ADD COLUMN     "waste_buffer_mode" "WasteBufferMode",
ADD COLUMN     "waste_buffer_value" DOUBLE PRECISION;
