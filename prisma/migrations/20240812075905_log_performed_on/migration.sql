-- CreateTable
CREATE TABLE "_performedOn" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "_performedOn_AB_unique" ON "_performedOn"("A", "B");

-- CreateIndex
CREATE INDEX "_performedOn_B_index" ON "_performedOn"("B");

-- AddForeignKey
ALTER TABLE "_performedOn" ADD CONSTRAINT "_performedOn_A_fkey" FOREIGN KEY ("A") REFERENCES "Log"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_performedOn" ADD CONSTRAINT "_performedOn_B_fkey" FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
