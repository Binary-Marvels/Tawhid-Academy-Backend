-- CreateTable
CREATE TABLE "BankDetail" (
    "id" SERIAL NOT NULL,
    "accountTitle" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "iban" TEXT NOT NULL,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "teacherId" INTEGER,
    "agentId" INTEGER,
    "schedulerId" INTEGER,
    "mainSchedulerId" INTEGER,
    "hrId" INTEGER,

    CONSTRAINT "BankDetail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BankDetail_teacherId_key" ON "BankDetail"("teacherId");

-- CreateIndex
CREATE UNIQUE INDEX "BankDetail_agentId_key" ON "BankDetail"("agentId");

-- CreateIndex
CREATE UNIQUE INDEX "BankDetail_schedulerId_key" ON "BankDetail"("schedulerId");

-- CreateIndex
CREATE UNIQUE INDEX "BankDetail_mainSchedulerId_key" ON "BankDetail"("mainSchedulerId");

-- CreateIndex
CREATE UNIQUE INDEX "BankDetail_hrId_key" ON "BankDetail"("hrId");

-- AddForeignKey
ALTER TABLE "BankDetail" ADD CONSTRAINT "BankDetail_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankDetail" ADD CONSTRAINT "BankDetail_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankDetail" ADD CONSTRAINT "BankDetail_schedulerId_fkey" FOREIGN KEY ("schedulerId") REFERENCES "Scheduler"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankDetail" ADD CONSTRAINT "BankDetail_mainSchedulerId_fkey" FOREIGN KEY ("mainSchedulerId") REFERENCES "MainScheduler"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankDetail" ADD CONSTRAINT "BankDetail_hrId_fkey" FOREIGN KEY ("hrId") REFERENCES "Hr"("id") ON DELETE SET NULL ON UPDATE CASCADE;
