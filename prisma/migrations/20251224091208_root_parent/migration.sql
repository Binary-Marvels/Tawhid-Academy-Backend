-- AlterTable
ALTER TABLE "Slot" ADD COLUMN     "rootParentId" INTEGER;

-- AddForeignKey
ALTER TABLE "Slot" ADD CONSTRAINT "Slot_rootParentId_fkey" FOREIGN KEY ("rootParentId") REFERENCES "Slot"("id") ON DELETE SET NULL ON UPDATE CASCADE;
