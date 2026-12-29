-- CreateEnum
CREATE TYPE "ReferralStatus" AS ENUM ('PENDING', 'CONTACTED', 'ENROLLED', 'REJECTED');

-- CreateTable
CREATE TABLE "ReferAFriend" (
    "id" SERIAL NOT NULL,
    "referrerId" INTEGER,
    "GuardianName" TEXT NOT NULL,
    "GuardianNumber" TEXT NOT NULL,
    "GuardianEmail" TEXT NOT NULL,
    "StudentsNumber" INTEGER NOT NULL,
    "comment" TEXT NOT NULL,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReferAFriend_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReferredStudent" (
    "id" SERIAL NOT NULL,
    "StudentName" TEXT NOT NULL,
    "age" INTEGER NOT NULL,
    "refralId" INTEGER,
    "studentId" INTEGER,
    "status" "ReferralStatus" NOT NULL DEFAULT 'PENDING',
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReferredStudent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReferredStudent_studentId_key" ON "ReferredStudent"("studentId");

-- AddForeignKey
ALTER TABLE "ReferAFriend" ADD CONSTRAINT "ReferAFriend_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferredStudent" ADD CONSTRAINT "ReferredStudent_refralId_fkey" FOREIGN KEY ("refralId") REFERENCES "ReferAFriend"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferredStudent" ADD CONSTRAINT "ReferredStudent_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;
