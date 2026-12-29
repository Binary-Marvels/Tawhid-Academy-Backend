/*
  Warnings:

  - You are about to drop the column `courseId` on the `Assessment` table. All the data in the column will be lost.
  - You are about to drop the column `courseEnrollmentId` on the `AssessmentAttempt` table. All the data in the column will be lost.
  - You are about to drop the column `isDemo` on the `Course` table. All the data in the column will be lost.
  - You are about to drop the column `slideDeck` on the `Course` table. All the data in the column will be lost.
  - You are about to drop the column `teacherNotes` on the `Course` table. All the data in the column will be lost.
  - Added the required column `demoCourseId` to the `Assessment` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "Assessment" DROP CONSTRAINT "Assessment_courseId_fkey";

-- DropForeignKey
ALTER TABLE "AssessmentAttempt" DROP CONSTRAINT "AssessmentAttempt_courseEnrollmentId_fkey";

-- AlterTable
ALTER TABLE "Assessment" DROP COLUMN "courseId",
ADD COLUMN     "demoCourseId" INTEGER NOT NULL;

-- AlterTable
ALTER TABLE "AssessmentAttempt" DROP COLUMN "courseEnrollmentId";

-- AlterTable
ALTER TABLE "Course" DROP COLUMN "isDemo",
DROP COLUMN "slideDeck",
DROP COLUMN "teacherNotes";

-- AlterTable
ALTER TABLE "CourseEnrollment" ADD COLUMN     "demoCourseId" INTEGER;

-- AlterTable
ALTER TABLE "File" ADD COLUMN     "demoCourseId" INTEGER;

-- AlterTable
ALTER TABLE "Slot" ADD COLUMN     "demoCourseId" INTEGER;

-- CreateTable
CREATE TABLE "DemoCourse" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "recAge" TEXT,
    "difficulty" "Difficulty",
    "description" TEXT NOT NULL,
    "teacherNotes" TEXT,
    "courseId" INTEGER NOT NULL,
    "illustrationId" INTEGER,
    "slideDeck" TEXT,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" INTEGER,

    CONSTRAINT "DemoCourse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_DemoCourseToTeacher" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "DemoCourse_illustrationId_key" ON "DemoCourse"("illustrationId");

-- CreateIndex
CREATE UNIQUE INDEX "_DemoCourseToTeacher_AB_unique" ON "_DemoCourseToTeacher"("A", "B");

-- CreateIndex
CREATE INDEX "_DemoCourseToTeacher_B_index" ON "_DemoCourseToTeacher"("B");

-- AddForeignKey
ALTER TABLE "File" ADD CONSTRAINT "File_demoCourseId_fkey" FOREIGN KEY ("demoCourseId") REFERENCES "DemoCourse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Slot" ADD CONSTRAINT "Slot_demoCourseId_fkey" FOREIGN KEY ("demoCourseId") REFERENCES "DemoCourse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseEnrollment" ADD CONSTRAINT "CourseEnrollment_demoCourseId_fkey" FOREIGN KEY ("demoCourseId") REFERENCES "DemoCourse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoCourse" ADD CONSTRAINT "DemoCourse_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoCourse" ADD CONSTRAINT "DemoCourse_illustrationId_fkey" FOREIGN KEY ("illustrationId") REFERENCES "File"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoCourse" ADD CONSTRAINT "DemoCourse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_demoCourseId_fkey" FOREIGN KEY ("demoCourseId") REFERENCES "DemoCourse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DemoCourseToTeacher" ADD CONSTRAINT "_DemoCourseToTeacher_A_fkey" FOREIGN KEY ("A") REFERENCES "DemoCourse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_DemoCourseToTeacher" ADD CONSTRAINT "_DemoCourseToTeacher_B_fkey" FOREIGN KEY ("B") REFERENCES "Teacher"("id") ON DELETE CASCADE ON UPDATE CASCADE;
