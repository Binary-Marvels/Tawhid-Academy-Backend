-- AlterTable
ALTER TABLE "UserTimeInfo" ADD COLUMN     "lmsManagerId" INTEGER;

-- CreateTable
CREATE TABLE "LmsManager" (
    "id" SERIAL NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "age" INTEGER,
    "phone" TEXT,
    "alternatePhone" TEXT,
    "alternateEmail" TEXT,
    "shiftTimeStart" DOUBLE PRECISION,
    "shiftTimeEnd" DOUBLE PRECISION,
    "timezone" TEXT NOT NULL,
    "zoomId" TEXT,
    "userId" INTEGER NOT NULL,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LmsManager_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LmsManager_userId_key" ON "LmsManager"("userId");

-- AddForeignKey
ALTER TABLE "UserTimeInfo" ADD CONSTRAINT "UserTimeInfo_lmsManagerId_fkey" FOREIGN KEY ("lmsManagerId") REFERENCES "LmsManager"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LmsManager" ADD CONSTRAINT "LmsManager_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
