-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "LogAction" ADD VALUE 'MUSHAF_ENROLLED';
ALTER TYPE "LogAction" ADD VALUE 'MUSHAF_COMPLETED';
ALTER TYPE "LogAction" ADD VALUE 'MUSHAF_PAGE_COMPLETED';
ALTER TYPE "LogAction" ADD VALUE 'MUSHAF_CHAPTER_COMPLETED';
ALTER TYPE "LogAction" ADD VALUE 'MUSHAF_JUZ_COMPLETED';
ALTER TYPE "LogAction" ADD VALUE 'MUSHAF_HIZB_COMPLETED';
ALTER TYPE "LogAction" ADD VALUE 'MUSHAF_VERSE_COMPLETED';
ALTER TYPE "LogAction" ADD VALUE 'MUSHAF_PAGE_RETAKE';
ALTER TYPE "LogAction" ADD VALUE 'MUSHAF_CHAPTER_RETAKE';
ALTER TYPE "LogAction" ADD VALUE 'MUSHAF_JUZ_RETAKE';
ALTER TYPE "LogAction" ADD VALUE 'MUSHAF_HIZB_RETAKE';
ALTER TYPE "LogAction" ADD VALUE 'MUSHAF_VERSE_RETAKE';

-- AlterTable
ALTER TABLE "CourseEnrollment" ADD COLUMN     "BookMarkedVerses" TEXT[],
ADD COLUMN     "mushafId" INTEGER;

-- CreateTable
CREATE TABLE "VerseAttempt" (
    "id" SERIAL NOT NULL,
    "courseEnrollmentId" INTEGER NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "VerseKey" TEXT NOT NULL,
    "coverUpTeacherId" INTEGER,
    "teacherId" INTEGER,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerseAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Mushaf" (
    "id" SERIAL NOT NULL,
    "sourceMushafId" INTEGER,
    "imageId" INTEGER NOT NULL,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Mushaf_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Chapter" (
    "id" INTEGER NOT NULL,
    "language" TEXT NOT NULL,
    "nameArabic" TEXT NOT NULL,
    "nameSimple" TEXT NOT NULL,
    "nameComplex" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "revelationPlace" TEXT,
    "revelationOrder" INTEGER,
    "bismillahPre" BOOLEAN,
    "versesCount" INTEGER NOT NULL,
    "verseMapping" JSONB,
    "mushafId" INTEGER NOT NULL,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Chapter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Juz" (
    "id" INTEGER NOT NULL,
    "juzNumber" INTEGER NOT NULL,
    "firstVerseId" INTEGER NOT NULL,
    "lastVerseId" INTEGER NOT NULL,
    "versesCount" INTEGER NOT NULL,
    "verseMapping" JSONB,
    "mushafId" INTEGER,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Juz_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Hizb" (
    "id" INTEGER NOT NULL,
    "hizbNumber" INTEGER NOT NULL,
    "firstVerseId" INTEGER NOT NULL,
    "lastVerseId" INTEGER NOT NULL,
    "versesCount" INTEGER NOT NULL,
    "verseMapping" JSONB,
    "juzNumber" INTEGER NOT NULL,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Hizb_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MushafPage" (
    "id" TEXT NOT NULL,
    "mushafId" INTEGER NOT NULL,
    "pageNumber" INTEGER NOT NULL,
    "firstVerseId" INTEGER NOT NULL,
    "lastVerseId" INTEGER NOT NULL,
    "versesCount" INTEGER NOT NULL,
    "verseMapping" JSONB,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MushafPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MushafProgress" (
    "id" SERIAL NOT NULL,
    "courseEnrollmentId" INTEGER NOT NULL,
    "currentPageId" TEXT,
    "currentChapterId" INTEGER,
    "currentJuzId" INTEGER,
    "currentHizbId" INTEGER,
    "CurrentVerseKey" TEXT,
    "CompletedVerses" TEXT[],
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MushafProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_SlotToVerseAttempt" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "_CompletedProgressChapters" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "_CompletedProgressJuzs" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "_CompletedProgressHizbs" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "_CompletedProgressPages" (
    "A" TEXT NOT NULL,
    "B" INTEGER NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "Mushaf_sourceMushafId_key" ON "Mushaf"("sourceMushafId");

-- CreateIndex
CREATE UNIQUE INDEX "Mushaf_imageId_key" ON "Mushaf"("imageId");

-- CreateIndex
CREATE INDEX "MushafPage_mushafId_idx" ON "MushafPage"("mushafId");

-- CreateIndex
CREATE UNIQUE INDEX "MushafPage_mushafId_pageNumber_key" ON "MushafPage"("mushafId", "pageNumber");

-- CreateIndex
CREATE UNIQUE INDEX "MushafProgress_courseEnrollmentId_key" ON "MushafProgress"("courseEnrollmentId");

-- CreateIndex
CREATE INDEX "MushafProgress_currentPageId_idx" ON "MushafProgress"("currentPageId");

-- CreateIndex
CREATE INDEX "MushafProgress_currentChapterId_idx" ON "MushafProgress"("currentChapterId");

-- CreateIndex
CREATE INDEX "MushafProgress_currentJuzId_idx" ON "MushafProgress"("currentJuzId");

-- CreateIndex
CREATE INDEX "MushafProgress_currentHizbId_idx" ON "MushafProgress"("currentHizbId");

-- CreateIndex
CREATE UNIQUE INDEX "_SlotToVerseAttempt_AB_unique" ON "_SlotToVerseAttempt"("A", "B");

-- CreateIndex
CREATE INDEX "_SlotToVerseAttempt_B_index" ON "_SlotToVerseAttempt"("B");

-- CreateIndex
CREATE UNIQUE INDEX "_CompletedProgressChapters_AB_unique" ON "_CompletedProgressChapters"("A", "B");

-- CreateIndex
CREATE INDEX "_CompletedProgressChapters_B_index" ON "_CompletedProgressChapters"("B");

-- CreateIndex
CREATE UNIQUE INDEX "_CompletedProgressJuzs_AB_unique" ON "_CompletedProgressJuzs"("A", "B");

-- CreateIndex
CREATE INDEX "_CompletedProgressJuzs_B_index" ON "_CompletedProgressJuzs"("B");

-- CreateIndex
CREATE UNIQUE INDEX "_CompletedProgressHizbs_AB_unique" ON "_CompletedProgressHizbs"("A", "B");

-- CreateIndex
CREATE INDEX "_CompletedProgressHizbs_B_index" ON "_CompletedProgressHizbs"("B");

-- CreateIndex
CREATE UNIQUE INDEX "_CompletedProgressPages_AB_unique" ON "_CompletedProgressPages"("A", "B");

-- CreateIndex
CREATE INDEX "_CompletedProgressPages_B_index" ON "_CompletedProgressPages"("B");

-- AddForeignKey
ALTER TABLE "CourseEnrollment" ADD CONSTRAINT "CourseEnrollment_mushafId_fkey" FOREIGN KEY ("mushafId") REFERENCES "Mushaf"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerseAttempt" ADD CONSTRAINT "VerseAttempt_courseEnrollmentId_fkey" FOREIGN KEY ("courseEnrollmentId") REFERENCES "CourseEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerseAttempt" ADD CONSTRAINT "VerseAttempt_coverUpTeacherId_fkey" FOREIGN KEY ("coverUpTeacherId") REFERENCES "Teacher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerseAttempt" ADD CONSTRAINT "VerseAttempt_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mushaf" ADD CONSTRAINT "Mushaf_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "File"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Chapter" ADD CONSTRAINT "Chapter_mushafId_fkey" FOREIGN KEY ("mushafId") REFERENCES "Mushaf"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Juz" ADD CONSTRAINT "Juz_mushafId_fkey" FOREIGN KEY ("mushafId") REFERENCES "Mushaf"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Hizb" ADD CONSTRAINT "Hizb_juzNumber_fkey" FOREIGN KEY ("juzNumber") REFERENCES "Juz"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MushafPage" ADD CONSTRAINT "MushafPage_mushafId_fkey" FOREIGN KEY ("mushafId") REFERENCES "Mushaf"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MushafProgress" ADD CONSTRAINT "MushafProgress_courseEnrollmentId_fkey" FOREIGN KEY ("courseEnrollmentId") REFERENCES "CourseEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MushafProgress" ADD CONSTRAINT "MushafProgress_currentPageId_fkey" FOREIGN KEY ("currentPageId") REFERENCES "MushafPage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MushafProgress" ADD CONSTRAINT "MushafProgress_currentChapterId_fkey" FOREIGN KEY ("currentChapterId") REFERENCES "Chapter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MushafProgress" ADD CONSTRAINT "MushafProgress_currentJuzId_fkey" FOREIGN KEY ("currentJuzId") REFERENCES "Juz"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MushafProgress" ADD CONSTRAINT "MushafProgress_currentHizbId_fkey" FOREIGN KEY ("currentHizbId") REFERENCES "Hizb"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_SlotToVerseAttempt" ADD CONSTRAINT "_SlotToVerseAttempt_A_fkey" FOREIGN KEY ("A") REFERENCES "Slot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_SlotToVerseAttempt" ADD CONSTRAINT "_SlotToVerseAttempt_B_fkey" FOREIGN KEY ("B") REFERENCES "VerseAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CompletedProgressChapters" ADD CONSTRAINT "_CompletedProgressChapters_A_fkey" FOREIGN KEY ("A") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CompletedProgressChapters" ADD CONSTRAINT "_CompletedProgressChapters_B_fkey" FOREIGN KEY ("B") REFERENCES "MushafProgress"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CompletedProgressJuzs" ADD CONSTRAINT "_CompletedProgressJuzs_A_fkey" FOREIGN KEY ("A") REFERENCES "Juz"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CompletedProgressJuzs" ADD CONSTRAINT "_CompletedProgressJuzs_B_fkey" FOREIGN KEY ("B") REFERENCES "MushafProgress"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CompletedProgressHizbs" ADD CONSTRAINT "_CompletedProgressHizbs_A_fkey" FOREIGN KEY ("A") REFERENCES "Hizb"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CompletedProgressHizbs" ADD CONSTRAINT "_CompletedProgressHizbs_B_fkey" FOREIGN KEY ("B") REFERENCES "MushafProgress"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CompletedProgressPages" ADD CONSTRAINT "_CompletedProgressPages_A_fkey" FOREIGN KEY ("A") REFERENCES "MushafPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CompletedProgressPages" ADD CONSTRAINT "_CompletedProgressPages_B_fkey" FOREIGN KEY ("B") REFERENCES "MushafProgress"("id") ON DELETE CASCADE ON UPDATE CASCADE;
