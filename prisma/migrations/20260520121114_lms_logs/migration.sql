-- CreateEnum
CREATE TYPE "LmsLogEntityType" AS ENUM ('SLOT', 'LESSON_ATTEMPT', 'COURSE_ENROLLMENT', 'QUIZ_ATTEMPT', 'ASSESSMENT_ATTEMPT');

-- CreateEnum
CREATE TYPE "LmsLogAction" AS ENUM ('SESSION_STARTED', 'LESSON_STARTED', 'LESSON_COMPLETED', 'DEMO_SESSION_COMPLETED', 'SLIDES_UPDATED', 'QUIZ_ATTEMPT_CREATED', 'COURSE_COMPLETED', 'COURSE_REOPENED');

-- CreateTable
CREATE TABLE "LmsLog" (
    "id" SERIAL NOT NULL,
    "entityType" "LmsLogEntityType" NOT NULL,
    "entityId" INTEGER NOT NULL,
    "action" "LmsLogAction" NOT NULL,
    "actionBy" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LmsLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LmsLog_entityType_entityId_idx" ON "LmsLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "LmsLog_actionBy_idx" ON "LmsLog"("actionBy");

-- AddForeignKey
ALTER TABLE "LmsLog" ADD CONSTRAINT "LmsLog_actionBy_fkey" FOREIGN KEY ("actionBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
