import { Prisma } from "@prisma/client";
import db from "../../db";

type Tx = Prisma.TransactionClient | typeof db;

// Lesson progress lives on the course enrollment, and an enrollment belongs to
// one teacher. When a student moves to a new teacher, the old enrollment is
// removed and a new, empty one is made, so the student lost their progress and
// the earlier lessons had to be marked as skipped. These helpers move the
// lesson attempts (with their quizzes, activities and notes) to the new
// enrollment, but only while the new one has no progress of its own.

const hasProgress = async (tx: Tx, courseEnrollmentId: number) =>
  !!(await tx.lessonAttempt.findFirst({
    where: { courseEnrollmentId, deleted: false },
    select: { id: true },
  }));

export const moveCourseProgress = async ({
  tx,
  fromEnrollmentId,
  toEnrollmentId,
}: {
  tx: Tx;
  fromEnrollmentId: number;
  toEnrollmentId: number;
}) => {
  if (!fromEnrollmentId || !toEnrollmentId) return 0;
  if (fromEnrollmentId === toEnrollmentId) return 0;
  if (await hasProgress(tx, toEnrollmentId)) return 0;
  if (!(await hasProgress(tx, fromEnrollmentId))) return 0;

  // lessons keep the teacher who taught them, so the new teacher's view can
  // show they were taught by the previous teacher; a few older lessons never
  // recorded one, and those take the previous enrollment's teacher
  const from = await tx.courseEnrollment.findUnique({
    where: { id: fromEnrollmentId },
    select: { teacherId: true },
  });
  if (from?.teacherId) {
    await tx.lessonAttempt.updateMany({
      where: {
        courseEnrollmentId: fromEnrollmentId,
        teacherId: null,
        isSkipped: false,
      },
      data: { teacherId: from.teacherId },
    });
  }

  const { count } = await tx.lessonAttempt.updateMany({
    where: { courseEnrollmentId: fromEnrollmentId },
    data: { courseEnrollmentId: toEnrollmentId },
  });
  return count;
};

// a course was just given to a new teacher: bring over the progress of the
// student's removed enrollment in that course
export const carryOverFromRemovedEnrollment = async ({
  tx,
  studentId,
  courseId,
  toEnrollmentId,
}: {
  tx: Tx;
  studentId: number;
  courseId: number;
  toEnrollmentId: number;
}) => {
  const removed = await tx.courseEnrollment.findFirst({
    where: {
      studentId,
      courseId,
      id: { not: toEnrollmentId },
      deleted: true,
      isSkipped: false,
      LessonAttempt: { some: { deleted: false } },
    },
    orderBy: { updatedAt: "desc" },
    select: { id: true },
  });
  if (!removed) return 0;

  return moveCourseProgress({
    tx,
    fromEnrollmentId: removed.id,
    toEnrollmentId,
  });
};

// an enrollment was just removed while the student already has the same course
// with another teacher: hand its progress to that one
export const carryOverToActiveEnrollment = async ({
  tx,
  studentId,
  courseId,
  fromEnrollmentId,
}: {
  tx: Tx;
  studentId: number;
  courseId: number;
  fromEnrollmentId: number;
}) => {
  const active = await tx.courseEnrollment.findFirst({
    where: {
      studentId,
      courseId,
      id: { not: fromEnrollmentId },
      deleted: false,
      isSkipped: false,
      isCompleted: false,
      LessonAttempt: { none: { deleted: false } },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  if (!active) return 0;

  return moveCourseProgress({
    tx,
    fromEnrollmentId,
    toEnrollmentId: active.id,
  });
};
