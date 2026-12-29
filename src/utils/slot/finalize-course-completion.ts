import db from "../../db";
import { LmsLogAction, LmsLogEntityType } from "@prisma/client";
import { createLmsLog } from "../../services/lmsLog.service";
import { stopOrDeleteOldSlots } from "./lastOccurrence.utis";
import {
  createNextFlowiseCourseSlots,
  prepareNextFlowiseCourse,
} from "./flowise-course-transition";
import { prepareMushafAfterCourse } from "./mushaf-course-transition";

/**
 * Everything that happens once the last lesson of a course is done: mark the
 * enrolment completed, break the old repeat pattern and, for Flowise subjects,
 * enrol the student in the next course and rebuild the same weekly slots. After
 * the last course of the Quran sequence (Understanding Tajweed), and after Quran
 * Recitation, the student moves on to the Mushaf the same way.
 *
 * Shared by completeLesson (teacher completes the last lesson) and the repair
 * script for students whose course never completed.
 */
export const finalizeCourseCompletion = async ({
  enrollment,
  courseId,
  actionBy,
  completedSlot,
  description,
  notBefore,
}: {
  enrollment: { id: number; teacherId?: number | null; studentId: number };
  courseId: number;
  actionBy: number;
  completedSlot: {
    id: number;
    addTimeStart: Date | string;
    addTimeEnd: Date | string;
  } | null;
  description: string;
  /** Passed through: the new course's classes never start before this. */
  notBefore?: Date;
}) => {
  await db.courseEnrollment.update({
    where: { id: +enrollment.id },
    data: { isCompleted: true, completeAt: new Date() },
  });

  await createLmsLog({
    entityType: LmsLogEntityType.COURSE_ENROLLMENT,
    entityId: enrollment.id,
    action: LmsLogAction.COURSE_COMPLETED,
    actionBy: +actionBy,
    description,
  });

  // Flowise: assign + enroll the next course in the sequence; at the end of the
  // Quran sequence, and after Quran Recitation (no sequence), move on to the
  // Mushaf instead. Both before the current
  // recurrence is broken, because the pattern slots we copy from are soft
  // deleted by stopOrDeleteOldSlots below.
  const transitionArgs = {
    courseId: +courseId,
    teacherId: enrollment.teacherId,
    studentId: enrollment.studentId,
    completedSlotStart: completedSlot?.addTimeStart,
  };
  const flowiseTransition = await prepareNextFlowiseCourse(transitionArgs);
  // NO_NEXT_COURSE: end of a Flowise sequence; NOT_FLOWISE: a course outside any
  // sequence (Quran Recitation). A real next course always wins over the Mushaf.
  const preparedTransition =
    flowiseTransition.reason === "NO_NEXT_COURSE" ||
    flowiseTransition.reason === "NOT_FLOWISE"
      ? ((await prepareMushafAfterCourse({
          ...transitionArgs,
          atSequenceEnd: flowiseTransition.reason === "NO_NEXT_COURSE",
        })) ?? flowiseTransition)
      : flowiseTransition;

  await stopOrDeleteOldSlots({
    courseId,
    studentId: enrollment.studentId,
    teacherId: enrollment.teacherId && enrollment.teacherId,
    slotId: completedSlot?.id as number,
    endDate: completedSlot?.addTimeEnd,
    startDate: completedSlot?.addTimeStart,
  });

  // Rebuild the same repeat pattern against the next course, starting at the
  // first occurrence after the slot the course was completed in.
  if (preparedTransition?.shouldTransition && completedSlot) {
    const transitionResult = await createNextFlowiseCourseSlots({
      prepared: preparedTransition,
      completedSlot,
      actionBy: +actionBy,
      notBefore,
    });

    return {
      transitioned: true as const,
      // the Mushaf reads as the next course in the "assigned as the next course" message
      nextCourse: preparedTransition?.nextCourse ?? preparedTransition?.nextMushaf,
      createdSlots: transitionResult?.createdSlots ?? 0,
    };
  }

  return { transitioned: false as const };
};
