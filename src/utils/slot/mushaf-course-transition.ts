import db from "../../db";
import {
  capturePatternSlots,
  PreparedFlowiseTransition,
} from "./flowise-course-transition";

/**
 * Subjects whose course sequence ends with the Mushaf: the "Quran" subject
 * (Beginner Arabic Qaida -> Understanding Tajweed -> Mushaf). Comma separated
 * subject ids in MUSHAF_AFTER_SUBJECT_IDS override the default.
 */
const mushafAfterSubjectIds = () =>
  (process.env.MUSHAF_AFTER_SUBJECT_IDS ?? "1")
    .split(",")
    .map((id) => Number(id.trim()))
    .filter((id) => Number.isInteger(id) && id > 0);

/**
 * Single courses (outside any sequence) whose students move on to the Mushaf once
 * they complete them: "Quran Recitation" (course 3). Comma separated course ids in
 * MUSHAF_AFTER_COURSE_IDS override the default.
 */
const mushafAfterCourseIds = () =>
  (process.env.MUSHAF_AFTER_COURSE_IDS ?? "3")
    .split(",")
    .map((id) => Number(id.trim()))
    .filter((id) => Number.isInteger(id) && id > 0);

/**
 * The Mushaf follows a listed course (Quran Recitation), or the last course of a
 * listed subject's sequence (Understanding Tajweed). `atSequenceEnd`: the Flowise
 * transition found no next course in the sequence.
 */
const movesToMushaf = async (courseId: number, atSequenceEnd: boolean) => {
  if (mushafAfterCourseIds().includes(+courseId)) return true;
  if (!atSequenceEnd) return false;
  const course = await db.course.findFirst({
    where: { id: +courseId, deleted: false },
    select: { subjectId: true },
  });
  return !!course?.subjectId && mushafAfterSubjectIds().includes(course.subjectId);
};

/**
 * Like prepareNextFlowiseCourse, but the student moves on to the Mushaf instead of
 * a next course: the teacher gets the Mushaf (Teacher.mushafId) if they have none,
 * and the student is enrolled in it. Captures the completed course's weekly classes
 * so createNextFlowiseCourseSlots can rebuild them as Mushaf classes. Both writes
 * are idempotent. Never throws: a failure must not fail the completed lesson.
 *
 * For a course listed in MUSHAF_AFTER_COURSE_IDS (Quran Recitation), or the LAST
 * course of a subject listed in MUSHAF_AFTER_SUBJECT_IDS (atSequenceEnd: the Flowise
 * transition found no next course), so the Mushaf always follows whichever course
 * ends that sequence, even if courses are added or reordered.
 *
 * Returns null when the course does not move on to the Mushaf.
 */
export const prepareMushafAfterCourse = async ({
  courseId,
  teacherId,
  studentId,
  completedSlotStart,
  atSequenceEnd,
}: {
  courseId: number;
  teacherId: number | null | undefined;
  studentId: number;
  completedSlotStart: Date | string | null | undefined;
  atSequenceEnd: boolean;
}): Promise<PreparedFlowiseTransition | null> => {
  try {
    if (!(await movesToMushaf(courseId, atSequenceEnd))) return null;
    if (!teacherId) return { shouldTransition: false, reason: "NO_TEACHER" };
    if (!completedSlotStart) {
      return { shouldTransition: false, reason: "NO_COMPLETED_SLOT" };
    }

    const mushaf = await db.mushaf.findFirst({
      where: { deleted: false },
      orderBy: { id: "asc" },
      select: { id: true, title: true },
    });
    if (!mushaf) return { shouldTransition: false, reason: "NO_MUSHAF" };

    // a teacher teaches one Mushaf; never take them off another one
    const teacher = await db.teacher.findUnique({
      where: { id: teacherId },
      select: { mushafId: true },
    });
    if (teacher?.mushafId && teacher.mushafId !== mushaf.id) {
      return { shouldTransition: false, reason: "TEACHER_HAS_OTHER_MUSHAF" };
    }

    // read before stopOrDeleteOldSlots() soft deletes them
    const patternSlots = await capturePatternSlots({
      courseId: +courseId,
      teacherId,
      studentId,
      completedSlotStart,
    });

    let courseAssignedToTeacher = false;
    if (!teacher?.mushafId) {
      await db.teacher.update({
        where: { id: teacherId },
        data: { Mushaf: { connect: { id: mushaf.id } } },
      });
      courseAssignedToTeacher = true;
    }

    // reused if the student is already enrolled in the Mushaf (with any teacher),
    // so a repeat run or a manual enrolment cannot enrol them twice
    let enrollment = await db.courseEnrollment.findFirst({
      where: { deleted: false, mushafId: mushaf.id, studentId },
      select: { id: true },
      orderBy: { createdAt: "desc" },
    });

    let enrollmentCreated = false;
    if (!enrollment) {
      enrollment = await db.courseEnrollment.create({
        data: {
          Mushaf: { connect: { id: mushaf.id } },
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
      nextMushaf: { id: mushaf.id, title: mushaf.title ?? "Mushaf" },
      enrollmentId: enrollment.id,
      enrollmentCreated,
      courseAssignedToTeacher,
      patternSlots,
      teacherId,
      studentId,
    };
  } catch (error) {
    console.error("[mushaf-transition] prepare failed:", error);
    return { shouldTransition: false, reason: "ERROR" };
  }
};
