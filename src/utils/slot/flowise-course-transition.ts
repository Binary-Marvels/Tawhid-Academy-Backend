import { RRule } from "rrule";
import moment from "moment-timezone";
import db from "../../db";
import { LogAction, SlotHistoryAction, SlotStatus } from "@prisma/client";
import { createlogOperation } from "../../services/logOperation/logOperation";

/**
 * FLOWISE automatic next-course transition.
 *
 * Split into two steps on purpose, because ordering matters:
 *
 *   1. prepareNextFlowiseCourse()  - reads the current recurrence pattern and
 *                                    creates the next enrollment / teacher
 *                                    assignment. MUST run before the old
 *                                    recurrence is broken, otherwise the parent
 *                                    slots it reads from are already soft
 *                                    deleted by stopOrDeleteOldSlots().
 *   2. (caller runs stopOrDeleteOldSlots() - unchanged existing behaviour)
 *   3. createNextFlowiseCourseSlots() - materialises the new course's slots
 *                                    from the pattern captured in step 1.
 *
 * Neither function throws: a failure here must never fail the lesson that the
 * teacher just completed. Both report what happened through their return value.
 */

// Mirrors the SCHEDULED entry of statusColors in controllers/slot/create-slot.ts.
// New slots are always born SCHEDULED, so the colours are fixed rather than
// copied from the (possibly COMPLETE) pattern slot.
const SCHEDULED_COLORS = {
  borderColor: "rgb(136,51,255)",
  backgroundColor: "rgba(136,51,255,0.05)",
};

/**
 * Text every automatically created slot's history entry starts with. The history
 * screen matches on it to show "System" instead of the teacher whose lesson
 * triggered the creation (the entry has to carry some user).
 */
export const AUTO_CREATED_SLOT_DESCRIPTION_PREFIX = "Slot auto-created";

const repeatToFreq = (repeat: string | null | undefined) => {
  if (repeat === "Weekly") return RRule.WEEKLY;
  if (repeat === "Yearly") return RRule.YEARLY;
  if (repeat === "Monthly") return RRule.MONTHLY;
  if (repeat === "Daily") return RRule.DAILY;
  return undefined;
};

/**
 * First occurrence of `dtstart`'s recurrence that falls strictly after `after`.
 * Used instead of findNextOccurrence() because we need the next slot relative to
 * the completed lesson, not relative to when the recurrence originally began.
 */
const nextOccurrenceAfter = ({
  dtstart,
  freq,
  after,
}: {
  dtstart: Date;
  freq: number;
  after: Date;
}) => {
  const rule = new RRule({
    freq,
    dtstart: new Date(dtstart),
    interval: 1,
  });

  return rule.after(new Date(after), false);
};

const repeatToUnit = (repeat: string | null | undefined) => {
  if (repeat === "Weekly") return "weeks" as const;
  if (repeat === "Yearly") return "years" as const;
  if (repeat === "Monthly") return "months" as const;
  if (repeat === "Daily") return "days" as const;
  return undefined;
};

/**
 * The same weekly class, kept at the same local clock time of the slot's
 * timezone.
 *
 * Slots are stored in UTC. A series created in summer time (e.g. 16:30 in
 * London = 15:30 UTC) must still be at 16:30 London time after the clocks go
 * back, which is 16:30 UTC. Adding whole weeks to the stored UTC time kept
 * 15:30 UTC, so the next course's classes started an hour early, on top of the
 * teacher's "not available" time, whenever the clocks had changed in between.
 *
 * Returns null when the timezone is unknown so the caller can fall back to the
 * previous behaviour.
 */
export const nextOccurrenceInTimezone = ({
  pattern,
  after,
}: {
  pattern: any;
  after: Date;
}) => {
  const unit = repeatToUnit(pattern?.repeat);
  const timezone = pattern?.timezone;
  if (!unit || !timezone || !moment.tz.zone(timezone)) return null;

  const first = moment.tz(pattern?.addTimeStart, timezone);
  const stepMs = unit === "weeks" ? 7 * 864e5 : unit === "days" ? 864e5 : 28 * 864e5;
  let n = Math.max(0, Math.floor((after.getTime() - first.valueOf()) / stepMs) - 1);

  let start = first.clone().add(n, unit);
  // At most a few steps either side of the estimate (month/year lengths vary).
  while (start.valueOf() <= after.getTime()) {
    n += 1;
    start = first.clone().add(n, unit);
  }

  const shift = (value: any) =>
    moment.tz(value, timezone).add(n, unit).toDate();

  return {
    start: start.toDate(),
    addTimeEnd: shift(pattern?.addTimeEnd),
    addDate: shift(pattern?.addDate),
  };
};

/**
 * The completed course's recurring parent slots between this teacher and student,
 * read BEFORE the recurrence is broken (stopOrDeleteOldSlots soft deletes them).
 * Shared by the Flowise and the Mushaf transitions.
 */
export const capturePatternSlots = async ({
  courseId,
  teacherId,
  studentId,
  completedSlotStart,
}: {
  courseId: number;
  teacherId: number;
  studentId: number;
  completedSlotStart: Date | string;
}) => {
  return db.slot.findMany({
    where: {
      deleted: false,
      courseId: +courseId,
      parentId: null,
      repeat: { not: "no-repeat" },
      addTimeStart: { lte: new Date(completedSlotStart) },
      OR: [
        { rRuleEnd: null },
        { rRuleEnd: { gte: new Date(completedSlotStart) } },
      ],
      AND: [
        { User: { some: { deleted: false, Teacher: { id: teacherId } } } },
        { User: { some: { deleted: false, Student: { id: studentId } } } },
      ],
    },
    select: {
      id: true,
      addDate: true,
      addTimeStart: true,
      addTimeEnd: true,
      timeStartInMin: true,
      timeEndInMin: true,
      slotType: true,
      repeat: true,
      duration: true,
      timezone: true,
      zoomlink: true,
      SlotTimeInfo: { select: { startTime: true, endTime: true } },
      User: { select: { id: true } },
    },
    orderBy: { addTimeStart: "asc" },
  });
};

export type PreparedFlowiseTransition = {
  /** false = nothing to do; caller keeps its existing behaviour untouched. */
  shouldTransition: boolean;
  reason:
    | "NOT_FLOWISE"
    | "NO_COURSE_SEQUENCE"
    | "NO_NEXT_COURSE"
    | "NO_TEACHER"
    | "NO_COMPLETED_SLOT"
    | "ERROR"
    | "READY"
    | "NO_MUSHAF"
    | "TEACHER_HAS_OTHER_MUSHAF";
  nextCourse?: { id: number; title: string };
  /** Set instead of nextCourse when the student moves on to the Mushaf. */
  nextMushaf?: { id: number; title: string };
  enrollmentId?: number;
  enrollmentCreated?: boolean;
  courseAssignedToTeacher?: boolean;
  /** Parent recurring slots of the completed course, captured before the break. */
  patternSlots?: any[];
  teacherId?: number;
  studentId?: number;
};

/**
 * Steps 1 and 2 of the requirement: confirm the completed course is FLOWISE and
 * has a successor, then assign that successor to the teacher and enroll the
 * student. Both writes are idempotent.
 */
export const prepareNextFlowiseCourse = async ({
  courseId,
  teacherId,
  studentId,
  completedSlotStart,
}: {
  courseId: number;
  teacherId: number | null | undefined;
  studentId: number;
  /**
   * addTimeStart of the slot the lesson was completed in. This is the same
   * value stopOrDeleteOldSlots() receives as `startDate`, and it decides which
   * parents are an established recurrence rather than an unstarted future slot.
   */
  completedSlotStart: Date | string | null | undefined;
}): Promise<PreparedFlowiseTransition> => {
  try {
    if (!teacherId) {
      return { shouldTransition: false, reason: "NO_TEACHER" };
    }

    if (!completedSlotStart) {
      // Without the completed slot there is no anchor to break at or build
      // from, so leave everything exactly as the pre-existing flow left it.
      return { shouldTransition: false, reason: "NO_COMPLETED_SLOT" };
    }

    const currentCourse = await db.course.findFirst({
      where: { id: +courseId, deleted: false },
      select: {
        id: true,
        title: true,
        Subject: { select: { id: true, type: true } },
        CourseSequence: { select: { sequence: true } },
      },
    });

    if (currentCourse?.Subject?.type !== "FLOWISE") {
      return { shouldTransition: false, reason: "NOT_FLOWISE" };
    }

    if (
      currentCourse?.CourseSequence?.sequence === undefined ||
      currentCourse?.CourseSequence?.sequence === null
    ) {
      return { shouldTransition: false, reason: "NO_COURSE_SEQUENCE" };
    }

    // Next course in the same subject's sequence.
    const nextCourse = await db.course.findFirst({
      where: {
        deleted: false,
        subjectId: currentCourse?.Subject?.id,
        CourseSequence: {
          deleted: false,
          sequence: { gt: currentCourse?.CourseSequence?.sequence },
        },
      },
      orderBy: { CourseSequence: { sequence: "asc" } },
      select: { id: true, title: true },
    });

    if (!nextCourse) {
      // Requirement 5: no successor, so the caller just breaks the recurrence
      // at the completed slot and nothing else happens.
      return { shouldTransition: false, reason: "NO_NEXT_COURSE" };
    }

    // Captured BEFORE the recurrence is broken - these rows are soft deleted by
    // stopOrDeleteOldSlots() and would be unreadable afterwards.
    //
    // Only parents that stopOrDeleteOldSlots() *truncates* are a real pattern:
    //   addTimeStart <= completedSlotStart -> rRuleEnd is set, recurrence has
    //                                         been running, carry it forward
    //   addTimeStart >  completedSlotStart -> deleted outright, it never
    //                                         started, so there is nothing to
    //                                         carry forward
    // Without the first filter an unstarted future slot gets copied onto the
    // next course on the wrong weekday, moments before the break deletes the
    // original. The rRuleEnd filter likewise keeps already-retired recurrences
    // from being resurrected.
    const patternSlots = await capturePatternSlots({
      courseId: +courseId,
      teacherId,
      studentId,
      completedSlotStart,
    });

    // Assign the next course to the teacher first, if it isn't already.
    const alreadyAssigned = await db.course.findFirst({
      where: {
        id: nextCourse?.id,
        deleted: false,
        Teacher: { some: { id: teacherId, deleted: false } },
      },
      select: { id: true },
    });

    let courseAssignedToTeacher = false;
    if (!alreadyAssigned) {
      await db.course.update({
        where: { id: nextCourse?.id },
        data: { Teacher: { connect: { id: teacherId } } },
      });
      courseAssignedToTeacher = true;
    }

    // Enrollment for the next course - reused if one already exists so a repeat
    // call (or the existing manual calendar flow) cannot double enroll.
    let enrollment = await db.courseEnrollment.findFirst({
      where: {
        deleted: false,
        courseId: nextCourse?.id,
        studentId,
        teacherId,
      },
      select: { id: true },
      orderBy: { createdAt: "desc" },
    });

    let enrollmentCreated = false;
    if (!enrollment) {
      enrollment = await db.courseEnrollment.create({
        data: {
          Course: { connect: { id: nextCourse?.id } },
          Student: { connect: { id: studentId } },
          Teacher: { connect: { id: teacherId } },
        },
        select: { id: true },
      });
      enrollmentCreated = true;
    }

    return {
      shouldTransition: true,
      reason: "READY",
      nextCourse,
      enrollmentId: enrollment?.id,
      enrollmentCreated,
      courseAssignedToTeacher,
      patternSlots,
      teacherId,
      studentId,
    };
  } catch (error) {
    console.error("[flowise-transition] prepare failed:", error);
    return { shouldTransition: false, reason: "ERROR" };
  }
};

/**
 * Step 4 of the requirement: recreate the completed course's recurrence against
 * the next course, starting at the first occurrence after the completed
 * lesson's slot. Runs after the old recurrence has been broken.
 */
export const createNextFlowiseCourseSlots = async ({
  prepared,
  completedSlot,
  actionBy,
  notBefore,
}: {
  prepared: PreparedFlowiseTransition;
  completedSlot: {
    addTimeStart: Date | string;
    addTimeEnd: Date | string;
  };
  actionBy: number;
  /**
   * Earliest moment the new course may start. Used when a course is completed
   * well after its last class (the automatic repair), so the new weekly classes
   * start from now instead of in the past.
   */
  notBefore?: Date;
}) => {
  try {
    const { nextCourse, nextMushaf, patternSlots, teacherId, studentId } =
      prepared;

    if (!prepared?.shouldTransition || (!nextCourse && !nextMushaf)) {
      return { createdSlots: 0 };
    }

    // the new classes belong to the next course, or to the Mushaf
    const target = nextMushaf
      ? {
          where: { mushafId: nextMushaf.id },
          connect: { Mushaf: { connect: { id: nextMushaf.id } } },
          label: `Mushaf "${nextMushaf.title ?? "Mushaf"}"`,
        }
      : {
          where: { courseId: nextCourse!.id },
          connect: { Course: { connect: { id: nextCourse!.id } } },
          label: `next Flowise course "${nextCourse!.title}"`,
        };

    if (!patternSlots?.length) {
      // Course had no recurring slots (ad-hoc scheduling only). The enrollment
      // still stands; there is simply no pattern to carry forward.
      return { createdSlots: 0 };
    }

    // Guard against a second run creating a duplicate set.
    const existingForNextCourse = await db.slot.count({
      where: {
        deleted: false,
        ...target.where,
        parentId: null,
        AND: [
          { User: { some: { deleted: false, Teacher: { id: teacherId } } } },
          { User: { some: { deleted: false, Student: { id: studentId } } } },
        ],
      },
    });

    if (existingForNextCourse > 0) {
      return { createdSlots: 0, skippedExisting: true };
    }

    const completedEnd = new Date(completedSlot?.addTimeEnd);
    const anchor =
      notBefore && notBefore.getTime() > completedEnd.getTime()
        ? notBefore
        : completedEnd;
    const createdSlotIds: number[] = [];

    for (const pattern of patternSlots) {
      const freq = repeatToFreq(pattern?.repeat);
      if (freq === undefined) continue;

      let start: Date | null | undefined;
      let addTimeEnd: Date;
      let addDate: Date;

      const local = nextOccurrenceInTimezone({ pattern, after: anchor });
      if (local) {
        ({ start, addTimeEnd, addDate } = local);
      } else {
        start = nextOccurrenceAfter({
          dtstart: pattern?.addTimeStart,
          freq,
          after: anchor,
        });

        if (!start) continue;

        // Shift the whole slot by one delta so duration and the addDate/addTime
        // relationship are preserved exactly as the previous course had them.
        const offsetMs =
          start.getTime() - new Date(pattern?.addTimeStart).getTime();

        addTimeEnd = new Date(
          new Date(pattern?.addTimeEnd).getTime() + offsetMs,
        );
        addDate = new Date(new Date(pattern?.addDate).getTime() + offsetMs);
      }

      if (!start) continue;

      const created = await db.slot.create({
        data: {
          addDate,
          addTimeStart: start,
          addTimeEnd,
          timeStartInMin: pattern?.timeStartInMin,
          timeEndInMin: pattern?.timeEndInMin,
          slotType: pattern?.slotType,
          status: SlotStatus.SCHEDULED,
          repeat: pattern?.repeat,
          duration: pattern?.duration,
          timezone: pattern?.timezone,
          zoomlink: pattern?.zoomlink,
          isParent: true,
          ...SCHEDULED_COLORS,
          ...(pattern?.SlotTimeInfo?.length > 0 && {
            SlotTimeInfo: {
              createMany: {
                data: pattern?.SlotTimeInfo?.map((info: any) => ({
                  startTime: info?.startTime,
                  endTime: info?.endTime,
                })),
              },
            },
          }),
          ...target.connect,
          User: {
            connect: pattern?.User?.map((user: any) => ({ id: user?.id })),
          },
        },
        select: { id: true },
      });

      createdSlotIds.push(created?.id);

      await db.slotHistory.create({
        data: {
          action: SlotHistoryAction.SLOT_CREATED,
          description: `${AUTO_CREATED_SLOT_DESCRIPTION_PREFIX} for ${target.label} after the previous course was completed.`,
          slotId: created?.id,
          userId: +actionBy,
        },
      });
    }

    if (createdSlotIds?.length > 0) {
      await createlogOperation({
        action: LogAction.SLOT_CREATED,
        description: `<p>${createdSlotIds.length} slot(s) auto-created for the ${target.label} using the previous course's repeat pattern.</p>`,
        actionBy: +actionBy,
      });
    }

    return { createdSlots: createdSlotIds?.length ?? 0, createdSlotIds };
  } catch (error) {
    console.error("[flowise-transition] slot creation failed:", error);
    return { createdSlots: 0, failed: true };
  }
};
