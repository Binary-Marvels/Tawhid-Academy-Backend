-- AlterTable
ALTER TABLE "Agent" ALTER COLUMN "qualification" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Hr" ALTER COLUMN "qualification" DROP NOT NULL;

-- AlterTable
ALTER TABLE "MainScheduler" ALTER COLUMN "qualification" DROP NOT NULL,
ALTER COLUMN "salary" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Scheduler" ALTER COLUMN "qualification" DROP NOT NULL,
ALTER COLUMN "salary" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Teacher" ALTER COLUMN "qualification" DROP NOT NULL;
