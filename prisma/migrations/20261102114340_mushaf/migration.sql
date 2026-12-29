-- DropForeignKey
ALTER TABLE "Mushaf" DROP CONSTRAINT "Mushaf_imageId_fkey";

-- AlterTable
ALTER TABLE "Mushaf" ALTER COLUMN "imageId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "Mushaf" ADD CONSTRAINT "Mushaf_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "File"("id") ON DELETE SET NULL ON UPDATE CASCADE;
