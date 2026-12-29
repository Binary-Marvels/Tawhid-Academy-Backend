-- CreateEnum
CREATE TYPE "EvaluationQuestionType" AS ENUM ('RATING', 'TEXT');

-- AlterTable: existing questions stay star-rated
ALTER TABLE "EvaluationQuestion" ADD COLUMN "type" "EvaluationQuestionType" NOT NULL DEFAULT 'RATING';
