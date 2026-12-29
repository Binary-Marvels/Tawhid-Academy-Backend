/*
  Warnings:

  - The values [REVIEWED] on the enum `QuizAttemptStage` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "QuizAttemptStage_new" AS ENUM ('ASSIGNED', 'ATTEMPTED', 'UNDER_REVIEW', 'RESULT_ANNOUNCED');
ALTER TABLE "QuizAttempt" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "QuizAttempt" ALTER COLUMN "status" TYPE "QuizAttemptStage_new" USING ("status"::text::"QuizAttemptStage_new");
ALTER TYPE "QuizAttemptStage" RENAME TO "QuizAttemptStage_old";
ALTER TYPE "QuizAttemptStage_new" RENAME TO "QuizAttemptStage";
DROP TYPE "QuizAttemptStage_old";
ALTER TABLE "QuizAttempt" ALTER COLUMN "status" SET DEFAULT 'ASSIGNED';
COMMIT;
