import db from "../../db";
import { nextLessonSeq, prevLessonSeq } from "./nextLesson.utils";

export const nexOrPreviousLesson = async ({
  slot,
  previousLessonId,
  previousUnitId,
  courseId,
  lessonId,
  currentLessonUnit,
  nextLesson,
  CourseEnrollment,
  previousLesson,
  requestedLessonId,
}: {
  slot: any;
  previousLessonId: any;
  previousUnitId: any;
  courseId: any;
  currentLessonUnit: any;
  lessonId: any;
  nextLesson: any;
  CourseEnrollment: any;
  previousLesson: any;
  requestedLessonId?: any;
}) => {
  if (requestedLessonId) {
    const requestedLessonAttempt = slot?.LessonAttempt?.find(
      (attempt: any) => attempt?.Lesson?.id === +requestedLessonId,
    );

    if (requestedLessonAttempt) {
      // Show only requested lesson attempt
      slot.LessonAttempt = [requestedLessonAttempt];

      const currentLessonId = requestedLessonAttempt.Lesson.id;
      const currentUnitId = requestedLessonAttempt.Unit.id;

      const isPreviousLesson = await prevLessonSeq({
        CourseEnrollmentId: CourseEnrollment.id,
        courseId,
        unitId: currentUnitId,
        lessonId: currentLessonId,
      });

      slot.isPreviousLesson =
        isPreviousLesson.status === 200 ? isPreviousLesson : false;

      const isNextLesson = await nextLessonSeq({
        CourseEnrollmentId: CourseEnrollment.id,
        courseId,
        unitId: currentUnitId,
        lessonId: currentLessonId,
      });

      slot.isNextLesson = isNextLesson.status === 200 ? isNextLesson : false;

      return slot;
    }

    // The lesson has no attempt yet (e.g. a lesson added to an earlier unit
    // after the student moved on). Open it as a not-started lesson so the
    // teacher can start it, the same way Next/Previous Lesson do.
    const lessonSeq = await db.lessonSequence.findFirst({
      where: {
        deleted: false,
        lessonId: +requestedLessonId,
        Unit: {
          deleted: false,
          UnitSequence: { some: { courseId: +courseId, deleted: false } },
        },
      },
      orderBy: { unitId: "asc" },
      include: {
        Unit: { include: { UnitSequence: { where: { deleted: false } } } },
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
          },
        },
      },
    });

    if (lessonSeq?.Lesson && lessonSeq?.Unit) {
      slot.LessonAttempt = [
        {
          Lesson: lessonSeq.Lesson,
          QuizAttempt: [],
          SessionNotes: [],
          CourseEnrollment,
          Unit: lessonSeq.Unit,
          isCompleted: false,
          isDummy: true,
        },
      ];

      const isPreviousLesson = await prevLessonSeq({
        CourseEnrollmentId: CourseEnrollment.id,
        courseId,
        unitId: lessonSeq.unitId,
        lessonId: lessonSeq.lessonId,
      });
      slot.isPreviousLesson =
        isPreviousLesson.status === 200 ? isPreviousLesson : false;

      const isNextLesson = await nextLessonSeq({
        CourseEnrollmentId: CourseEnrollment.id,
        courseId,
        unitId: lessonSeq.unitId,
        lessonId: lessonSeq.lessonId,
      });
      slot.isNextLesson = isNextLesson.status === 200 ? isNextLesson : false;

      return slot;
    }
  }

  if (previousLesson === "false") {
    let lastLessonAttemptUnitId =
      nextLesson === "false"
        ? slot.LessonAttempt[slot.LessonAttempt.length - 1]?.Unit?.id
        : +previousUnitId;

    let lastLessonAttemptLessonId =
      nextLesson === "false"
        ? slot.LessonAttempt[slot.LessonAttempt.length - 1]?.Lesson?.id
        : +previousLessonId;
    // check if next lesson exists
    const isNextLesson: any = await nextLessonSeq({
      CourseEnrollmentId: CourseEnrollment.id,
      courseId,
      unitId: +lastLessonAttemptUnitId || currentLessonUnit?.Unit?.[0]?.id,
      lessonId: +lastLessonAttemptLessonId || +lessonId,
    });

    slot.isNextLesson =
      isNextLesson?.lessonId && isNextLesson.unitId ? isNextLesson : false;

    // ✅ only create dummy if next lesson exists AND no lesson attempt exists for it
    if (isNextLesson.status === 200) {
      if (nextLesson === "true") {
        const isNextLessonforDummy: any = await nextLessonSeq({
          CourseEnrollmentId: CourseEnrollment.id,
          courseId,
          unitId: +isNextLesson?.unitId,
          lessonId: +isNextLesson?.lessonId,
        });

        slot.isNextLesson =
          isNextLessonforDummy?.lessonId && isNextLessonforDummy?.unitId
            ? isNextLessonforDummy
            : false;

        const hasSameLessonAttempt = slot?.LessonAttempt?.some(
          (less: any) =>
            less?.Lesson?.id === isNextLesson?.lesson?.id &&
            less?.Unit?.id === isNextLesson?.unit?.id,
        );

        if (hasSameLessonAttempt) {
          // Keep only matching LessonAttempt(s)
          slot.LessonAttempt = slot?.LessonAttempt?.filter(
            (less: any) =>
              less?.Lesson?.id === isNextLesson?.lesson?.id &&
              less?.Unit?.id === isNextLesson?.unit?.id,
          );
        } else {
          // Add new dummy attempt along with existing ones
          slot.LessonAttempt = [
            // ...slot.LessonAttempt,
            {
              Lesson: isNextLesson.lesson,
              QuizAttempt: [],
              SessionNotes: [],
              CourseEnrollment,
              Unit: isNextLesson.unit,
              isCompleted: false,
              isDummy: true,
            },
          ];
        }
      }
    }
    lastLessonAttemptUnitId =
      previousLesson === "false"
        ? slot.LessonAttempt[slot.LessonAttempt.length - 1]?.Unit?.id
        : +previousUnitId;

    lastLessonAttemptLessonId =
      previousLesson === "false"
        ? slot.LessonAttempt[slot.LessonAttempt.length - 1]?.Lesson?.id
        : +previousLessonId;

    const isPreviousLesson: any = await prevLessonSeq({
      CourseEnrollmentId: CourseEnrollment.id,
      courseId,
      unitId: lastLessonAttemptUnitId,
      lessonId: lastLessonAttemptLessonId,
    });
    slot.isPreviousLesson =
      isPreviousLesson.status === 200 ? isPreviousLesson : false;
  } else {
    const isPreviousLesson: any = await prevLessonSeq({
      CourseEnrollmentId: CourseEnrollment.id,
      courseId,
      unitId: +previousUnitId,
      lessonId: +previousLessonId,
    });

    let isPreviousLessonforDummy: any;
    if (isPreviousLesson.status === 200) {
      if (previousLesson === "true") {
        isPreviousLessonforDummy = await prevLessonSeq({
          CourseEnrollmentId: CourseEnrollment.id,
          courseId,
          unitId: +isPreviousLesson.unit?.id,
          lessonId: +isPreviousLesson.lesson?.id,
        });
        const hasSameLessonAttempt = slot?.LessonAttempt?.some(
          (less: any) =>
            less?.Lesson?.id === isPreviousLesson?.lesson?.id &&
            less?.Unit?.id === isPreviousLesson?.unit?.id,
        );

        if (hasSameLessonAttempt) {
          // Keep only matching LessonAttempt(s)
          slot.LessonAttempt = slot?.LessonAttempt?.filter(
            (less: any) =>
              less?.Lesson?.id === isPreviousLesson?.lesson?.id &&
              less?.Unit?.id === isPreviousLesson?.unit?.id,
          );
        } else {
          // Add new dummy attempt along with existing ones
          slot.LessonAttempt = [
            // ...slot.LessonAttempt,
            {
              Lesson: isPreviousLesson.lesson,
              QuizAttempt: [],
              SessionNotes: [],
              CourseEnrollment,
              Unit: isPreviousLesson.unit,
              isCompleted: false,
              isDummy: true,
            },
          ];
        }
      }
    }
    slot.isPreviousLesson =
      isPreviousLessonforDummy.status === 200
        ? isPreviousLessonforDummy
        : false;

    const lastLessonAttemptUnitId =
      previousLesson === "true"
        ? slot.LessonAttempt[slot.LessonAttempt.length - 1]?.Unit?.id
        : +previousUnitId;

    const lastLessonAttemptLessonId =
      previousLesson === "true"
        ? slot.LessonAttempt[slot.LessonAttempt.length - 1]?.Lesson?.id
        : +previousLessonId;

    // check if next lesson exists
    const isNextLesson: any = await nextLessonSeq({
      CourseEnrollmentId: CourseEnrollment.id,
      courseId,
      unitId: lastLessonAttemptUnitId,
      lessonId: lastLessonAttemptLessonId,
    });

    slot.isNextLesson =
      isNextLesson?.lessonId && isNextLesson.unitId ? isNextLesson : false;

    // ✅ only create dummy if next lesson exists AND no lesson attempt exists for it
    if (isNextLesson.status === 200) {
      const nextLessonAttempt = await db.lessonAttempt.findFirst({
        where: {
          deleted: false,
          Lesson: { id: isNextLesson.lesson?.id },
          courseEnrollmentId: CourseEnrollment?.id,
        },
      });
      if (!nextLessonAttempt && nextLesson === "true") {
        const isNextLessonforDummy: any = await nextLessonSeq({
          CourseEnrollmentId: CourseEnrollment.id,
          courseId,
          unitId: +isNextLesson.unitId,
          lessonId: +isNextLesson.lessonId,
        });

        slot.isNextLesson =
          isNextLessonforDummy?.lessonId && isNextLessonforDummy.unitId
            ? isNextLessonforDummy
            : false;
        slot.LessonAttempt = [
          {
            Lesson: isNextLesson.lesson,
            QuizAttempt: [],
            SessionNotes: [],
            CourseEnrollment,
            Unit: isNextLesson?.unit,
            isCompleted: false,
            isDummy: true,
          },
        ];
      }
    }
  }
  return slot;
};
