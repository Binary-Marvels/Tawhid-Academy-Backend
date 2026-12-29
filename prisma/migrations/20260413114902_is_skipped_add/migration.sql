/*
  Warnings:

  - You are about to drop the column `isSkiped` on the `CourseEnrollment` table. All the data in the column will be lost.
  - You are about to drop the column `isSkiped` on the `LessonAttempt` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "CourseEnrollment" DROP COLUMN "isSkiped",
ADD COLUMN     "isSkipped" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "LessonAttempt" DROP COLUMN "isSkiped",
ADD COLUMN     "isSkipped" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "QuizAttempt" ADD COLUMN     "isSkipped" BOOLEAN NOT NULL DEFAULT false;
