/*
  Warnings:

  - Made the column `courseEnrollmentId` on table `LessonAttempt` required. This step will fail if there are existing NULL values in that column.

*/
-- DropForeignKey
ALTER TABLE "LessonAttempt" DROP CONSTRAINT "LessonAttempt_courseEnrollmentId_fkey";

-- AlterTable
ALTER TABLE "LessonAttempt" ALTER COLUMN "courseEnrollmentId" SET NOT NULL;

-- AddForeignKey
ALTER TABLE "LessonAttempt" ADD CONSTRAINT "LessonAttempt_courseEnrollmentId_fkey" FOREIGN KEY ("courseEnrollmentId") REFERENCES "CourseEnrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
