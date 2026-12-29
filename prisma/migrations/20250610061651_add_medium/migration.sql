-- CreateEnum
CREATE TYPE "Difficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD', 'EXPERT');

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "difficulty" "Difficulty",
ADD COLUMN     "userId" INTEGER;

-- AlterTable
ALTER TABLE "Lesson" ADD COLUMN     "difficulty" "Difficulty",
ADD COLUMN     "userId" INTEGER;

-- AlterTable
ALTER TABLE "Quiz" ADD COLUMN     "difficulty" "Difficulty",
ADD COLUMN     "userId" INTEGER;

-- AlterTable
ALTER TABLE "Subject" ADD COLUMN     "userId" INTEGER;

-- AlterTable
ALTER TABLE "Unit" ADD COLUMN     "difficulty" "Difficulty",
ADD COLUMN     "userId" INTEGER;

-- AddForeignKey
ALTER TABLE "Course" ADD CONSTRAINT "Course_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Unit" ADD CONSTRAINT "Unit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quiz" ADD CONSTRAINT "Quiz_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
