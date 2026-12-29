import db from "../../db";

const calculateCourseProgress = async (enrollmentId: number) => {
  const enrollment = await db.courseEnrollment.findFirst({
    where: {
      id: enrollmentId, // or by student+course
      deleted: false,
    },
    include: {
      Course: {
        include: {
          Illustration: {
            where: { deleted: false },
            select: { id: true, url: true },
          },
          Unit: {
            // Deleted units were still contributing their lessons to the
            // denominator, which understated progress. getCourseProgress
            // already excludes them.
            where: { deleted: false },
            include: {
              Lesson: { where: { deleted: false }, select: { id: true } },
            },
          },
        },
      },
      LessonAttempt: {
        where: { deleted: false },
        select: { id: true, lessonId: true, isCompleted: true },
      },
    },
  });

  // total lessons in course
  const totalLessons =
    enrollment?.Course?.Unit?.flatMap((u: any) => u.Lesson).length || 0;

  const completedLessons =
    enrollment?.Course?.Unit?.flatMap((u: any) => u.Lesson)?.filter(
      (lesson: any) => {
        const attempts = enrollment?.LessonAttempt?.filter(
          (a: any) => a?.lessonId === lesson?.id
        );
        return (
          attempts?.length > 0 && attempts?.every((a: any) => a?.isCompleted)
        );
      }
    )?.length || 0;

  // // completed lessons (via attempts)
  // const completedLessons =
  //   enrollment?.LessonAttempt?.filter((a: any) => a.isCompleted).length || 0;

  const progress =
    totalLessons > 0 ? (completedLessons / totalLessons) * 100 : 0;

  return {
    progress: progress.toFixed(2),
    title: enrollment?.Course?.title || "",
    imageUrl: enrollment?.Course?.Illustration?.url || "",
    courseEnrollmentId: enrollmentId,
  };
};

export { calculateCourseProgress };
