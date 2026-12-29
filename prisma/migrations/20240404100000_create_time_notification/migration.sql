/*
  Warnings:

  - A unique constraint covering the columns `[createdUserId]` on the table `Notification` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "createdUserId" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "Notification_createdUserId_key" ON "Notification"("createdUserId");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_createdUserId_fkey" FOREIGN KEY ("createdUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
