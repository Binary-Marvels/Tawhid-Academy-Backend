import db from "../../db";

/**
 * Is this teacher involved in the quiz attempt?
 *
 * A quiz attempt is created when the lesson is started and is tied to the teacher
 * who started it, but the teacher who sits the quiz is not always that same one:
 * a cover-up teacher, a teacher the student was transferred to, or a lesson that
 * was started in an earlier class. Comparing only the attempt's own teacher (or
 * only the enrolment's teacher) turned those perfectly valid attempts into
 * "Quiz attempt not found". The teacher counts as involved when they are any of:
 *   - the teacher saved on the quiz attempt or on its lesson attempt,
 *   - the cover-up teacher of the lesson attempt,
 *   - the enrolment's teacher,
 *   - a participant of a class the lesson attempt was taught in.
 */
export const teacherCanAccessQuizAttempt = async ({
  quizAttemptId,
  teacherId,
  userId,
}: {
  quizAttemptId: number;
  teacherId?: number | null;
  userId?: number | null;
}): Promise<boolean> => {
  if (!quizAttemptId || Number.isNaN(quizAttemptId)) return false;
  if (!teacherId && !userId) return false;

  const attempt = await db.quizAttempt.findUnique({
    where: { id: quizAttemptId },
    select: {
      teacherId: true,
      LessonAttempt: {
        select: {
          teacherId: true,
          coverUpTeacherId: true,
          CourseEnrollment: { select: { teacherId: true } },
          Slot: {
            where: { deleted: false },
            select: { User: { select: { id: true } } },
          },
        },
      },
    },
  });

  if (!attempt) return false;

  const la = attempt.LessonAttempt;
  if (teacherId) {
    if (attempt.teacherId === teacherId) return true;
    if (la?.teacherId === teacherId) return true;
    if (la?.coverUpTeacherId === teacherId) return true;
    if (la?.CourseEnrollment?.teacherId === teacherId) return true;
  }
  if (userId && la?.Slot?.some((slot) => slot.User.some((u) => u.id === userId))) {
    return true;
  }

  return false;
};
