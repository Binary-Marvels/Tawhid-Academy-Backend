/*
  Warnings:

  - Added the required column `description` to the `SlotHistory` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "SlotHistory" ADD COLUMN     "description" TEXT NOT NULL;
