/*
  Warnings:

  - A unique constraint covering the columns `[slotId]` on the table `QuitDetails` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `slotId` to the `QuitDetails` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "QuitDetails" ADD COLUMN     "slotId" INTEGER NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "QuitDetails_slotId_key" ON "QuitDetails"("slotId");

-- AddForeignKey
ALTER TABLE "QuitDetails" ADD CONSTRAINT "QuitDetails_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "Slot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
