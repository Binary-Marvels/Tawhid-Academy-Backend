import db from "../../db";

const getPreviousLessonNumber = async ({
  courseId,
  unitId,
  lessonId,
  studentId,
}: {
  courseId: number;
  unitId: number;
  lessonId: number;
  studentId: number;
}) => {
  try {
    let finalUnitId = Number(unitId);
    if (!courseId || !unitId || !lessonId || !studentId) {
      return { message: "Missing required ids." };
    }

    // 1. Get current lesson sequence
    const currentLessonSeq = await db.lessonSequence.findUnique({
      where: {
        deleted: false,
        unitId_lessonId: {
          unitId: Number(unitId),
          lessonId: Number(lessonId),
        },
      },
    });

    if (!currentLessonSeq) {
      return { message: "Current lesson not found in sequence." };
    }

    // 2. Find previous lesson in same unit
    let prevLessonSeq = await db.lessonSequence.findFirst({
      where: {
        unitId: Number(unitId),
        sequence: { lt: currentLessonSeq?.sequence },
        deleted: false,
      },
      orderBy: { sequence: "desc" },
      include: {
        Lesson: {
          select: {
            id: true,
            slideDeck: true,
            teacherNotes: true,
            Document: true,
          },
        },
      },
    });

    // 3. If not found, go to previous unit
    if (!prevLessonSeq) {
      const currentUnitSeq = await db.unitSequence.findUnique({
        where: {
          deleted: false,
          courseId_unitId: {
            courseId: Number(courseId),
            unitId: Number(unitId),
          },
        },
      });

      if (!currentUnitSeq) {
        return { message: "Current unit not found in course sequence." };
      }

      const prevUnitSeq = await db.unitSequence.findFirst({
        where: {
          courseId: Number(courseId),
          sequence: { lt: currentUnitSeq?.sequence },
          deleted: false,
          Unit: {
            deleted: false,
            Course: { some: { id: Number(courseId) } },
          },
        },
        orderBy: { sequence: "desc" },
        include: {
          Unit: {
            include: {
              LessonSequence: {
                where: { deleted: false },
                orderBy: { sequence: "desc" }, // last lesson
                take: 1,
                include: {
                  Lesson: {
                    select: {
                      id: true,
                      slideDeck: true,
                      teacherNotes: true,
                      Document: true,
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (prevUnitSeq && prevUnitSeq?.Unit?.LessonSequence?.length > 0) {
        prevLessonSeq = prevUnitSeq?.Unit?.LessonSequence[0];
        finalUnitId = prevUnitSeq?.unitId; // update unitId to correct one
      }
    }

    if (!prevLessonSeq) {
      return { message: "No previous lesson found." };
    }

    // 4. Get session notes for this lesson
    const enrollment = await db.courseEnrollment.findFirst({
      where: {
        courseId: Number(courseId),
        studentId: Number(studentId),
        deleted: false,
      },
      select: { id: true },
    });
    let lessonAttemptId;
    if (enrollment) {
      const lessonAttempt = await db.lessonAttempt.findFirst({
        where: {
          courseEnrollmentId: enrollment?.id,
          lessonId: prevLessonSeq?.lessonId,
          deleted: false,
        },
      });
      lessonAttemptId = lessonAttempt?.id;
    }

    // 5. Return final response
    return {
      courseId: Number(courseId),
      unitId: finalUnitId,
      lessonId: prevLessonSeq?.lessonId,
      // lesson: prevLessonSeq?.Lesson,
      // lessonAttemptId,
    };
  } catch (error: any) {
    return { message: error.message || "Server error." };
  }
};

export { getPreviousLessonNumber };
