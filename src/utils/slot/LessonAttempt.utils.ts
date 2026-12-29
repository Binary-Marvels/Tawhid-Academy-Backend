import db from "../../db";

const isCurrentUnitCompleted = async ({
  unit,
  courseId,
  courseEnrollment,
}: {
  courseId: number;
  unit: any;
  courseEnrollment: any;
}) => {
  const completedLessons = await db.lessonAttempt.findMany({
    where: {
      Unit: {
        id: unit.id,
        Course: { some: { deleted: false, id: courseId } },
      },
      courseEnrollmentId: courseEnrollment.id,
      isCompleted: true,
    },
  });

  const uniqueCompletedLessons = new Set(
    completedLessons?.map((l) => l.lessonId)
  ).size;

  // ✅ Compare with total lessons in the unit
  return uniqueCompletedLessons === (unit?.Lesson?.length || 0);
};

const LessonCompleted = async ({
  unit,
  courseId,
  courseEnrollment,
}: {
  courseId: number;
  unit: any;
  courseEnrollment: any;
}) => {
  const completedLessons = await db.lessonAttempt.findMany({
          where: {
            unitId: unit?.id,
            CourseEnrollment: { id: courseEnrollment?.id, courseId },
            isCompleted: true,
            deleted: false,
          },
        });
        const uniqueCompletedLessons = new Set(
          completedLessons?.map((l) => l.lessonId)
        ).size;
        return uniqueCompletedLessons
};
export { isCurrentUnitCompleted,LessonCompleted };
