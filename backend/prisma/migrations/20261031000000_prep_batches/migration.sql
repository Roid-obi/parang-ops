-- CreateTable
CREATE TABLE "prep_batches" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "batch_number" INTEGER NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "notes" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prep_batches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "prep_batches_year_month_batch_number_key" ON "prep_batches"("year", "month", "batch_number");

-- AlterTable
ALTER TABLE "preparation_logs" ADD COLUMN "prep_batch_id" TEXT;

-- AddForeignKey
ALTER TABLE "preparation_logs" ADD CONSTRAINT "preparation_logs_prep_batch_id_fkey" FOREIGN KEY ("prep_batch_id") REFERENCES "prep_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill: file every existing log under the batch the old hard-coded
-- week rule put it in (days 1–7 → 1, 8–14 → 2, 15–21 → 3, 22+ → 4),
-- using Jakarta local dates, so history keeps showing under the same
-- buttons it did before.
WITH log_dates AS (
    SELECT id, (created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')::date AS d
    FROM "preparation_logs"
),
log_batches AS (
    SELECT id,
           EXTRACT(YEAR FROM d)::int  AS y,
           EXTRACT(MONTH FROM d)::int AS m,
           LEAST(4, (EXTRACT(DAY FROM d)::int - 1) / 7 + 1) AS b
    FROM log_dates
),
distinct_batches AS (
    SELECT DISTINCT y, m, b FROM log_batches
)
INSERT INTO "prep_batches" ("id", "year", "month", "batch_number", "start_date", "end_date", "notes", "created_by", "updated_at")
SELECT gen_random_uuid()::text, y, m, b,
       make_date(y, m, (b - 1) * 7 + 1),
       CASE WHEN b = 4
            THEN (make_date(y, m, 1) + INTERVAL '1 month' - INTERVAL '1 day')::date
            ELSE make_date(y, m, b * 7)
       END,
       'Dibuat otomatis dari aturan minggu lama',
       'System (migration)',
       CURRENT_TIMESTAMP
FROM distinct_batches;

UPDATE "preparation_logs" pl
SET "prep_batch_id" = pb.id
FROM (
    SELECT id,
           EXTRACT(YEAR FROM d)::int  AS y,
           EXTRACT(MONTH FROM d)::int AS m,
           LEAST(4, (EXTRACT(DAY FROM d)::int - 1) / 7 + 1) AS b
    FROM (
        SELECT id, (created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')::date AS d
        FROM "preparation_logs"
    ) x
) lb
JOIN "prep_batches" pb ON pb.year = lb.y AND pb.month = lb.m AND pb.batch_number = lb.b
WHERE pl.id = lb.id;
