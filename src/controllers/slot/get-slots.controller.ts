import { Request, Response } from "express";
import db from "../../db";
import {
  firstNameLastName,
  sendingFirstLastName,
  shiftTime,
  convertTimezoneNew,
  firstNameLastNameConvert,
  convertSlotTimes,
} from "../../utils/slot/slot.utils";
import { SlotType, UserRole } from "@prisma/client";
import moment from "moment";
import { calculateCourseProgress } from "../../utils/course/Progress";
import { sumObtainedMarks } from "../../utils/quiz/answer-marks";
import { getUnitLessonForSession } from "../../utils/slot/upcomming.slot.utils";

import { nexOrPreviousLesson } from "../../utils/session/next-previous-lesson";
import {
  loadLessonSequenceMap,
  orderAttemptsForSession,
} from "../../utils/session/attempt-order";

export const getSlots = async (req: Request, res: Response) => {
  try {
    const userId = +req?.params?.userId;
    if (!req?.query?.userTimezone)
      return res.status(400).json({ message: "userTimezone is required!" });
    const userTimezone = req?.query?.userTimezone?.toString();

    const {
      startDate,
      endDate,
      viewCalAs,
    }: {
      startDate: string;
      endDate: string;
      viewCalAs: string;
    } = req.query as any;

    if (!startDate || !endDate) {
      return res
        .status(400)
        .json({ message: "startDate and endDate are required!" });
    }

    if (!userId)
      return res.status(400).json({ message: "UserId is required!" });

    const user = await db.user.findFirst({
      where: { id: +userId, deleted: false },
      select: {
        role: true,
        Teacher: {
          select: {
            availableTimeStart: true,
            availableTimeEnd: true,
            timezone: true,
            UserTimeInfo: true,
          },
        },
        MainScheduler: {
          select: {
            shiftTimeStart: true,
            shiftTimeEnd: true,
            timezone: true,
            UserTimeInfo: true,
          },
        },
        Scheduler: {
          select: {
            shiftTimeStart: true,
            shiftTimeEnd: true,
            timezone: true,
            UserTimeInfo: true,
          },
        },
        Agent: {
          select: {
            shiftTimeStart: true,
            shiftTimeEnd: true,
            timezone: true,
            UserTimeInfo: true,
          },
        },
        Hr: {
          select: {
            shiftTimeStart: true,
            shiftTimeEnd: true,
            timezone: true,
            UserTimeInfo: true,
          },
        },
        Admin: {
          select: {
            shiftTimeStart: true,
            shiftTimeEnd: true,
            timezone: true,
            UserTimeInfo: true,
          },
        },
        LmsManager: {
          select: {
            shiftTimeStart: true,
            shiftTimeEnd: true,
            timezone: true,
            UserTimeInfo: true,
          },
        },
      },
    });

    let shiftTimeStart, shiftTimeEnd, timezone, UserTimeInfoArray;

    if (user) {
      const { timeStart, timeEnd, timeZone, UserTimeInfo }: any = shiftTime({
        user,
      });

      shiftTimeStart = timeStart;
      shiftTimeEnd = timeEnd;
      timezone = timeZone;
      UserTimeInfoArray = UserTimeInfo;
    }

    const parentSlots = await db.slot.findMany({
      where: {
        deleted: false,
        User: { some: { id: +userId } },
        OR: [
          {
            rRuleEnd: {
              gte: startDate,
            },
          },
          {
            repeat: "no-repeat",
            addTimeStart: { gte: startDate },
          },
          {
            isParent: true,

            OR: [
              {
                rRuleEnd: {
                  gte: startDate,
                },
              },
              {
                rRuleEnd: null,
              },
            ],
          },
        ],
      },
      select: {
        id: true,
        addTimeStart: true,
        addTimeEnd: true,
        timezone: true,
        repeat: true,
        duration: true,
        rRuleEnd: true,
        borderColor: true,
        backgroundColor: true,
        slotType: true,
        status: true,
        addDate: true,
        reason: true,
        Course: { where: { deleted: false }, select: { id: true } },
        Children: {
          where: {
            deleted: false,
            OR: [
              {
                rRuleEnd: {
                  gte: startDate,
                },
              },
              {
                repeat: "no-repeat",
                addTimeStart:
                  viewCalAs === "dayGridMonth"
                    ? {
                        gte: moment(startDate)
                          .subtract(8, "day")
                          .utc()
                          .format(),
                      }
                    : {
                        gte: startDate,
                      },
              },
              {
                isParent: true,
                addTimeStart:
                  viewCalAs === "dayGridMonth"
                    ? {
                        lte: moment(endDate).subtract(8, "day").utc().format(),
                      }
                    : {
                        lte: endDate,
                      },
                OR: [
                  {
                    rRuleEnd: {
                      gte: startDate,
                    },
                  },
                  {
                    rRuleEnd: null,
                  },
                ],
              },
            ],
          },
          select: {
            id: true,
            addTimeStart: true,
          },
        },
        User: {
          select: {
            id: true,
            username: true,
            role: true,
            email: true,
            Student: firstNameLastNameConvert,
            Admin: firstNameLastName,
            Agent: firstNameLastName,
            LmsManager: firstNameLastName,
            Hr: firstNameLastName,
            MainScheduler: firstNameLastName,
            Scheduler: firstNameLastName,
            Teacher: firstNameLastName,
            File: {
              select: {
                url: true,
                id: true,
              },
            },
          },
        },
        Parent: {
          select: {
            id: true,
          },
        },
        RootParent: {
          where: { deleted: false },
          select: { id: true, addTimeStart: true, addTimeEnd: true },
        },
      },
    });

    // console.log({ parentSlots });

    const formattedParentSlots: any = [];
    // find the grand parent of slot
    for (const parentSlot of parentSlots) {
      const grandParent: any = parentSlot.RootParent;
      if (grandParent) {
        formattedParentSlots.push({
          ...parentSlot,
          grandParentSlot: grandParent.id,
          grandParentAddTimeStart: grandParent.addTimeStart,
          grandParentAddTimeEnd: grandParent.addTimeEnd,
        });
      } else {
        formattedParentSlots.push({
          ...parentSlot,
          grandParentSlot: undefined,
          grandParentAddTimeStart: undefined,
          grandParentAddTimeEnd: undefined,
        });
      }
    }

    const firstSlots = await db.$queryRaw<
      {
        courseId: number;
        teacherId: number;
        studentId: number;
        firstTime: Date;
      }[]
    >`
  SELECT
    s."courseId",
    t."id" AS "teacherId",
    st."id" AS "studentId",
    MIN(s."addTimeStart") AS "firstTime"
  FROM "Slot" s
  JOIN "_SlotToUser" su1 ON su1."A" = s.id
  JOIN "User" t ON t.id = su1."B"
  JOIN "_SlotToUser" su2 ON su2."A" = s.id
  JOIN "User" st ON st.id = su2."B" AND st.role = 'STUDENT'
  WHERE s.deleted = false
    AND s."slotType" = 'REGULAR'
    AND t.id = ${userId}
  GROUP BY s."courseId", t.id, st.id
`;

    const firstSlotMap = new Map<string, number>();

    for (const fs of firstSlots) {
      const key = `${fs.courseId}-${fs.teacherId}-${fs.studentId}`;
      firstSlotMap.set(key, fs.firstTime.getTime());
    }

    // console.log('formattedParentSlots==>>>', formattedParentSlots.length);

    const slotsFormation = await Promise.all(
      formattedParentSlots?.map(async (slot: any) => {
        if (slot?.repeat !== "no-repeat") {
          const rRuleArray = convertSlotTimes({
            slot,
            userTimezone,
            startDate,
            endDate,
          });
          return await Promise.all(
            // Create multiple slot objects from rRuleArray and merge them into the final array
            rRuleArray?.map(async (item: any) => {
              const rrule = item.rrule;
              let isFirstSlot = false;
              if (slot?.slotType === "REGULAR") {
                const teacherId = slot?.User?.find(
                  (user: any) => user?.role === "TEACHER",
                )?.id;

                const studentId = slot?.User?.find(
                  (user: any) => user?.role === "STUDENT",
                )?.id;

                const key = `${slot?.Course?.id}-${teacherId}-${studentId}`;
                const firstTimeTs = firstSlotMap.get(key);

                isFirstSlot =
                  firstTimeTs !== undefined &&
                  firstTimeTs === new Date(slot.addTimeStart).getTime();
              }
              return {
                id: slot.id + Math.random(),
                parentSlotId: slot?.id,
                slotColor:
                  slot.slotType === "REGULAR" && isFirstSlot && "#6926b5",
                users: slot?.User?.map((user: any) => ({
                  name: user?.username,
                  id: user.id,
                  email: user.email,
                  role: user.role,
                  ...sendingFirstLastName({ user }),
                  ...(user.File
                    ? {
                        src: `${process.env.BACKEND_BASEURL}/${user.File.url}`,
                        imageId: user.File.id,
                      }
                    : {}),
                })),
                repeat: slot.repeat,
                rrule,
                reason: slot.reason,
                duration: slot.duration,
                addDate: slot.addDate,
                timezone: slot.timezone,
                slotStartTime: slot.addTimeStart,
                slotEndTime: slot.addTimeEnd,
                slotType: slot.slotType,
                status: slot.status,
              };
            }),
          );
        } else {
          // console.log("not repeat ===>>", slot);
          let isFirstSlot = false;
          if (slot?.slotType === "REGULAR") {
            const teacherId = slot?.User?.find(
              (user: any) => user?.role === "TEACHER",
            )?.id;

            const studentId = slot?.User?.find(
              (user: any) => user?.role === "STUDENT",
            )?.id;

            const key = `${slot?.Course?.id}-${teacherId}-${studentId}`;
            const firstTimeTs = firstSlotMap.get(key);

            isFirstSlot =
              firstTimeTs !== undefined &&
              firstTimeTs === new Date(slot.addTimeStart).getTime();
          }
          return {
            id: slot.id,
            parentSlotId: slot?.id,
            slotColor: slot.slotType === "REGULAR" && isFirstSlot && "#6926b5",
            users: slot?.User?.map((user: any) => ({
              name: user.username,
              id: user.id,
              email: user.email,
              role: user.role,
              ...sendingFirstLastName({ user }),
              ...(user.File
                ? {
                    src: `${process.env.BACKEND_BASEURL}/${user.File.url}`,
                    imageId: user.File.id,
                  }
                : {}),
            })),
            repeat: slot.repeat,
            // rRuleEnd: slot.rRuleEnd,
            // borderColor: slot.borderColor,
            reason: slot.reason,
            start: slot.addTimeStart,
            end: slot.addTimeEnd,
            slotStartTime: slot.addTimeStart, //don't remove this
            slotEndTime: slot.addTimeEnd, //don't remove this
            addDate: slot.addDate,
            timezone: slot.timezone,
            slotType: slot.slotType,
            status: slot.status,
            // Provide default values for rrule and duration
            rrule: null, // Default value for non-repeated slots
            duration: null,
          };
        }
      }),
    );

    return res.status(200).json({
      slots: slotsFormation?.flat(),
      ...(user?.role !== UserRole.STUDENT &&
      shiftTimeStart &&
      shiftTimeEnd &&
      timezone
        ? {
            shiftTime: convertTimezoneNew(
              shiftTimeStart,
              shiftTimeEnd,
              "UTC",
              userTimezone,
              startDate,
              endDate,
            ),
          }
        : {}),
    });
  } catch (error) {
    console.log("error in getting slots ===>>>", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

export const getSlotById = async (req: Request, res: Response) => {
  try {
    const slotId = req?.params?.slotId;
    const userId = (req as any).userId;

    // this will only work if person wants to see next or previous lesson
    const {
      nextLesson,
      previousLesson,
      previousLessonId,
      previousUnitId,
      lessonId: requestedLessonId,
    }: any = req?.query;

    if (!slotId)
      return res.status(400).json({ message: "SlotId is required!" });

    const slot: any = await db.slot.findUnique({
      where: {
        deleted: false,
        id: +slotId,
      },
      include: {
        Course: {
          select: {
            id: true,
            title: true,
          },
        },
        DemoCourse: {
          select: {
            id: true,
            title: true,
            // the course the demo is linked to: its activities show in the demo session
            courseId: true,
            Document: { where: { deleted: false } },
            slideDeck: true,
            DemoCourseSlides: {
              where: { deleted: false },
              select: {
                id: true,
                url: true,
                mimeType: true,
              },
            },
            teacherNotes: true,
          },
        },
        Mushaf: {
          select: {
            id: true,
            title: true,
          },
        },
        LessonAttempt: {
          where: {
            deleted: false,
            ...(requestedLessonId && {
              lessonId: Number(requestedLessonId),
            }),
          },
          select: {
            id: true,
            SessionNotes: true,
            isCompleted: true,
            completedSlides: true,
            Lesson: {
              select: {
                id: true,
                title: true,
                description: true,
                slideDeck: true,
                noOfSlides: true,
                Slides: {
                  where: { deleted: false },
                  select: {
                    id: true,
                    url: true,
                    mimeType: true,
                  },
                },
                teacherNotes: true,
                Document: true,
              },
            },
            Unit: {
              select: {
                id: true,
                title: true,
                Course: { select: { id: true } },
              },
            },
            QuizAttempt: {
              include: {
                Quiz: {
                  select: {
                    id: true,
                    LessonQuizSequence: {
                      where: { deleted: false },
                      select: { id: true, sequence: true },
                    },
                  },
                },
              },
              orderBy: { createdAt: "desc" },
            },
          },
          orderBy: { createdAt: "desc" },
        },
        AssessmentAttempt: {
          where: { deleted: false },
          include: {
            Assessment: {
              include: { Questions: { where: { deleted: false } } },
            },
          },
        },
        VerseAttempts: {
          where: { deleted: false },
          select: {
            id: true,
            VerseKey: true,
            completedAt: true,
          },
        },
        User: {
          select: {
            id: true,
            username: true,
            email: true,
            role: true,
            File: { select: { mimeType: true, url: true } },
            Student: {
              select: {
                id: true,
                userId: true,
                age: true,
                country: true,
                firstName: true,
                lastName: true,
                timezone: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    isCompleted: true,
                  },
                  include: {
                    Course: {
                      select: {
                        id: true,
                        title: true,
                        Illustration: { select: { id: true, url: true } },
                      },
                    },
                  },
                  orderBy: { createdAt: "desc" },
                  take: 1,
                },
                _count: {
                  select: {
                    CourseEnrollment: { where: { deleted: false } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!slot) return res.status(404).json({ message: "No slot found!" });

    const mushafId = slot?.Mushaf?.id;

    if (slot?.slotType !== "DEMO") {
      if (!mushafId) {
        const lessonId =
          slot?.LessonAttempt?.[0]?.Lesson?.id || requestedLessonId;

        const student = slot?.User?.find(
          (user: any) => user?.role === "STUDENT",
        );
        const courseId = slot?.Course?.id;

        const CourseEnrollment = await db.courseEnrollment.findFirst({
          where: {
            deleted: false,
            isSkipped: false,
            Student: {
              deleted: false,
              User: { deleted: false, archived: false, id: student?.id },
            },
            ...(slot?.slotType !== SlotType.COVER_UP && {
              Teacher: {
                deleted: false,
                User: { deleted: false, archived: false, id: +userId },
              },
            }),
            Course: { deleted: false, id: courseId },
          },
          orderBy: { createdAt: "desc" },
          include: {
            Course: {
              select: {
                id: true,
                title: true,
                Subject: { select: { id: true, title: true } },
              },
            },
            DemoCourse: true,
            LessonAttempt: {
              where: { deleted: false },
              orderBy: { createdAt: "desc" },
              select: {
                id: true,
                SessionNotes: true,
                isCompleted: true,
                isSkipped: true,
                completedSlides: true,
                Lesson: {
                  select: {
                    id: true,
                    title: true,
                    description: true,
                    slideDeck: true,
                    Slides: {
                      where: { deleted: false },
                      select: {
                        id: true,
                        url: true,
                        mimeType: true,
                      },
                    },
                    teacherNotes: true,
                    noOfSlides: true,
                    Document: true,
                  },
                },
                CourseEnrollment: {
                  select: {
                    Course: {
                      where: {
                        deleted: false,
                      },
                      select: {
                        id: true,
                        title: true,
                        Subject: {
                          where: {
                            deleted: false,
                          },
                          select: {
                            id: true,
                            title: true,
                          },
                        },
                      },
                    },
                  },
                },
                Unit: {
                  select: {
                    id: true,
                    title: true,
                    UnitSequence: {
                      where: { deleted: false, courseId: courseId },
                      select: { id: true, sequence: true },
                    },
                    Course: {
                      select: { id: true },
                    },
                  },
                },
                QuizAttempt: {
                  include: {
                    Quiz: {
                      select: {
                        id: true,
                        LessonQuizSequence: {
                          where: { deleted: false },
                          select: { id: true, sequence: true },
                        },
                      },
                    },
                  },
                  orderBy: { createdAt: "desc" },
                },
                LearningAttempts: {
                  where: {
                    isSkipped: false,
                  },
                  select: {
                    id: true,
                    Activity: {
                      include: {
                        Image: {
                          select: {
                            id: true,
                            url: true,
                            mimeType: true,
                          },
                        },
                      },
                    },
                    Kalma: {
                      include: {
                        Image: {
                          select: {
                            id: true,
                            url: true,
                            mimeType: true,
                          },
                        },
                      },
                    },
                    Dua: {
                      include: {
                        Image: {
                          select: {
                            id: true,
                            url: true,
                            mimeType: true,
                          },
                        },
                      },
                    },
                    status: true,
                    isRetake: true,
                    contentType: true,
                  },
                },
              },
            },
          },
        });

        const result = await getUnitLessonForSession(
          CourseEnrollment?.id,
          CourseEnrollment?.courseId,
        );
        slot.studentLessonProgress = result;

        if (!CourseEnrollment) {
          return res
            .status(403)
            .json({ message: "Course enrollment not found!" });
        }

        // The attempts come back unsorted, and the page and the next/previous
        // lesson logic treat the LAST one as the current lesson. Sort them by
        // where the student actually is in the course so "last" is right, and
        // leave out untouched leftover attempts on skipped lessons. (A specific
        // requested lesson is returned as is.)
        slot.LessonAttempt = requestedLessonId
          ? CourseEnrollment.LessonAttempt.filter(
              (attempt: any) => attempt.Lesson.id === Number(requestedLessonId),
            )
          : orderAttemptsForSession(
              CourseEnrollment.LessonAttempt,
              await loadLessonSequenceMap(CourseEnrollment.LessonAttempt),
            );
        const newestQuizAttempt = await db.quizAttempt.findFirst({
          where: {
            LessonAttempt: {
              CourseEnrollment: {
                deleted: false,
                id: CourseEnrollment?.id,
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

        if (CourseEnrollment) {
          slot.courseProgress = await calculateCourseProgress(
            CourseEnrollment?.id,
          );
        }

        slot.QuizMarks = { totalMarks, obtainedMarks };
        slot.enrollmentDate = CourseEnrollment?.createdAt;

        // console.log(
        //   "iddd",
        //   { lessonId, previousLessonId, nextLesson, previousLesson },
        //   nextLesson === "true" || previousLesson === "true"
        //     ? +previousLessonId
        //     : +lessonId,
        // );

        // find unit of next lesson
        const currentLessonUnit: any = await db.lesson.findFirst({
          where: {
            deleted: false,
            id:
              nextLesson === "true" || previousLesson === "true"
                ? +previousLessonId
                : +lessonId,
          },
          select: { Unit: { select: { id: true, title: true } } },
        });

        // console.dir(currentLessonUnit, { depth: null });

        await nexOrPreviousLesson({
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
        });

        const allAttemptsCompleted =
          slot && slot?.LessonAttempt?.length > 0
            ? slot?.LessonAttempt?.every((a: any) => a?.isCompleted === true)
            : false;

        slot.retake = allAttemptsCompleted;
      } else {
        const student = slot?.User?.find(
          (user: any) => user?.role === "STUDENT",
        );

        const CourseEnrollment: any = await db.courseEnrollment.findFirst({
          where: {
            deleted: false,
            isSkipped: false,
            Student: {
              deleted: false,
              User: { deleted: false, archived: false, id: student?.id },
            },
            ...(slot?.slotType !== SlotType.COVER_UP && {
              Teacher: {
                deleted: false,
                User: { deleted: false, archived: false, id: +userId },
              },
            }),
            Mushaf: { deleted: false, id: mushafId },
          },
          orderBy: { createdAt: "desc" },
          include: {
            Mushaf: {
              select: {
                Chapters: true,
                Juzs: true,
                Pages: true,
              },
            },
            // assigned teacher shown in the session header, with their rating
            Teacher: {
              select: {
                firstName: true,
                lastName: true,
                User: {
                  select: {
                    ReceivedRatings: {
                      where: { deleted: false },
                      select: { RatingAnswers: { select: { value: true } } },
                    },
                  },
                },
              },
            },
            MushafProgress: {
              where: {
                deleted: false,
              },
              select: {
                id: true,
                CurrentChapter: true,
                CompletedChapters: true,
                CurrentJuz: true,
                CompletedJuzs: true,
                CurrentPage: true,
                CompletedPages: true,
                CurrentHizb: true,
                CompletedHizbs: true,
                CompletedVerses: true,
                CurrentVerseKey: true,
                _count: {
                  select: {
                    CompletedChapters: true,
                    CompletedJuzs: true,
                    CompletedPages: true,
                    CompletedHizbs: true,
                  },
                },
              },
            },
            BookMarkedVerses:{
              where: {
                deleted: false,
              },
              select:{
                id: true,
                VerseKey: true,
              }
            }
          },
        });

        if (!CourseEnrollment) {
          return res
            .status(403)
            .json({ message: "Course enrollment not found!" });
        }

        slot.enrollmentId = CourseEnrollment?.id;
        slot.enrollmentDate = CourseEnrollment?.createdAt;
        // bookmarks exist even before the student has any progress
        slot.BookMarkedVerses = CourseEnrollment?.BookMarkedVerses ?? [];

        // same rating rule as the teacher list: every 1-5 answer of the
        // teacher's received ratings
        const ratings = CourseEnrollment?.Teacher?.User?.ReceivedRatings ?? [];
        const answers = ratings
          .flatMap((rating: any) => rating?.RatingAnswers ?? [])
          .map((answer: any) => Number(answer?.value))
          .filter((value: number) => value >= 1 && value <= 5);
        slot.assignedTeacher = CourseEnrollment?.Teacher
          ? {
              name: `${CourseEnrollment.Teacher.firstName ?? ""} ${
                CourseEnrollment.Teacher.lastName ?? ""
              }`.trim(),
              averageRating: answers.length
                ? Number(
                    (
                      answers.reduce((sum: number, v: number) => sum + v, 0) /
                      answers.length
                    ).toFixed(1),
                  )
                : 0,
              totalRatings: ratings.length,
            }
          : null;

        if (CourseEnrollment.MushafProgress) {
          CourseEnrollment.MushafProgress._count.TotalVerses = 6236; // Total verses in quran
          CourseEnrollment.MushafProgress._count.CompletedVerses =
            CourseEnrollment?.MushafProgress?.CompletedVerses?.length;
          slot.MushafProgress = CourseEnrollment?.MushafProgress;
        } else {
          slot.MushafProgress = null;
        }
      }
    } else {
      const student = slot?.User?.find((user: any) => user?.role === "STUDENT");

      const demoCourseId = slot?.DemoCourse?.id;

      const CourseEnrollment = await db.courseEnrollment.findFirst({
        where: {
          deleted: false,
          isSkipped: false,
          Student: {
            deleted: false,
            User: { deleted: false, archived: false, id: student?.id },
          },
          ...(slot?.slotType !== SlotType.COVER_UP && {
            Teacher: {
              deleted: false,
              User: { deleted: false, archived: false, id: +userId },
            },
          }),
          DemoCourse: { deleted: false, id: demoCourseId },
        },
        orderBy: { createdAt: "desc" },
        include: {
          DemoCourse: true,
          LessonAttempt: {
            where: { deleted: false },
            select: {
              id: true,
              isCompleted: true,
            },
          },
        },
      });

      if (!CourseEnrollment) {
        return res
          .status(403)
          .json({ message: "Course enrollment not found!" });
      }

      slot.isDemoCompleted = CourseEnrollment?.isCompleted;
    }

    return res.status(200).json({ slot });
  } catch (error) {
    console.log("error in getting slots ===>>>", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};
