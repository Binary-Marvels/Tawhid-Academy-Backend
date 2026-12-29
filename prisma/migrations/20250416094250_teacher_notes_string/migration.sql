/*
  Warnings:

  - You are about to drop the column `teacherNoteId` on the `File` table. All the data in the column will be lost.

*/
-- DropForeignKey
ALTER TABLE "File" DROP CONSTRAINT "File_teacherNoteId_fkey";

-- AlterTable
ALTER TABLE "File" DROP COLUMN "teacherNoteId";

-- AlterTable
ALTER TABLE "Lesson" ADD COLUMN     "teacherNotes" TEXT NOT NULL DEFAULT '';
