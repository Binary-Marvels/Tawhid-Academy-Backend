-- CreateEnum
CREATE TYPE "RetentionBonusStatus" AS ENUM ('PENDING_APPROVAL', 'APPROVED', 'ON_HOLD', 'REJECTED', 'PAID');

-- CreateTable
CREATE TABLE "RetentionBonusRule" (
    "id" SERIAL NOT NULL,
    "country" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "requiredDays" INTEGER NOT NULL DEFAULT 90,
    "startDate" TIMESTAMP(3) NOT NULL,
    "pauseSlotTypes" "SlotType"[] DEFAULT ARRAY['STUDENT_ON_LEAVE']::"SlotType"[],
    "fixedLocalAmount" DOUBLE PRECISION,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RetentionBonusRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExchangeRate" (
    "currency" TEXT NOT NULL,
    "ratePerPkr" DOUBLE PRECISION NOT NULL,
    "manual" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL,
    "rateDate" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExchangeRate_pkey" PRIMARY KEY ("currency")
);

-- CreateTable
CREATE TABLE "RetentionBonus" (
    "id" SERIAL NOT NULL,
    "teacherId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "country" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "currencySymbol" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "baseAmount" DOUBLE PRECISION NOT NULL,
    "exchangeRate" DOUBLE PRECISION NOT NULL,
    "requiredDays" INTEGER NOT NULL,
    "countedFrom" TIMESTAMP(3) NOT NULL,
    "reachedAt" TIMESTAMP(3) NOT NULL,
    "status" "RetentionBonusStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "note" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" INTEGER,
    "payrollMonth" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RetentionBonus_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RetentionBonusRule_country_key" ON "RetentionBonusRule"("country");

-- CreateIndex
CREATE INDEX "RetentionBonus_status_idx" ON "RetentionBonus"("status");

-- CreateIndex
CREATE UNIQUE INDEX "RetentionBonus_teacherId_studentId_key" ON "RetentionBonus"("teacherId", "studentId");

-- AddForeignKey
ALTER TABLE "RetentionBonus" ADD CONSTRAINT "RetentionBonus_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetentionBonus" ADD CONSTRAINT "RetentionBonus_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetentionBonus" ADD CONSTRAINT "RetentionBonus_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Starting rules (admins can change them on the Retention bonus page):
-- Rs 500 after 90 days, counted from 1 Jan 2027. Teachers outside Pakistan
-- get Rs 500 converted to their own currency.
INSERT INTO "RetentionBonusRule" ("country", "amount", "requiredDays", "startDate", "updatedAt")
VALUES
  ('Pakistan', 500, 90, '2027-01-01 00:00:00', CURRENT_TIMESTAMP),
  ('Egypt', 500, 90, '2027-01-01 00:00:00', CURRENT_TIMESTAMP),
  ('Default', 500, 90, '2027-01-01 00:00:00', CURRENT_TIMESTAMP)
ON CONFLICT ("country") DO NOTHING;

-- Rates on 28 Dec 2026 (1 PKR = x), only used until the server's automatic
-- refresh runs (a few minutes after it starts, then every 12 hours).
INSERT INTO "ExchangeRate" ("currency", "ratePerPkr", "source", "rateDate", "updatedAt")
VALUES
  ('EGP', 0.194775, 'seed', '2026-12-28 00:00:00', CURRENT_TIMESTAMP),
  ('GBP', 0.002826, 'seed', '2026-12-28 00:00:00', CURRENT_TIMESTAMP),
  ('USD', 0.003615, 'seed', '2026-12-28 00:00:00', CURRENT_TIMESTAMP),
  ('AED', 0.013281, 'seed', '2026-12-28 00:00:00', CURRENT_TIMESTAMP),
  ('NZD', 0.006706, 'seed', '2026-12-28 00:00:00', CURRENT_TIMESTAMP),
  ('CAD', 0.005186, 'seed', '2026-12-28 00:00:00', CURRENT_TIMESTAMP),
  ('AUD', 0.005549, 'seed', '2026-12-28 00:00:00', CURRENT_TIMESTAMP),
  ('EUR', 0.003379, 'seed', '2026-12-28 00:00:00', CURRENT_TIMESTAMP),
  ('NGN', 5.046893, 'seed', '2026-12-28 00:00:00', CURRENT_TIMESTAMP),
  ('INR', 0.335693, 'seed', '2026-12-28 00:00:00', CURRENT_TIMESTAMP),
  ('IDR', 66.538346, 'seed', '2026-12-28 00:00:00', CURRENT_TIMESTAMP),
  ('MYR', 0.015035, 'seed', '2026-12-28 00:00:00', CURRENT_TIMESTAMP),
  ('DKK', 0.02525, 'seed', '2026-12-28 00:00:00', CURRENT_TIMESTAMP),
  ('SEK', 0.037941, 'seed', '2026-12-28 00:00:00', CURRENT_TIMESTAMP),
  ('JPY', 0.585363, 'seed', '2026-12-28 00:00:00', CURRENT_TIMESTAMP)
ON CONFLICT ("currency") DO NOTHING;
