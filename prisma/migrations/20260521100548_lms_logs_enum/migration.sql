/*
  Warnings:

  - The values [COURSE_REOPENED] on the enum `LmsLogAction` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "LmsLogAction_new" AS ENUM ('SESSION_STARTED', 'LESSON_STARTED', 'LESSON_COMPLETED', 'DEMO_SESSION_COMPLETED', 'SLIDES_UPDATED', 'QUIZ_ATTEMPT_CREATED', 'COURSE_COMPLETED');
ALTER TABLE "LmsLog" ALTER COLUMN "action" TYPE "LmsLogAction_new" USING ("action"::text::"LmsLogAction_new");
ALTER TYPE "LmsLogAction" RENAME TO "LmsLogAction_old";
ALTER TYPE "LmsLogAction_new" RENAME TO "LmsLogAction";
DROP TYPE "LmsLogAction_old";
COMMIT;
