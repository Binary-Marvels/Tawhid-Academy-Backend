import { Request, Response } from "express";
import {
  QuizAttemptStage,
  SlotStatus,
  SlotType,
  UserRole,
} from "@prisma/client";
import db from "../../db";
import { calculateSalaryOneTeach } from "../../utils/report/report.utils";
import { convertMinutesToHours } from "../../utils/slot/slot.utils";
import { getSlots, slotsFormation } from "../../utils/summary/summary.utils";
import { initialFilterStats, initialStats } from "../summary/summary.data";
import { start } from "repl";
interface TopTeacher {
  id: number;
  name: string;
  completedClasses: number;
  fileId: number | null;
  url: string | null;
  mimeType: string | null;
}

// search function
function createSearchConditions(searchWords: any) {
  const searchConditions = searchWords.map((word: String) => ({
    OR: [
      { firstName: { contains: word, mode: "insensitive" } },
      { lastName: { contains: word, mode: "insensitive" } },
    ],
  }));
  return searchConditions.length > 0 ? { AND: searchConditions } : {};
}

const getTeachers = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const courseId = Number(req.query.courseId);
    const ignoreArchivedUsers = req.query.ignoreArchivedUsers || false;
    const isFeatured = req.query.isFeatured || undefined;
    // const skip = 6;
    // const take = 2;
    const search = typeof req.query.search === "string" ? req.query.search : "";
    const searchWords = search?.split(" ");

    const roleSearchCondition = createSearchConditions(searchWords);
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
    let teachers: any[] = [];
    let count: number = 0;

    if (
      user?.role == UserRole.SCHEDULER ||
      user?.role == UserRole.MAIN_SCHEDULER ||
      user?.role == UserRole.ADMIN ||
      user?.role == UserRole.AGENT ||
      user?.role == UserRole.HR ||
      user?.role == UserRole.LMS_MANAGER
    ) {
      count = await db.user.count({
        where: {
          deleted: false,
          role: UserRole.TEACHER,
          ...(courseId && {
            Teacher: { Course: { some: { id: courseId, deleted: false } } },
          }),
          ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
          ...(isFeatured === "true" ? { isFeatured: true } : {}),
          OR: [
            {
              email: {
                contains: search,
                mode: "insensitive",
              },
            },
            {
              username: {
                contains: search,
                mode: "insensitive",
              },
            },

            {
              Teacher: roleSearchCondition,
            },
          ],
          NOT: { Teacher: null },
        },
        orderBy: [
          {
            Slot: {
              _count: "asc",
            },
          },
          {
            createdAt: "asc",
          },
        ],
      });

      teachers = await db.user.findMany({
        where: {
          deleted: false,
          role: UserRole.TEACHER,
          ...(courseId && {
            Teacher: { Course: { some: { id: courseId, deleted: false } } },
          }),
          ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
          ...(isFeatured === "true" ? { isFeatured: true } : {}),
          NOT: { Teacher: null },
          OR: [
            {
              email: {
                contains: search,
                mode: "insensitive",
              },
            },
            {
              username: {
                contains: search,
                mode: "insensitive",
              },
            },

            {
              Teacher: roleSearchCondition,
            },
          ],
        },
        orderBy: [
          {
            Slot: {
              _count: "asc",
            },
          },
          {
            createdAt: "asc",
          },
        ],

        select: {
          id: true,
          email: true,
          username: true,
          File: {
            select: {
              url: true,
              id: true,
            },
          },
          Teacher: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              availableTimeEnd: true,
              availableTimeStart: true,
              timezone: true,
            },
          },
        },
        skip,
        take,
      });
    }

    return res.status(200).json({
      teachers,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

async function getSlotsCount({
  userId,
  startDate,
  endDate,
}: {
  startDate: any;
  endDate: any;
  userId: number;
}) {
  const slotsCount = await db.slot.groupBy({
    by: ["slotType", "status"],
    where: {
      deleted: false,
      repeat: "no-repeat",
      ...(startDate &&
        endDate && { addTimeStart: { gte: startDate, lte: endDate } }),
      User: {
        some: {
          id: +userId,
          deleted: false,
          role: "TEACHER",
        },
      },
      OR: [
        {
          slotType: SlotType.REGULAR,
          status: SlotStatus.COMPLETE,
        },
        {
          slotType: SlotType.DEMO,
          status: SlotStatus.COMPLETE,
        },
        {
          slotType: SlotType.COVER_UP,
          status: SlotStatus.COMPLETE,
        },
        {
          status: SlotStatus.STUDENT_NO_SHOW,
        },
        {
          status: SlotStatus.TEACHER_NO_SHOW,
        },
      ],
    },
    _count: {
      _all: true,
    },
  });

  const convertedDemos = await db.slot.count({
    where: {
      deleted: false,
      repeat: "no-repeat",
      addTimeStart: { gte: startDate, lte: endDate },
      User: {
        some: {
          id: +userId,
          deleted: false,
          role: "TEACHER",
        },
      },
      slotType: SlotType.DEMO,
      status: SlotStatus.COMPLETE,
      converted: true,
    },
  });

  const result = slotsCount?.reduce(
    (acc, curr) => {
      // ensure the slotType exists as an object
      if (!acc[curr?.slotType]) {
        acc[curr?.slotType] = {};
      }

      // assign count by status
      acc[curr?.slotType][curr?.status] = curr?._count?._all;

      return acc;
    },
    {} as Record<string, Record<string, number>>,
  );

  const totalStudentNoShow = Object.values(result).reduce(
    (sum, slotTypeObj) => {
      return sum + (slotTypeObj[SlotStatus.STUDENT_NO_SHOW] || 0);
    },
    0,
  );
  const totalCompleted = Object.values(result).reduce((sum, slotTypeObj) => {
    return sum + (slotTypeObj[SlotStatus.COMPLETE] || 0);
  }, 0);
  const totalTeacherNoShow = Object.values(result).reduce(
    (sum, slotTypeObj) => {
      return sum + (slotTypeObj[SlotStatus.TEACHER_NO_SHOW] || 0);
    },
    0,
  );
  return {
    result,
    totalStudentNoShow,
    totalTeacherNoShow,
    totalCompleted,
    convertedDemos,
  };
}
const teacherDetail = async (req: Request, res: Response) => {
  try {
    const userId = req?.params?.userId;
    const startDate: any = req?.query?.startDate || undefined;
    const endDate: any = req?.query?.endDate || undefined;

    if (!userId) {
      return res.status(400).json({ message: "User id is required!" });
    }

    const user = await db.user.findFirst({
      where: { id: +userId, deleted: false },
      select: {
        id: true,
        username: true,
        email: true,
        archived: true,
        role: true,
        File: { select: { id: true, url: true, mimeType: true } },
        Teacher: {
          select: {
            id: true,
            userId: true,
            firstName: true,
            lastName: true,
            phone: true,
            alternatePhone: true,
            wageRate: true,
            zoomId: true,
            timezone: true,
            bio: true,
            aboutMe: true,
            dateOfBirth: true,
            country: true,
            languages: true,
            experience: true,
            subjects: true,
            availableTimeStart: true,
            availableTimeEnd: true,
            skills: true,
            PayType: true,
            Course: { select: { id: true, title: true } },
            ...(startDate &&
              endDate && {
                _count: {
                  select: {
                    UnPaidSlot: {
                      where: {
                        deleted: false,
                        ...(startDate && endDate
                          ? {
                              Slot: {
                                deleted: false,
                                addTimeStart: { gte: startDate, lte: endDate },
                              },
                            }
                          : {}),
                      },
                    },
                    QuitDetail: {
                      where: { deleted: false },
                    },
                    TeacherWarning: {
                      where: {
                        deleted: false,
                        Slot: {
                          deleted: false,
                          addTimeStart: { gte: startDate, lte: endDate },
                        },
                      },
                    },
                  },
                },
              }),
            CourseEnrollment: {
              where: {
                deleted: false,
                Student: { User: { deleted: false, archived: false } },
              },
              distinct: ["studentId"],
              select: {
                Student: {
                  select: {
                    id: true,
                  },
                },
              },
            },
            Student: {
              where: { User: { deleted: false }, deleted: false },
              select: {
                User: { select: { id: true, username: true, role: true } },
                id: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        },
        ...(startDate &&
          endDate && {
            Slot: {
              where: {
                deleted: false,
                addTimeStart: { gte: startDate, lte: endDate },
                status: SlotStatus.COMPLETE,
                slotType: {
                  in: [SlotType.COVER_UP, SlotType.DEMO, SlotType.REGULAR],
                },
              },
              select: {
                id: true,
                addTimeEnd: true,
                addTimeStart: true,
              },
            },
          }),
      },
    });
    const attemptedQuizzes = await db.quizAttempt.findMany({
      where: {
        // status: {
        //   in: [
        //     QuizAttemptStage.ATTEMPTED,
        //     QuizAttemptStage.UNDER_REVIEW,
        //     QuizAttemptStage.RESULT_ANNOUNCED,
        //   ],
        // },
        status: QuizAttemptStage.RESULT_ANNOUNCED,
        Teacher: {
          deleted: false,
          User: { deleted: false, archived: false, id: +userId },
        },
        // Student: {
        //   deleted: false,
        //   CourseEnrollment: {
        //     some: {
        //       deleted: false,
        //       Teacher: {
        //         deleted: false,
        //         User: { deleted: false, archived: false, id: +userId },
        //       },
        //     },
        //   },
        // },
      },
      select: { id: true },
      distinct: ["quizId", "studentId"],
    });

    let slotsCount: any = await getSlotsCount({
      userId: +userId,
      startDate,
      endDate,
    });
    // console.log({slotsCount})
    const Salary = calculateSalaryOneTeach({ user: user });
    let userWithoutSlot = { ...user };
    delete userWithoutSlot?.Slot;
    const teacher: any = userWithoutSlot ? { ...userWithoutSlot, Salary } : {};
    const teacherDetails = teacher.Teacher;
    // ✅ Compute total unique students from CourseEnrollments
    const courseEnrollments = teacherDetails?.CourseEnrollment || [];
    const uniqueStudentIds = new Set(
      courseEnrollments?.map((ce: any) => ce?.Student?.id),
    );
    teacherDetails.totalStudents = uniqueStudentIds?.size;

    // Convert available time fields
    teacherDetails.availableTimeStart = convertMinutesToHours({
      minutes: teacherDetails.availableTimeStart,
    });
    teacherDetails.availableTimeEnd = convertMinutesToHours({
      minutes: teacherDetails.availableTimeEnd,
    });
    slotsCount.QUIZZES = attemptedQuizzes?.length
      ? attemptedQuizzes?.length
      : 0;

    const completedActivities = await db.learningAttempt.count({
      where: {
        contentType: "ACTIVITY",
        Teacher: {
          User: {
            id: +userId,
          },
        },
        isSkipped: false,
        status: "COMPLETED",
        updatedAt: { gte: startDate, lte: endDate },
      },
    });

    // Construct the new teacher object without the redundant fields
    const data = {
      ...teacher,
      Teacher: teacherDetails,
      slotsCount,
      completedActivities,
    };

    delete data.availableTimeStart;
    delete data.availableTimeEnd;

    return res.status(200).json({ teacher: data });
  } catch (error) {
    console.error("Error fetching teacher details:", error);
    return res.status(500).json({ message: "Internal Server Error" });
  }
};

const getTopTeachers = async (req: Request, res: Response) => {
  try {
    const topTeachers = await db.$queryRaw<TopTeacher[]>`
      SELECT 
        t.id,
        CONCAT(t."firstName", ' ', t."lastName") AS name,
        COUNT(s.id)::int AS "completedClasses",
        f.id AS "fileId",
        f.url,
        f."mimeType"
      FROM "Teacher" t
      INNER JOIN "User" u ON t."userId" = u.id
      LEFT JOIN "_SlotToUser" su ON su."B" = u.id
      LEFT JOIN "Slot" s ON su."A" = s.id AND s.status = 'COMPLETE' AND s.deleted = false
      LEFT JOIN "File" f ON f."userId" = u.id
      WHERE t.deleted = false AND u.deleted = false
      GROUP BY t.id, t."firstName", t."lastName", f.id, f.url, f."mimeType"
      ORDER BY "completedClasses" DESC
      LIMIT 5
    `;

    const formatted = topTeachers?.map((teacher) => ({
      id: teacher?.id,
      name: teacher?.name,
      completedClasses: teacher?.completedClasses,
      File: teacher?.fileId
        ? {
            id: teacher?.fileId,
            url: teacher?.url,
            mimeType: teacher?.mimeType,
          }
        : null,
    }));

    res.json({ topTeachers: formatted });
  } catch (error) {
    console.error("Error fetching top teachers:", error);
    res.status(500).json({ error: "Failed to fetch top teachers" });
  }
};

export { getTeachers, teacherDetail, getTopTeachers };
