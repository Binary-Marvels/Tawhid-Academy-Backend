/*
  Warnings:

  - You are about to drop the column `courseId` on the `LessonAttempt` table. All the data in the column will be lost.

*/
-- DropForeignKey
ALTER TABLE "LessonAttempt" DROP CONSTRAINT "LessonAttempt_courseId_fkey";

-- AlterTable
ALTER TABLE "LessonAttempt" DROP COLUMN "courseId";
