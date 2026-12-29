-- AlterTable
ALTER TABLE "LessonAttempt" ADD COLUMN     "coverUpTeacherId" INTEGER;

-- AddForeignKey
ALTER TABLE "LessonAttempt" ADD CONSTRAINT "LessonAttempt_coverUpTeacherId_fkey" FOREIGN KEY ("coverUpTeacherId") REFERENCES "Teacher"("id") ON DELETE SET NULL ON UPDATE CASCADE;
