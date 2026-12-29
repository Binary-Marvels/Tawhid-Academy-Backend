import moment from "moment-timezone";
import db from "../../db";
import { SlotHistoryAction, SlotStatus } from "@prisma/client";
import {
  AUTO_CREATED_SLOT_DESCRIPTION_PREFIX,
  nextOccurrenceInTimezone,
} from "./flowise-course-transition";

/**
 * Repairs weekly classes the "next Flowise course" flow created an hour off.
 *
 * Before nextOccurrenceInTimezone() existed, the new course's slots reused the
 * previous series' stored UTC time. When the clocks changed between the two
 * (e.g. UK summer time -> winter time) they ended up an hour early and sat on
 * top of the teacher's "not available" time.
 *
 * Deliberately conservative, because it writes live schedules. A slot is only
 * touched when ALL of these hold:
 *   - it was created automatically (its history says so) and nobody has edited
 *     it since (no other history entry),
 *   - it is an unstarted weekly series: SCHEDULED, in the future, no classes
 *     under it, no end date,
 *   - the series it continues can be found (same people, an earlier course,
 *     same weekday and same stored UTC time, which is exactly what the old
 *     calculation copied), and
 *   - the correct local time differs from the slot's by exactly one hour.
 * Idempotent: once corrected, the slot matches and is never touched again.
 * Never throws. Set AUTO_SLOT_TIME_REPAIR=false to switch it off.
 */
const HOUR_MS = 60 * 60 * 1000;

const minutesOfDay = (d: Date) => d.getUTCHours() * 60 + d.getUTCMinutes();
const sameUtcDay = (a: Date, b: Date) =>
  a.toISOString().slice(0, 10) === b.toISOString().slice(0, 10);

const userKey = (users: { id: number }[]) =>
  users
    .map((u) => u.id)
    .sort((a, b) => a - b)
    .join(",");

export const repairAutoCreatedSlotTimes = async () => {
  if (process.env.AUTO_SLOT_TIME_REPAIR === "false") return { fixed: 0 };

  let fixed = 0;
  try {
    const candidates = await db.slot.findMany({
      where: {
        deleted: false,
        isParent: true,
        parentId: null,
        repeat: "Weekly",
        rRuleEnd: null,
        status: SlotStatus.SCHEDULED,
        // Not yet far in the past; a series whose first class is this week and
        // has nothing recorded under it is still safe to correct.
        addTimeStart: { gt: new Date(Date.now() - 14 * 24 * HOUR_MS) },
        Children: { none: {} },
        History: {
          some: {
            action: SlotHistoryAction.SLOT_CREATED,
            description: { startsWith: AUTO_CREATED_SLOT_DESCRIPTION_PREFIX },
          },
        },
      },
      select: {
        id: true,
        courseId: true,
        timezone: true,
        createdAt: true,
        addDate: true,
        addTimeStart: true,
        addTimeEnd: true,
        User: { select: { id: true } },
        History: { select: { action: true, description: true, userId: true } },
      },
    });

    for (const slot of candidates) {
      try {
        // Untouched since it was created automatically.
        const onlyAutomatic = slot.History.every((h) =>
          h.description?.startsWith(AUTO_CREATED_SLOT_DESCRIPTION_PREFIX),
        );
        if (!onlyAutomatic || !slot.courseId || !slot.timezone) continue;
        if (!moment.tz.zone(slot.timezone)) continue;

        const people = userKey(slot.User);
        const startWeekday = slot.addTimeStart.getUTCDay();
        const startMinutes = minutesOfDay(slot.addTimeStart);

        const earlier = await db.slot.findMany({
          where: {
            isParent: true,
            parentId: null,
            repeat: "Weekly",
            timezone: slot.timezone,
            courseId: { not: slot.courseId },
            createdAt: { lt: slot.createdAt },
            addTimeStart: { lt: slot.addTimeStart },
            // Everyone on this slot is on the earlier series too (exact match
            // is checked below); indexed lookups instead of a full scan.
            AND: slot.User.map((u) => ({ User: { some: { id: u.id } } })),
          },
          orderBy: { createdAt: "desc" },
          take: 200,
          select: {
            id: true,
            repeat: true,
            timezone: true,
            addDate: true,
            addTimeStart: true,
            addTimeEnd: true,
            User: { select: { id: true } },
          },
        });

        const pattern = earlier.find(
          (p) =>
            userKey(p.User) === people &&
            p.addTimeStart.getUTCDay() === startWeekday &&
            minutesOfDay(p.addTimeStart) === startMinutes,
        );
        if (!pattern) continue;

        const expected = nextOccurrenceInTimezone({
          pattern,
          after: new Date(slot.addTimeStart.getTime() - 3.5 * 24 * HOUR_MS),
        });
        if (!expected) continue;

        const delta = expected.start.getTime() - slot.addTimeStart.getTime();
        if (Math.abs(delta) !== HOUR_MS) continue;
        if (!sameUtcDay(expected.start, slot.addTimeStart)) continue;
        if (!sameUtcDay(expected.addTimeEnd, slot.addTimeEnd)) continue;

        const startInMin = minutesOfDay(expected.start);
        const endInMin = minutesOfDay(expected.addTimeEnd);
        const local = (d: Date) =>
          moment.tz(d, slot.timezone as string).format("ddd HH:mm");

        await db.$transaction([
          db.slot.update({
            where: { id: slot.id },
            data: {
              addTimeStart: expected.start,
              addTimeEnd: expected.addTimeEnd,
              addDate: expected.addDate,
              timeStartInMin: startInMin,
              timeEndInMin: endInMin,
            },
          }),
          db.slotTimeInfo.updateMany({
            where: { slotId: slot.id, deleted: false },
            data: { startTime: startInMin, endTime: endInMin },
          }),
          db.slotHistory.create({
            data: {
              action: SlotHistoryAction.SLOT_UPDATED,
              description: `${AUTO_CREATED_SLOT_DESCRIPTION_PREFIX}: start time corrected from ${local(slot.addTimeStart)} to ${local(expected.start)} (${slot.timezone}) after a clock change.`,
              slotId: slot.id,
              userId: slot.History.find((h) => h.userId)?.userId as number,
            },
          }),
        ]);
        fixed += 1;
      } catch (error) {
        console.error(`[repair-auto-slot-times] slot ${slot.id} failed:`, error);
      }
    }

    if (fixed > 0) console.log(`[repair-auto-slot-times] corrected ${fixed} slot(s)`);
  } catch (error) {
    console.error("[repair-auto-slot-times] failed:", error);
  }
  return { fixed };
};
