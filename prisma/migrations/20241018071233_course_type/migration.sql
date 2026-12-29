-- CreateEnum
CREATE TYPE "CourseType" AS ENUM ('ENGLISH', 'ARABIC');

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "type" "CourseType" NOT NULL DEFAULT 'ARABIC';
