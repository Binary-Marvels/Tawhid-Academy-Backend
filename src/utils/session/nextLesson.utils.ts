import db from "../../db";

const nextLessonSeq = async ({
  courseId,
  unitId,
  lessonId,
  CourseEnrollmentId,
}: {
  courseId: number;
  unitId: number;
  lessonId: number;
  CourseEnrollmentId?: number;
}) => {
  try {
    if (!courseId || !unitId || !lessonId) {
      return { message: "Missing required ids.", status: 400 };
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
      return { message: "Current lesson not found in sequence.", status: 400 };
    }

    // 2. Find next lesson in same unit
    const nextLessonSeq = await db.lessonSequence.findFirst({
      where: {
        unitId: Number(unitId),
        sequence: { gt: currentLessonSeq?.sequence },
        deleted: false,
      },
      orderBy: { sequence: "asc" },
      include: {
        Lesson: {
          select: {
            Unit: { include: { UnitSequence: {where:{deleted:false}} } },
            title: true,
            id: true,
            slideDeck: true,
            Slides: true,
            teacherNotes: true,
            Document: true,
            noOfSlides: true,
            LessonAttempt: {
              where: {
                deleted: false,
                ...(CourseEnrollmentId && {
                  courseEnrollmentId: +CourseEnrollmentId,
                }),
              },
              select: { isCompleted: true },
            },
          },
        },
      },
    });

    const currentUnit = nextLessonSeq?.Lesson?.Unit?.find(
      (item) => item?.id === +unitId,
    );

    if (nextLessonSeq) {
      return {
        courseId: Number(courseId),
        unitId: Number(unitId),
        unit: currentUnit,
        lessonId: nextLessonSeq.lessonId,
        lesson: nextLessonSeq.Lesson,
        status: 200,
      };
    }

    // 3. If no next lesson, find next unit in course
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
      return {
        message: "Current unit not found in course sequence.",
        status: 400,
      };
    }

    const nextUnitSeq = await db.unitSequence.findFirst({
      where: {
        courseId: Number(courseId),
        sequence: { gt: currentUnitSeq?.sequence },
        deleted: false,
        Unit: { deleted: false, Course: { some: { id: Number(courseId) } } },
      },
      orderBy: { sequence: "asc" },
      include: {
        Unit: {
          include: {
            LessonSequence: {
              where: { deleted: false },
              orderBy: { sequence: "asc" },
              take: 1,
              include: {
                Lesson: {
                  select: {
                    Unit: { include: { UnitSequence: {where:{deleted:false}} } },
                    title: true,
                    id: true,
                    slideDeck: true,
                    Slides: true,
                    teacherNotes: true,
                    Document: true,
                    noOfSlides: true,
                    LessonAttempt: {
                      where: {
                        deleted: false,
                        ...(CourseEnrollmentId && {
                          courseEnrollmentId: +CourseEnrollmentId,
                        }),
                      },
                      select: { isCompleted: true },
                    },
                  },
                },
              },
            },
            UnitSequence: {where:{deleted:false}},
          },
        },
      },
    });

    if (nextUnitSeq && nextUnitSeq?.Unit?.LessonSequence?.length > 0) {
      const firstLesson = nextUnitSeq?.Unit?.LessonSequence[0];

      return {
        courseId: Number(courseId),
        unitId: nextUnitSeq?.unitId,
        unit: nextUnitSeq?.Unit,
        lessonId: firstLesson?.lessonId,
        lesson: firstLesson?.Lesson,
        status: 200,
      };
    }

    // 4. No next lesson at all (last lesson of last unit)
    return { message: "No next lesson found!", status: 400 };
  } catch (error: any) {
    return { message: error.message || "Server error.", status: 500 };
  }
};

const prevLessonSeq = async ({
  courseId,
  unitId,
  lessonId,
  CourseEnrollmentId,
}: {
  courseId: number;
  unitId: number;
  lessonId: number;
  CourseEnrollmentId: number;
}) => {
  try {
    if (!courseId || !unitId || !lessonId) {
      return { message: "Missing required ids.", status: 400 };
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
      return { message: "Current lesson not found in sequence.", status: 400 };
    }

    // 2. Find next lesson in same unit
    const prevLessonSeq = await db.lessonSequence.findFirst({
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
            Unit: { include: { UnitSequence: { where: { deleted: false } } } },
            title: true,
            slideDeck: true,
            Slides: true,
            teacherNotes: true,
            Document: true,
            noOfSlides: true,
            LessonAttempt: {
              where: {
                deleted: false,
                courseEnrollmentId: +CourseEnrollmentId,
              },
              select: { isCompleted: true },
            },
          },
        },
      },
    });

    const currentUnit = prevLessonSeq?.Lesson?.Unit?.find(
      (item) => item?.id === +unitId,
    );

    if (prevLessonSeq) {
      return {
        courseId: Number(courseId),
        unitId: Number(unitId),
        unit: currentUnit,
        lessonId: prevLessonSeq.lessonId,
        lesson: prevLessonSeq.Lesson,
        status: 200,
      };
    }

    // 3. If no previous lesson, find previous unit in course
    const currentUnitSeq = await db.unitSequence.findUnique({
      where: {
        courseId_unitId: {
          courseId: Number(courseId),
          unitId: Number(unitId),

        },
deleted: false
      },
    });

    if (!currentUnitSeq) {
      return {
        message: "Current unit not found in course sequence.",
        status: 400,
      };
    }

    const prevUnitSeq = await db.unitSequence.findFirst({
      where: {
        courseId: Number(courseId),
        sequence: { lt: currentUnitSeq?.sequence },
        deleted: false,
        Unit: { deleted: false, Course: { some: { id: Number(courseId) } } },
      },
      orderBy: { sequence: "desc" },
      include: {
        Unit: {
          include: {
            UnitSequence: { where: { deleted: false } },
            LessonSequence: {
              where: { deleted: false },
              orderBy: { sequence: "desc" },
              take: 1,
              include: {
                Lesson: {
                  select: {
                    Unit: { include: { UnitSequence: { where: { deleted: false } } } },
                    title: true,
                    id: true,
                    slideDeck: true,
                    Slides: true,
                    teacherNotes: true,
                    Document: true,
                    noOfSlides: true,
                    LessonAttempt: {
                      where: {
                        deleted: false,
                        courseEnrollmentId: +CourseEnrollmentId,
                      },
                      select: { isCompleted: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (prevUnitSeq && prevUnitSeq?.Unit?.LessonSequence?.length > 0) {
      const firstLesson = prevUnitSeq?.Unit?.LessonSequence[0];

      return {
        courseId: Number(courseId),
        unitId: prevUnitSeq?.unitId,
        unit: prevUnitSeq?.Unit,
        lessonId: firstLesson?.lessonId,
        lesson: firstLesson?.Lesson,
        status: 200,
      };
    }

    // 4. No previous lesson at all (last lesson of last unit)
    return { message: "No previous lesson found!", status: 400 };
  } catch (error: any) {
    return { message: error.message || "Server error.", status: 500 };
  }
};
export { nextLessonSeq, prevLessonSeq };
