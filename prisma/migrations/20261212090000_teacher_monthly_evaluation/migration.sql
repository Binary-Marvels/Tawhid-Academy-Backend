-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'TEACHER_EVALUATION';

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "teacherEvaluationId" INTEGER;

-- CreateTable
CREATE TABLE "EvaluationSection" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EvaluationSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvaluationQuestion" (
    "id" SERIAL NOT NULL,
    "sectionId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "maxScore" INTEGER NOT NULL DEFAULT 5,
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EvaluationQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeacherEvaluation" (
    "id" SERIAL NOT NULL,
    "teacherUserId" INTEGER NOT NULL,
    "createdById" INTEGER NOT NULL,
    "month" DATE NOT NULL,
    "levelClass" TEXT,
    "answers" JSONB NOT NULL,
    "totalScore" INTEGER NOT NULL,
    "maxTotal" INTEGER NOT NULL,
    "keyStrength" TEXT,
    "areaForImprovement" TEXT,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeacherEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TeacherEvaluation_teacherUserId_month_idx" ON "TeacherEvaluation"("teacherUserId", "month");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_teacherEvaluationId_fkey" FOREIGN KEY ("teacherEvaluationId") REFERENCES "TeacherEvaluation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvaluationQuestion" ADD CONSTRAINT "EvaluationQuestion_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "EvaluationSection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherEvaluation" ADD CONSTRAINT "TeacherEvaluation_teacherUserId_fkey" FOREIGN KEY ("teacherUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherEvaluation" ADD CONSTRAINT "TeacherEvaluation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Starting questions: the client's "Quran Teacher Monthly Evaluation" form (each out of 5).
-- Admin / LMS Manager / HR can edit them afterwards.
WITH sections AS (
  INSERT INTO "EvaluationSection" ("title", "sequence", "updatedAt") VALUES
    ('Tajweed & Recitation Mastery', 1, CURRENT_TIMESTAMP),
    ('Teaching Methodology', 2, CURRENT_TIMESTAMP),
    ('Student Progress & Engagement', 3, CURRENT_TIMESTAMP),
    ('Session Management & Professionalism', 4, CURRENT_TIMESTAMP),
    ('Tarbiyyah & Islamic Character', 5, CURRENT_TIMESTAMP)
  RETURNING "id", "sequence"
)
INSERT INTO "EvaluationQuestion" ("sectionId", "title", "description", "maxScore", "sequence", "updatedAt")
SELECT s."id", q."title", q."description", 5, q."sequence", CURRENT_TIMESTAMP
FROM sections s
JOIN (VALUES
  (1, 1, 'Makharij & Sifaat', 'Precise pronunciation and letter characteristics.'),
  (1, 2, 'Rule Application', 'Consistent Madd, Waqf, and Ibtida.'),
  (1, 3, 'Fluency', 'Smooth recitation without hesitation or errors.'),
  (2, 1, 'Clarity', 'Rules explained simply and adapted to the student level.'),
  (2, 2, 'Modeling', 'Teacher demonstrates before the student recites.'),
  (2, 3, 'Digital Proficiency', 'Effective use of screen-sharing, Paint 3D, and tools.'),
  (2, 4, 'Immediate Correction', 'Precision in identifying/fixing student errors.'),
  (3, 1, 'Retention', 'Reduction in repeated mistakes; steady Hifz/Sabaq.'),
  (3, 2, 'Independence', 'Student applies rules without constant prompting.'),
  (3, 3, 'Focus', 'Student remains attentive and engaged during the call.'),
  (4, 1, 'Timekeeping', 'Starts and ends sessions on schedule.'),
  (4, 2, 'Structure', 'Follows flow (Revision - New Lesson - Correction).'),
  (4, 3, 'Engagement and Attentiveness', 'Keeps the sessions engaging and stays attentive.'),
  (4, 4, 'Tech Quality', 'Stable internet connection and clear audio.'),
  (5, 1, 'Adab', 'Models respect for the Qur''an and Islamic manners.'),
  (5, 2, 'Inspiration', 'Encourages sincerity and love for the Deen.')
) AS q("sectionSequence", "sequence", "title", "description")
  ON q."sectionSequence" = s."sequence";
