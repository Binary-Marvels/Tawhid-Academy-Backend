-- CreateEnum
CREATE TYPE "RatingStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "Rating" ADD COLUMN     "status" "RatingStatus" NOT NULL DEFAULT 'PENDING';
