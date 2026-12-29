/*
  Warnings:

  - You are about to drop the column `SalaryType` on the `Teacher` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "PayType" AS ENUM ('WAGE', 'SALARY');

-- AlterTable
ALTER TABLE "Teacher" DROP COLUMN "SalaryType",
ADD COLUMN     "PayType" "PayType" NOT NULL DEFAULT 'WAGE';

-- DropEnum
DROP TYPE "SalaryType";
