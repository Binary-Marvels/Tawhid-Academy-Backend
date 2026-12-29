import db from "../../db";
import { acquireLock, releaseLock } from "../redis/lock";
import { finalizeCourseCompletion } from "./finalize-course-completion";
import { findUnfinishedCourseLessonIds } from "../course/unfinished-lessons";

/**
 * Finishes a course whose last lesson was completed but whose completion step
 * never ran.
 *
 * That happened when the course's unit order still held a stale entry (for
 * example a unit that was deleted or moved to another course): completing the
 * real last lesson found a "next" unit, so the enrolment was never marked
 * completed and the next course never started. The student then showed up on
 * the dashboard with no start-session button.
 *
 * It is deliberately conservative, because it writes production data:
 *   - only for a Flowise course that has a next course,
 *   - only runs for a REGULAR class that has just been looked up for this
 *     exact teacher + student + course enrolment,
 *   - only when every lesson of the course (counting only units that are still
 *     linked to it and not deleted) is completed or skipped,
 *   - only when a class that was actually taught exists to continue from,
 *   - idempotent and locked, so repeated or concurrent calls do nothing extra,
 *   - never throws: a failure here must not break the page that triggered it.
 *
 * Set AUTO_COURSE_COMPLETION=false to switch it off.
 */
const inFlight = new Map<number, Promise<any>>();

/**
 * Only Flowise courses that have a next course are ever healed. Courses outside
 * that flow are left exactly as they are, because completing them would end
 * their weekly classes and nobody asked for that.
 */
export const hasNextFlowiseCourse = async (courseId: number) => {
  const course = await db.course.findFirst({
    where: { id: courseId, deleted: false },
    select: {
      Subject: { select: { id: true, type: true } },
      CourseSequence: { select: { sequence: true, deleted: true } },
    },
  });

  if (
    course?.Subject?.type !== "FLOWISE" ||
    course?.CourseSequence?.deleted ||
    course?.CourseSequence?.sequence === undefined ||
    course?.CourseSequence?.sequence === null
  ) {
    return false;
  }

  const next = await db.course.findFirst({
    where: {
      deleted: false,
      subjectId: course.Subject.id,
      CourseSequence: {
        deleted: false,
        sequence: { gt: course.CourseSequence.sequence },
      },
    },
    select: { id: true },
  });

  return !!next;
};

export const healFinishedCourseEnrollment = async ({
  enrollmentId,
  actionBy,
}: {
  enrollmentId: number;
  actionBy: number;
}) => {
  if (process.env.AUTO_COURSE_COMPLETION === "false") {
    return { healed: false, reason: "DISABLED" as const };
  }

  const running = inFlight.get(enrollmentId);
  if (running) return running;

  const job = run({ enrollmentId, actionBy }).finally(() =>
    inFlight.delete(enrollmentId),
  );
  inFlight.set(enrollmentId, job);
  return job;
};

const run = async ({
  enrollmentId,
  actionBy,
}: {
  enrollmentId: number;
  actionBy: number;
}) => {
  let lockKey: string | null = null;
  let lockValue: string | null = null;

  try {
    lockKey = `course-heal:${enrollmentId}`;
    lockValue = await acquireLock(lockKey);
    if (!lockValue) return { healed: false, reason: "LOCKED" as const };

    // Re-read inside the lock so a finished run is never repeated.
    const enrollment = await db.courseEnrollment.findFirst({
      where: {
        id: enrollmentId,
        deleted: false,
        isCompleted: false,
        isSkipped: false,
      },
      select: {
        id: true,
        courseId: true,
        studentId: true,
        teacherId: true,
        Course: { select: { title: true } },
        Teacher: { select: { userId: true } },
        Student: { select: { userId: true, firstName: true, lastName: true } },
      },
    });

    if (!enrollment?.courseId || !enrollment.teacherId) {
      return { healed: false, reason: "NOT_ELIGIBLE" as const };
    }

    if (!(await hasNextFlowiseCourse(enrollment.courseId))) {
      return { healed: false, reason: "NO_NEXT_FLOWISE_COURSE" as const };
    }

    // Same definition of "finished" as completing a lesson uses.
    const unfinished = await findUnfinishedCourseLessonIds({
      enrollmentId: enrollment.id,
      courseId: enrollment.courseId,
    });
    if (unfinished === null) {
      return { healed: false, reason: "NO_LESSONS" as const };
    }
    if (unfinished.length > 0) {
      return { healed: false, reason: "NOT_FINISHED" as const };
    }

    // The last class actually taught, which the old repeat pattern is ended at
    // and the next course continues from. Without one, do nothing.
    const completedSlot = await db.slot.findFirst({
      where: {
        deleted: false,
        isParent: false,
        courseId: enrollment.courseId,
        status: "COMPLETE",
        AND: [
          { User: { some: { id: enrollment.Student?.userId } } },
          {
            OR: [
              { User: { some: { id: enrollment.Teacher?.userId } } },
              // the course can also have been finished in a cover-up class
              { slotType: "COVER_UP" },
            ],
          },
        ],
      },
      orderBy: { addTimeStart: "desc" },
      select: { id: true, addTimeStart: true, addTimeEnd: true },
    });
    if (!completedSlot) {
      return { healed: false, reason: "NO_COMPLETED_CLASS" as const };
    }

    const studentName =
      `${enrollment.Student?.firstName || ""} ${enrollment.Student?.lastName || ""}`.trim();

    const result = await finalizeCourseCompletion({
      enrollment: {
        id: enrollment.id,
        teacherId: enrollment.teacherId,
        studentId: enrollment.studentId,
      },
      courseId: enrollment.courseId,
      actionBy,
      completedSlot,
      // The last class may be weeks old; never create classes in the past.
      notBefore: new Date(),
      description: `Course "${enrollment.Course?.title}" marked as completed automatically for student (${studentName}): every lesson was already done but the course had not been completed.`,
    });

    return { healed: true as const, ...result };
  } catch (error) {
    console.error("[heal-finished-course] failed:", error);
    return { healed: false, reason: "ERROR" as const };
  } finally {
    if (lockKey && lockValue) await releaseLock(lockKey, lockValue);
  }
};
