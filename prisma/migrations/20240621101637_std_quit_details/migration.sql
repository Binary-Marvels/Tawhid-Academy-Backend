-- CreateTable
CREATE TABLE "QuitDetails" (
    "id" SERIAL NOT NULL,
    "reason" TEXT NOT NULL,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "transferToId" INTEGER,
    "studentId" INTEGER NOT NULL,
    "transferFromId" INTEGER,

    CONSTRAINT "QuitDetails_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "QuitDetails" ADD CONSTRAINT "QuitDetails_transferToId_fkey" FOREIGN KEY ("transferToId") REFERENCES "Teacher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuitDetails" ADD CONSTRAINT "QuitDetails_transferFromId_fkey" FOREIGN KEY ("transferFromId") REFERENCES "Teacher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuitDetails" ADD CONSTRAINT "QuitDetails_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
