-- AlterTable
ALTER TABLE "Admin" ADD COLUMN     "alternateEmail" TEXT;

-- AlterTable
ALTER TABLE "Agent" ADD COLUMN     "alternateEmail" TEXT;

-- AlterTable
ALTER TABLE "Hr" ADD COLUMN     "alternateEmail" TEXT;

-- AlterTable
ALTER TABLE "MainScheduler" ADD COLUMN     "alternateEmail" TEXT;

-- AlterTable
ALTER TABLE "Scheduler" ADD COLUMN     "alternateEmail" TEXT;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "alternateEmail" TEXT;

-- AlterTable
ALTER TABLE "Teacher" ADD COLUMN     "alternateEmail" TEXT;
