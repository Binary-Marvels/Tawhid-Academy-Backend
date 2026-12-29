import { UserRole } from "@prisma/client";
import db from "../../db";

// The student of a Mushaf session. Returns null when the slot is not a Mushaf session:
// only those may save duas / kalmas without a lesson attempt.
export const getMushafSessionStudent = async (slotId: number) => {
  const slot = await db.slot.findFirst({
    where: {
      id: slotId,
      deleted: false,
      mushafId: { not: null },
      slotType: { not: "DEMO" },
    },
    select: {
      User: {
        where: { role: UserRole.STUDENT },
        select: { Student: { select: { id: true } } },
      },
    },
  });

  return slot?.User?.[0]?.Student ?? null;
};
