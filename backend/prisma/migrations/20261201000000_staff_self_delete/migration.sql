-- Staff can now delete their own account. Their attendance history is
-- kept (staff_name already holds a snapshot of their nickname); only
-- the link back to the deleted staff row is cleared.

-- DropForeignKey
ALTER TABLE "attendance_logs" DROP CONSTRAINT "attendance_logs_staff_id_fkey";

-- AlterTable
ALTER TABLE "attendance_logs" ALTER COLUMN "staff_id" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "attendance_logs" ADD CONSTRAINT "attendance_logs_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
