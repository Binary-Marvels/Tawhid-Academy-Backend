-- AlterTable
ALTER TABLE "VerseAttempt" ADD COLUMN     "chapterId" INTEGER,
ADD COLUMN     "hizbId" INTEGER,
ADD COLUMN     "juzId" INTEGER,
ADD COLUMN     "pageId" TEXT;

-- CreateIndex
CREATE INDEX "VerseAttempt_courseEnrollmentId_idx" ON "VerseAttempt"("courseEnrollmentId");

-- CreateIndex
CREATE INDEX "VerseAttempt_chapterId_idx" ON "VerseAttempt"("chapterId");

-- CreateIndex
CREATE INDEX "VerseAttempt_juzId_idx" ON "VerseAttempt"("juzId");

-- CreateIndex
CREATE INDEX "VerseAttempt_hizbId_idx" ON "VerseAttempt"("hizbId");

-- CreateIndex
CREATE INDEX "VerseAttempt_pageId_idx" ON "VerseAttempt"("pageId");

-- AddForeignKey
ALTER TABLE "VerseAttempt" ADD CONSTRAINT "VerseAttempt_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerseAttempt" ADD CONSTRAINT "VerseAttempt_juzId_fkey" FOREIGN KEY ("juzId") REFERENCES "Juz"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerseAttempt" ADD CONSTRAINT "VerseAttempt_hizbId_fkey" FOREIGN KEY ("hizbId") REFERENCES "Hizb"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerseAttempt" ADD CONSTRAINT "VerseAttempt_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "MushafPage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
