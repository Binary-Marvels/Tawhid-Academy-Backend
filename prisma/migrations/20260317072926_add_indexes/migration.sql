-- CreateIndex
CREATE INDEX "Slot_addTimeStart_rRuleEnd_idx" ON "Slot"("addTimeStart", "rRuleEnd");

-- CreateIndex
CREATE INDEX "Slot_deleted_addTimeStart_idx" ON "Slot"("deleted", "addTimeStart");

-- CreateIndex
CREATE INDEX "Slot_courseId_addTimeStart_idx" ON "Slot"("courseId", "addTimeStart");
