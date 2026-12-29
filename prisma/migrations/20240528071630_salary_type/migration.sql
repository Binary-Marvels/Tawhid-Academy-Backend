-- CreateEnum
CREATE TYPE "SalaryType" AS ENUM ('WAGE', 'SALARY');

-- AlterTable
ALTER TABLE "Teacher" ADD COLUMN     "SalaryType" "SalaryType" NOT NULL DEFAULT 'WAGE';
