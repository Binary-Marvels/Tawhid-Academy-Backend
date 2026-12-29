import db from "../../db";
import { sumObtainedMarks } from "../quiz/answer-marks";
import { healFinishedCourseEnrollment } from "../slot/heal-finished-course";
import {
  findStaleOpenAttemptIds,
  loadLessonSequenceMap,
} from "./attempt-order";
import {
  getCourseProgress,
  getNextUnitWithFirstLesson,
} from "../slot/upcomming.slot.utils";

const upcommingSessionDetails = async ({
  slot,
  courseId,
  demoCourseId,
  mushafId,
}: {
  slot: any;
  courseId?: number;
  demoCourseId?: number;
  mushafId?: number;
}) => {
  try {
    if (slot?.slot === "REGULAR" && courseId) {
      const teacher = slot?.users?.find(
        (user: any) => user?.role === "TEACHER",
      );
      const student = slot?.users?.find(
        (user: any) => user?.role === "STUDENT",
      );
      const courseEnrollment = await db.courseEnrollment.findFirst({
        where: {
          deleted: false,
          Student: { deleted: false, User: { id: student?.id } },
          Teacher: { deleted: false, User: { id: teacher?.id } },
          Course: { deleted: false, id: slot?.courses?.id },
        },
        select: {
          id: true,
          createdAt: true,
          isCompleted: true,
          Course: {
            select: {
              id: true,
              title: true,
              Subject: {
                where: { deleted: false },
                select: { id: true, title: true },
              },
              _count: { select: { Unit: { where: { deleted: false } } } },
            },
          },
          LessonAttempt: {
            where: { deleted: false },
            include: {
              Lesson: {
                select: {
                  id: true,
                  title: true,
                  noOfSlides: true,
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
                  _count: {
                    select: { Lesson: { where: { deleted: false } } },
                  },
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
        orderBy: { createdAt: "desc" },
      });

      if (courseEnrollment) {
        slot.CourseEnrollment = courseEnrollment;
        const newestQuizAttempt = await db.quizAttempt.findFirst({
          where: {
            LessonAttempt: {
              CourseEnrollment: {
                deleted: false,
                id: courseEnrollment?.id,
              },
              deleted: false,
            },
            status: "RESULT_ANNOUNCED",
          },
          orderBy: { createdAt: "desc" },
          include: {
            AnswerAttempts: true,
            Quiz: {
              include: {
                LessonQuizSequence: true,
                Question: { where: { deleted: false } },
              },
            },
          },
        });

        // ✅ calculate totals
        const totalMarks = newestQuizAttempt?.Quiz?.Question?.reduce(
          (sum: number, q: any) => sum + (q?.marks || 0),
          0,
        );
        const obtainedMarks = sumObtainedMarks(
          newestQuizAttempt?.AnswerAttempts,
        );

        slot.LastQuiz = { totalMarks, obtainedMarks };
        slot.enrollmentDate = courseEnrollment?.createdAt;
        slot.StudentProfile = await db.user.findUnique({
          where: { deleted: false, id: student?.id, role: "STUDENT" },
          select: {
            File: { select: { url: true, id: true } },
            id: true,
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                age: true,
                timezone: true,
                country: true,
              },
            },
          },
        });
        slot.TeacherProfile = await db.user.findUnique({
          where: { deleted: false, id: teacher?.id, role: "TEACHER" },
          select: {
            File: { select: { url: true, id: true } },
            id: true,
            ReceivedRatings: {
              where: { deleted: false, status: "APPROVED" },
              select: {
                id: true,
                RatingAnswers: {
                  select: {
                    id: true,
                    value: true,
                  },
                },
              },
            },
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                age: true,
                timezone: true,
              },
            },
          },
        });

        if (courseEnrollment?.LessonAttempt?.length === 0) {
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
              Unit: { select: { id: true, title: true } },
            },
          });

          if (smallestSequenceUnit?.Unit) {
            const smallestSequenceLesson = await db.lessonSequence.findFirst({
              where: {
                unitId: smallestSequenceUnit?.Unit?.id,
                deleted: false,
                Unit: { deleted: false },
              },
              orderBy: {
                sequence: "asc",
              },
              include: {
                Lesson: { select: { id: true, title: true, noOfSlides: true } }, // get the full unit details
              },
            });
            if (smallestSequenceLesson) {
              // console.log("Lesson  ===1 ", smallestSequenceLesson?.Lesson);
              slot.Lesson = smallestSequenceLesson?.Lesson;
              slot.Unit = smallestSequenceUnit?.Unit;

              slot.progress = await getCourseProgress({
                courseId,
                users: slot?.users,
                lessonId: slot?.Lesson?.id,
              });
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
              attempt?.isCompleted === false &&
              !staleOpenAttemptIds.has(attempt?.id),
          );
          const completedAttempts = courseEnrollment?.LessonAttempt?.filter(
            (attempt: any) => attempt?.isCompleted === true,
          );

          let latestAttempt;
          if (
            notCompletedAttempts?.length === 0 &&
            completedAttempts?.length > 0
          ) {
            const lessonAttempt = completedAttempts?.sort((a, b) => {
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
                Unit: { deleted: false, id: lessonAttempt?.Unit?.id },
                Lesson: {
                  LessonAttempt: {
                    none: {
                      CourseEnrollment: {
                        id: courseEnrollment.id,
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
                Lesson: { select: { id: true, title: true, noOfSlides: true } },
                Unit: { select: { id: true, title: true, UnitSequence: true } },
              },
            });

            if (incompleteLesson) {
              slot.Lesson = incompleteLesson?.Lesson;
              slot.Unit = incompleteLesson?.Unit;

              slot.progress = await getCourseProgress({
                courseId,
                users: slot?.users,
                lessonId: slot?.Lesson?.id,
              });
              slot.startSession = true;
              slot.slotId = slot?.parentSlotId;
              let lessonSlides;
              if (slot?.Lesson?.id) {
                lessonSlides = await db.lesson.findUnique({
                  where: { deleted: false, id: slot?.Lesson.id },
                });
              }

              const validLessonAttempt = await db.lessonAttempt.findFirst({
                where: {
                  deleted: false,
                  lessonId: lessonSlides?.id,
                  CourseEnrollment: {
                    id: slot.CourseEnrollment?.id,
                    deleted: false,
                  },
                },
                orderBy: { createdAt: "desc" },
              });

              slot.LessonProgress = {
                completedSlides: validLessonAttempt?.completedSlides || 0,
                totalSlides: lessonSlides?.noOfSlides || 0,
              };

              const validMushafprogress = await db.mushafProgress.findFirst({
                where: {
                  courseEnrollmentId: courseEnrollment?.id,
                  deleted: false,
                },
                select: {
                  id: true,
                  CompletedVerses: true,
                  _count: {
                    select: {
                      CompletedChapters: true,
                      CompletedJuzs: true,
                      CompletedHizbs: true,
                      CompletedPages: true,
                    },
                  },
                },
              });

              slot.MushafProgress = {
                completedVerses:
                  validMushafprogress?.CompletedVerses?.length || 0,
                completedChapters:
                  validMushafprogress?._count?.CompletedChapters || 0,
                completedJuzs: validMushafprogress?._count?.CompletedJuzs || 0,
                completedHizbs:
                  validMushafprogress?._count?.CompletedHizbs || 0,
                completedPages:
                  validMushafprogress?._count?.CompletedPages || 0,
              };
              return slot; // ✅ stop here if found incomplete
            }

            latestAttempt = await getNextUnitWithFirstLesson(
              slot.courses.id,
              lessonAttempt?.Unit?.UnitSequence?.[0]?.sequence,
            );

            // Every lesson is done and there is no next unit, yet the course
            // was never completed (the completion step missed it). Finish it
            // now so the next course starts, instead of leaving this student
            // with no session to start. Runs in the background and never
            // throws.
            if (!latestAttempt?.Lesson && !courseEnrollment?.isCompleted) {
              void healFinishedCourseEnrollment({
                enrollmentId: courseEnrollment.id,
                actionBy: teacher?.id,
              });
            }
          } else {
            latestAttempt = notCompletedAttempts?.sort((a, b) => {
              const unitSeqA = a.Unit.UnitSequence?.[0]?.sequence || 0;
              const unitSeqB = b.Unit.UnitSequence?.[0]?.sequence || 0;

              if (unitSeqA !== unitSeqB) return unitSeqB - unitSeqA;

              const lessonSeqA = a.Lesson.LessonSequence?.[0]?.sequence || 0;
              const lessonSeqB = b.Lesson.LessonSequence?.[0]?.sequence || 0;

              return lessonSeqB - lessonSeqA;
            })[0];
          }
          slot.Lesson = latestAttempt?.Lesson;
          slot.Unit = latestAttempt?.Unit;

          slot.progress = await getCourseProgress({
            courseId,
            users: slot?.users,
            lessonId: slot?.Lesson?.id,
          });
        }
      }
    } else if (slot?.slot === "COVER_UP" && courseId) {
      const student = slot?.users?.find(
        (user: any) => user?.role === "STUDENT",
      );
      const teacher = slot?.users?.find(
        (user: any) => user?.role === "TEACHER",
      );

      const courseEnrollment = await db.courseEnrollment.findFirst({
        where: {
          deleted: false,
          isSkipped: false,
          Student: { deleted: false, User: { id: student?.id } },
          Course: { deleted: false, id: slot?.courses?.id },
        },
        select: {
          id: true,
          createdAt: true,
          isCompleted: true,
          Student: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              User: { select: { id: true, role: true } },
            },
          },
          Teacher: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              User: { select: { id: true, role: true } },
            },
          },
          Course: {
            select: {
              id: true,
              title: true,

              _count: { select: { Unit: { where: { deleted: false } } } },
            },
          },
          LessonAttempt: {
            where: { deleted: false },
            include: {
              Lesson: {
                select: {
                  id: true,
                  title: true,
                  noOfSlides: true,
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
                  _count: {
                    select: { Lesson: { where: { deleted: false } } },
                  },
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
        orderBy: { createdAt: "desc" },
      });

      const users = [];

      if (courseEnrollment?.Student?.User) {
        users.push({
          role: "STUDENT",
          id: courseEnrollment.Student.User.id,
        });
      }

      if (courseEnrollment?.Teacher?.User) {
        users.push({
          role: "TEACHER",
          id: courseEnrollment.Teacher.User.id,
        });
      }

      if (courseEnrollment) {
        slot.CourseEnrollment = courseEnrollment;
        const newestQuizAttempt = await db.quizAttempt.findFirst({
          where: {
            LessonAttempt: {
              CourseEnrollment: {
                deleted: false,
                id: courseEnrollment?.id,
              },
              deleted: false,
            },
            status: "RESULT_ANNOUNCED",
          },
          orderBy: { createdAt: "desc" },
          include: {
            AnswerAttempts: true,
            Quiz: {
              include: {
                LessonQuizSequence: true,
                Question: { where: { deleted: false } },
              },
            },
          },
        });

        // ✅ calculate totals
        const totalMarks = newestQuizAttempt?.Quiz?.Question?.reduce(
          (sum: number, q: any) => sum + (q?.marks || 0),
          0,
        );
        const obtainedMarks = sumObtainedMarks(
          newestQuizAttempt?.AnswerAttempts,
        );
        slot.LastQuiz = { totalMarks, obtainedMarks };
        slot.enrollmentDate = courseEnrollment?.createdAt;
        slot.StudentProfile = await db.user.findUnique({
          where: { deleted: false, id: student?.id, role: "STUDENT" },
          select: {
            File: { select: { url: true, id: true } },
            id: true,
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                age: true,
                timezone: true,
                country: true,
              },
            },
          },
        });
        slot.TeacherProfile = await db.user.findUnique({
          where: { deleted: false, id: teacher?.id, role: "TEACHER" },
          select: {
            File: { select: { url: true, id: true } },
            id: true,
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                age: true,
                timezone: true,
              },
            },
          },
        });
        if (courseEnrollment?.LessonAttempt?.length === 0) {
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
                Lesson: { select: { id: true, title: true, noOfSlides: true } }, // get the full unit details
              },
            });
            if (smallestSequenceLesson) {
              // console.log("Lesson  ===4 ", smallestSequenceLesson?.Lesson);
              slot.Lesson = smallestSequenceLesson?.Lesson;
              slot.Unit = smallestSequenceUnit?.Unit;

              slot.progress = await getCourseProgress({
                courseId,
                users: users,
                lessonId: slot?.Lesson?.id,
              });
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
              attempt?.isCompleted === false &&
              !staleOpenAttemptIds.has(attempt?.id),
          );
          const completedAttempts = courseEnrollment?.LessonAttempt?.filter(
            (attempt: any) => attempt?.isCompleted === true,
          );

          let latestAttempt;
          if (
            notCompletedAttempts?.length === 0 &&
            completedAttempts?.length > 0
          ) {
            const lessonAttempt = completedAttempts?.sort((a, b) => {
              const unitSeqA = a.Unit.UnitSequence?.[0]?.sequence || 0;
              const unitSeqB = b.Unit.UnitSequence?.[0]?.sequence || 0;

              if (unitSeqA !== unitSeqB) return unitSeqB - unitSeqA;

              const lessonSeqA = a.Lesson.LessonSequence?.[0]?.sequence || 0;
              const lessonSeqB = b.Lesson.LessonSequence?.[0]?.sequence || 0;

              return lessonSeqB - lessonSeqA;
            })[0];

            console.log("lessonAttempt===--=-=>>>", lessonAttempt);

            const incompleteLesson = await db.lessonSequence.findFirst({
              where: {
                deleted: false,
                Unit: { deleted: false, id: lessonAttempt?.Unit?.id },
                Lesson: {
                  LessonAttempt: {
                    none: {
                      CourseEnrollment: {
                        id: courseEnrollment.id,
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
                Lesson: { select: { id: true, title: true, noOfSlides: true } },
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
              // console.log("Lesson  ===5 ", incompleteLesson?.Lesson);
              slot.Lesson = incompleteLesson?.Lesson;
              slot.Unit = incompleteLesson?.Unit;

              slot.progress = await getCourseProgress({
                courseId,
                users: users,
                lessonId: slot?.Lesson?.id,
              });
              slot.startSession = true;
              slot.slotId = slot?.parentSlotId;
              // ✅ stop here if found incomplete

              const validLessonAttempt = await db.lessonAttempt.findFirst({
                where: {
                  deleted: false,
                  lessonId: slot?.Lesson?.id,
                  CourseEnrollment: {
                    id: slot.CourseEnrollment.id,
                    deleted: false,
                  },
                },
                orderBy: { createdAt: "desc" },
              });

              slot.LessonProgress = {
                completedSlides: validLessonAttempt?.completedSlides || 0,
                totalSlides: slot?.Lesson?.noOfSlides || 0,
              };
              return slot; // ✅ stop here if found incomplete
            }

            latestAttempt = await getNextUnitWithFirstLesson(
              slot.courses.id,
              lessonAttempt?.Unit?.UnitSequence?.[0]?.sequence,
            );
            slot.Lesson = latestAttempt?.Lesson;
            slot.Unit = latestAttempt?.Unit;

            slot.progress = await getCourseProgress({
              courseId,
              users: users,
              lessonId: slot?.Lesson?.id,
            });
          } else {
            latestAttempt = notCompletedAttempts?.sort((a, b) => {
              const unitSeqA = a.Unit.UnitSequence?.[0]?.sequence || 0;
              const unitSeqB = b.Unit.UnitSequence?.[0]?.sequence || 0;

              if (unitSeqA !== unitSeqB) return unitSeqB - unitSeqA;

              const lessonSeqA = a.Lesson.LessonSequence?.[0]?.sequence || 0;
              const lessonSeqB = b.Lesson.LessonSequence?.[0]?.sequence || 0;

              return lessonSeqB - lessonSeqA;
            })[0];
          }
          slot.Lesson = latestAttempt?.Lesson;
          slot.Unit = latestAttempt?.Unit;

          slot.progress = await getCourseProgress({
            courseId,
            users: users,
            lessonId: slot?.Lesson?.id,
          });
        }
      }
    } else if (slot?.slot === "REGULAR" && mushafId) {
      const teacher = slot?.users?.find(
        (user: any) => user?.role === "TEACHER",
      );
      const student = slot?.users?.find(
        (user: any) => user?.role === "STUDENT",
      );
      const courseEnrollment = await db.courseEnrollment.findFirst({
        where: {
          deleted: false,
          Student: { deleted: false, User: { id: student?.id } },
          Teacher: { deleted: false, User: { id: teacher?.id } },
          Mushaf: { deleted: false, id: slot?.mushaf?.id },
        },
        select: {
          id: true,
          createdAt: true,
          isCompleted: true,
          Mushaf: {
            select: {
              id: true,
              title: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });

      if (courseEnrollment) {
        slot.CourseEnrollment = courseEnrollment;

        slot.enrollmentDate = courseEnrollment?.createdAt;
        slot.StudentProfile = await db.user.findUnique({
          where: { deleted: false, id: student?.id, role: "STUDENT" },
          select: {
            File: { select: { url: true, id: true } },
            id: true,
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                age: true,
                timezone: true,
                country: true,
              },
            },
          },
        });
        slot.TeacherProfile = await db.user.findUnique({
          where: { deleted: false, id: teacher?.id, role: "TEACHER" },
          select: {
            File: { select: { url: true, id: true } },
            id: true,
            ReceivedRatings: {
              where: { deleted: false, status: "APPROVED" },
              select: {
                id: true,
                RatingAnswers: {
                  select: {
                    id: true,
                    value: true,
                  },
                },
              },
            },
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                age: true,
                timezone: true,
              },
            },
          },
        });
      }

      const validMushafprogress = await db.mushafProgress.findFirst({
        where: {
          courseEnrollmentId: courseEnrollment?.id,
          deleted: false,
        },
        select: {
          id: true,
          CompletedVerses: true,
          // where the student is reading (shown on the student dashboard)
          CurrentVerseKey: true,
          CurrentChapter: { select: { id: true, nameSimple: true } },
          _count: {
            select: {
              CompletedChapters: true,
              CompletedJuzs: true,
              CompletedHizbs: true,
              CompletedPages: true,
            },
          },
        },
      });

      slot.MushafProgress = {
        completedVerses: validMushafprogress?.CompletedVerses?.length || 0,
        completedChapters: validMushafprogress?._count?.CompletedChapters || 0,
        completedJuzs: validMushafprogress?._count?.CompletedJuzs || 0,
        completedHizbs: validMushafprogress?._count?.CompletedHizbs || 0,
        completedPages: validMushafprogress?._count?.CompletedPages || 0,
        currentVerseKey: validMushafprogress?.CurrentVerseKey ?? null,
        currentChapter: validMushafprogress?.CurrentChapter?.nameSimple ?? null,
      };
    } else if (slot?.slot === "COVER_UP" && mushafId) {
      const student = slot?.users?.find(
        (user: any) => user?.role === "STUDENT",
      );
      const teacher = slot?.users?.find(
        (user: any) => user?.role === "TEACHER",
      );

      const courseEnrollment = await db.courseEnrollment.findFirst({
        where: {
          deleted: false,
          isSkipped: false,
          Student: { deleted: false, User: { id: student?.id } },
          Mushaf: { deleted: false, id: slot?.mushaf?.id },
        },
        select: {
          id: true,
          createdAt: true,
          isCompleted: true,
          Student: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              User: { select: { id: true, role: true } },
            },
          },
          Teacher: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              User: { select: { id: true, role: true } },
            },
          },
          Mushaf: {
            select: {
              id: true,
              title: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });

      const users = [];

      if (courseEnrollment?.Student?.User) {
        users.push({
          role: "STUDENT",
          id: courseEnrollment.Student.User.id,
        });
      }

      if (courseEnrollment?.Teacher?.User) {
        users.push({
          role: "TEACHER",
          id: courseEnrollment.Teacher.User.id,
        });
      }

      if (courseEnrollment) {
        slot.CourseEnrollment = courseEnrollment;

        slot.enrollmentDate = courseEnrollment?.createdAt;
        slot.StudentProfile = await db.user.findUnique({
          where: { deleted: false, id: student?.id, role: "STUDENT" },
          select: {
            File: { select: { url: true, id: true } },
            id: true,
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                age: true,
                timezone: true,
                country: true,
              },
            },
          },
        });
        slot.TeacherProfile = await db.user.findUnique({
          where: { deleted: false, id: teacher?.id, role: "TEACHER" },
          select: {
            File: { select: { url: true, id: true } },
            id: true,
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                age: true,
                timezone: true,
              },
            },
          },
        });
      }

      const validMushafprogress = await db.mushafProgress.findFirst({
        where: {
          courseEnrollmentId: courseEnrollment?.id,
          deleted: false,
        },
        select: {
          id: true,
          CompletedVerses: true,
          // where the student is reading (shown on the student dashboard)
          CurrentVerseKey: true,
          CurrentChapter: { select: { id: true, nameSimple: true } },
          _count: {
            select: {
              CompletedChapters: true,
              CompletedJuzs: true,
              CompletedHizbs: true,
              CompletedPages: true,
            },
          },
        },
      });

      slot.MushafProgress = {
        completedVerses: validMushafprogress?.CompletedVerses?.length || 0,
        completedChapters: validMushafprogress?._count?.CompletedChapters || 0,
        completedJuzs: validMushafprogress?._count?.CompletedJuzs || 0,
        completedHizbs: validMushafprogress?._count?.CompletedHizbs || 0,
        completedPages: validMushafprogress?._count?.CompletedPages || 0,
        currentVerseKey: validMushafprogress?.CurrentVerseKey ?? null,
        currentChapter: validMushafprogress?.CurrentChapter?.nameSimple ?? null,
      };
    } else if (slot?.slot === "DEMO" && demoCourseId) {
      const student = slot?.users?.find(
        (user: any) => user?.role === "STUDENT",
      );
      const teacher = slot?.users?.find(
        (user: any) => user?.role === "TEACHER",
      );
      const courseEnrollment = await db.courseEnrollment.findFirst({
        where: {
          deleted: false,
          Student: { deleted: false, User: { id: student?.id } },
          DemoCourse: { deleted: false, id: slot?.demoCourse?.id },
        },
        select: {
          id: true,
          createdAt: true,
          isCompleted: true,
          Student: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              User: { select: { id: true, role: true } },
            },
          },
          Teacher: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              User: { select: { id: true, role: true } },
            },
          },
          DemoCourse: {
            select: {
              id: true,
              title: true,
              Assessments: { where: { deleted: false } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });
      slot.Assessment = courseEnrollment?.DemoCourse?.Assessments;
      const users = [];

      if (courseEnrollment?.Student?.User) {
        users.push({
          role: "STUDENT",
          id: courseEnrollment.Student.User.id,
        });
      }

      if (courseEnrollment?.Teacher?.User) {
        users.push({
          role: "TEACHER",
          id: courseEnrollment.Teacher.User.id,
        });
      }
      if (courseEnrollment) {
        slot.CourseEnrollment = courseEnrollment;
        slot.enrollmentDate = courseEnrollment?.createdAt;
        slot.StudentProfile = await db.user.findUnique({
          where: { deleted: false, id: student?.id, role: "STUDENT" },
          select: {
            File: { select: { url: true, id: true } },
            id: true,
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                age: true,
                timezone: true,
                country: true,
              },
            },
          },
        });
        slot.TeacherProfile = await db.user.findUnique({
          where: { deleted: false, id: teacher?.id, role: "TEACHER" },
          select: {
            File: { select: { url: true, id: true } },
            id: true,
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                age: true,
                timezone: true,
              },
            },
          },
        });

        slot.startSession = true;
      }
    }
    // ****************************************************************************************************
    slot.slotId = slot?.parentSlotId;
    delete slot.parentSlotId;

    if (
      // Handle regular and cover up slot type
      (slot.slot === "REGULAR" || slot.slot === "COVER_UP") &&
      courseId &&
      slot?.Lesson?.id
    ) {
      slot.startSession = true;
      console.log("start session ");
    } else if (
      (slot.slot === "REGULAR" || slot.slot === "COVER_UP") &&
      mushafId
    ) {
      slot.startSession = true;
    } else if (slot.slot === "DEMO") {
      slot.startSession = true;
    } else {
      slot.startSession = false;
    }
    // newSlots.push(slot);
    const lessonAttempt = await db.lessonAttempt.findFirst({
      where: {
        deleted: false,
        lessonId: slot?.Lesson?.id,
        isCompleted: false,
        CourseEnrollment: {
          id: slot?.CourseEnrollment?.id,
          deleted: false,
        },
      },
      orderBy: { createdAt: "desc" },
      skip: 0,
      take: 1,
    });
    let lessonSlides;
    if (slot?.Lesson?.id) {
      lessonSlides = await db.lesson.findUnique({
        where: { deleted: false, id: slot?.Lesson.id },
      });
    }

    const validLessonAttempt = await db.lessonAttempt.findFirst({
      where: {
        deleted: false,
        lessonId: lessonSlides?.id,
        CourseEnrollment: {
          id: slot.CourseEnrollment?.id,
          deleted: false,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    slot.LessonProgress = {
      completedSlides:
        (lessonSlides && validLessonAttempt?.completedSlides) || 0,
      totalSlides: lessonSlides?.noOfSlides || 0,
    };
    return slot;
  } catch (error) {
    return error;
  }
};

export { upcommingSessionDetails };
