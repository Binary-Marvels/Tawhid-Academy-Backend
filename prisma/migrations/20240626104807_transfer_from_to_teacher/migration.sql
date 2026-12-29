/*
  Warnings:

  - You are about to drop the column `transferFromId` on the `QuitDetails` table. All the data in the column will be lost.

*/
-- DropForeignKey
ALTER TABLE "QuitDetails" DROP CONSTRAINT "QuitDetails_transferFromId_fkey";

-- AlterTable
ALTER TABLE "QuitDetails" DROP COLUMN "transferFromId",
ADD COLUMN     "teacherId" INTEGER,
ALTER COLUMN "reason" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "QuitDetails" ADD CONSTRAINT "QuitDetails_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE SET NULL ON UPDATE CASCADE;
