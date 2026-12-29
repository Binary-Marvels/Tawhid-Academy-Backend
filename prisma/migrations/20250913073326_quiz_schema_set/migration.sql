/*
  Warnings:

  - You are about to drop the column `response` on the `AnswerAttempt` table. All the data in the column will be lost.
  - You are about to drop the `RequestQuiz` table. If the table is not empty, all the data it contains will be lost.
  - Added the required column `status` to the `QuizAttempt` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "QuizAttemptStage" AS ENUM ('ASSIGNED', 'ATTEMPTED', 'REVIEWED');

-- DropForeignKey
ALTER TABLE "RequestQuiz" DROP CONSTRAINT "RequestQuiz_quizAttemptId_fkey";

-- DropForeignKey
ALTER TABLE "RequestQuiz" DROP CONSTRAINT "RequestQuiz_teacherId_fkey";

-- AlterTable
ALTER TABLE "AnswerAttempt" DROP COLUMN "response",
ADD COLUMN     "answer" TEXT;

-- AlterTable
ALTER TABLE "QuizAttempt" ADD COLUMN     "status" "QuizAttemptStage" NOT NULL;

-- DropTable
DROP TABLE "RequestQuiz";

-- CreateTable
CREATE TABLE "CheckQuizRequest" (
    "id" SERIAL NOT NULL,
    "quizAttemptId" INTEGER NOT NULL,
    "teacherId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CheckQuizRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CheckQuizRequest_quizAttemptId_key" ON "CheckQuizRequest"("quizAttemptId");

-- AddForeignKey
ALTER TABLE "CheckQuizRequest" ADD CONSTRAINT "CheckQuizRequest_quizAttemptId_fkey" FOREIGN KEY ("quizAttemptId") REFERENCES "QuizAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckQuizRequest" ADD CONSTRAINT "CheckQuizRequest_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
