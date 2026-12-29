-- AlterTable
ALTER TABLE "Teacher" ADD COLUMN     "mushafId" INTEGER;

-- AddForeignKey
ALTER TABLE "Teacher" ADD CONSTRAINT "Teacher_mushafId_fkey" FOREIGN KEY ("mushafId") REFERENCES "Mushaf"("id") ON DELETE SET NULL ON UPDATE CASCADE;
