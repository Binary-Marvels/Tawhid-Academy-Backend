import moment from "moment-timezone";
import db from "../../db";
import {
  findStaleOpenAttemptIds,
  loadLessonSequenceMap,
} from "../session/attempt-order";

function adjustDate({
  addDateStart,
  addDateEnd,
  date,
  timezone,
}: {
  addDateStart: any;
  addDateEnd: any;
  date: any;
  timezone: string;
}) {
  // Parse dates using Moment.js
  const startDate = moment(addDateStart);
  const endDate = moment(addDateEnd);
  const inputDate = moment(date);

  // Calculate the time difference between addDateStart and addDateEnd
  const timeDifference = endDate.diff(startDate);

  // Check if addDateStart and addDateEnd are on the same calendar date
  if (startDate.isSame(endDate, "day")) {
    // If dates are the same, replace the time for the new date
    inputDate.set({
      hour: endDate.hours(),
      minute: endDate.minutes(),
      second: endDate.seconds(),
      millisecond: 0,
    });
  } else {
    // If dates are not the same, replace time and adjust by the time difference
    inputDate.set({
      hour: endDate.hours(),
      minute: endDate.minutes(),
      second: endDate.seconds(),
      millisecond: 0,
    });
    inputDate.add(timeDifference, "milliseconds");
  }

  return inputDate.toISOString();
}

async function getCourseProgress({
  courseId,
  users,
  lessonId,
  unitId,
}: {
  courseId: number;
  lessonId: number;
  unitId?: number;
  users: any;
}) {
  // 1. Get all units with lessons
  const teacherId = users?.find((tech: any) => tech?.role === "TEACHER")?.id;
  const studentId = users?.find((tech: any) => tech?.role === "STUDENT")?.id;
  const courseEnrollment = await db.courseEnrollment.findFirst({
    where: {
      deleted: false,
      isSkipped: false,
      Teacher: {
        deleted: false,
        User: { deleted: false, archived: false, id: teacherId },
      },
      Student: {
        deleted: false,
        User: { deleted: false, archived: false, id: studentId },
      },
      courseId,
    },
    // Newest enrollment wins, matching completeLesson / startSession / getSlotById.
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  // console.log("courseEnrollment", courseEnrollment);
  if (courseEnrollment) {
    const units = await db.unit.findMany({
      where: {
        Course: { some: { id: courseId } },
        deleted: false,
      },
      include: {
        Lesson: {
          where: { deleted: false },
          select: { id: true },
        },
      },
    });

    const totalUnits = units?.length;

    // 2. Completed units = every lesson in unit has a completed LessonAttempt.
    // One query for the whole enrollment instead of one per unit.
    const completedAttempts = await db.lessonAttempt.findMany({
      where: {
        courseEnrollmentId: courseEnrollment?.id,
        isCompleted: true,
        deleted: false,
      },
      select: { unitId: true, lessonId: true },
    });

    const completedLessonsByUnit = new Map<number, Set<number>>();
    for (const attempt of completedAttempts) {
      if (!completedLessonsByUnit.has(attempt.unitId)) {
        completedLessonsByUnit.set(attempt.unitId, new Set());
      }
      completedLessonsByUnit.get(attempt.unitId)?.add(attempt.lessonId);
    }

    const completedInUnit = (unit: any) =>
      completedLessonsByUnit.get(unit?.id)?.size ?? 0;

    const isUnitComplete = (unit: any) =>
      (unit?.Lesson?.length ?? 0) > 0 &&
      completedInUnit(unit) === unit?.Lesson?.length;

    const completedUnitsCount = units?.filter(isUnitComplete)?.length;

    // 3. Current LessonAttempt’s unit (latest one for this enrollment)
    const currentAttempt = await db.lessonAttempt.findFirst({
      where: {
        CourseEnrollment: { id: courseEnrollment?.id, courseId },
        deleted: false,
      },
      orderBy: { createdAt: "desc" },
    });

    let lessonStats = { totalLessons: 0, completedLessons: 0 };
    if (currentAttempt && currentAttempt.isCompleted === true) {
      const unit = await db.unit.findFirst({
        where: { id: currentAttempt.unitId, deleted: false },
        include: {
          Lesson: { where: { deleted: false }, select: { id: true } },
          // UnitSequence is the unit's position in the COURSE. UnitQuizSequence
          // (used here previously) orders quizzes inside a unit and is unrelated.
          UnitSequence: {
            where: { deleted: false, courseId: +courseId },
            select: { sequence: true },
          },
        },
      });

      const currentUnitCompleted = isUnitComplete(unit);
      const nextUnit = await getNextUnitWithFirstLesson(
        courseId,
        unit?.UnitSequence?.[0]?.sequence,
      );
      if (nextUnit?.Unit && currentUnitCompleted) {
        // Current unit is finished, so report progress against the next one.
        lessonStats = {
          totalLessons: nextUnit?.Unit?.Lesson?.length ?? 0,
          completedLessons: completedInUnit(nextUnit?.Unit),
        };
      } else {
        // No next unit (last unit of the course), or the current one is not
        // finished: both numbers must come from the CURRENT unit. Reading the
        // total off nextUnit here produced a mismatched ratio, and `undefined`
        // once there was no next unit at all.
        lessonStats = {
          totalLessons: unit?.Lesson?.length ?? 0,
          completedLessons: completedInUnit(unit),
        };
      }
    } else if (currentAttempt) {
      const unit = await db.unit.findFirst({
        where: { id: currentAttempt.unitId, deleted: false },
        include: {
          Lesson: { where: { deleted: false }, select: { id: true } },
        },
      });

      if (unit) {
        lessonStats = {
          totalLessons: unit?.Lesson?.length ?? 0,
          completedLessons: completedInUnit(unit),
        };
      }
    } else {
      const smallestSequenceUnit = await db.unitSequence.findFirst({
        where: {
          courseId: +courseId, // pass the courseId here
          deleted: false,
          Unit: { deleted: false, Course: { some: { id: +courseId } } },
        },
        orderBy: {
          sequence: "asc",
        },
        include: {
          Unit: {
            select: {
              id: true,
              title: true,
              _count: { select: { Lesson: { where: { deleted: false } } } },
            },
          },
        },
      });

      lessonStats = {
        totalLessons: smallestSequenceUnit?.Unit?._count?.Lesson || 0,
        completedLessons: 0,
      };
    }
    let totalQuizzes = 0;
    let attemptedQuizzes = [];
    if (unitId) {
      const quizzes = await db.quiz.findMany({
        where: {
          deleted: false,
          Lesson: {
            some: {
              Unit: {
                some: {
                  id: unitId,
                },
              },
            },
          },
        },
      });
      const quizIds = quizzes?.map((q) => q?.id);

      totalQuizzes = quizIds?.length;
      attemptedQuizzes = await db.quizAttempt.findMany({
        where: {
          Quiz: { id: { in: quizIds }, deleted: false },
          Student: {
            deleted: false,
            User: { deleted: false, archived: false, id: +studentId },
          },
          OR: [
            { isSkipped: true },
            {
              status: {
                in: ["ATTEMPTED", "RESULT_ANNOUNCED", "UNDER_REVIEW"],
              },
            },
          ],
          // status: { in: ["ATTEMPTED", "RESULT_ANNOUNCED", "UNDER_REVIEW"] },
          // Teacher: { deleted: false, User: { deleted: false, archived: false, id: +teacherId } },
        },
        select: { quizId: true },
        distinct: ["quizId"],
      });
    } else {
      const quizzes = await db.quiz.findMany({
        where: {
          deleted: false,
          Lesson: {
            some: {
              Unit: {
                some: {
                  Course: {
                    some: { id: courseId },
                  },
                },
              },
            },
          },
        },
        select: { id: true },
      });

      const quizIds = quizzes?.map((q) => q?.id);
      totalQuizzes = quizIds?.length;

      attemptedQuizzes = await db.quizAttempt.findMany({
        where: {
          Quiz: { id: { in: quizIds }, deleted: false },
          Student: {
            deleted: false,
            User: { deleted: false, archived: false, id: +studentId },
          },
          OR: [
            { isSkipped: true },
            {
              status: {
                in: ["ATTEMPTED", "RESULT_ANNOUNCED", "UNDER_REVIEW"],
              },
            },
          ],
        },
        select: { quizId: true },
        distinct: ["quizId"],
      });
    }

    return {
      totalUnits,
      completedUnits: completedUnitsCount,
      totalLessons: lessonStats?.totalLessons,
      completedLessons: lessonStats?.completedLessons,
      totalQuizzes,
      attemptedQuizzes: attemptedQuizzes?.length,
    };
  } else {
    return {
      totalUnits: 0,
      completedUnits: 0,
      totalLessons: 0,
      completedLessons: 0,
      totalQuizzes: 0,
      attemptedQuizzes: 0,
    };
  }
}

async function getNextUnitWithFirstLesson(
  courseId: any,
  currentUnitSequence: any,
) {
  // Without a starting sequence every unit would match (Prisma drops an
  // `undefined` filter), which would report the first unit as the "next" one.
  if (currentUnitSequence === undefined || currentUnitSequence === null) {
    return { Unit: null, Lesson: null };
  }

  // sort units by sequence
  const candidates = await db.unit.findMany({
    where: {
      deleted: false,
      Course: { some: { id: courseId } },
      UnitSequence: {
        some: {
          deleted: false,
          courseId,
          sequence: { gt: currentUnitSequence },
        },
      },
    },
    select: {
      id: true,
      title: true,
      // A unit can belong to several courses, so keep only this course's row -
      // otherwise [0] could be another course's ordinal.
      UnitSequence: { where: { deleted: false, courseId } },
      Lesson: {
        where: { deleted: false },
        select: {
          id: true,
          title: true,
          LessonSequence: { where: { deleted: false } },
        },
      },
    },
  });

  const unitSequenceOf = (unit: any) =>
    unit?.UnitSequence?.[0]?.sequence ?? Number.MAX_SAFE_INTEGER;

  const nextUnit =
    [...candidates].sort((a, b) => unitSequenceOf(a) - unitSequenceOf(b))[0] ??
    null;

  let firstLesson = null;
  if (nextUnit) {
    // A lesson can sit in several units, so pick the sequence row for this unit.
    const lessonSequenceOf = (lesson: any) =>
      lesson?.LessonSequence?.find((seq: any) => seq?.unitId === nextUnit?.id)
        ?.sequence ?? Number.MAX_SAFE_INTEGER;

    firstLesson =
      [...nextUnit.Lesson].sort(
        (a, b) => lessonSequenceOf(a) - lessonSequenceOf(b),
      )[0] ?? null;
  }

  return {
    Unit: nextUnit,
    Lesson: firstLesson,
  };
}
const getUnitLessonForSlot = async (slot: any) => {
  const student = slot?.User?.find((user: any) => user?.role === "STUDENT");
  const teacher = slot?.User?.find((user: any) => user?.role === "TEACHER");
  const courseId = slot?.courses?.id
    ? +slot?.courses?.id
    : slot.Course?.id && +slot.Course?.id;
  if (!courseId) {
    return { slot, unitLessonObj: null };
  }
  const courseEnrollment: any = await db.courseEnrollment.findFirst({
    where: {
      deleted: false,
      isSkipped: false,
      Student: { deleted: false, User: { id: student?.id } },
      Teacher: { deleted: false, User: { id: teacher?.id } },
      Course: { deleted: false, id: courseId },
    },
    select: {
      id: true,
      createdAt: true,
      Course: {
        select: {
          id: true,
          title: true,
        },
      },
      LessonAttempt: {
        where: { deleted: false },
        include: {
          Lesson: {
            select: {
              id: true,
              title: true,
              LessonSequence: {
                where: {
                  Lesson: {
                    Unit: {
                      some: { Course: { some: { id: courseId } } },
                    },
                  },
                },
                select: { sequence: true },
              },
            },
          },
          Unit: {
            select: {
              id: true,
              title: true,
              UnitSequence: {
                where: {
                  deleted: false,
                  Unit: { Course: { some: { id: courseId } } },
                },
                select: { sequence: true },
              },
            },
          },
        },
      },
    },
  });

  let unitLessonObj: any = {};

  // If no lesson attempts yet
  if (courseEnrollment && courseEnrollment?.LessonAttempt?.length === 0) {
    const smallestSequenceUnit = await db.unitSequence.findFirst({
      where: {
        courseId: courseId, // pass the courseId here
        deleted: false,
        Unit: { deleted: false, Course: { some: { id: courseId } } },
      },
      orderBy: {
        sequence: "asc",
      },
      include: {
        Unit: { select: { id: true, title: true } }, // get the full unit details
      },
    });

    if (smallestSequenceUnit?.Unit) {
      const smallestSequenceLesson = await db.lessonSequence.findFirst({
        where: {
          unitId: smallestSequenceUnit?.Unit?.id, // pass the courseId here
          deleted: false,
          Unit: { deleted: false },
        },
        orderBy: {
          sequence: "asc",
        },
        include: {
          Lesson: { select: { id: true, title: true } }, // get the full unit details
        },
      });

      if (smallestSequenceLesson) {
        unitLessonObj.Lesson = smallestSequenceLesson?.Lesson;
        unitLessonObj.Unit = smallestSequenceUnit?.Unit;
      }
    }
  } else {
    // Leftover, untouched open attempts on skipped lessons used to be picked as
    // the current lesson, sending the teacher back to an earlier unit.
    const staleOpenAttemptIds = findStaleOpenAttemptIds(
      courseEnrollment?.LessonAttempt ?? [],
      await loadLessonSequenceMap(courseEnrollment?.LessonAttempt ?? []),
    );
    const notCompletedAttempts = courseEnrollment?.LessonAttempt?.filter(
      (attempt: any) =>
        attempt?.isCompleted === false && !staleOpenAttemptIds.has(attempt?.id),
    );
    const completedAttempts = courseEnrollment?.LessonAttempt?.filter(
      (attempt: any) => attempt?.isCompleted === true,
    );

    let latestAttempt;

    // Case 1: All completed, none incomplete
    if (notCompletedAttempts?.length === 0 && completedAttempts?.length > 0) {
      const lessonAttempts = completedAttempts?.sort((a: any, b: any) => {
        const unitSeqA = a.Unit.UnitSequence?.[0]?.sequence || 0;
        const unitSeqB = b.Unit.UnitSequence?.[0]?.sequence || 0;

        if (unitSeqA !== unitSeqB) return unitSeqB - unitSeqA;

        const lessonSeqA = a.Lesson.LessonSequence?.[0]?.sequence || 0;
        const lessonSeqB = b.Lesson.LessonSequence?.[0]?.sequence || 0;

        return lessonSeqB - lessonSeqA;
      })[0];
      const incompleteLesson = await db.lessonSequence.findFirst({
        where: {
          deleted: false,
          Unit: { deleted: false, id: lessonAttempts?.Unit?.id },
          Lesson: {
            LessonAttempt: {
              none: {
                CourseEnrollment: {
                  id: courseEnrollment?.id,
                  deleted: false,
                },
                isCompleted: true,
                deleted: false,
              },
            },
          },
        },
        orderBy: { sequence: "asc" },
        include: {
          Lesson: { select: { id: true, title: true } },
          Unit: {
            select: {
              id: true,
              title: true,
              UnitSequence: { where: { deleted: false } },
            },
          },
        },
      });

      if (incompleteLesson) {
        unitLessonObj.Lesson = incompleteLesson?.Lesson;
        unitLessonObj.Unit = incompleteLesson?.Unit;
        return { unitLessonObj }; // ✅ return early
      }

      // find latest completed and get next
      const lessonAttempt = completedAttempts?.sort((a: any, b: any) => {
        const unitSeqA = a?.Unit?.UnitSequence?.[0]?.sequence || 0;
        const unitSeqB = b?.Unit?.UnitSequence?.[0]?.sequence || 0;
        if (unitSeqA !== unitSeqB) return unitSeqB - unitSeqA;
        const lessonSeqA = a?.Lesson?.LessonSequence?.[0]?.sequence || 0;
        const lessonSeqB = b?.Lesson?.LessonSequence?.[0]?.sequence || 0;
        return lessonSeqB - lessonSeqA;
      })[0];

      latestAttempt = await getNextUnitWithFirstLesson(
        slot.Course.id,
        lessonAttempt?.Unit?.UnitSequence?.[0]?.sequence,
      );
    } else {
      // Case 2: has an ongoing lesson
      latestAttempt = notCompletedAttempts?.sort((a: any, b: any) => {
        const unitSeqA = a?.Unit?.UnitSequence?.[0]?.sequence || 0;
        const unitSeqB = b?.Unit?.UnitSequence?.[0]?.sequence || 0;
        if (unitSeqA !== unitSeqB) return unitSeqB - unitSeqA;
        const lessonSeqA = a?.Lesson?.LessonSequence?.[0]?.sequence || 0;
        const lessonSeqB = b?.Lesson?.LessonSequence?.[0]?.sequence || 0;
        return lessonSeqB - lessonSeqA;
      })[0];
    }

    unitLessonObj.Lesson = latestAttempt?.Lesson;
    unitLessonObj.Unit = latestAttempt?.Unit;
  }

  return { slot, unitLessonObj };
};

const getUnitLessonForSession = async (enrollmentId: any, courseId: any) => {
  const courseEnrollment: any = await db.courseEnrollment.findFirst({
    where: {
      deleted: false,
      isSkipped: false,
      id: enrollmentId,
    },
    select: {
      id: true,
      createdAt: true,
      Course: {
        select: {
          id: true,
          title: true,
        },
      },
      LessonAttempt: {
        where: { deleted: false },
        include: {
          Lesson: {
            select: {
              id: true,
              title: true,
              LessonSequence: {
                where: {
                  Lesson: {
                    Unit: {
                      some: { Course: { some: { id: courseId } } },
                    },
                  },
                },
                select: { sequence: true },
              },
            },
          },
          Unit: {
            select: {
              id: true,
              title: true,
              UnitSequence: {
                where: {
                  deleted: false,
                  Unit: { Course: { some: { id: courseId } } },
                },
                select: { sequence: true },
              },
            },
          },
        },
      },
    },
  });

  if (!courseEnrollment) return null;

  const groupedByUnit = new Map();

  for (const attempt of courseEnrollment.LessonAttempt) {
    const unit = attempt.Unit;
    const lesson = attempt.Lesson;
    // console.log({ unit, lesson });
    const unitSeq = unit?.UnitSequence?.[0]?.sequence || 0;
    const lessonSeq = lesson?.LessonSequence?.[0]?.sequence || 0;

    if (!groupedByUnit.has(unit.id)) {
      groupedByUnit.set(unit.id, {
        unitId: unit.id,
        unitTitle: unit.title,
        unitSequence: unitSeq,
        lessons: new Map(),
      });
    }

    const unitData = groupedByUnit.get(unit.id);

    // Add lesson only if it doesn't already exist
    if (!unitData.lessons.has(lesson.id)) {
      unitData.lessons.set(lesson.id, {
        lessonId: lesson?.id,
        lessonTitle: lesson?.title,
        isCompleted: attempt?.isCompleted,
        isSkipped: attempt?.isSkipped,
        lessonSequence: lessonSeq,
      });
    }
  }

  // Convert maps to arrays and sort
  const sortedUnits = Array.from(groupedByUnit.values())
    .sort((a: any, b: any) => a.unitSequence - b.unitSequence)
    .map((unit) => ({
      ...unit,
      lessons: Array.from(unit.lessons.values()).sort(
        (a: any, b: any) => a.lessonSequence - b.lessonSequence,
      ),
    }));
  // console.log({ sortedUnits });
  return {
    courseId: courseEnrollment.Course.id,
    courseTitle: courseEnrollment.Course.title,
    units: sortedUnits,
  };
};

export {
  adjustDate,
  getCourseProgress,
  getNextUnitWithFirstLesson,
  getUnitLessonForSlot,
  getUnitLessonForSession,
};
