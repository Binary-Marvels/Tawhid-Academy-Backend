/*
  Warnings:

  - Added the required column `lessonAttemptId` to the `LearningAttempt` table without a default value. This is not possible if the table is not empty.
  - Added the required column `slotId` to the `LearningAttempt` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "LearningAttempt" ADD COLUMN     "lessonAttemptId" INTEGER NOT NULL,
ADD COLUMN     "slotId" INTEGER NOT NULL;

-- AddForeignKey
ALTER TABLE "LearningAttempt" ADD CONSTRAINT "LearningAttempt_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "Slot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningAttempt" ADD CONSTRAINT "LearningAttempt_lessonAttemptId_fkey" FOREIGN KEY ("lessonAttemptId") REFERENCES "LessonAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
