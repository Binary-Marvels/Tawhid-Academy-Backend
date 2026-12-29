-- AlterTable
ALTER TABLE "TeacherEvaluation" ADD COLUMN     "courses" JSONB,
ADD COLUMN     "subjectId" INTEGER;

-- AddForeignKey
ALTER TABLE "TeacherEvaluation" ADD CONSTRAINT "TeacherEvaluation_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

