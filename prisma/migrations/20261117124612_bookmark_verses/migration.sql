/*
  Warnings:

  - You are about to drop the column `BookMarkedVerses` on the `CourseEnrollment` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "CourseEnrollment" DROP COLUMN "BookMarkedVerses";

-- CreateTable
CREATE TABLE "BookMarkedVerses" (
    "id" SERIAL NOT NULL,
    "VerseKey" TEXT NOT NULL,
    "courseEnrollmentId" INTEGER NOT NULL,
    "chapterId" INTEGER,
    "juzId" INTEGER,
    "hizbId" INTEGER,
    "pageId" TEXT,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookMarkedVerses_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "BookMarkedVerses" ADD CONSTRAINT "BookMarkedVerses_courseEnrollmentId_fkey" FOREIGN KEY ("courseEnrollmentId") REFERENCES "CourseEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookMarkedVerses" ADD CONSTRAINT "BookMarkedVerses_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookMarkedVerses" ADD CONSTRAINT "BookMarkedVerses_juzId_fkey" FOREIGN KEY ("juzId") REFERENCES "Juz"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookMarkedVerses" ADD CONSTRAINT "BookMarkedVerses_hizbId_fkey" FOREIGN KEY ("hizbId") REFERENCES "Hizb"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookMarkedVerses" ADD CONSTRAINT "BookMarkedVerses_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "MushafPage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
