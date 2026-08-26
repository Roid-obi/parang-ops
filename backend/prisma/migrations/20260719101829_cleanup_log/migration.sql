-- CreateEnum
CREATE TYPE "CleanUpSession" AS ENUM ('MORNING', 'SHIFT_SWITCH', 'CLOSING');

-- CreateEnum
CREATE TYPE "CleanUpArea" AS ENUM ('BAR', 'GUEST', 'TOILET', 'OUTSIDE', 'KITCHEN', 'CASHIER', 'DATA', 'MUSHOLA');

-- CreateEnum
CREATE TYPE "TaskRecurrence" AS ENUM ('ONE_TIME', 'ROUTINE', 'DATE_RANGE');

-- CreateTable
CREATE TABLE "cleanup_tasks" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "session" "CleanUpSession" NOT NULL,
    "area" "CleanUpArea" NOT NULL,
    "requires_notes" BOOLEAN NOT NULL DEFAULT false,
    "notes_label" TEXT,
    "assigned_staff" TEXT,
    "recurrence" "TaskRecurrence" NOT NULL DEFAULT 'ROUTINE',
    "specific_date" TIMESTAMP(3),
    "range_start" TIMESTAMP(3),
    "range_end" TIMESTAMP(3),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cleanup_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cleanup_task_completions" (
    "id" TEXT NOT NULL,
    "task_id" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "completed_at" TIMESTAMP(3),
    "completed_by" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cleanup_task_completions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cleanup_task_completions_task_id_date_key" ON "cleanup_task_completions"("task_id", "date");

-- AddForeignKey
ALTER TABLE "cleanup_task_completions" ADD CONSTRAINT "cleanup_task_completions_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "cleanup_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
