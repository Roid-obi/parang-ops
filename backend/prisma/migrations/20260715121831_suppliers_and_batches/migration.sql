-- CreateEnum
CREATE TYPE "StockStatus" AS ENUM ('IN_STOCK', 'LOW_STOCK', 'EXPIRED');

-- CreateEnum
CREATE TYPE "IngredientCategory" AS ENUM ('RAW', 'PREP');

-- CreateEnum
CREATE TYPE "PrepLogStatus" AS ENUM ('DRAFT', 'TERVERIFIKASI');

-- CreateEnum
CREATE TYPE "TransactionSource" AS ENUM ('MANUAL', 'POS_WEBHOOK', 'POS_MANUAL_SYNC');

-- CreateEnum
CREATE TYPE "TransactionCategory" AS ENUM ('SALE', 'CALIBRATION', 'INTERNAL', 'WASTE');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('QRIS', 'CASH', 'EDC', 'TRANSFER');

-- CreateEnum
CREATE TYPE "MenuSegment" AS ENUM ('ESPRESSO_BASED', 'NON_COFFEE', 'PASTRY_FOOD');

-- CreateEnum
CREATE TYPE "RawIngredientCostGroup" AS ENUM ('COFFEE_DAIRY', 'SYRUPS_INGREDIENTS');

-- CreateEnum
CREATE TYPE "IngredientSourceType" AS ENUM ('RAW', 'PREPARED');

-- CreateEnum
CREATE TYPE "PrepStockHealth" AS ENUM ('HEALTHY', 'MONITORING', 'LOW_STOCK', 'CRITICAL');

-- CreateEnum
CREATE TYPE "EmploymentType" AS ENUM ('FULL_TIME', 'PART_TIME');

-- CreateEnum
CREATE TYPE "StaffPosition" AS ENUM ('CEO', 'COO', 'ACCOUNTING', 'PURCHASING', 'MANAGER_OPERATIONAL', 'SPV', 'SOCIAL_MEDIA_SPECIALIST', 'HEAD_INVENTORY', 'EVENT_COORDINATOR', 'HEAD_BARISTA', 'BARISTA', 'HEAD_PARKING', 'PARKING');

-- CreateEnum
CREATE TYPE "DayOfWeek" AS ENUM ('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY');

-- CreateEnum
CREATE TYPE "ShiftType" AS ENUM ('MORNING', 'MID_1', 'MID_2', 'NIGHT');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('ON_TIME', 'LATE');

-- CreateEnum
CREATE TYPE "StockEventType" AS ENUM ('PURCHASE', 'ADJUSTMENT');

-- CreateTable
CREATE TABLE "raw_ingredients" (
    "id" TEXT NOT NULL,
    "nama_bahan" TEXT NOT NULL,
    "brand" TEXT,
    "kategori" "IngredientCategory" NOT NULL DEFAULT 'RAW',
    "sub_kategori" TEXT,
    "cost_group" "RawIngredientCostGroup" NOT NULL DEFAULT 'SYRUPS_INGREDIENTS',
    "satuan" TEXT NOT NULL,
    "stok" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "low_stock_threshold" DOUBLE PRECISION NOT NULL DEFAULT 2,
    "harga_beli" INTEGER,
    "tanggal_beli" TIMESTAMP(3),
    "dibeli_oleh" TEXT,
    "tanggal_expired" TIMESTAMP(3),
    "status" "StockStatus" NOT NULL DEFAULT 'IN_STOCK',
    "image_url" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "raw_ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raw_ingredient_stock_events" (
    "id" TEXT NOT NULL,
    "raw_ingredient_id" TEXT NOT NULL,
    "type" "StockEventType" NOT NULL,
    "quantity_delta" DOUBLE PRECISION NOT NULL,
    "cost_delta" INTEGER NOT NULL DEFAULT 0,
    "supplier_id" TEXT,
    "expiry_date" TIMESTAMP(3),
    "note" TEXT,
    "recorded_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_ingredient_stock_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contact_phone" TEXT,
    "is_ad_hoc" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raw_ingredient_batches" (
    "id" TEXT NOT NULL,
    "raw_ingredient_id" TEXT NOT NULL,
    "stock_event_id" TEXT NOT NULL,
    "quantity_received" DOUBLE PRECISION NOT NULL,
    "quantity_remaining" DOUBLE PRECISION NOT NULL,
    "unit_cost" INTEGER NOT NULL,
    "expiry_date" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "raw_ingredient_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prepared_ingredients" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT '',
    "satuan" TEXT NOT NULL,
    "stok" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "low_stock_threshold" DOUBLE PRECISION NOT NULL DEFAULT 2,
    "total_cost_basis" INTEGER NOT NULL DEFAULT 0,
    "yieldRatio" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "cost_group" "RawIngredientCostGroup" NOT NULL DEFAULT 'SYRUPS_INGREDIENTS',
    "assigned_staff" TEXT NOT NULL DEFAULT '',
    "last_logged_at" TIMESTAMP(3),
    "tanggal_expired" TIMESTAMP(3),
    "status" "PrepStockHealth" NOT NULL DEFAULT 'HEALTHY',
    "image_url" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prepared_ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "menus" (
    "id" TEXT NOT NULL,
    "menu_name" TEXT NOT NULL,
    "majoo_sku" TEXT,
    "segment" "MenuSegment" NOT NULL DEFAULT 'ESPRESSO_BASED',
    "selling_price" INTEGER NOT NULL,
    "total_cogs" INTEGER NOT NULL DEFAULT 0,
    "margin" INTEGER NOT NULL DEFAULT 0,
    "cost_percentage" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "menus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "menu_ingredients" (
    "id" TEXT NOT NULL,
    "menu_id" TEXT NOT NULL,
    "source_type" "IngredientSourceType" NOT NULL,
    "raw_ingredient_id" TEXT,
    "prepared_ingredient_id" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL,
    "cost_at_use" INTEGER NOT NULL,

    CONSTRAINT "menu_ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preparation_logs" (
    "id" TEXT NOT NULL,
    "prepared_ingredient_id" TEXT NOT NULL,
    "output_name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "image_url" TEXT,
    "total_output_quantity" DOUBLE PRECISION NOT NULL,
    "output_unit" TEXT NOT NULL,
    "assigned_staff" TEXT NOT NULL,
    "status" "PrepLogStatus" NOT NULL DEFAULT 'TERVERIFIKASI',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "preparation_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preparation_log_ingredients" (
    "id" TEXT NOT NULL,
    "log_id" TEXT NOT NULL,
    "ingredient_id" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "cost_at_use" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "preparation_log_ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transactions" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "external_invoice_id" TEXT,
    "source" "TransactionSource" NOT NULL DEFAULT 'MANUAL',
    "category" "TransactionCategory" NOT NULL,
    "menu_id" TEXT,
    "menu_name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "revenue_amount" INTEGER NOT NULL DEFAULT 0,
    "cogs_amount" INTEGER NOT NULL DEFAULT 0,
    "payment_method" "PaymentMethod",
    "notes" TEXT,
    "stock_low_flag" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transaction_ingredients" (
    "id" TEXT NOT NULL,
    "transaction_id" TEXT NOT NULL,
    "source_type" "IngredientSourceType" NOT NULL,
    "raw_ingredient_id" TEXT,
    "prepared_ingredient_id" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cost_group" "RawIngredientCostGroup" NOT NULL,
    "cost_at_use" INTEGER NOT NULL,

    CONSTRAINT "transaction_ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mock_pos_orders" (
    "id" TEXT NOT NULL,
    "invoice_number" TEXT NOT NULL,
    "menu_id" TEXT NOT NULL,
    "menu_name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "payment_method" "PaymentMethod" NOT NULL,
    "revenue_amount" INTEGER NOT NULL,
    "delivered_via_webhook" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mock_pos_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff" (
    "id" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "nickname" TEXT NOT NULL,
    "position" "StaffPosition" NOT NULL,
    "employment_type" "EmploymentType" NOT NULL,
    "photo_url" TEXT NOT NULL,
    "pin" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_schedules" (
    "id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "day" "DayOfWeek" NOT NULL,
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,

    CONSTRAINT "staff_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_logs" (
    "id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "staff_name" TEXT NOT NULL,
    "shift" "ShiftType" NOT NULL,
    "clock_in" TIMESTAMP(3) NOT NULL,
    "clock_out" TIMESTAMP(3),
    "total_minutes" INTEGER,
    "status" "AttendanceStatus" NOT NULL,
    "late_minutes" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_name_key" ON "suppliers"("name");

-- CreateIndex
CREATE UNIQUE INDEX "raw_ingredient_batches_stock_event_id_key" ON "raw_ingredient_batches"("stock_event_id");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_order_id_key" ON "transactions"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_external_invoice_id_key" ON "transactions"("external_invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "mock_pos_orders_invoice_number_key" ON "mock_pos_orders"("invoice_number");

-- AddForeignKey
ALTER TABLE "raw_ingredient_stock_events" ADD CONSTRAINT "raw_ingredient_stock_events_raw_ingredient_id_fkey" FOREIGN KEY ("raw_ingredient_id") REFERENCES "raw_ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raw_ingredient_stock_events" ADD CONSTRAINT "raw_ingredient_stock_events_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raw_ingredient_batches" ADD CONSTRAINT "raw_ingredient_batches_raw_ingredient_id_fkey" FOREIGN KEY ("raw_ingredient_id") REFERENCES "raw_ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "raw_ingredient_batches" ADD CONSTRAINT "raw_ingredient_batches_stock_event_id_fkey" FOREIGN KEY ("stock_event_id") REFERENCES "raw_ingredient_stock_events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_ingredients" ADD CONSTRAINT "menu_ingredients_menu_id_fkey" FOREIGN KEY ("menu_id") REFERENCES "menus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_ingredients" ADD CONSTRAINT "menu_ingredients_raw_ingredient_id_fkey" FOREIGN KEY ("raw_ingredient_id") REFERENCES "raw_ingredients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_ingredients" ADD CONSTRAINT "menu_ingredients_prepared_ingredient_id_fkey" FOREIGN KEY ("prepared_ingredient_id") REFERENCES "prepared_ingredients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preparation_logs" ADD CONSTRAINT "preparation_logs_prepared_ingredient_id_fkey" FOREIGN KEY ("prepared_ingredient_id") REFERENCES "prepared_ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preparation_log_ingredients" ADD CONSTRAINT "preparation_log_ingredients_log_id_fkey" FOREIGN KEY ("log_id") REFERENCES "preparation_logs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preparation_log_ingredients" ADD CONSTRAINT "preparation_log_ingredients_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "raw_ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_menu_id_fkey" FOREIGN KEY ("menu_id") REFERENCES "menus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_ingredients" ADD CONSTRAINT "transaction_ingredients_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_ingredients" ADD CONSTRAINT "transaction_ingredients_raw_ingredient_id_fkey" FOREIGN KEY ("raw_ingredient_id") REFERENCES "raw_ingredients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_ingredients" ADD CONSTRAINT "transaction_ingredients_prepared_ingredient_id_fkey" FOREIGN KEY ("prepared_ingredient_id") REFERENCES "prepared_ingredients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_schedules" ADD CONSTRAINT "staff_schedules_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_logs" ADD CONSTRAINT "attendance_logs_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
