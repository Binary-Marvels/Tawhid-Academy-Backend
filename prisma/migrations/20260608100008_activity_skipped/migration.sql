-- DropForeignKey
ALTER TABLE "LearningAttempt" DROP CONSTRAINT "LearningAttempt_slotId_fkey";

-- DropForeignKey
ALTER TABLE "LearningAttempt" DROP CONSTRAINT "LearningAttempt_teacherId_fkey";

-- AlterTable
ALTER TABLE "LearningAttempt" ADD COLUMN     "isSkipped" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "teacherId" DROP NOT NULL,
ALTER COLUMN "slotId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "LearningAttempt" ADD CONSTRAINT "LearningAttempt_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningAttempt" ADD CONSTRAINT "LearningAttempt_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "Slot"("id") ON DELETE SET NULL ON UPDATE CASCADE;
