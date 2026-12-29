-- AlterTable
ALTER TABLE "Slot" ADD COLUMN     "mushafId" INTEGER;

-- AddForeignKey
ALTER TABLE "Slot" ADD CONSTRAINT "Slot_mushafId_fkey" FOREIGN KEY ("mushafId") REFERENCES "Mushaf"("id") ON DELETE SET NULL ON UPDATE CASCADE;
