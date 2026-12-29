-- AlterTable
ALTER TABLE "CourseEnrollment" ADD COLUMN     "isSkiped" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "LessonAttempt" ADD COLUMN     "isSkiped" BOOLEAN NOT NULL DEFAULT false;
