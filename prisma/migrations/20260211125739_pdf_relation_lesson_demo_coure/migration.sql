/*
  Warnings:

  - A unique constraint covering the columns `[demoCourseSlidesId]` on the table `DemoCourse` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[slidesId]` on the table `Lesson` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "DemoCourse" ADD COLUMN     "demoCourseSlidesId" INTEGER;

-- AlterTable
ALTER TABLE "Lesson" ADD COLUMN     "slidesId" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "DemoCourse_demoCourseSlidesId_key" ON "DemoCourse"("demoCourseSlidesId");

-- CreateIndex
CREATE UNIQUE INDEX "Lesson_slidesId_key" ON "Lesson"("slidesId");

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_slidesId_fkey" FOREIGN KEY ("slidesId") REFERENCES "File"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemoCourse" ADD CONSTRAINT "DemoCourse_demoCourseSlidesId_fkey" FOREIGN KEY ("demoCourseSlidesId") REFERENCES "File"("id") ON DELETE SET NULL ON UPDATE CASCADE;
