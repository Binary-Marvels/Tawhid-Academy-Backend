-- CreateEnum
CREATE TYPE "LearningContentType" AS ENUM ('ACTIVITY', 'KALMA', 'DUA');

-- CreateEnum
CREATE TYPE "LearningAttemptStatus" AS ENUM ('ASSIGNED', 'COMPLETED');

-- CreateTable
CREATE TABLE "ActivityLessonSequence" (
    "id" SERIAL NOT NULL,
    "lessonId" INTEGER NOT NULL,
    "activityId" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActivityLessonSequence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Activity" (
    "id" SERIAL NOT NULL,
    "description" TEXT,
    "point" INTEGER NOT NULL,
    "embeddedIframeHtml" TEXT NOT NULL,
    "createdbyId" INTEGER,
    "imageId" INTEGER,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Kalma" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "translation" TEXT NOT NULL,
    "arabic" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "point" INTEGER NOT NULL,
    "imageId" INTEGER NOT NULL,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "userId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Kalma_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dua" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "translation" TEXT NOT NULL,
    "arabic" TEXT NOT NULL,
    "point" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,
    "imageId" INTEGER NOT NULL,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "userId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Dua_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearningAttempt" (
    "id" SERIAL NOT NULL,
    "contentType" "LearningContentType" NOT NULL,
    "activityId" INTEGER,
    "kalmaId" INTEGER,
    "duaId" INTEGER,
    "studentId" INTEGER NOT NULL,
    "teacherId" INTEGER NOT NULL,
    "status" "LearningAttemptStatus" NOT NULL DEFAULT 'ASSIGNED',
    "obtainedPoint" INTEGER,
    "isRetake" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearningAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ActivityLessonSequence_lessonId_activityId_key" ON "ActivityLessonSequence"("lessonId", "activityId");

-- CreateIndex
CREATE UNIQUE INDEX "Activity_imageId_key" ON "Activity"("imageId");

-- CreateIndex
CREATE UNIQUE INDEX "Kalma_imageId_key" ON "Kalma"("imageId");

-- CreateIndex
CREATE UNIQUE INDEX "Dua_imageId_key" ON "Dua"("imageId");

-- CreateIndex
CREATE INDEX "LearningAttempt_contentType_studentId_idx" ON "LearningAttempt"("contentType", "studentId");

-- AddForeignKey
ALTER TABLE "ActivityLessonSequence" ADD CONSTRAINT "ActivityLessonSequence_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityLessonSequence" ADD CONSTRAINT "ActivityLessonSequence_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_createdbyId_fkey" FOREIGN KEY ("createdbyId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "File"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Kalma" ADD CONSTRAINT "Kalma_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "File"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Kalma" ADD CONSTRAINT "Kalma_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dua" ADD CONSTRAINT "Dua_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "File"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dua" ADD CONSTRAINT "Dua_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningAttempt" ADD CONSTRAINT "LearningAttempt_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningAttempt" ADD CONSTRAINT "LearningAttempt_kalmaId_fkey" FOREIGN KEY ("kalmaId") REFERENCES "Kalma"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningAttempt" ADD CONSTRAINT "LearningAttempt_duaId_fkey" FOREIGN KEY ("duaId") REFERENCES "Dua"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningAttempt" ADD CONSTRAINT "LearningAttempt_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningAttempt" ADD CONSTRAINT "LearningAttempt_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
