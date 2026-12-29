/*
  Warnings:

  - A unique constraint covering the columns `[lessonId,quizId]` on the table `LessonQuizSequence` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[unitId,lessonId]` on the table `LessonSequence` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[unitId,quizId]` on the table `UnitQuizSequence` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[courseId,unitId]` on the table `UnitSequence` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "LessonQuizSequence_lessonId_quizId_key" ON "LessonQuizSequence"("lessonId", "quizId");

-- CreateIndex
CREATE UNIQUE INDEX "LessonSequence_unitId_lessonId_key" ON "LessonSequence"("unitId", "lessonId");

-- CreateIndex
CREATE UNIQUE INDEX "UnitQuizSequence_unitId_quizId_key" ON "UnitQuizSequence"("unitId", "quizId");

-- CreateIndex
CREATE UNIQUE INDEX "UnitSequence_courseId_unitId_key" ON "UnitSequence"("courseId", "unitId");
