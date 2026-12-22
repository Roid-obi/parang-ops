-- CreateEnum
CREATE TYPE "AccountTask" AS ENUM ('PURCHASING', 'RECEIVING', 'REPACK', 'PREP', 'SUPERVISOR');

-- CreateEnum
CREATE TYPE "PurchaseIntakeStatus" AS ENUM ('WAITING', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "WorkJobType" AS ENUM ('PREP', 'REPACK');

-- CreateEnum
CREATE TYPE "WorkJobStatus" AS ENUM ('IN_PROGRESS', 'DONE', 'CANCELLED');

-- AlterTable
ALTER TABLE "accounts" ADD COLUMN     "tasks" "AccountTask"[] DEFAULT ARRAY[]::"AccountTask"[];

-- AlterTable
ALTER TABLE "inventory_adjustments" ADD COLUMN     "work_job_id" TEXT;

-- CreateTable
CREATE TABLE "purchase_intakes" (
    "id" TEXT NOT NULL,
    "client_key" TEXT NOT NULL,
    "status" "PurchaseIntakeStatus" NOT NULL DEFAULT 'WAITING',
    "supplier_id" TEXT NOT NULL,
    "supplier" TEXT NOT NULL,
    "payment_method" "PurchasePaymentMethod" NOT NULL,
    "invoice_no" TEXT,
    "receipt_photo" TEXT,
    "purchased_at" TIMESTAMP(3) NOT NULL,
    "purchased_by_id" TEXT NOT NULL,
    "purchased_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "received_by_id" TEXT,
    "received_by" TEXT,
    "received_at" TIMESTAMP(3),
    "purchase_id" TEXT,
    "checked_by" TEXT,
    "checked_at" TIMESTAMP(3),
    "cancelled_by" TEXT,
    "cancelled_at" TIMESTAMP(3),
    "cancel_reason" TEXT,

    CONSTRAINT "purchase_intakes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_intake_items" (
    "id" TEXT NOT NULL,
    "intake_id" TEXT NOT NULL,
    "raw_ingredient_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "buy_unit" TEXT NOT NULL,
    "buy_unit_size" DOUBLE PRECISION NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "line_total" INTEGER NOT NULL,
    "received_qty" DOUBLE PRECISION,
    "note" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "purchase_intake_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_jobs" (
    "id" TEXT NOT NULL,
    "client_key" TEXT NOT NULL,
    "type" "WorkJobType" NOT NULL,
    "status" "WorkJobStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "prep_item_id" TEXT,
    "repacked_item_id" TEXT,
    "name" TEXT NOT NULL,
    "output_unit" TEXT NOT NULL,
    "planned_qty" DOUBLE PRECISION NOT NULL,
    "standard_output" DOUBLE PRECISION NOT NULL,
    "actual_output" DOUBLE PRECISION,
    "reason" TEXT,
    "flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "operator_id" TEXT NOT NULL,
    "operator_name" TEXT NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_by_id" TEXT,
    "finished_by" TEXT,
    "finished_at" TIMESTAMP(3),
    "preparation_log_id" TEXT,
    "packed_stock_id" TEXT,
    "checked_by" TEXT,
    "checked_at" TIMESTAMP(3),
    "cancelled_by" TEXT,
    "cancelled_at" TIMESTAMP(3),
    "cancel_reason" TEXT,

    CONSTRAINT "work_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_job_inputs" (
    "id" TEXT NOT NULL,
    "job_id" TEXT NOT NULL,
    "source_type" "PrepIngredientSourceType" NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "unit_hint" TEXT,
    "standard_qty" DOUBLE PRECISION NOT NULL,
    "taken_qty" DOUBLE PRECISION NOT NULL,
    "returned_qty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "allocations" JSONB NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "work_job_inputs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_job_issues" (
    "id" TEXT NOT NULL,
    "client_key" TEXT NOT NULL,
    "job_id" TEXT NOT NULL,
    "input_id" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "waste_reason" "WasteReason" NOT NULL,
    "note" TEXT,
    "recorded_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_job_issues_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_intakes_client_key_key" ON "purchase_intakes"("client_key");

-- CreateIndex
CREATE INDEX "purchase_intakes_status_created_at_idx" ON "purchase_intakes"("status", "created_at");

-- CreateIndex
CREATE INDEX "purchase_intake_items_intake_id_idx" ON "purchase_intake_items"("intake_id");

-- CreateIndex
CREATE UNIQUE INDEX "work_jobs_client_key_key" ON "work_jobs"("client_key");

-- CreateIndex
CREATE INDEX "work_jobs_status_type_idx" ON "work_jobs"("status", "type");

-- CreateIndex
CREATE INDEX "work_jobs_started_at_idx" ON "work_jobs"("started_at");

-- CreateIndex
CREATE INDEX "work_job_inputs_job_id_idx" ON "work_job_inputs"("job_id");

-- CreateIndex
CREATE UNIQUE INDEX "work_job_issues_client_key_key" ON "work_job_issues"("client_key");

-- CreateIndex
CREATE INDEX "work_job_issues_job_id_idx" ON "work_job_issues"("job_id");

-- AddForeignKey
ALTER TABLE "purchase_intake_items" ADD CONSTRAINT "purchase_intake_items_intake_id_fkey" FOREIGN KEY ("intake_id") REFERENCES "purchase_intakes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_job_inputs" ADD CONSTRAINT "work_job_inputs_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "work_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_job_issues" ADD CONSTRAINT "work_job_issues_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "work_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

