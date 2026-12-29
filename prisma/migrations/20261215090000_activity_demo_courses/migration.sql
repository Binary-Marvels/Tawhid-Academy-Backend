-- CreateTable
CREATE TABLE "_ActivityToDemoCourse" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "_ActivityToDemoCourse_AB_unique" ON "_ActivityToDemoCourse"("A", "B");

-- CreateIndex
CREATE INDEX "_ActivityToDemoCourse_B_index" ON "_ActivityToDemoCourse"("B");

-- AddForeignKey
ALTER TABLE "_ActivityToDemoCourse" ADD CONSTRAINT "_ActivityToDemoCourse_A_fkey" FOREIGN KEY ("A") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ActivityToDemoCourse" ADD CONSTRAINT "_ActivityToDemoCourse_B_fkey" FOREIGN KEY ("B") REFERENCES "DemoCourse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

