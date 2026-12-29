/*
  Warnings:

  - A unique constraint covering the columns `[assessmentAttemptId]` on the table `Slot` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Slot" ADD COLUMN     "assessmentAttemptId" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "Slot_assessmentAttemptId_key" ON "Slot"("assessmentAttemptId");

-- AddForeignKey
ALTER TABLE "Slot" ADD CONSTRAINT "Slot_assessmentAttemptId_fkey" FOREIGN KEY ("assessmentAttemptId") REFERENCES "AssessmentAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;
