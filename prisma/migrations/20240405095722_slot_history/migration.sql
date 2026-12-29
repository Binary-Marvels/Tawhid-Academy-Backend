-- CreateEnum
CREATE TYPE "SlotHistoryAction" AS ENUM ('SLOT_CREATED', 'SLOT_UPDATED', 'SLOT_DELETED');

-- CreateTable
CREATE TABLE "SlotHistory" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "slotId" INTEGER NOT NULL,
    "action" "SlotHistoryAction" NOT NULL,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlotHistory_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "SlotHistory" ADD CONSTRAINT "SlotHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlotHistory" ADD CONSTRAINT "SlotHistory_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "Slot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
