-- Subtitle, transliteration and audio for the Dua's / Kalma's lesson screen
ALTER TABLE "Kalma" ADD COLUMN "audioId" INTEGER,
ADD COLUMN "subtitle" TEXT,
ADD COLUMN "transliteration" TEXT;

ALTER TABLE "Dua" ADD COLUMN "audioId" INTEGER,
ADD COLUMN "subtitle" TEXT,
ADD COLUMN "transliteration" TEXT;

CREATE UNIQUE INDEX "Kalma_audioId_key" ON "Kalma"("audioId");

CREATE UNIQUE INDEX "Dua_audioId_key" ON "Dua"("audioId");

ALTER TABLE "Kalma" ADD CONSTRAINT "Kalma_audioId_fkey" FOREIGN KEY ("audioId") REFERENCES "File"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Dua" ADD CONSTRAINT "Dua_audioId_fkey" FOREIGN KEY ("audioId") REFERENCES "File"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Fill in the six Kalmas, found by their name. Admins can change these later.
UPDATE "Kalma" SET "subtitle" = 'Kalima-e-Tayyiba',
  "transliteration" = 'La ilaha illallahu Muhammadur Rasulullah'
WHERE "deleted" = false AND "title" ILIKE '%Tayyiba%' AND "subtitle" IS NULL;

UPDATE "Kalma" SET "subtitle" = 'Kalima-e-Shahadat',
  "transliteration" = 'Ash-hadu an la ilaha illallahu wahdahu la sharika lahu, wa ash-hadu anna Muhammadan ''abduhu wa rasuluhu'
WHERE "deleted" = false AND "title" ILIKE '%Shahad%' AND "subtitle" IS NULL;

UPDATE "Kalma" SET "subtitle" = 'Kalima-e-Tamjeed',
  "transliteration" = 'Subhanallahi walhamdu lillahi wa la ilaha illallahu wallahu akbar, wa la hawla wa la quwwata illa billahil ''aliyyil ''azeem'
WHERE "deleted" = false AND "title" ILIKE '%Tamjeed%' AND "subtitle" IS NULL;

UPDATE "Kalma" SET "subtitle" = 'Kalima-e-Tawheed',
  "transliteration" = 'La ilaha illallahu wahdahu la sharika lahu, lahul mulku wa lahul hamdu, yuhyi wa yumitu, wa huwa hayyul la yamutu abadan abada, dhul jalali wal ikram, biyadihil khair, wa huwa ''ala kulli shay''in qadeer'
WHERE "deleted" = false AND "title" ILIKE '%Tawheed%' AND "subtitle" IS NULL;

UPDATE "Kalma" SET "subtitle" = 'Kalima-e-Istighfar',
  "transliteration" = 'Astaghfirullaha rabbi min kulli dhambin adhnabtuhu ''amadan aw khata''an sirran aw ''alaniyatan, wa atubu ilaihi minadh-dhambil-ladhi a''lamu wa minadh-dhambil-ladhi la a''lamu, innaka anta ''allamul ghuyubi wa sattarul ''uyubi wa ghaffarudh-dhunubi, wa la hawla wa la quwwata illa billahil ''aliyyil ''azeem'
WHERE "deleted" = false AND "title" ILIKE '%Istighfar%' AND "subtitle" IS NULL;

UPDATE "Kalma" SET "subtitle" = 'Kalima-e-Radde Kufr',
  "transliteration" = 'Allahumma inni a''udhu bika min an ushrika bika shai''an wa ana a''lamu bihi, wa astaghfiruka lima la a''lamu bihi, tubtu ''anhu wa tabarra''tu minal kufri wash-shirki wal kidhbi wal ghibati wal bid''ati wan-namimati wal fawahishi wal buhtani wal ma''asi kulliha, wa aslamtu wa amantu wa aqulu la ilaha illallahu Muhammadur Rasulullah'
WHERE "deleted" = false AND "title" ILIKE '%Radde%' AND "subtitle" IS NULL;
