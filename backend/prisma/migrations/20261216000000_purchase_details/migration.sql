-- Purchase form: real supplier link, invoice number, payment method,
-- paid status, receipt photo, and the exact amount of every line.

-- CreateEnum
CREATE TYPE "PurchasePaymentMethod" AS ENUM ('CASH', 'TRANSFER', 'CREDIT');

-- AlterTable: all nullable. NULL means "recorded before this existed",
-- never "cash" or "unpaid".
ALTER TABLE "purchases" ADD COLUMN "supplier_id" TEXT,
ADD COLUMN "invoice_no" TEXT,
ADD COLUMN "payment_method" "PurchasePaymentMethod",
ADD COLUMN "is_paid" BOOLEAN,
ADD COLUMN "paid_at" TIMESTAMP(3);

ALTER TABLE "purchase_items" ADD COLUMN "line_total" INTEGER;

-- CreateTable
CREATE TABLE "purchase_receipts" (
    "purchase_id" TEXT NOT NULL,
    "image" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_receipts_pkey" PRIMARY KEY ("purchase_id")
);

-- CreateIndex
CREATE INDEX "purchases_supplier_id_idx" ON "purchases"("supplier_id");
CREATE INDEX "purchases_purchased_at_idx" ON "purchases"("purchased_at");

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "purchase_receipts" ADD CONSTRAINT "purchase_receipts_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: link old purchases by supplier name, ignoring case and outer
-- spaces, only when exactly one supplier matches. The original text in
-- purchases.supplier is left untouched.
UPDATE "purchases" p
SET "supplier_id" = m.id
FROM (
    SELECT lower(trim("supplierName")) AS name, min(id) AS id
    FROM "suppliers"
    GROUP BY 1
    HAVING count(*) = 1
) m
WHERE m.name = lower(trim(p."supplier"));

-- Backfill line totals. price_per_unit lost its decimals (33.5 became
-- 33), but the stock event written with each line kept the real amount.
UPDATE "purchase_items" i
SET "line_total" = e.cost
FROM (
    SELECT i2.id, min(ev."cost_delta") AS cost
    FROM "purchase_items" i2
    JOIN "purchases" p ON p.id = i2."purchase_id"
    JOIN "raw_ingredient_stock_events" ev
      ON ev."raw_ingredient_id" = i2."raw_ingredient_id"
     AND ev."type" = 'PURCHASE'
     AND ev."created_at" = p."purchased_at"
     AND ev."quantity_delta" = i2."quantity"
    GROUP BY i2.id
    HAVING min(ev."cost_delta") = max(ev."cost_delta")
) e
WHERE e.id = i.id;

-- No single matching event: a one-line purchase's total is its header's;
-- otherwise quantity x price is the closest figure left.
UPDATE "purchase_items" i
SET "line_total" = CASE
    WHEN (SELECT count(*) FROM "purchase_items" x WHERE x."purchase_id" = i."purchase_id") = 1
    THEN p."total_price"
    ELSE round(i."quantity" * i."price_per_unit")::int
END
FROM "purchases" p
WHERE p.id = i."purchase_id" AND i."line_total" IS NULL;

ALTER TABLE "purchase_items" ALTER COLUMN "line_total" SET NOT NULL;

-- Receipts can show bank details: keep them out of Supabase's Data API
-- (see 20261215000000_accounts_rls).
ALTER TABLE "purchase_receipts" ENABLE ROW LEVEL SECURITY;
