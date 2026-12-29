/*
  Warnings:

  - A unique constraint covering the columns `[demoCourseId]` on the table `Assessment` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "Assessment_demoCourseId_key" ON "Assessment"("demoCourseId");
