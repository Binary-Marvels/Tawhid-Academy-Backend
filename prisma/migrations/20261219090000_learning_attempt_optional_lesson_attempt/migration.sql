-- Duas / kalmas done in a Mushaf session have no lesson attempt
ALTER TABLE "LearningAttempt" ALTER COLUMN "lessonAttemptId" DROP NOT NULL;
