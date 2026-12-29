-- AlterTable
ALTER TABLE "QuizAttempt" ADD COLUMN     "lessonAttemptId" INTEGER;

-- AddForeignKey
ALTER TABLE "QuizAttempt" ADD CONSTRAINT "QuizAttempt_lessonAttemptId_fkey" FOREIGN KEY ("lessonAttemptId") REFERENCES "LessonAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;
