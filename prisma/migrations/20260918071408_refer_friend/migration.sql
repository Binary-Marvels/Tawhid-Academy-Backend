/*
  Warnings:

  - You are about to drop the column `GuardianEmail` on the `ReferAFriend` table. All the data in the column will be lost.
  - You are about to drop the column `GuardianName` on the `ReferAFriend` table. All the data in the column will be lost.
  - You are about to drop the column `GuardianNumber` on the `ReferAFriend` table. All the data in the column will be lost.
  - You are about to drop the column `StudentsNumber` on the `ReferAFriend` table. All the data in the column will be lost.
  - Added the required column `RefralGuardianEmail` to the `ReferAFriend` table without a default value. This is not possible if the table is not empty.
  - Added the required column `RefralGuardianName` to the `ReferAFriend` table without a default value. This is not possible if the table is not empty.
  - Added the required column `RefralGuardianNumber` to the `ReferAFriend` table without a default value. This is not possible if the table is not empty.
  - Added the required column `RefralStudentsNumber` to the `ReferAFriend` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "ReferAFriend" DROP COLUMN "GuardianEmail",
DROP COLUMN "GuardianName",
DROP COLUMN "GuardianNumber",
DROP COLUMN "StudentsNumber",
ADD COLUMN     "RefralGuardianEmail" TEXT NOT NULL,
ADD COLUMN     "RefralGuardianName" TEXT NOT NULL,
ADD COLUMN     "RefralGuardianNumber" TEXT NOT NULL,
ADD COLUMN     "RefralStudentsNumber" INTEGER NOT NULL;
