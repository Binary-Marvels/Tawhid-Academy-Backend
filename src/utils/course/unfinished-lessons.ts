import db from "../../db";

/**
 * Lessons of a course that this enrolment has not finished yet.
 *
 * A lesson counts as finished when the enrolment has an attempt on it that is
 * completed or skipped. Only lessons the course really has right now are
 * counted: not deleted, in a unit that is not deleted, still linked to the
 * course and still in the course's unit order.
 *
 * Returns null when the course has no lessons at all, so callers never treat
 * an empty (or misconfigured) course as finished.
 */
export const findUnfinishedCourseLessonIds = async ({
  enrollmentId,
  courseId,
}: {
  enrollmentId: number;
  courseId: number;
}): Promise<number[] | null> => {
  const lessonSequences = await db.lessonSequence.findMany({
    where: {
      deleted: false,
      Lesson: { deleted: false },
      Unit: {
        deleted: false,
        Course: { some: { id: courseId } },
        UnitSequence: { some: { courseId, deleted: false } },
      },
    },
    select: { lessonId: true },
  });

  const lessonIds = [...new Set(lessonSequences.map((l) => l.lessonId))];
  if (lessonIds.length === 0) return null;

  const finished = await db.lessonAttempt.findMany({
    where: {
      courseEnrollmentId: enrollmentId,
      deleted: false,
      lessonId: { in: lessonIds },
      OR: [{ isCompleted: true }, { isSkipped: true }],
    },
    select: { lessonId: true },
  });
  const done = new Set(finished.map((a) => a.lessonId));

  return lessonIds.filter((id) => !done.has(id));
};
