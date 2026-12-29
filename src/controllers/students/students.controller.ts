import { Request, Response } from "express";
import db from "../../db";
import { createStudentSearchConditions } from "../user/user.controller";
import { SlotStatus, SlotType, UserRole } from "@prisma/client";
import moment from "moment-timezone";
import { upcommingSessionDetails } from "../../utils/session/upcomming.utils";
import { initialFilterStats, initialStats } from "../summary/summary.data";
import { getSlots, slotsFormation } from "../../utils/summary/summary.utils";
import { calculateCourseProgress } from "../../utils/course/Progress";
import { sumObtainedMarks } from "../../utils/quiz/answer-marks";
interface TopStudent {
  id: number;
  name: string;
  fileId: number | null;
  url: string | null;
  mimeType: string | null;
}

const studentsByCountries = async (req: Request, res: Response) => {
  try {
    const students = await db.student.groupBy({
      by: ["country"],
      where: { deleted: false },
      _count: { _all: true },
    });
    res.status(200).json(students);
  } catch (err) {
    res.status(500).json({ message: err });
  }
};

const getTopStudents = async (req: Request, res: Response) => {
  try {
    const topStudents = await db.$queryRaw<TopStudent[]>`
      SELECT 
        s.id,
        CONCAT(s."firstName", ' ', s."lastName") AS name,
        f.id AS "fileId",
        f.url,
        f."mimeType"
      FROM "Student" s
      INNER JOIN "User" u ON s."userId" = u.id
      LEFT JOIN "File" f ON f."userId" = u.id
      WHERE s.deleted = false AND u.deleted = false
      ORDER BY s.id ASC
      LIMIT 5
    `;

    const formatted = topStudents?.map((student: any) => ({
      id: student?.id,
      name: student?.name,
      File: student?.fileId
        ? {
            id: student?.fileId,
            url: student?.url,
            mimeType: student?.mimeType,
          }
        : null,
    }));

    res.json({ topStudents: formatted });
  } catch (error) {
    console.error("Error fetching top students:", error);
    res.status(500).json({ error: "Failed to fetch top students" });
  }
};

const getSlotStudents = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const skip = (req?.query?.skip ? +req?.query?.skip : undefined) || 0;
    const take = (req?.query?.take ? +req?.query?.take : undefined) || 10;
    const teacherId = req?.query?.teacherId;
    const slotType = req?.query?.slotType;

    const search =
      typeof req?.query?.search === "string" ? req?.query?.search : "";

    const searchWords = search?.split(" ");
    if (
      slotType === SlotType.REGULAR &&
      // || slotType === SlotType.DEMO we have to uncommit this wen we make demo courses

      !teacherId
    ) {
      return res.status(400).json({ message: "Teacher id is required!" });
    }
    if (teacherId) {
      const isTeacher = await db.user.findFirst({
        where: { id: +teacherId, deleted: false },
      });
      if (!isTeacher) {
        return res.status(400).json({ message: "Teacher not found!" });
      }
    }
    const roleSearchCondition = createStudentSearchConditions(searchWords);

    const user = await db.user.findFirst({
      where: { id: +userId, deleted: false },
      include: {
        Scheduler: true,
        MainScheduler: true,
        Agent: true,
        Hr: true,
        Student: true,
      },
    });

    let students: any = [];
    let count;
    if (user?.role === UserRole.MAIN_SCHEDULER) {
      count = await db.user.count({
        where: {
          deleted: false,
          role: UserRole.STUDENT,
          ...(teacherId &&
            (slotType === SlotType.REGULAR || slotType === SlotType.DEMO) && {
              Student: {
                CourseEnrollment: { some: { Teacher: { userId: +teacherId } } },
              },
            }),
          AND: [
            {
              Student: {
                ...(user?.Scheduler?.id
                  ? {
                      CourseEnrollment: {
                        some: {
                          Teacher: {
                            schedulerId: user?.Scheduler?.id,
                          },
                        },
                      },
                    }
                  : {
                      CourseEnrollment: {
                        some: {
                          Teacher: {
                            Scheduler: {
                              mainSchedulerId: user?.MainScheduler?.id,
                            },
                          },
                        },
                      },
                    }),
              },
            },
            {
              OR: [
                { username: { contains: search, mode: "insensitive" } },
                { Student: roleSearchCondition },
              ],
            },
          ],
        },
      });

      students = await db.user.findMany({
        where: {
          deleted: false,
          role: UserRole.STUDENT,
          ...(teacherId &&
            (slotType === SlotType.REGULAR || slotType === SlotType.DEMO) && {
              Student: {
                CourseEnrollment: { some: { Teacher: { userId: +teacherId } } },
              },
            }),
          AND: [
            {
              Student: {
                ...(user?.Scheduler?.id
                  ? {
                      CourseEnrollment: {
                        some: {
                          Teacher: {
                            schedulerId: user?.Scheduler?.id,
                          },
                        },
                      },
                    }
                  : {
                      CourseEnrollment: {
                        some: {
                          Teacher: {
                            Scheduler: {
                              mainSchedulerId: user?.MainScheduler?.id,
                            },
                          },
                        },
                      },
                    }),
              },
            },
            {
              OR: [
                { username: { contains: search, mode: "insensitive" } },
                { Student: roleSearchCondition },
              ],
            },
          ],
        },
        include: {
          Student: {
            select: {
              firstName: true,
              lastName: true,
              id: true,
              timezone: true,
              userId: true,
            },
          },
        },
        skip,
        take,
      });
    } else if (user?.role === UserRole.AGENT) {
      count = await db.user.count({
        where: {
          deleted: false,
          role: UserRole.STUDENT,
          ...(teacherId &&
            (slotType === SlotType.REGULAR || slotType === SlotType.DEMO) && {
              Student: {
                CourseEnrollment: { some: { Teacher: { userId: +teacherId } } },
              },
            }),
          AND: [
            {
              Student: {
                Agent: { id: user?.Agent?.id },
              },
            },
            {
              OR: [
                { username: { contains: search, mode: "insensitive" } },
                { Student: roleSearchCondition },
              ],
            },
          ],
        },
      });

      students = await db.user.findMany({
        where: {
          deleted: false,
          role: UserRole.STUDENT,
          ...(teacherId &&
            (slotType === SlotType.REGULAR || slotType === SlotType.DEMO) && {
              Student: {
                CourseEnrollment: { some: { Teacher: { userId: +teacherId } } },
              },
            }),
          AND: [
            {
              Student: {
                Agent: { id: user?.Agent?.id },
              },
            },
            {
              OR: [
                { username: { contains: search, mode: "insensitive" } },
                { Student: roleSearchCondition },
              ],
            },
          ],
        },
        include: {
          Student: {
            select: {
              firstName: true,
              lastName: true,
              id: true,
              timezone: true,
              userId: true,
            },
          },
        },
        skip,
        take,
      });
    } else {
      count = await db.user.count({
        where: {
          deleted: false,
          role: UserRole.STUDENT,
          ...(teacherId &&
            (slotType === SlotType.REGULAR || slotType === SlotType.DEMO) && {
              Student: {
                CourseEnrollment: { some: { Teacher: { userId: +teacherId } } },
              },
            }),
          OR: [
            { username: { contains: search, mode: "insensitive" } },
            { Student: roleSearchCondition },
          ],
        },
      });

      students = await db.user.findMany({
        where: {
          deleted: false,
          role: UserRole.STUDENT,
          ...(teacherId &&
            (slotType === SlotType.REGULAR || slotType === SlotType.DEMO) && {
              Student: {
                CourseEnrollment: { some: { Teacher: { userId: +teacherId } } },
              },
            }),
          OR: [
            { username: { contains: search, mode: "insensitive" } },
            { Student: roleSearchCondition },
          ],
        },
        include: {
          Student: {
            select: {
              firstName: true,
              lastName: true,
              id: true,
              timezone: true,
              userId: true,
            },
          },
        },
        skip,
        take,
      });
    }

    return res.status(200).json({
      students,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log("fetching students in solt ", error);

    return res.status(500).json({ message: "Internal server error!", error });
  }
};

// Mushafs and courses have separate ids, so a mushaf is listed among a teacher's
// courses as "mushaf-<id>"
const MUSHAF_KEY_PREFIX = "mushaf-";
const TOTAL_QURAN_VERSES = 6236;

const getStudentsByTeacherCourse = async (req: Request, res: Response) => {
  try {
    const userId = Number(req.query.userId);

    if (!userId) {
      return res.status(400).json({
        message: "Teacher user ID is required!",
      });
    }

    const enrollments = await db.courseEnrollment.findMany({
      where: {
        deleted: false,
        isCompleted: false,
        Teacher: {
          deleted: false,
          User: {
            deleted: false,
            archived: false,
            id: userId,
          },
        },
        Student: {
          deleted: false,
          User: {
            deleted: false,
            archived: false,
          },
        },
        // a mushaf enrollment has no course
        OR: [{ Course: { deleted: false } }, { Mushaf: { deleted: false } }],
      },
      orderBy: {
        Course: {
          title: "asc",
        },
      },
      select: {
        id: true,
        courseId: true,
        studentId: true,
        Course: {
          select: {
            id: true,
            title: true,
          },
        },
        Mushaf: {
          select: {
            id: true,
            title: true,
          },
        },
        Student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            createdAt: true,
            User: {
              select: {
                id: true,
                File: {
                  select: {
                    id: true,
                    url: true,
                    mimeType: true,
                    deleted: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    const courseMap = new Map<
      number | string,
      {
        id: number | string;
        title: string;
        students: any[];
      }
    >();

    for (const enrollment of enrollments) {
      const course = enrollment.Course
        ? { id: enrollment.Course.id, title: enrollment.Course.title }
        : enrollment.Mushaf
          ? {
              id: `${MUSHAF_KEY_PREFIX}${enrollment.Mushaf.id}`,
              title: enrollment.Mushaf.title || "Mushaf",
            }
          : null;

      if (!course) {
        continue;
      }

      // Create course entry if not exists
      if (!courseMap.has(course.id)) {
        courseMap.set(course.id, { ...course, students: [] });
      }

      const student = enrollment.Student;

      const sanitizedStudent = {
        ...student,
        User: {
          ...student.User,
          File:
            student.User.File && !student.User.File.deleted
              ? {
                  id: student.User.File.id,
                  url: student.User.File.url,
                  mimeType: student.User.File.mimeType,
                }
              : null,
        },
      };

      courseMap.get(course.id)!.students.push(sanitizedStudent);
    }

    const teacherCourses = Array.from(courseMap.values()).map((course) => {
      // Remove duplicate students
      const uniqueStudents = Array.from(
        new Map(
          course?.students.map((student: any) => [student?.id, student]),
        ).values(),
      );

      return {
        id: course?.id,
        title: course?.title,
        studentCount: uniqueStudents.length,
        students: uniqueStudents,
      };
    });

    const totalStudents = teacherCourses.reduce(
      (sum, course) => sum + course?.studentCount,
      0,
    );

    return res.status(200).json({
      totalStudents,
      teacherCourses,
    });
  } catch (error) {
    console.error("Fetching teacher courses failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error!",
      error,
    });
  }
};

const getCourseStudents = async (req: Request, res: Response) => {
  try {
    const { userId, courseId, status } = req.query;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    if (!userId) {
      return res.status(400).json({
        message: "Teacher user ID is required!",
      });
    }

    if (!courseId) {
      return res.status(400).json({
        message: "Course ID is required!",
      });
    }

    const isMushaf = String(courseId).startsWith(MUSHAF_KEY_PREFIX);
    const id = Number(String(courseId).replace(MUSHAF_KEY_PREFIX, ""));

    if (!id) {
      return res.status(400).json({
        message: "Valid course ID is required!",
      });
    }

    const enrollmentWhere: any = {
      deleted: false,
      ...(isMushaf ? { mushafId: id } : { courseId: id }),
      Teacher: {
        deleted: false,
        User: {
          deleted: false,
          archived: false,
          id: +userId,
        },
      },
      Student: {
        deleted: false,
        User: {
          deleted: false,
          archived: false,
        },
      },
    };

    // Filter by status
    if (status === "completed") {
      enrollmentWhere.isCompleted = true;
    } else if (status === "inprogress") {
      enrollmentWhere.isCompleted = false;
    }

    const [enrollments, count] = await Promise.all([
      db.courseEnrollment.findMany({
        where: enrollmentWhere,
        skip: +skip,
        take: +take,
        orderBy: {
          createdAt: "desc",
        },
        select: {
          id: true,
          isCompleted: true,
          createdAt: true,
          completeAt: true,
          isSkipped: true,
          LessonAttempt: true,
          Course: { select: { id: true, title: true, DemoCourses: true } },
          Mushaf: { select: { id: true, title: true } },
          MushafProgress: {
            where: { deleted: false },
            select: { CompletedVerses: true },
          },
          Teacher: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              User: {
                select: { id: true },
              },
            },
          },
          Student: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              User: {
                select: {
                  id: true,
                  File: {
                    where: {
                      deleted: false,
                    },
                    select: {
                      id: true,
                      url: true,
                      mimeType: true,
                    },
                  },
                },
              },
            },
          },
        },
      }),

      db.courseEnrollment.count({
        where: enrollmentWhere,
      }),
    ]);

    const enrollmentsWithProgress = await Promise.all(
      enrollments?.map(async ({ MushafProgress, ...enrollment }) => {
        let progress;
        if (isMushaf) {
          const completedVerses = MushafProgress?.CompletedVerses?.length || 0;
          progress = { progress: (completedVerses / TOTAL_QURAN_VERSES) * 100 };
        } else {
          progress = await calculateCourseProgress(enrollment?.id);
        }
        return {
          ...enrollment,
          progress,
        };
      }),
    );

    return res.status(200).json({
      count,
      nextFrom: count >= take + skip ? take + skip : false,
      enrollments: enrollmentsWithProgress,
    });
  } catch (error) {
    console.log(error);

    return res.status(500).json({
      message: "Internal server error!",
      error,
    });
  }
};

const getAssignedActiveStudents = async (req: Request, res: Response) => {
  const teacherId: any = req?.query?.teacherId || undefined;
  const startDate: any = req?.query?.startDate || undefined;
  const endDate: any = req?.query?.endDate || undefined;
  const skip = (req?.query?.skip && +req?.query?.skip) || 0;
  const take = (req?.query?.take && +req?.query?.take) || 10;

  try {
    const students: any = await db.student.findMany({
      where: {
        deleted: false,
        CourseEnrollment: {
          some: {
            deleted: false,
            Teacher: {
              deleted: false,
              User: { deleted: false, archived: false, id: +teacherId },
            },
          },
        },
      },
      include: {
        QuizAttempt: { distinct: "quizId" },
        User: {
          select: {
            archived: true,
            Slot: {
              where: {
                createdAt: { gte: startDate, lte: endDate },
                deleted: false,
                OR: [
                  {
                    status: {
                      in: ["COMPLETE", "STUDENT_NO_SHOW", "TEACHER_NO_SHOW"],
                    },
                  },
                  {
                    slotType: {
                      in: ["COVER_UP", "REGULAR"],
                    },
                  },
                ],
                User: { some: { deleted: false, id: +teacherId } },
              },
            },
          },
        },
      },
      skip,
      take,
    });

    const result = students.map((student: any) => {
      let counts = {
        COMPLETE: 0,
        STUDENT_NO_SHOW: 0,
        TEACHER_NO_SHOW: 0,
        COVER_UP: 0,
        REGULAR: 0,
      };

      student.User.Slot.forEach((slot: any) => {
        if (slot.status === "COMPLETE") counts.COMPLETE++;
        if (slot.status === "STUDENT_NO_SHOW") counts.STUDENT_NO_SHOW++;
        if (slot.status === "TEACHER_NO_SHOW") counts.TEACHER_NO_SHOW++;
        if (slot.slotType === "COVER_UP") counts.COVER_UP++;
        if (slot.slotType === "REGULAR") counts.REGULAR++;
      });

      return { ...student, count: counts };
    });

    res.status(200).json(result);
  } catch (err) {
    res.status(500).json({ message: err });
  }
};

const getStudentsByLesson = async (req: Request, res: Response) => {
  try {
    const { lessonId } = req.params;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;

    if (!lessonId) {
      return res.status(400).json({ message: "lessonId is required" });
    }

    // 1. Get lesson details and total quizzes in that lesson
    const lesson = await db.lesson.findUnique({
      where: { id: Number(lessonId), deleted: false },
      select: {
        id: true,
        noOfSlides: true,
        Quiz: {
          select: { id: true }, // just need count
        },
      },
    });

    if (!lesson) {
      return res.status(404).json({ message: "Lesson not found" });
    }

    const totalSlides = lesson?.noOfSlides ?? 0;
    const totalQuizzesInLesson = lesson?.Quiz?.length;

    // 2. Fetch all lesson attempts (students)
    const lessonAttempts = await db.lessonAttempt.findMany({
      where: {
        lessonId: Number(lessonId),
        deleted: false,
      },
      select: {
        id: true,
        completedSlides: true,
        CourseEnrollment: {
          select: {
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        },
        QuizAttempt: {
          select: {
            id: true,
          },
        },
      },
    });

    const studentsMap = new Map();

    lessonAttempts?.forEach((attempt: any) => {
      const student = attempt?.CourseEnrollment?.Student;
      if (!student) return;

      const studentId = student?.id;
      const existing = studentsMap?.get(studentId);
      const completedSlides = attempt?.completedSlides ?? 0;

      if (existing) {
        studentsMap.set(studentId, {
          ...existing,
          completedSlides: existing?.completedSlides + completedSlides,
        });
      } else {
        studentsMap?.set(studentId, {
          studentId,
          name: `${student?.firstName} ${student?.lastName}`,
          totalSlides,
          completedSlides,
          totalQuizzesAssigned: totalQuizzesInLesson,
          attemptedQuizzes: attempt?.QuizAttempt?.length ?? 0,
        });
      }
    });

    const students = Array.from(studentsMap?.values());
    const count = students.length;

    const paginatedStudents = students.slice(skip, skip + take);

    return res.status(200).json({
      students: paginatedStudents,
      count,
    });
  } catch (error) {
    console.error("❌ Error getStudentsByLesson", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

const studentStats = async (req: Request, res: Response) => {
  try {
    const userId = +req?.params?.userId;

    if (!userId) {
      return res.status(400).json({ message: "User id is required!" });
    }

    const { startDate, endDate } = req.query;

    let start: Date;
    let end: Date;

    if (!startDate || !endDate) {
      start = moment()?.startOf("month").toDate();
      end = moment()?.endOf("month").toDate();
    } else {
      start = moment(startDate as string)
        .startOf("day")
        .toDate();
      end = moment(endDate as string)
        .endOf("day")
        .toDate();
    }
    const student = await db.student.findFirst({
      where: {
        User: {
          id: userId,
          deleted: false,
        },
        deleted: false,
      },
      select: {
        id: true,
      },
    });

    if (!student) {
      return res.status(404).json({ message: "Student not found" });
    }

    const studentId = student?.id;

    const courseCompleted = await db.courseEnrollment.count({
      where: {
        studentId,
        deleted: false,
        isCompleted: true,
        updatedAt: {
          gte: start,
          lte: end,
        },
      },
    });

    const slots = await db.slot.findMany({
      where: {
        deleted: false,
        addTimeStart: {
          gte: start,
          lte: end,
        },

        slotType: {
          in: [
            "COVER_UP",
            "REGULAR",
            "DEMO",
            "TEACHER_ON_LEAVE",
            "STUDENT_ON_LEAVE",
          ],
        },
        status: {
          in: [
            SlotStatus.COMPLETE,
            SlotStatus.STUDENT_NO_SHOW,
            SlotStatus.TEACHER_NO_SHOW,
          ],
        },
        User: { some: { Student: { deleted: false, id: studentId } } },
      },
      select: {
        status: true,
        slotType: true,
        addTimeStart: true,
        addTimeEnd: true,
      },
    });

    let classCompleted = 0;
    let coverUpCompleted = 0;
    let studentNoShow = 0;
    let teacherNoShow = 0;
    let totalMinutes = 0;
    for (const slot of slots) {
      if (slot.slotType === SlotType.COVER_UP) {
        coverUpCompleted++;
      }
      if (slot.status === SlotStatus.COMPLETE) {
        classCompleted++;

        const diff =
          new Date(slot.addTimeEnd).getTime() -
          new Date(slot.addTimeStart).getTime();

        totalMinutes += diff / (1000 * 60);
      }

      if (slot.status === SlotStatus.STUDENT_NO_SHOW) {
        studentNoShow++;
      }

      if (slot.status === SlotStatus.TEACHER_NO_SHOW) {
        teacherNoShow++;
      }
    }

    const quizComplete = await db.quizAttempt.findMany({
      where: {
        Student: {
          deleted: false,
          id: +studentId,
        },
        OR: [
          {
            isSkipped: false,
          },
          {
            status: {
              in: ["ATTEMPTED", "RESULT_ANNOUNCED", "UNDER_REVIEW"],
            },
          },
        ],
        createdAt: {
          gte: start,
          lte: end,
        },
      },
      select: {
        quizId: true,
      },
      // distinct: ["quizId"],
    });

    // const quizComplete = await db.quizAttempt.count({
    //   where: {
    //     studentId,
    //     status: {
    //       in: [
    //         QuizAttemptStage.RESULT_ANNOUNCED,
    //         QuizAttemptStage.ATTEMPTED,
    //         QuizAttemptStage.UNDER_REVIEW,
    //       ],
    //     },
    //     createdAt: {
    //       gte: start,
    //       lte: end,
    //     },
    //   },
    //   distinct: ["quizId"],
    // });

    let supplicationCompleted = 0;

    const activities = await db.activity.findMany({
      where: {
        deleted: false,
        ActivityAttempts: {
          some: {
            Student: {
              id: studentId,
            },
            updatedAt: {
              gte: start,
              lte: end,
            },
            isSkipped: false,
            contentType: "ACTIVITY",
          },
        },
      },
      select: {
        id: true,
        title: true,
        point: true,
        description: true,
        Image: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        ActivityAttempts: {
          orderBy: { updatedAt: "desc" },
          take: 1,
          select: {
            id: true,
            status: true,
            completedAt: true,
            obtainedPoint: true,
          },
        },
      },
    });

    const kalmas = await db.kalma.findMany({
      where: {
        deleted: false,
        KalmaAttempts: {
          some: {
            Student: {
              id: studentId,
            },
            updatedAt: {
              gte: start,
              lte: end,
            },
            isSkipped: false,
            contentType: "KALMA",
          },
        },
      },
      select: {
        id: true,
        title: true,
        point: true,
        Image: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        KalmaAttempts: {
          orderBy: { updatedAt: "desc" },
          take: 1,
          select: {
            id: true,
            status: true,
            completedAt: true,
            obtainedPoint: true,
          },
        },
      },
    });

    const duas = await db.dua.findMany({
      where: {
        deleted: false,
        DuaAttempts: {
          some: {
            Student: {
              id: studentId,
            },
            updatedAt: {
              gte: start,
              lte: end,
            },
            isSkipped: false,
            contentType: "DUA",
          },
        },
      },
      select: {
        id: true,
        title: true,
        point: true,
        Image: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        DuaAttempts: {
          orderBy: { updatedAt: "desc" },
          take: 1,
          select: {
            id: true,
            status: true,
            completedAt: true,
            obtainedPoint: true,
          },
        },
      },
    });

    const activitiesCompleted = activities?.filter(
      (activity) => activity?.ActivityAttempts[0]?.status === "COMPLETED",
    );

    const kalmasCompleted = kalmas?.filter(
      (kalma) => kalma?.KalmaAttempts[0]?.status === "COMPLETED",
    );

    const duasCompleted = duas?.filter(
      (dua) => dua?.DuaAttempts[0]?.status === "COMPLETED",
    );

    const totalPoints =
      activitiesCompleted.reduce(
        (sum, activity) =>
          sum + (activity.ActivityAttempts[0]?.obtainedPoint ?? 0),
        0,
      ) +
      kalmasCompleted.reduce(
        (sum, kalma) => sum + (kalma.KalmaAttempts[0]?.obtainedPoint ?? 0),
        0,
      ) +
      duasCompleted.reduce(
        (sum, dua) => sum + (dua.DuaAttempts[0]?.obtainedPoint ?? 0),
        0,
      );

    const supplicationAttempts = await db.learningAttempt.findMany({
      where: {
        studentId,
        isSkipped: false,
        completedAt: {
          gte: start,
          lte: end,
        },
        contentType: {
          in: ["DUA"],
        },
      },
      select: {
        status: true,
        contentType: true,
        kalmaId: true,
        duaId: true,
      },
    });

    const supplicationContentMap = new Map();

    for (const attempt of supplicationAttempts) {
      let key = "";

      // if (attempt.contentType === "KALMA") {
      //   if (!attempt.kalmaId) continue;
      //   key = `KALMA-${attempt.kalmaId}`;
      // }

      if (attempt.contentType === "DUA") {
        if (!attempt.duaId) continue;
        key = `DUA-${attempt.duaId}`;
      }

      if (!supplicationContentMap.has(key)) {
        supplicationContentMap.set(key, []);
      }

      supplicationContentMap.get(key).push(attempt.status);
    }

    for (const statuses of supplicationContentMap.values()) {
      const allCompleted = statuses.every(
        (status: any) => status === "COMPLETED",
      );

      if (allCompleted) {
        supplicationCompleted++;
      }
    }

    return res.status(200).json({
      stats: {
        courseCompleted,
        classCompleted,
        coverUpCompleted,
        studentNoShow,
        teacherNoShow,
        quizComplete: quizComplete?.length,
        supplicationCompleted,
        activitiesCompleted: activitiesCompleted?.length,
        totalPoints,
        hoursCompleted: +(totalMinutes / 60).toFixed(2),
      },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Internal Server Error" });
  }
};

const upcommingSessionsStudent = async (req: Request, res: Response) => {
  try {
    const studentId = req?.params?.userId
      ? Number(req.params.userId)
      : undefined;

    const viewAll = req?.params?.viewAll === "true";
    const timezone: any = req?.query?.timezone;

    if (!studentId) {
      return res.status(400).json({ message: "Student id is required!" });
    }

    const student = await db.student.findFirst({
      where: { User: { id: +studentId } },
    });

    if (!student) {
      return res.status(404).json({ message: "Student not found!" });
    }

    const startDate = moment()
      .utc()
      .tz(timezone)
      .subtract(30, "minutes")
      .toISOString();

    const endDate = moment().utc().tz(timezone).add(24, "hours").toISOString();

    const slotTypes = ["REGULAR", "COVER_UP", "DEMO"];
    const statuses = ["SCHEDULED"];
    const ignoreArchivedUsers = "true";

    const stats = initialStats;
    const filterTotalStats = initialFilterStats;

    const {
      parentSlots,
      teachers: selectedTea,
      students: selectedStu,
    }: any = await getSlots({
      startDate,
      endDate,
      students: [studentId],
      slotTypes,
      statuses,
      multipleTimeRows: [],
      ignoreArchivedUsers,
    });

    const formattedParentSlots = await Promise.all(
      parentSlots.map(async (parentSlot: any) => {
        const query = `
          WITH RECURSIVE parent AS (
            SELECT s.*
            FROM "Slot" s
            WHERE s.id = ${parentSlot?.id}
            UNION ALL
            SELECT p.*
            FROM "Slot" p
            INNER JOIN parent c ON p.id = c."parentId"
            WHERE c."parentId" IS NOT NULL
          )
          SELECT *
          FROM parent
          ORDER BY id ASC
          LIMIT 1;
        `;

        const grandParent: any = await db.$queryRawUnsafe(query);

        return {
          ...parentSlot,
          grandParentSlot: grandParent?.[0]?.id,
          grandParentAddTimeStart: grandParent?.[0]?.addTimeStart,
          grandParentAddTimeEnd: grandParent?.[0]?.addTimeEnd,
        };
      }),
    );

    const { combinedSlots } = await slotsFormation({
      parentSlots: formattedParentSlots,
      startDate,
      endDate,
      slotTypes,
      statuses,
      teachers: selectedTea,
      stats,
      filterTotalStats,
      multipleTimeRows: [],
      selectedTimezone: timezone,
      students: selectedStu,
    });

    const allowedTypes = ["REGULAR", "COVER_UP", "DEMO"];

    const filteredSlots = combinedSlots?.filter((s: any) =>
      allowedTypes.includes(s?.slot),
    );

    const sortedSlots = filteredSlots.sort((a: any, b: any) => {
      return (
        moment(a.slotStartTime).tz(timezone).valueOf() -
        moment(b.slotStartTime).tz(timezone).valueOf()
      );
    });

    const upcomingSlots: any[] = [];

    for (const slot of sortedSlots) {
      if (
        moment(slot.slotStartTime).tz(timezone).isSameOrAfter(moment()) &&
        (!viewAll ? upcomingSlots.length < 4 : true)
      ) {
        const courseId: any = slot?.courses?.id;
        const demoCourseId: any = slot?.demoCourse?.id;
        // mushaf sessions: teacher profile + the student's mushaf progress (as on
        // the teacher dashboard)
        const mushafId: any = slot?.mushafCourse?.id;

        const data = await upcommingSessionDetails({
          slot,
          courseId,
          demoCourseId,
          mushafId,
        });

        upcomingSlots.push(data);
      }
    }

    const currentSession = upcomingSlots[0] ?? null;

    const weekStart = moment()
      .tz(timezone)
      .utc()
      .startOf("week")
      .startOf("day")
      .format();
    const weekEnd = moment()
      .tz(timezone)
      .utc()
      .endOf("week")
      .endOf("day")
      .format();

    const { parentSlots: weekSlotsFromDB }: any = await getSlots({
      startDate: weekStart,
      endDate: weekEnd,
      students: [studentId],
      slotTypes,
      statuses,
      multipleTimeRows: [],
      ignoreArchivedUsers,
    });
    const days = [
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ];

    const groupedByDay: any = {
      Monday: [],
      Tuesday: [],
      Wednesday: [],
      Thursday: [],
      Friday: [],
      Saturday: [],
      Sunday: [],
    };

    for (const slot of weekSlotsFromDB) {
      const slotDay = moment(slot?.addTimeStart).tz(timezone).format("dddd");

      groupedByDay[slotDay].push({
        startTime: moment(slot?.addTimeStart).tz(timezone)?.format("hh:mm A"),
        endTime: moment(slot?.addTimeEnd).tz(timezone)?.format("hh:mm A"),
      });
    }

    const weekSchedule = days.map((day) => ({
      day,
      sessions: groupedByDay[day],
    }));

    return res.status(200).json({
      currentSession,
      upcomingSlots,
      weekSchedule,
    });
  } catch (error) {
    console.log("error in getting student slots ===>>>", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

// const getStudentCourses = async (req: Request, res: Response) => {
//   try {
//     const studentUserId = Number(req.params.id);
//     const filter = req.query.filter as string;

//     const enrollments: any = await db.courseEnrollment.findMany({
//       where: {
//         Student: { userId: studentUserId },
//         deleted: false,
//         OR: [
//           {
//             LessonAttempt: {
//               some: { deleted: false },
//             },
//           },
//           {
//             DemoCourse: {
//               Assessments: {
//                 AssessmentAttempts: {
//                   some: {
//                     Student: {
//                       deleted: false,
//                       User: { deleted: false, id: studentUserId },
//                     },
//                     deleted: false,
//                   },
//                 },
//               },
//             },
//           },
//         ],
//       },
//       include: {
//         Teacher: {
//           select: {
//             id: true,
//             firstName: true,
//             lastName: true,
//             User: { select: { id: true } },
//           },
//         },
//         Course: true,
//         DemoCourse: {
//           include: {
//             Assessments: {
//               include: {
//                 AssessmentAttempts: {
//                   where: {
//                     Student: {
//                       deleted: false,
//                       User: { deleted: false, id: studentUserId },
//                     },
//                     deleted: false,
//                   },
//                 },
//               },
//             },
//           },
//         },
//         LessonAttempt: {
//           where: { deleted: false },
//         },
//       },
//     });

//     const totalCourses = enrollments.length;

//     const completedCourses = enrollments.filter((e: any) => {
//       if (e.demoCourseId) {
//         const attempts = e?.DemoCourse?.Assessments?.AssessmentAttempts || [];
//         return attempts.some((a: any) => a.status === "SUBMITTED");
//       }
//       return e.isCompleted;
//     }).length;

//     const inProgressCourses = totalCourses - completedCourses;

//     let filteredEnrollments = enrollments;

//     if (filter === "completed") {
//       filteredEnrollments = enrollments.filter((e: any) => {
//         if (e.demoCourseId) {
//           const attempts = e?.DemoCourse?.Assessments?.AssessmentAttempts || [];
//           return attempts.some((a: any) => a.status === "SUBMITTED");
//         }
//         return e.isCompleted;
//       });
//     } else if (filter === "in-progress") {
//       filteredEnrollments = enrollments.filter((e: any) => {
//         if (e.demoCourseId) {
//           const attempts = e?.DemoCourse?.Assessments?.AssessmentAttempts || [];
//           return !attempts.some((a: any) => a.status === "SUBMITTED");
//         }
//         return !e.isCompleted;
//       });
//     }

//     const result = await Promise.all(
//       filteredEnrollments.map(async (enrollment: any) => {
//         if (enrollment.demoCourseId) {
//           const attempts =
//             enrollment?.DemoCourse?.Assessments?.AssessmentAttempts || [];

//           let progress = 0;
//           let isCompleted = false;

//           if (attempts.length > 0) {
//             const latestAttempt = attempts.sort(
//               (a: any, b: any) =>
//                 new Date(b.createdAt).getTime() -
//                 new Date(a.createdAt).getTime(),
//             )[0];

//             if (latestAttempt?.status === "SUBMITTED") {
//               progress = 100;
//               isCompleted = true;
//             }
//           }

//           return {
//             courseId: enrollment?.courseId,
//             demoCourseId: enrollment?.DemoCourse?.id,
//             title: enrollment?.DemoCourse?.title,
//             progress,
//             startDate: enrollment?.createdAt,
//             endDate: enrollment?.completeAt,
//             Teacher: enrollment?.Teacher,
//             isCompleted,
//             isSkipped: enrollment?.isSkipped,
//             isDemo: true,
//           };
//         }

//         const lessonSequences = await db.lessonSequence.findMany({
//           where: {
//             Unit: {
//               UnitSequence: {
//                 some: {
//                   courseId: enrollment.courseId,
//                 },
//               },
//             },
//             deleted: false,
//           },
//           select: {
//             lessonId: true,
//           },
//         });

//         const lessonIds = lessonSequences.map((l: any) => l.lessonId);

//         const lessonGroups = enrollment.LessonAttempt.reduce(
//           (acc: any, attempt: any) => {
//             if (!acc[attempt.lessonId]) acc[attempt.lessonId] = [];
//             acc[attempt.lessonId].push(attempt);
//             return acc;
//           },
//           {},
//         );

//         const completedLessons = lessonIds.filter((lessonId: number) => {
//           const attempts = lessonGroups[lessonId];
//           if (!attempts || attempts.length === 0) return false;

//           const latest = attempts.sort(
//             (a: any, b: any) =>
//               new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
//           )[0];

//           return latest?.isCompleted === true;
//         }).length;

//         const totalLessons = lessonIds?.length;

//         const progress =
//           totalLessons > 0
//             ? Math.round((completedLessons / totalLessons) * 100)
//             : 0;

//         return {
//           courseId: enrollment?.courseId,
//           title: enrollment?.Course?.title,
//           progress,
//           startDate: enrollment?.createdAt,
//           Teacher: enrollment?.Teacher,
//           endDate: enrollment?.completeAt
//             ? enrollment?.completeAt
//             : enrollment?.updatedAt,
//           isCompleted: progress === 100,
//           isSkipped: enrollment?.isSkipped,
//           isDemo: false,
//         };
//       }),
//     );

//     return res.status(200).json({
//       counts: {
//         all: totalCourses,
//         inProgress: inProgressCourses,
//         completed: completedCourses,
//       },
//       data: result,
//     });
//   } catch (error) {
//     console.log("Error:", error);
//     return res.status(500).json({ message: "Internal Server Error" });
//   }
// };

const getStudentCourses = async (req: Request, res: Response) => {
  try {
    const studentUserId = Number(req.params.id);
    const filter = req.query.filter as string;

    const { startDate, endDate } = req?.query;

    let start: Date;
    let end: Date;

    if (!startDate || !endDate) {
      start = moment()?.startOf("month").toDate();
      end = moment()?.endOf("month").toDate();
    } else {
      start = moment(startDate as string)
        .startOf("day")
        .toDate();
      end = moment(endDate as string)
        .endOf("day")
        .toDate();
    }

    const enrollments: any = await db.courseEnrollment.findMany({
      where: {
        Student: { deleted: false, userId: studentUserId },
        deleted: false,
        OR: [
          {
            LessonAttempt: {
              some: {
                deleted: false,
                ...(startDate &&
                  endDate && {
                    updatedAt: {
                      gte: start,
                      lte: end,
                    },
                  }),
              },
            },
            Course: { deleted: false },
          },
          {
            DemoCourse: {
              Assessments: {
                AssessmentAttempts: {
                  some: {
                    Student: {
                      deleted: false,
                      User: {
                        deleted: false,
                        archived: false,
                        id: studentUserId,
                      },
                    },
                    deleted: false,
                    ...(startDate &&
                      endDate && {
                        updatedAt: {
                          gte: start,
                          lte: end,
                        },
                      }),
                  },
                },
              },
            },
          },
        ],
      },
      include: {
        Teacher: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            User: { select: { id: true } },
          },
        },
        Course: { select: { id: true, title: true } },
        DemoCourse: {
          include: {
            Assessments: {
              include: {
                AssessmentAttempts: {
                  where: {
                    Student: {
                      deleted: false,
                      User: {
                        deleted: false,
                        archived: false,
                        id: studentUserId,
                      },
                    },
                    deleted: false,
                  },
                },
              },
            },
          },
        },
        LessonAttempt: {
          where: { deleted: false },
        },
      },
    });

    const groupedEnrollments: any[] = Object.values(
      (enrollments || []).reduce((acc: any, curr: any) => {
        const key = curr?.courseId || `demo-${curr?.demoCourseId}`;

        if (!acc[key]) {
          acc[key] = {
            ...curr,
            LessonAttempt: [...(curr?.LessonAttempt || [])],
            allTeachers: curr?.Teacher ? [curr.Teacher] : [],
          };
        } else {
          acc[key].LessonAttempt.push(...(curr?.LessonAttempt || []));

          if (curr?.Teacher) {
            acc[key].allTeachers.push(curr.Teacher);
          }
        }

        return acc;
      }, {}),
    );

    groupedEnrollments.sort((a, b) => {
      if (a.DemoCourse && !b.DemoCourse) return -1;
      if (!a.DemoCourse && b.DemoCourse) return 1;

      return 0;
    });

    const totalCourses = groupedEnrollments.length;

    const completedCourses = groupedEnrollments?.filter((e: any) => {
      if (e.demoCourseId) {
        const attempts = e?.DemoCourse?.Assessments?.AssessmentAttempts || [];
        return attempts.some((a: any) => a?.status === "SUBMITTED");
      }

      return e.isCompleted;
    }).length;

    const inProgressCourses = groupedEnrollments?.filter((e: any) => {
      if (e.demoCourseId) {
        const attempts = e?.DemoCourse?.Assessments?.AssessmentAttempts || [];
        return attempts.some((a: any) => a?.status === "SUBMITTED");
      }

      return !e.isCompleted && !e.isSkipped;
    }).length;

    let filteredEnrollments = groupedEnrollments;

    if (filter === "completed") {
      filteredEnrollments = groupedEnrollments.filter((e: any) => {
        if (e.demoCourseId) {
          const attempts = e?.DemoCourse?.Assessments?.AssessmentAttempts || [];
          return attempts.some((a: any) => a.status === "SUBMITTED");
        }
        return e.isCompleted;
      });
    } else if (filter === "in-progress") {
      filteredEnrollments = groupedEnrollments?.filter((e: any) => {
        if (e.demoCourseId) {
          const attempts = e?.DemoCourse?.Assessments?.AssessmentAttempts || [];
          return !attempts.some((a: any) => a.status === "SUBMITTED");
        }
        return !e.isCompleted && !e.isSkipped;
      });
    }

    const result = await Promise.all(
      filteredEnrollments.map(async (enrollment: any) => {
        if (enrollment.demoCourseId) {
          const attempts =
            enrollment?.DemoCourse?.Assessments?.AssessmentAttempts || [];

          let progress = 0;
          let isCompleted = false;

          if (attempts.length > 0) {
            const latestAttempt = attempts.sort(
              (a: any, b: any) =>
                new Date(b.createdAt).getTime() -
                new Date(a.createdAt).getTime(),
            )[0];

            if (latestAttempt?.status === "SUBMITTED") {
              progress = 100;
              isCompleted = true;
            }
          }

          return {
            courseId: enrollment?.courseId,
            demoCourseId: enrollment?.DemoCourse?.id,
            title: enrollment?.DemoCourse?.title,
            progress,
            startDate: enrollment?.createdAt,
            endDate: isCompleted ? enrollment?.completeAt : null,
            Teacher: enrollment.allTeachers,
            isCompleted,
            isSkipped: enrollment?.isSkipped,
            reason: enrollment?.reason,
            isDemo: true,
          };
        }

        // Only count lessons of units the course really has now. A deleted unit
        // (or one moved to another course) can keep a live order row, and its
        // lessons used to sit in the total, so a finished course showed 94%.
        const lessonSequences = await db.lessonSequence.findMany({
          where: {
            Unit: {
              deleted: false,
              Course: { some: { id: enrollment.courseId } },
              UnitSequence: {
                some: {
                  deleted: false,
                  courseId: enrollment.courseId,
                },
              },
            },
            Lesson: { deleted: false },
            deleted: false,
          },
          select: {
            lessonId: true,
          },
        });

        // A lesson shared by two units must only be counted once.
        const lessonIds: number[] = [
          ...new Set<number>(lessonSequences.map((l: any) => l.lessonId)),
        ];

        const lessonGroups = enrollment.LessonAttempt.reduce(
          (acc: any, attempt: any) => {
            if (!acc[attempt.lessonId]) acc[attempt.lessonId] = [];
            acc[attempt.lessonId].push(attempt);
            return acc;
          },
          {},
        );

        const completedLessons = lessonIds.filter((lessonId: number) => {
          const attempts = lessonGroups[lessonId];
          if (!attempts) return false;

          return attempts.some((a: any) => a.isCompleted === true);
        }).length;

        const totalLessons = lessonIds.length;

        const progress =
          totalLessons > 0
            ? Math.round((completedLessons / totalLessons) * 100)
            : 0;
        return {
          courseId: enrollment?.courseId,
          title: enrollment?.Course?.title,
          progress,
          startDate: enrollment?.createdAt,
          Teacher: enrollment.allTeachers,
          endDate: enrollment?.completeAt ? enrollment?.completeAt : null,
          isCompleted: progress === 100,
          isSkipped: enrollment?.isSkipped,
          reason: enrollment?.reason,
          isDemo: false,
        };
      }),
    );

    return res.status(200).json({
      counts: {
        all: totalCourses,
        inProgress: inProgressCourses,
        completed: completedCourses,
      },
      data: result,
    });
  } catch (error) {
    console.log("Error:", error);
    return res.status(500).json({ message: "Internal Server Error" });
  }
};

// const getCourseDetails = async (req: Request, res: Response) => {
//   try {
//     const studentUserId = Number(req.query.studentId);
//     const courseId = Number(req.query.courseId);

//     if (!studentUserId || isNaN(studentUserId)) {
//       return res.status(400).json({ message: "Invalid studentId" });
//     }
//     if (!courseId || isNaN(courseId)) {
//       return res.status(400).json({ message: "Invalid courseId" });
//     }

//     // Fetch enrollment + ALL lesson attempts + ALL quiz attempts
//     const enrollment = await db.courseEnrollment.findFirst({
//       where: {
//         Student: { userId: studentUserId },
//         courseId,
//         deleted: false,
//         isSkipped: false,
//         LessonAttempt: { some: { deleted: false } },
//       },
//       include: {
//         LessonAttempt: {
//           where: { deleted: false },
//           orderBy: { createdAt: "asc" },
//           include: {
//             Lesson: true,
//             Teacher: { select: { id: true, firstName: true, lastName: true } },
//             QuizAttempt: {
//               where: {
//                 Student: { User: { id: studentUserId } },
//                 status: {
//                   in: ["RESULT_ANNOUNCED"],
//                 },
//               },
//               include: {
//                 AnswerAttempts: true,
//                 Quiz: {
//                   include: {
//                     Question: { select: { marks: true } },
//                   },
//                 },
//               },
//             },
//           },
//         },
//       },
//     });

//     if (!enrollment) {
//       return res.status(400).json({
//         message: "Course not started yet by student",
//       });
//     }

//     // Group attempts by lessonId
//     const lessonGroups = enrollment.LessonAttempt.reduce(
//       (acc: any, attempt: any) => {
//         if (!acc[attempt.lessonId]) acc[attempt.lessonId] = [];
//         acc[attempt.lessonId].push(attempt);
//         return acc;
//       },
//       {},
//     );

//     // Helper for date range
//     const getAttemptDates = (attempts: any[]) => {
//       if (!attempts?.length) return { startDate: null, endDate: null };

//       const sorted = [...attempts].sort(
//         (a, b) =>
//           new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
//       );

//       return {
//         startDate: sorted[0]?.createdAt ?? null,
//         endDate: sorted[sorted.length - 1]?.createdAt ?? null,
//       };
//     };

//     // Fetch course units + lessons
//     const units = await db.unitSequence.findMany({
//       where: { courseId, deleted: false },
//       orderBy: { sequence: "asc" },
//       include: {
//         Unit: {
//           include: {
//             LessonSequence: {
//               where: { deleted: false },
//               orderBy: { sequence: "asc" },
//               include: {
//                 Lesson: {
//                   include: {
//                     Quiz: {
//                       include: {
//                         Question: { select: { marks: true } },
//                       },
//                     },
//                   },
//                 },
//               },
//             },
//           },
//         },
//       },
//     });

//     let foundCurrent = false;

//     const formattedUnits = units.map((u: any) => {
//       let unitCompleted = true;
//       let unitInProgress = false;
//       let totalLessons = 0;
//       let skippedLessons = 0;

//       const lessons = u?.Unit?.LessonSequence.map((ls: any) => {
//         const lesson = ls?.Lesson;

//         const attempts = lessonGroups?.[lesson.id] || [];
//         totalLessons++;

//         const { startDate, endDate } = getAttemptDates(attempts);

//         const formattedLessonAttempts = attempts.map(
//           (att: any, index: number) => {
//             const quizAttempts = att.QuizAttempt.map(
//               (qa: any, qIndex: number) => {
//                 const totalMarks = (qa.Quiz.Question || []).reduce(
//                   (sum: number, q: any) => sum + (q.marks || 0),
//                   0,
//                 );

//                 const obtainedMarks = (qa.AnswerAttempts || []).reduce(
//                   (sum: number, ans: any) => sum + (ans.obtainedMarks || 0),
//                   0,
//                 );

//                 return {
//                   quizAttemptId: qa.id,
//                   quizId: qa.quizId,
//                   quizTitle: qa.Quiz.title,
//                   isSkipped: qa.isSkipped,
//                   attemptNumber: qIndex + 1,
//                   status: qa.status,
//                   attemptedAt: qa.attemptedAt ?? qa.createdAt ?? null,
//                   totalMarks,
//                   obtainedMarks,
//                 };
//               },
//             );

//             return {
//               lessonAttemptId: att.id,
//               id: lesson.id,
//               title: lesson.title,
//               isSkipped: att?.isSkipped,
//               Teacher: att?.Teacher,
//               attemptNumber: index + 1,
//               isCompleted: att?.isCompleted,
//               completedSlides: att?.completedSlides || 0,
//               totalSlides: lesson.noOfSlides || 0,
//               startDate: att?.createdAt,
//               endDate: att?.updatedAt,
//               quizAttempts,
//             };
//           },
//         );

//         // Determine lesson status
//         const latestAttempt = attempts[attempts.length - 1];
//         const isCompleted = latestAttempt?.isCompleted === true;
//         const isSkipped = latestAttempt?.isSkipped === true;

//         if (isSkipped) skippedLessons++;

//         if (!isCompleted && !isSkipped) unitCompleted = false;

//         let status: "completed" | "current" | "locked" = "locked";

//         if (!foundCurrent) {
//           if (isCompleted) status = "completed";
//           else {
//             status = "current";
//             foundCurrent = true;
//             unitInProgress = true;
//           }
//         }

//         return {
//           id: lesson?.id,
//           title: lesson?.title,
//           status,
//           completed: isCompleted,
//           isSkipped,
//           startDate,
//           endDate,
//           attempts: formattedLessonAttempts,
//         };
//       });

//       const unitSkipped = totalLessons > 0 && skippedLessons === totalLessons;
//       const allAttempts = u.Unit.LessonSequence.flatMap(
//         (ls: any) => lessonGroups[ls.lessonId] || [],
//       );

//       const unitDates = getAttemptDates(allAttempts);

//       return {
//         unitId: u.unitId,
//         unitTitle: u.Unit.title,
//         isCompleted: unitCompleted,
//         isInProgress: unitInProgress,
//         startDate: unitDates.startDate,
//         endDate: unitDates.endDate,
//         isSkipped: unitSkipped,
//         lessons,
//       };
//     });

//     return res.status(200).json({
//       courseId,
//       units: formattedUnits,
//     });
//   } catch (error) {
//     console.log("ERROR:", error);
//     return res.status(500).json({ message: "Internal Server Error" });
//   }
// };

const getCourseDetails = async (req: Request, res: Response) => {
  try {
    const studentUserId = Number(req.query.studentId);
    const courseId = Number(req.query.courseId);

    if (!studentUserId || isNaN(studentUserId)) {
      return res.status(400).json({ message: "Invalid studentId" });
    }

    if (!courseId || isNaN(courseId)) {
      return res.status(400).json({ message: "Invalid courseId" });
    }

    const { startDate, endDate } = req?.query;

    let start: Date;
    let end: Date;

    // Branches were inverted: a caller-supplied range was ignored in favour of
    // the current month, and omitting the range fed `undefined` into moment().
    // Matches getLessonDetails below.
    if (startDate && endDate) {
      start = moment(startDate as string)
        .startOf("day")
        .toDate();
      end = moment(endDate as string)
        .endOf("day")
        .toDate();
    } else {
      start = moment().startOf("month").toDate();
      end = moment().endOf("month").toDate();
    }

    const enrollments = await db.courseEnrollment.findMany({
      where: {
        Student: { userId: studentUserId },
        courseId,
        deleted: false,
        isSkipped: false,
        LessonAttempt: {
          some: {
            deleted: false,
            ...(startDate &&
              endDate && {
                updatedAt: {
                  gte: start,
                  lte: end,
                },
              }),
          },
        },
      },
      include: {
        LessonAttempt: {
          where: { deleted: false },
          orderBy: { createdAt: "asc" },
          include: {
            Lesson: { select: { id: true, title: true } },
            Teacher: { select: { id: true, firstName: true, lastName: true } },
            QuizAttempt: {
              where: {
                Student: { User: { id: studentUserId } },
                OR: [{ isSkipped: true }, { status: "RESULT_ANNOUNCED" }],
              },
              include: {
                AnswerAttempts: true,
                Quiz: {
                  include: {
                    Question: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!enrollments.length) {
      return res.status(400).json({
        message: "Course not started yet by student",
      });
    }

    const validEnrollments = enrollments?.map((en: any) => {
      const filteredAttempts = en?.LessonAttempt?.filter((la: any) => {
        if (la?.courseEnrollmentId !== en?.id) return false;
        // if (!la?.isSkipped && !la?.completedSlides) return false;
        return true;
      });

      return {
        ...en,
        LessonAttempt: filteredAttempts,
      };
    });

    const allLessonAttempts = validEnrollments?.flatMap(
      (e: any) => e?.LessonAttempt || [],
    );

    // the student's current teacher(s) for this course. A lesson taught by
    // anyone else (not as a cover-up) was taught by a previous teacher, before
    // the student moved.
    const currentEnrollments = await db.courseEnrollment.findMany({
      where: {
        Student: { userId: studentUserId },
        courseId,
        deleted: false,
        isSkipped: false,
      },
      select: { teacherId: true },
    });
    const currentTeacherIds = new Set(
      currentEnrollments.map((e) => e.teacherId).filter(Boolean),
    );
    const isPreviousTeacher = (att: any) =>
      !!att?.teacherId &&
      !att?.coverUpTeacherId &&
      !att?.isSkipped &&
      !currentTeacherIds.has(att.teacherId);

    // ⭐ keep ONLY latest attempt per lesson

    const lessonGroups = allLessonAttempts?.reduce((acc: any, attempt: any) => {
      const lessonId = attempt?.lessonId;

      if (
        !acc[lessonId] ||
        new Date(attempt.createdAt)?.getTime() >
          new Date(acc[lessonId].createdAt)?.getTime()
      ) {
        acc[lessonId] = attempt;
      }

      return acc;
    }, {});

    // ⭐ NEW: count how many attempts exist per lesson, to flag retakes
    const lessonAttemptCounts = allLessonAttempts?.reduce(
      (acc: any, attempt: any) => {
        const lessonId = attempt?.lessonId;
        acc[lessonId] = (acc[lessonId] || 0) + 1;
        return acc;
      },
      {},
    );

    const getAttemptDates = (attempts: any[]) => {
      if (!attempts?.length) return { startDate: null, endDate: null };

      const sorted = [...attempts].sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      );

      return {
        startDate: sorted[0]?.createdAt ?? null,
        endDate: sorted[sorted.length - 1]?.createdAt ?? null,
      };
    };

    const units = await db.unitSequence.findMany({
      // `deleted` here is the sequence row's own flag. A unit can be soft
      // deleted while its sequence row survives, so the unit must be checked
      // too - otherwise removed units still appear in the course.
      where: {
        courseId,
        deleted: false,
        Unit: { deleted: false, Course: { some: { id: courseId } } },
      },
      orderBy: { sequence: "asc" },
      include: {
        Unit: {
          include: {
            LessonSequence: {
              // Same for lessons one level down.
              where: { deleted: false, Lesson: { deleted: false } },
              orderBy: { sequence: "asc" },
              include: {
                Lesson: {
                  include: {
                    Quiz: {
                      where: { deleted: false },
                      include: {
                        // Deleted questions were inflating quiz totalMarks.
                        Question: { where: { deleted: false } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    let foundCurrent = false;

    const formattedUnits = units.map((u: any) => {
      let unitCompleted = true;
      let unitInProgress = false;
      let totalLessons = 0;
      let skippedLessons = 0;

      const lessons = u?.Unit?.LessonSequence.map((ls: any) => {
        const lesson = ls?.Lesson;

        const attempt = lessonGroups?.[lesson.id];

        totalLessons++;

        const attempts = attempt ? [attempt] : [];

        const { startDate, endDate } = getAttemptDates(attempts);

        // ⭐ NEW: true if this lesson has more than one attempt in LessonAttempt
        const isRetake = (lessonAttemptCounts?.[lesson.id] || 0) > 1;

        // ⭐ FIXED QUIZ LOGIC
        const formattedLessonAttempts = attempts.map((att: any) => {
          const quizAttempts = (att.QuizAttempt || []).map((qa: any) => {
            // Only non-deleted questions
            const activeQuestions = (qa.Quiz?.Question || []).filter(
              (q: any) => q.deleted === false,
            );

            const totalMarks = activeQuestions.reduce(
              (sum: number, q: any) => sum + (q.marks || 0),
              0,
            );

            // Each question counted once; a quiz submitted twice stored its
            // answers twice and the score came out above the total (51 / 30).
            const obtainedMarks = sumObtainedMarks(qa.AnswerAttempts);

            return {
              quizAttemptId: qa.id,
              quizId: qa.quizId,
              quizTitle: qa.Quiz?.title,
              isSkipped: qa.isSkipped,
              status: qa?.status,
              attemptedAt: qa?.attemptedAt ?? qa.createdAt ?? null,
              totalMarks,
              obtainedMarks,
              isRetake,
            };
          });

          return {
            lessonAttemptId: att.id,
            id: lesson.id,
            title: lesson.title,
            isSkipped: att?.isSkipped,
            reason: att?.reason,
            Teacher: att?.Teacher,
            isPreviousTeacher: isPreviousTeacher(att),
            isCompleted: att?.isCompleted,
            completedSlides: att?.completedSlides || 0,
            totalSlides: lesson.noOfSlides || 0,
            startDate: att?.createdAt,
            endDate: att?.updatedAt,
            quizAttempts,
            isRetake,
          };
        });

        const latestAttempt = attempt;

        const isCompleted = latestAttempt?.isCompleted === true;
        const isSkipped = latestAttempt?.isSkipped === true;

        if (isSkipped) skippedLessons++;
        if (!isCompleted && !isSkipped) unitCompleted = false;

        let status: "completed" | "current" | "locked" = "locked";

        if (!foundCurrent) {
          if (isCompleted) status = "completed";
          else {
            status = "current";
            foundCurrent = true;
            unitInProgress = true;
          }
        }

        return {
          id: lesson?.id,
          title: lesson?.title,
          status,
          completed: isCompleted,
          isSkipped,
          startDate,
          endDate,
          attempts: formattedLessonAttempts,
        };
      });

      const unitSkipped = totalLessons > 0 && skippedLessons === totalLessons;

      // Only this unit's lessons. lessonGroups is keyed across the whole course,
      // so using it directly handed every unit the same course-level min/max -
      // including units the student has not attempted at all.
      const unitAttempts =
        u?.Unit?.LessonSequence?.map(
          (ls: any) => lessonGroups?.[ls?.Lesson?.id],
        )?.filter(Boolean) ?? [];

      const unitDates = getAttemptDates(unitAttempts);

      return {
        unitId: u.unitId,
        unitTitle: u.Unit.title,
        isCompleted: totalLessons > 0 && unitCompleted,
        isInProgress: unitInProgress,
        startDate: unitDates.startDate,
        endDate: unitDates.endDate,
        isSkipped: unitSkipped,
        lessons,
      };
    });

    return res.status(200).json({
      courseId,
      units: formattedUnits,
    });
  } catch (error) {
    console.log("ERROR:", error);
    return res.status(500).json({ message: "Internal Server Error" });
  }
};

const getLessonDetails = async (req: Request, res: Response) => {
  try {
    const studentId = Number(req.query.studentId);
    const startDate = req.query.startDate;
    const endDate = req.query.endDate;

    // Pagination
    const page = Math.max(Number(req.query.page) || 1, 1);
    const take = Math.max(Number(req.query.take) || 12, 1);
    const skip = (page - 1) * take;

    if (!studentId || isNaN(studentId)) {
      return res.status(400).json({
        message: "Invalid studentId",
      });
    }

    let start: Date;
    let end: Date;

    if (startDate && endDate) {
      start = moment(startDate as string)
        .startOf("day")
        .toDate();
      end = moment(endDate as string)
        .endOf("day")
        .toDate();
    } else {
      start = moment().startOf("month").toDate();
      end = moment().endOf("month").toDate();
    }

    // GET COURSE ENROLLMENTS
    const enrollments = await db.courseEnrollment.findMany({
      where: {
        Student: {
          userId: studentId,
        },
        deleted: false,
        isSkipped: false,
        LessonAttempt: {
          some: {
            isSkipped: false,
            deleted: false,
            // Get completed OR in-progress lessons
            OR: [
              {
                isCompleted: true,
              },
              {
                isCompleted: false,
                completedSlides: {
                  gt: 0,
                },
              },
            ],
            ...(startDate &&
              endDate && {
                updatedAt: {
                  gte: start,
                  lte: end,
                },
              }),
          },
        },
      },
      include: {
        LessonAttempt: {
          where: {
            isSkipped: false,
            deleted: false,
            // Completed OR in-progress
            OR: [
              {
                isCompleted: true,
              },
              {
                isCompleted: false,
                completedSlides: {
                  gt: 0,
                },
              },
            ],
          },
          orderBy: {
            createdAt: "desc",
          },
          include: {
            Lesson: {
              select: {
                id: true,
                title: true,
                noOfSlides: true,
              },
            },
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
            QuizAttempt: {
              where: {
                Student: {
                  User: {
                    id: studentId,
                  },
                },
                OR: [
                  {
                    isSkipped: true,
                  },
                  {
                    status: "RESULT_ANNOUNCED",
                  },
                ],
              },
              include: {
                AnswerAttempts: true,
                Quiz: {
                  include: {
                    Question: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    // FILTER VALID LESSON ATTEMPTS
    const validEnrollments = enrollments.map((en: any) => {
      const filteredAttempts = en?.LessonAttempt?.filter((la: any) => {
        // Make sure attempt belongs to this enrollment
        if (la?.courseEnrollmentId !== en?.id) {
          return false;
        }

        // Skip invalid attempts
        if (!la?.isSkipped && !la?.completedSlides) {
          return false;
        }

        // Completed lesson
        const isCompleted = la?.isCompleted === true;

        // In-progress lesson
        const isInProgress =
          la?.isCompleted === false && (la?.completedSlides || 0) > 0;

        // Only completed OR in-progress
        if (!isCompleted && !isInProgress) {
          return false;
        }

        return true;
      });

      return {
        ...en,
        LessonAttempt: filteredAttempts,
      };
    });

    // GET ALL LESSON ATTEMPTS
    const allLessonAttempts = validEnrollments.flatMap(
      (e: any) => e?.LessonAttempt || [],
    );

    // KEEP ONLY LATEST ATTEMPT PER LESSON
    const lessonGroups = allLessonAttempts.reduce(
      (acc: Record<number, any>, attempt: any) => {
        const lessonId = attempt?.lessonId;

        if (!lessonId) {
          return acc;
        }

        if (
          !acc[lessonId] ||
          new Date(attempt.createdAt).getTime() >
            new Date(acc[lessonId].createdAt).getTime()
        ) {
          acc[lessonId] = attempt;
        }

        return acc;
      },
      {},
    );

    // HELPER TO GET ATTEMPT DATES
    const getAttemptDates = (attempts: any[]) => {
      if (!attempts?.length) {
        return {
          startDate: null,
          endDate: null,
        };
      }

      const sorted = [...attempts].sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      );

      return {
        startDate: sorted[0]?.createdAt ?? null,
        endDate: sorted[sorted.length - 1]?.updatedAt ?? null,
      };
    };

    // GET UNIQUE COURSE IDS
    const courseIds = [
      ...new Set(enrollments.map((en: any) => en.courseId).filter(Boolean)),
    ];

    // If there are no courses, return empty response
    if (!courseIds.length) {
      return res.status(200).json({
        lessons: [],
        pagination: {
          page,
          take,
          total: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      });
    }

    // GET UNITS AND LESSONS FOR COURSES
    const units = await db.unitSequence.findMany({
      where: {
        courseId: {
          in: courseIds,
        },
        deleted: false,
        Unit: { deleted: false, Course: { some: { id: { in: courseIds } } } },
      },
      orderBy: [
        {
          courseId: "asc",
        },
        {
          sequence: "asc",
        },
      ],
      include: {
        Unit: {
          include: {
            LessonSequence: {
              where: {
                deleted: false,
              },
              orderBy: {
                sequence: "asc",
              },
              include: {
                Lesson: {
                  include: {
                    Quiz: {
                      include: {
                        Question: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    // GROUP UNITS BY COURSE
    const unitsByCourse: Record<number, any[]> = {};

    for (const u of units as any[]) {
      if (!unitsByCourse[u.courseId]) {
        unitsByCourse[u.courseId] = [];
      }

      unitsByCourse[u.courseId].push(u);
    }

    // BUILD COMPLETED + IN-PROGRESS LESSON LIST
    const lessons: any[] = [];

    for (const courseId of courseIds) {
      const courseUnits = unitsByCourse[courseId] || [];

      for (const u of courseUnits) {
        for (const ls of u?.Unit?.LessonSequence || []) {
          const lesson = ls?.Lesson;

          if (!lesson) {
            continue;
          }

          const attempt = lessonGroups?.[lesson.id];

          // No attempt
          if (!attempt) {
            continue;
          }

          const isCompleted = attempt?.isCompleted === true;

          const isInProgress =
            attempt?.isCompleted === false &&
            (attempt?.completedSlides || 0) > 0;

          // Only completed OR in-progress
          if (!isCompleted && !isInProgress) {
            continue;
          }

          const attempts = [attempt];

          const { startDate: lStart, endDate: lEnd } =
            getAttemptDates(attempts);

          // FORMAT LESSON ATTEMPTS
          const formattedLessonAttempts = attempts.map((att: any) => {
            const quizAttempts = (att.QuizAttempt || []).map((qa: any) => {
              const totalMarks = (qa.Quiz?.Question || []).reduce(
                (sum: number, q: any) => sum + (q.marks || 0),
                0,
              );

              const obtainedMarks = sumObtainedMarks(qa.AnswerAttempts);

              return {
                quizAttemptId: qa.id,
                quizId: qa.quizId,
                quizTitle: qa.Quiz?.title,
                isSkipped: qa.isSkipped,
                status: qa?.status,
                attemptedAt: qa?.attemptedAt ?? qa.createdAt ?? null,
                totalMarks,
                obtainedMarks,
              };
            });

            return {
              lessonAttemptId: att.id,
              id: lesson.id,
              title: lesson.title,
              isSkipped: att?.isSkipped,
              reason: att?.reason,
              Teacher: att?.Teacher,
              isCompleted: att?.isCompleted,
              completedSlides: att?.completedSlides || 0,
              totalSlides: lesson.noOfSlides || 0,
              startDate: att?.createdAt,
              endDate: att?.updatedAt,
              quizAttempts,
            };
          });

          // Determine lesson status
          let status = "inprogress";

          if (isCompleted) {
            status = "completed";
          }

          // ADD LESSON
          lessons.push({
            id: lesson.id,
            title: lesson.title,
            courseId,
            status,
            completed: isCompleted,
            isSkipped: false,
            startDate: lStart,
            endDate: lEnd,
            attempts: formattedLessonAttempts,
          });
        }
      }
    }

    // SORT BY MOST RECENTLY UPDATED
    lessons.sort((a, b) => {
      const dateA = a.endDate ? new Date(a.endDate).getTime() : 0;

      const dateB = b.endDate ? new Date(b.endDate).getTime() : 0;

      return dateB - dateA;
    });

    // PAGINATION
    const total = lessons.length;
    const paginatedLessons = lessons.slice(skip, skip + take);
    const totalPages = Math.ceil(total / take);

    // RETURN RESPONSE
    return res.status(200).json({
      lessons: paginatedLessons,
      pagination: {
        page,
        take,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    });
  } catch (error) {
    console.log("ERROR:", error);

    return res.status(500).json({
      message: "Internal Server Error",
    });
  }
};

export {
  studentsByCountries,
  getTopStudents,
  getSlotStudents,
  getStudentsByTeacherCourse,
  getAssignedActiveStudents,
  getStudentsByLesson,
  studentStats,
  upcommingSessionsStudent,
  getStudentCourses,
  getCourseDetails,
  getCourseStudents,
  getLessonDetails,
};
