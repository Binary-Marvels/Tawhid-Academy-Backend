import { Request, Response } from "express";
import db from "../../db";
import {
  LogAction,
  NotificationType,
  Prisma,
  RatingStatus,
  SlotStatus,
  SlotType,
  UserRole,
} from "@prisma/client";
import { createlogOperation } from "../../services/logOperation/logOperation";
import {
  allowedUserRoles,
  searchConditions,
  searchUsers,
  validateUserDeletion,
} from "../../utils/user/user.utils";
import {
  convertMinutesToHours,
  weekdaysArray,
  paginate,
  sendingFirstLastName,
} from "../../utils/slot/slot.utils";
import moment from "moment-timezone";
import { generateNotificationForUser } from "../../sockets/notification.socket";
import { RRule, RRuleSet } from "rrule";

// search function
export function createSearchConditions(searchWords: any) {
  const searchConditions =
    searchWords &&
    searchWords?.map((word: String) => ({
      OR: [
        { firstName: { contains: word, mode: "insensitive" } },
        { lastName: { contains: word, mode: "insensitive" } },
        { phone: { contains: word, mode: "insensitive" } },
        { fatherName: { contains: word, mode: "insensitive" } },
      ],
    }));
  return searchConditions.length > 0 ? { AND: searchConditions } : {};
}
// search function
function createAdminSearchConditions(searchWords: any) {
  const searchConditions =
    searchWords &&
    searchWords?.map((word: String) => ({
      OR: [
        { firstName: { contains: word, mode: "insensitive" } },
        { lastName: { contains: word, mode: "insensitive" } },
        { phone: { contains: word, mode: "insensitive" } },
      ],
    }));
  return searchConditions.length > 0 ? { AND: searchConditions } : {};
}
// search function
export function createStudentSearchConditions(searchWords: any) {
  const searchConditions =
    searchWords &&
    searchWords?.map((word: String) => ({
      OR: [
        { firstName: { contains: word, mode: "insensitive" } },
        { lastName: { contains: word, mode: "insensitive" } },
        { phone: { contains: word, mode: "insensitive" } },
        { guardianName: { contains: word, mode: "insensitive" } },
        { alternateEmail: { contains: word, mode: "insensitive" } },
      ],
    }));
  return searchConditions.length > 0 ? { AND: searchConditions } : {};
}

const getStudents = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const skip = (req?.query?.skip ? +req?.query?.skip : undefined) || 0;
    const take = (req?.query?.take ? +req?.query?.take : undefined) || 10;
    const isActive = req?.query?.isActive || "true";
    const search =
      typeof req?.query?.search === "string" ? req?.query?.search : "";

    const searchWords = search?.split(" ");

    const roleSearchCondition = createStudentSearchConditions(searchWords);
    const user = await db.user.findFirst({
      where: { id: +userId, deleted: false },
      include: {
        Scheduler: true,
        MainScheduler: true,
        Agent: true,
        Hr: true,
        Teacher: true,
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
          ...(isActive === "true" && { archived: false }),
          AND: [
            {
              Student: {
                ...(user?.Scheduler?.id
                  ? {
                      Teacher: { some: { schedulerId: user?.Scheduler?.id } },
                    }
                  : {
                      Teacher: {
                        some: {
                          Scheduler: {
                            mainSchedulerId: user?.MainScheduler?.id,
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
          ...(isActive === "true" && { archived: false }),
          AND: [
            {
              Student: {
                ...(user?.Scheduler?.id
                  ? {
                      Teacher: { some: { schedulerId: user?.Scheduler?.id } },
                    }
                  : {
                      Teacher: {
                        some: {
                          Scheduler: {
                            mainSchedulerId: user?.MainScheduler?.id,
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
          ...(isActive === "true" && { archived: false }),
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
          ...(isActive === "true" && { archived: false }),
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
    } else if (user?.role === UserRole.TEACHER) {
      count = await db.user.count({
        where: {
          deleted: false,
          role: UserRole.STUDENT,
          ...(isActive === "true" && { archived: false }),
          Student: {
            CourseEnrollment: {
              some: {
                deleted: false,
                Teacher: {
                  id: user?.Teacher?.id,
                },
              },
            },
          },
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
          ...(isActive === "true" && { archived: false }),
          Student: {
            CourseEnrollment: {
              some: {
                deleted: false,
                Teacher: {
                  id: user?.Teacher?.id,
                },
              },
            },
          },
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
    } else {
      count = await db.user.count({
        where: {
          deleted: false,
          role: UserRole.STUDENT,
          ...(isActive === "true" && { archived: false }),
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
          ...(isActive === "true" && { archived: false }),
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
    return res.status(500).json({ message: "Internal server error!", error });
  }
};

const getStudentsByTeacherId = async (req: Request, res: Response) => {
  try {
    const skip = (req?.query?.skip ? +req?.query?.skip : undefined) || 0;
    const take = (req?.query?.take ? +req?.query?.take : undefined) || 10;
    const userId = req?.params?.teacherId;
    const search =
      typeof req?.query?.search === "string" ? req?.query?.search : "";

    const searchWords = search?.split(" ");

    const roleSearchCondition = createStudentSearchConditions(searchWords);
    if (!userId) {
      return res.status(400).json({ message: "Teacher id is required" });
    }

    const students = await db.user.findMany({
      where: {
        deleted: false,
        role: UserRole.STUDENT,
        archived: false,

        AND: [
          { Student: { Teacher: { some: { userId: +userId } } } },
          {
            OR: [
              { username: { contains: search, mode: "insensitive" } },
              { Student: roleSearchCondition },
            ],
          },
        ],
      },
      select: {
        id: true,
        username: true,
        Student: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    const studentsFromSlots = await db.slot.findMany({
      where: { deleted: false, User: { some: { id: +userId } } },
      select: {
        User: {
          where: {
            deleted: false,
            role: UserRole.STUDENT,
            archived: false,
            OR: [
              { username: { contains: search, mode: "insensitive" } },
              { Student: roleSearchCondition },
            ],
          },
          select: {
            id: true,
            username: true,
            Student: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
    });

    const combinedUsers: any = studentsFromSlots?.flatMap(
      (item: any) => item?.User,
    );
    const uniqueUsers = Array?.from(
      combinedUsers
        ?.reduce((map: any, user: any) => map?.set(user?.id, user), new Map())
        ?.values(),
    );

    const combineStudents = [
      ...students,
      ...uniqueUsers.filter(
        (student: any) => !students?.some((t: any) => t.id === student.id),
      ),
    ];

    const studentPagination = paginate(combineStudents, skip, take);
    const count = combineStudents?.length;
    return res.status(200).json({
      students: studentPagination,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    return res.status(500).json({ message: "Internal server error!", error });
  }
};

const me = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;

    const user = await db.user.findFirst({
      where: {
        id: userId,
        deleted: false,
      },
      include: {
        Hr: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            shiftTimeEnd: true,
            shiftTimeStart: true,
            timezone: true,
          },
        },
        MainScheduler: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            shiftTimeEnd: true,
            shiftTimeStart: true,
            timezone: true,
          },
        },
        Scheduler: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            shiftTimeEnd: true,
            shiftTimeStart: true,
            timezone: true,
          },
        },
        Student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            timezone: true,
            age: true,
            dateOfBirth: true,
            phone: true,
            gender: true,
            country: true,
            CourseEnrollment: {
              where: {
                deleted: false,
                isSkipped: false,
              },
              select: {
                id: true,
                isSkipped: true,
                Course: { select: { id: true, title: true } },
                DemoCourse: { select: { id: true, title: true } },
                Teacher: {
                  select: {
                    id: true,
                    userId: true,
                    firstName: true,
                    lastName: true,
                  },
                },
              },
            },
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        },
        Agent: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            shiftTimeEnd: true,
            shiftTimeStart: true,
            timezone: true,
          },
        },
        Teacher: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            availableTimeStart: true,
            availableTimeEnd: true,
            timezone: true,
          },
        },
        LmsManager: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            shiftTimeEnd: true,
            shiftTimeStart: true,
            timezone: true,
          },
        },
        Admin: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            shiftTimeEnd: true,
            shiftTimeStart: true,
            timezone: true,
          },
        },
        File: {
          select: {
            id: true,
            url: true,
          },
        },
      },
    });
    if (!user) {
      return res.status(400).json({ mesage: `User is not found` });
    }

    const newUser = { ...user, password: undefined };

    return res.status(200).json(newUser);
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

const getUsers = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const filterBy = req?.query?.filterBy || null;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const teacherId = Number(req.query.teacherId);
    const ignoreArchivedUsers = req.query.ignoreArchivedUsers || "false";
    const search = typeof req.query.search === "string" ? req.query.search : "";
    const searchWords = search?.split(" ");

    const roleSearchCondition = createSearchConditions(searchWords);
    const studentSearchCondition = createStudentSearchConditions(searchWords);
    const adminSearchCondition = createAdminSearchConditions(searchWords);

    const userInfo = await db.user.findFirst({
      where: {
        id: +userId,
        deleted: false,
      },
      include: {
        Teacher: true,
        Student: true,
        Agent: true,
        Hr: true,
        MainScheduler: true,
        Scheduler: true,
        Admin: true,
      },
    });

    let users: any[] = [];
    let count: number = 0;

    if (!filterBy) {
      if (
        userInfo?.role === UserRole.STUDENT ||
        userInfo?.role === UserRole.TEACHER
      ) {
        count = await db.user.count({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            OR: [
              {
                username: {
                  contains: search,
                  mode: "insensitive",
                },
              },
              {
                Student: studentSearchCondition,
              },
              {
                Teacher: roleSearchCondition,
              },
            ],
            role:
              userInfo?.role === UserRole.STUDENT
                ? UserRole.TEACHER
                : UserRole.STUDENT,
            ...(userInfo?.role === UserRole.TEACHER
              ? {
                  Student: {
                    CourseEnrollment: {
                      some: {
                        Teacher: {
                          id: userInfo?.Teacher?.id,
                        },
                      },
                    },
                  },
                }
              : {}),
            ...(userInfo?.role === UserRole.STUDENT
              ? {
                  Teacher: {
                    CourseEnrollment: {
                      some: {
                        Student: {
                          id: userInfo?.Student?.id,
                        },
                      },
                    },
                  },
                }
              : {}),
          },
        });
        users = await db.user.findMany({
          skip,
          take,
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            OR: [
              {
                username: {
                  contains: search,
                  mode: "insensitive",
                },
              },
              {
                Student: studentSearchCondition,
              },
              {
                Teacher: roleSearchCondition,
              },
            ],
            role:
              userInfo?.role === UserRole.STUDENT
                ? UserRole.TEACHER
                : UserRole.STUDENT,
            ...(userInfo?.role === UserRole.TEACHER
              ? {
                  Student: {
                    CourseEnrollment: {
                      some: {
                        Teacher: {
                          id: userInfo?.Teacher?.id,
                        },
                      },
                    },
                  },
                }
              : {}),
            ...(userInfo?.role === UserRole.STUDENT
              ? {
                  Teacher: {
                    CourseEnrollment: {
                      some: {
                        Student: {
                          id: userInfo?.Student?.id,
                        },
                      },
                    },
                  },
                }
              : {}),
          },
          select: {
            id: true,
            // email: true,
            username: true,
            role: true,
            archived: true,
            File: { select: { id: true, url: true } },
            ...(userInfo?.role === UserRole.TEACHER
              ? {
                  Student: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      timezone: true,
                      gender: true,
                      age: true,
                      User: {
                        select: {
                          Slot: {
                            where: {
                              deleted: false,
                              slotType: SlotType.REGULAR,
                              repeat: { not: "no-repeat" },
                              User: {
                                some: { id: userInfo?.id, role: "TEACHER" },
                              },
                            },
                            orderBy: { addTimeStart: "asc" },
                            skip: 0,
                            take: 1,
                          },
                        },
                      },
                      CourseEnrollment: {
                        where: {
                          deleted: false,
                          Teacher: {
                            deleted: false,
                            User: { archived: false, deleted: false },
                          },
                        },

                        distinct: ["teacherId"],
                        select: {
                          id: true,
                          Teacher: {
                            select: {
                              id: true,
                              firstName: true,
                              lastName: true,
                            },
                          },
                        },
                      },

                      Teacher: {
                        where: { deleted: false },
                        select: { lastName: true, firstName: true, id: true },
                      },
                    },
                  },
                }
              : {}),
            ...(userInfo?.role === UserRole.STUDENT
              ? {
                  ReceivedRatings: {
                    where: {
                      status: {
                        in: [RatingStatus.APPROVED, RatingStatus.PENDING],
                      },
                      FromUser: { id: userInfo?.id },
                      createdAt: {
                        gte: moment().startOf("month").toDate(),
                        lt: moment()
                          .endOf("month")
                          .add(1, "day")
                          .startOf("day")
                          .toDate(),
                      },
                    },
                    select: { id: true, comment: true, createdAt: true },
                  },
                  Teacher: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      timezone: true,
                      availableTimeStart: true,
                      availableTimeEnd: true,
                      CourseEnrollment: {
                        where: {
                          deleted: false,
                          Student: {
                            deleted: false,
                            User: { archived: false, deleted: false },
                          },
                        },
                        distinct: ["studentId"],
                        select: {
                          id: true,
                          Student: {
                            select: {
                              id: true,
                              firstName: true,
                              lastName: true,
                              timezone: true,
                            },
                          },
                        },
                      },
                      Student: {
                        where: { deleted: false },
                        select: {
                          id: true,
                          timezone: true,
                          firstName: true,
                          lastName: true,
                        },
                      },
                    },
                  },
                }
              : {}),
          },
        });
      } else if (userInfo?.role === UserRole.AGENT) {
        count = await db.user.count({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            AND: [
              {
                OR: [
                  {
                    role: UserRole.TEACHER,
                  },
                  {
                    role: UserRole.STUDENT,
                    Student: {
                      Agent: { id: userInfo?.Agent?.id },
                    },
                  },
                ],
              },
              {
                OR: [
                  {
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
                  {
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
                        Student: studentSearchCondition,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        });

        users = await db.user.findMany({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            AND: [
              {
                OR: [
                  {
                    role: UserRole.STUDENT,
                    Student: {
                      Agent: { id: userInfo?.Agent?.id },
                    },
                  },
                  {
                    role: UserRole.TEACHER,
                  },
                ],
              },
              {
                OR: [
                  {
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
                  {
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
                        Student: studentSearchCondition,
                      },
                    ],
                  },
                ],
              },
            ],
          },

          select: {
            id: true,
            // email: true,
            username: true,
            role: true,
            archived: true,
            File: { select: { id: true, url: true } },
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                availableTimeStart: true,
                availableTimeEnd: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Student: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["studentId"],
                  select: {
                    id: true,
                    Student: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        timezone: true,
                      },
                    },
                  },
                },
                Student: {
                  where: { deleted: false, User: { archived: false } },
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    timezone: true,
                  },
                },
              },
            },
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Teacher: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["teacherId"],
                  select: {
                    id: true,
                    Teacher: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                      },
                    },
                  },
                },
                Teacher: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
          },
          skip: skip,
          take: take,
        });
      } else if (userInfo?.role === UserRole.SCHEDULER) {
        count = await db.user.count({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            AND: [
              {
                OR: [
                  {
                    role: UserRole.TEACHER,
                    // Teacher: { schedulerId: userInfo?.Scheduler?.id },
                  },
                  {
                    role: UserRole.STUDENT,
                    // Student: {
                    //   CourseEnrollment: {
                    //     some: {
                    //       Teacher: {
                    //         schedulerId: userInfo?.Scheduler?.id,
                    //       },
                    //     },
                    //   },
                    // },
                  },
                ],
              },
              {
                OR: [
                  {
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
                        // Teacher: {
                        //   AND: [
                        //     {
                        //       OR: [
                        //         roleSearchCondition.AND[0].OR[0],
                        //         roleSearchCondition.AND[0].OR[1],
                        //       ],
                        //     },
                        //   ],
                        // },
                        Teacher: roleSearchCondition,
                      },
                    ],
                  },
                  {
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
                        // Student: {
                        //   AND: [
                        //     {
                        //       OR: [
                        //         roleSearchCondition.AND[0].OR[0],
                        //         roleSearchCondition.AND[0].OR[1],
                        //       ],
                        //     },
                        //   ],
                        // },
                        Student: studentSearchCondition,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        });
        users = await db.user.findMany({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            AND: [
              {
                OR: [
                  {
                    role: UserRole.TEACHER,
                    // Teacher: {
                    //   schedulerId: userInfo?.Scheduler?.id,
                    // },
                  },
                  {
                    role: UserRole.STUDENT,
                    // Student: {
                    //   CourseEnrollment: {
                    //     some: {
                    //       Teacher: {
                    //         schedulerId: userInfo?.Scheduler?.id,
                    //       },
                    //     },
                    //   },
                    // },
                  },
                ],
              },
              {
                OR: [
                  {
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
                        // Teacher: {
                        //   AND: [
                        //     {
                        //       OR: [
                        //         roleSearchCondition.AND[0].OR[0],
                        //         roleSearchCondition.AND[0].OR[1],
                        //       ],
                        //     },
                        //   ],
                        // },
                        Teacher: roleSearchCondition,
                      },
                    ],
                  },
                  {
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
                        // Student: {
                        //   AND: [
                        //     {
                        //       OR: [
                        //         roleSearchCondition.AND[0].OR[0],
                        //         roleSearchCondition.AND[0].OR[1],
                        //       ],
                        //     },
                        //   ],
                        // },
                        Student: studentSearchCondition,
                      },
                    ],
                  },
                ],
              },
            ],
          },

          select: {
            id: true,
            // email: true,
            username: true,
            role: true,
            archived: true,
            File: { select: { id: true, url: true } },
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                schedulerId: true,
                // phone: true,
                availableTimeStart: true,
                availableTimeEnd: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Student: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["studentId"],
                  select: {
                    id: true,
                    Student: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        timezone: true,
                      },
                    },
                  },
                },
                Student: {
                  where: { deleted: false, User: { archived: false } },
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    timezone: true,
                  },
                },
              },
            },
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                // phone: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Teacher: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["teacherId"],
                  select: {
                    id: true,
                    Teacher: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                      },
                    },
                  },
                },
                Teacher: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
          },
          skip: skip,
          take: take,
        });

        // **************************** testing the query ***********************
      } else if (userInfo?.role === UserRole.MAIN_SCHEDULER) {
        count = await db.user.count({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            OR: [
              {
                role: UserRole.SCHEDULER,
                Scheduler: {
                  MainScheduler: {
                    id: userInfo?.MainScheduler?.id,
                  },
                },
              },
              {
                role: UserRole.TEACHER,
                Teacher: {
                  Scheduler: {
                    MainScheduler: {
                      id: userInfo?.MainScheduler?.id,
                    },
                  },
                },
              },
              {
                role: UserRole.STUDENT,
                Student: {
                  CourseEnrollment: {
                    some: {
                      Teacher: {
                        Scheduler: {
                          MainScheduler: {
                            id: userInfo?.MainScheduler?.id,
                          },
                        },
                      },
                    },
                  },
                },
              },
            ],
            ...(search
              ? {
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
                      Scheduler: roleSearchCondition,
                    },
                  ],
                }
              : {}),
          },
        });

        const schedulers = await db.user.findMany({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            role: UserRole.SCHEDULER,
            Scheduler: {
              MainScheduler: {
                id: userInfo?.MainScheduler?.id,
              },
            },
            // OR: [
            //   {
            //     email: {
            //       contains: search,
            //       mode: 'insensitive',
            //     },
            //   },
            //   {
            //     username: {
            //       contains: search,
            //       mode: 'insensitive',
            //     },
            //   },

            //   {
            //     Scheduler: roleSearchCondition,
            //   },
            // ],
          },
          select: {
            id: true,
            email: true,
            username: true,
            role: true,
            archived: true,
            File: { select: { id: true, url: true } },
            Scheduler: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                fatherName: true,
                phone: true,
                Teacher: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
          },
        });

        const schedulersIds = schedulers
          .map((scheduler) =>
            scheduler.Scheduler ? scheduler.Scheduler.id : null,
          )
          .filter((id): id is number => id !== null);

        const teachers = await db.user.findMany({
          where: {
            deleted: false,
            role: UserRole.TEACHER,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            Teacher: { schedulerId: { in: schedulersIds } },
            // OR: [
            //   {
            //     email: {
            //       contains: search,
            //       mode: 'insensitive',
            //     },
            //   },

            //   {
            //     Teacher: {
            //       AND: [
            //         {
            //           firstName: {
            //             contains: searchWords[0] || searchWords[1],
            //             mode: 'insensitive',
            //           },
            //         },
            //         {
            //           lastName: {
            //             contains:
            //               searchWords[0] || searchWords[1] || searchWords[2],
            //             mode: 'insensitive',
            //           },
            //         },
            //       ],
            //     },
            //   },
            // ],
          },
          include: {
            File: { select: { id: true, url: true } },
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                fatherName: true,
                availableTimeEnd: true,
                availableTimeStart: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Student: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["studentId"],
                  select: {
                    id: true,
                    Student: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        timezone: true,
                      },
                    },
                  },
                },
                Student: {
                  where: { deleted: false, User: { archived: false } },
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    timezone: true,
                  },
                },
                phone: true,
              },
            },
          },
        });

        const teacherIds = teachers
          .map((teacher) => (teacher.Teacher ? teacher.Teacher.id : null))
          .filter((id): id is number => id !== null);

        const students = await db.user.findMany({
          where: {
            deleted: false,
            role: UserRole.STUDENT,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            Student: {
              CourseEnrollment: {
                some: {
                  Teacher: {
                    id: { in: teacherIds },
                  },
                },
              },
            },
          },
          include: {
            File: { select: { id: true, url: true } },
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                guardianName: true,
                phone: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Teacher: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["teacherId"],
                  select: {
                    id: true,
                    Teacher: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                      },
                    },
                  },
                },
                Teacher: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
          },
        });

        const allUsers = searchUsers({
          users: [...schedulers, ...teachers, ...students],
          searchTerm: search,
        });

        users = allUsers?.slice(skip, skip + take);
      } else if (userInfo?.role === UserRole.HR) {
        count = await db.user.count({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            role: {
              not: { in: [UserRole.ADMIN] },
            },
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
                Agent: roleSearchCondition,
              },
              {
                MainScheduler: roleSearchCondition,
              },
              {
                Scheduler: roleSearchCondition,
              },
              {
                Teacher: roleSearchCondition,
              },
              {
                Student: studentSearchCondition,
              },
              {
                Hr: roleSearchCondition,
              },
              {
                LmsManager: adminSearchCondition,
              },
            ],
          },
        });
        users = await db.user.findMany({
          skip,
          take,
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            role: {
              not: { in: [UserRole.ADMIN] },
            },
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
                Agent: roleSearchCondition,
              },
              {
                MainScheduler: roleSearchCondition,
              },
              {
                Scheduler: roleSearchCondition,
              },
              {
                Teacher: roleSearchCondition,
              },
              {
                Student: studentSearchCondition,
              },
              {
                Hr: roleSearchCondition,
              },
              {
                LmsManager: adminSearchCondition,
              },
            ],
          },
          select: {
            id: true,
            // email: true,
            username: true,
            role: true,
            archived: true,
            File: { select: { id: true, url: true } },
            Agent: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                userId: true,
                Student: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
            MainScheduler: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                userId: true,
                Scheduler: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
            Scheduler: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                userId: true,
                Teacher: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                userId: true,
                availableTimeStart: true,
                availableTimeEnd: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Student: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["studentId"],
                  select: {
                    id: true,
                    Student: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        timezone: true,
                      },
                    },
                  },
                },
                Student: {
                  where: { deleted: false, User: { archived: false } },
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    timezone: true,
                  },
                },
              },
            },
            Student: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                userId: true,
              },
            },
            Hr: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
              },
            },
          },
        });
      } else if (userInfo?.role === UserRole.ADMIN) {
        count = await db.user.count({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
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
                Agent: roleSearchCondition,
              },
              {
                MainScheduler: roleSearchCondition,
              },
              {
                Scheduler: roleSearchCondition,
              },
              {
                Teacher: roleSearchCondition,
              },
              {
                Student: studentSearchCondition,
              },
              {
                Hr: roleSearchCondition,
              },
              {
                Admin: adminSearchCondition,
              },
              {
                LmsManager: adminSearchCondition,
              },
            ],
          },
        });
        users = await db.user.findMany({
          skip,
          take,
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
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
                Agent: roleSearchCondition,
              },
              {
                MainScheduler: roleSearchCondition,
              },
              {
                Scheduler: roleSearchCondition,
              },
              {
                Teacher: roleSearchCondition,
              },
              {
                Student: studentSearchCondition,
              },
              {
                Hr: roleSearchCondition,
              },
              {
                Admin: adminSearchCondition,
              },
              {
                LmsManager: adminSearchCondition,
              },
            ],
          },
          select: {
            id: true,
            email: true,
            username: true,
            role: true,
            archived: true,
            File: { select: { id: true, url: true } },
            Agent: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                userId: true,
                Student: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
            MainScheduler: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                userId: true,
                Scheduler: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
            Scheduler: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                userId: true,
                Teacher: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                userId: true,
                availableTimeStart: true,
                availableTimeEnd: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Student: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["studentId"],
                  select: {
                    id: true,
                    Student: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        timezone: true,
                      },
                    },
                  },
                },
                Student: {
                  where: { deleted: false, User: { archived: false } },
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    timezone: true,
                  },
                },
              },
            },
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Teacher: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["teacherId"],
                  select: {
                    id: true,
                    Teacher: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                      },
                    },
                  },
                },
                Teacher: {
                  where: { deleted: false },
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    timezone: true,
                  },
                },
              },
            },
            Hr: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
              },
            },
            Admin: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
              },
            },
            LmsManager: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
              },
            },
          },
        });
      } else if (userInfo?.role === UserRole.LMS_MANAGER) {
        count = await db.user.count({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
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
              {
                Student: studentSearchCondition,
              },
            ],
          },
        });
        users = await db.user.findMany({
          skip,
          take,
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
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
              {
                Student: studentSearchCondition,
              },
            ],
          },
          select: {
            id: true,
            email: true,
            username: true,
            role: true,
            archived: true,
            File: { select: { id: true, url: true } },

            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                userId: true,
                availableTimeStart: true,
                availableTimeEnd: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Student: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["studentId"],
                  select: {
                    id: true,
                    Student: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        timezone: true,
                      },
                    },
                  },
                },
                Student: {
                  where: { deleted: false, User: { archived: false } },
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    timezone: true,
                  },
                },
              },
            },
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Teacher: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["teacherId"],
                  select: {
                    id: true,
                    Teacher: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                      },
                    },
                  },
                },
                Teacher: {
                  where: { deleted: false },
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    timezone: true,
                  },
                },
              },
            },
          },
        });
      }
    } else {
      if (
        userInfo?.role === UserRole.STUDENT ||
        userInfo?.role === UserRole.TEACHER
      ) {
        count = await db.user.count({
          where: {
            deleted: false,
            //  archived: true,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            role:
              userInfo?.role === UserRole.STUDENT
                ? UserRole.TEACHER
                : UserRole.STUDENT,
            ...(userInfo?.role === UserRole.TEACHER
              ? {
                  Student: {
                    CourseEnrollment: {
                      some: {
                        deleted: false,
                        Teacher: {
                          id: userInfo?.Teacher?.id,
                        },
                      },
                    },
                  },
                }
              : {}),
            ...(userInfo?.role === UserRole.STUDENT
              ? {
                  Teacher: {
                    CourseEnrollment: {
                      some: {
                        deleted: false,
                        Student: {
                          id: userInfo?.Student?.id,
                        },
                      },
                    },
                  },
                }
              : {}),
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
                Student: studentSearchCondition,
              },
              {
                Teacher: roleSearchCondition,
              },
            ],
          },
        });

        users = await db.user.findMany({
          skip,
          take,
          where: {
            deleted: false,
            //  archived: true,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            role:
              userInfo?.role === UserRole.STUDENT
                ? UserRole.TEACHER
                : UserRole.STUDENT,
            ...(userInfo?.role === UserRole.TEACHER
              ? {
                  Student: {
                    CourseEnrollment: {
                      some: {
                        deleted: false,
                        Teacher: {
                          id: userInfo?.Teacher?.id,
                        },
                      },
                    },
                  },
                }
              : {}),
            ...(userInfo?.role === UserRole.STUDENT
              ? {
                  Teacher: {
                    CourseEnrollment: {
                      some: {
                        deleted: false,
                        Student: {
                          id: userInfo?.Student?.id,
                        },
                      },
                    },
                  },
                }
              : {}),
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
                Student: studentSearchCondition,
              },
              {
                Teacher: roleSearchCondition,
              },
            ],
          },
          select: {
            id: true,
            email: true,
            username: true,
            role: true,
            archived: true,
            File: { select: { id: true, url: true } },
            ...(userInfo?.role === UserRole.TEACHER
              ? {
                  Student: {
                    where: { deleted: false },
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      age: true,
                      timezone: true,
                      User: {
                        select: {
                          Slot: {
                            where: {
                              deleted: false,
                              slotType: SlotType.REGULAR,
                              repeat: { not: "no-repeat" },
                              User: {
                                some: { id: userInfo?.id, role: "TEACHER" },
                              },
                            },
                            orderBy: { addTimeStart: "asc" },
                            skip: 0,
                            take: 1,
                          },
                        },
                      },
                      CourseEnrollment: {
                        where: {
                          deleted: false,
                          Teacher: {
                            deleted: false,
                            User: { archived: false, deleted: false },
                          },
                        },
                        distinct: ["teacherId"],
                        select: {
                          id: true,
                          Teacher: {
                            select: {
                              id: true,
                              firstName: true,
                              lastName: true,
                            },
                          },
                        },
                      },
                      Teacher: {
                        where: { deleted: false },
                        select: {
                          id: true,
                          firstName: true,
                          lastName: true,
                        },
                      },
                    },
                  },
                }
              : {}),
            ...(userInfo?.role === UserRole.STUDENT
              ? {
                  ReceivedRatings: {
                    where: {
                      status: {
                        in: [RatingStatus.APPROVED, RatingStatus.PENDING],
                      },
                      FromUser: { id: userInfo?.id },
                      createdAt: {
                        gte: moment().startOf("month").toDate(),
                        lt: moment()
                          .endOf("month")
                          .add(1, "day")
                          .startOf("day")
                          .toDate(),
                      },
                    },
                    select: { id: true, comment: true, createdAt: true },
                  },
                  Teacher: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      timezone: true,
                      availableTimeStart: true,
                      availableTimeEnd: true,
                      CourseEnrollment: {
                        where: {
                          deleted: false,
                          Student: {
                            deleted: false,
                            User: { archived: false, deleted: false },
                          },
                        },
                        distinct: ["studentId"],
                        select: {
                          id: true,
                          Student: {
                            select: {
                              id: true,
                              firstName: true,
                              lastName: true,
                              timezone: true,
                            },
                          },
                        },
                      },
                      Student: {
                        where: { deleted: false },
                        select: {
                          id: true,
                          firstName: true,
                          lastName: true,
                          timezone: true,
                        },
                      },
                    },
                  },
                }
              : {}),
          },
        });
      } else if (userInfo?.role === UserRole.SCHEDULER) {
        count = await db.user.count({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            ...(teacherId &&
              filterBy === "STUDENT" && {
                Student: {
                  CourseEnrollment: {
                    some: {
                      deleted: false,
                      Teacher: {
                        userId: teacherId,
                      },
                    },
                  },
                },
              }),
            role:
              filterBy === UserRole.TEACHER
                ? UserRole.TEACHER
                : filterBy === UserRole.STUDENT
                  ? UserRole.STUDENT
                  : {},
            // ...(filterBy === UserRole.TEACHER
            //   ? {
            //       Teacher: { schedulerId: userInfo?.Scheduler?.id },
            //     }
            //   : filterBy === UserRole.STUDENT
            //   ? {
            //       Student: {
            //         CourseEnrollment: {
            //           some: {
            //             Teacher: {
            //               schedulerId: userInfo?.Scheduler?.id,
            //             },
            //           },
            //         },
            //       },
            //     }
            //   : {}),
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
        });
        const teachers = await db.user.findMany({
          where: {
            deleted: false,
            role: UserRole.TEACHER,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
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
          select: {
            id: true,
            // email: true,
            username: true,
            role: true,
            archived: true,
            File: { select: { id: true, url: true } },
            Teacher: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                // phone: true,
                availableTimeStart: true,
                availableTimeEnd: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Student: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["studentId"],
                  select: {
                    id: true,
                    Student: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        timezone: true,
                      },
                    },
                  },
                },
                Student: {
                  where: { deleted: false, User: { archived: false } },
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    timezone: true,
                  },
                },
              },
            },
          },
        });

        const students = await db.user.findMany({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            ...(teacherId &&
              filterBy === "STUDENT" && {
                Student: {
                  CourseEnrollment: {
                    some: {
                      deleted: false,
                      Teacher: {
                        userId: teacherId,
                      },
                    },
                  },
                },
              }),
            role: UserRole.STUDENT,
            AND: [
              // {
              //   role: UserRole.STUDENT,
              //   Student: {
              //     CourseEnrollment: {
              //       some: {
              //         Teacher: {
              //           schedulerId: userInfo?.Scheduler?.id,
              //         },
              //       },
              //     },
              //   },
              // },
              {
                OR: [
                  {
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
                      // {
                      //   // Teacher: {
                      //   //   AND: [
                      //   //     {
                      //   //       OR: [
                      //   //         roleSearchCondition.AND[0].OR[0],
                      //   //         roleSearchCondition.AND[0].OR[1],
                      //   //       ],
                      //   //     },
                      //   //   ],
                      //   // },
                      //   Teacher: roleSearchCondition,
                      // },
                    ],
                  },
                  {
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
                        // Student: {
                        //   AND: [
                        //     {
                        //       OR: [
                        //         roleSearchCondition.AND[0].OR[0],
                        //         roleSearchCondition.AND[0].OR[1],
                        //       ],
                        //     },
                        //   ],
                        // },
                        Student: studentSearchCondition,
                      },
                    ],
                  },
                ],
              },
            ],
          },
          select: {
            id: true,
            // email: true,
            username: true,
            role: true,
            archived: true,
            File: { select: { id: true, url: true } },
            Student: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Teacher: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["teacherId"],
                  select: {
                    id: true,
                    Teacher: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                      },
                    },
                  },
                },
                // phone: true,
                Teacher: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
          },
        });

        if (filterBy === "STUDENT") {
          users = students.slice(skip, skip + take);
        } else if (filterBy === "TEACHER") {
          users = teachers.slice(skip, skip + take);
        }
      } else if (userInfo?.role === UserRole.MAIN_SCHEDULER) {
        count = await db.user.count({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            ...(teacherId &&
              filterBy === "STUDENT" && {
                Student: {
                  CourseEnrollment: {
                    some: {
                      deleted: false,
                      Teacher: {
                        userId: teacherId,
                      },
                    },
                  },
                },
              }),
            role:
              filterBy === UserRole.SCHEDULER
                ? UserRole.SCHEDULER
                : filterBy === UserRole.TEACHER
                  ? UserRole.TEACHER
                  : filterBy === UserRole.STUDENT
                    ? UserRole.STUDENT
                    : {
                        notIn: [
                          UserRole.SCHEDULER,
                          UserRole.STUDENT,
                          UserRole.ADMIN,
                          UserRole.HR,
                          UserRole.LMS_MANAGER,
                          UserRole.TEACHER,
                          UserRole.MAIN_SCHEDULER,
                          UserRole.AGENT,
                        ],
                      },
            ...(filterBy === UserRole.SCHEDULER
              ? {
                  Scheduler: {
                    MainScheduler: { id: userInfo?.MainScheduler?.id },
                  },
                }
              : filterBy === UserRole.TEACHER
                ? {
                    Teacher: {
                      Scheduler: {
                        MainScheduler: { id: userInfo?.MainScheduler?.id },
                      },
                    },
                  }
                : filterBy === UserRole.STUDENT
                  ? {
                      Student: {
                        CourseEnrollment: {
                          some: {
                            Teacher: {
                              Scheduler: {
                                MainScheduler: {
                                  id: userInfo?.MainScheduler?.id,
                                },
                              },
                            },
                          },
                        },
                      },
                    }
                  : {}),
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
                ...(filterBy === UserRole.SCHEDULER
                  ? {
                      Scheduler: roleSearchCondition,
                    }
                  : filterBy === UserRole.TEACHER
                    ? {
                        Teacher: roleSearchCondition,
                      }
                    : filterBy === UserRole.STUDENT
                      ? {
                          Student: studentSearchCondition,
                        }
                      : {}),
              },
            ],
          },
        });

        users = await db.user.findMany({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            ...(teacherId &&
              filterBy === "STUDENT" && {
                Student: {
                  CourseEnrollment: {
                    some: {
                      deleted: false,
                      Teacher: {
                        userId: teacherId,
                      },
                    },
                  },
                },
              }),
            role:
              filterBy === UserRole.SCHEDULER
                ? UserRole.SCHEDULER
                : filterBy === UserRole.TEACHER
                  ? UserRole.TEACHER
                  : filterBy === UserRole.STUDENT
                    ? UserRole.STUDENT
                    : {
                        notIn: [
                          UserRole.SCHEDULER,
                          UserRole.STUDENT,
                          UserRole.ADMIN,
                          UserRole.HR,
                          UserRole.LMS_MANAGER,
                          UserRole.TEACHER,
                          UserRole.MAIN_SCHEDULER,
                          UserRole.AGENT,
                        ],
                      },
            ...(filterBy === UserRole.SCHEDULER
              ? {
                  Scheduler: {
                    MainScheduler: { id: userInfo?.MainScheduler?.id },
                  },
                }
              : filterBy === UserRole.TEACHER
                ? {
                    Teacher: {
                      Scheduler: {
                        MainScheduler: { id: userInfo?.MainScheduler?.id },
                      },
                    },
                  }
                : filterBy === UserRole.STUDENT
                  ? {
                      Student: {
                        CourseEnrollment: {
                          some: {
                            Teacher: {
                              Scheduler: {
                                MainScheduler: {
                                  id: userInfo?.MainScheduler?.id,
                                },
                              },
                            },
                          },
                        },
                      },
                    }
                  : {}),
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
                ...(filterBy === UserRole.SCHEDULER
                  ? {
                      Scheduler: roleSearchCondition,
                    }
                  : filterBy === UserRole.TEACHER
                    ? {
                        Teacher: roleSearchCondition,
                      }
                    : filterBy === UserRole.STUDENT
                      ? {
                          Student: studentSearchCondition,
                        }
                      : {}),
              },
            ],
          },
          select: {
            id: true,
            email: true,
            username: true,
            role: true,
            archived: true,
            File: { select: { id: true, url: true } },
            Scheduler: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                fatherName: true,
                phone: true,
                Teacher: {
                  where: { deleted: false },
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                  },
                },
              },
            },
            Teacher: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                fatherName: true,
                phone: true,
                availableTimeStart: true,
                availableTimeEnd: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Student: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["studentId"],
                  select: {
                    id: true,
                    Student: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        timezone: true,
                      },
                    },
                  },
                },
                Student: {
                  where: { deleted: false, User: { archived: false } },
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    timezone: true,
                  },
                },
              },
            },
            Student: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                guardianName: true,
                phone: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Teacher: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["teacherId"],
                  select: {
                    id: true,
                    Teacher: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                      },
                    },
                  },
                },
                Teacher: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
          },
          skip,
          take,
        });
      } else if (userInfo?.role === UserRole.HR) {
        count = await db.user.count({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            ...(teacherId &&
              filterBy === "STUDENT" && {
                Student: {
                  CourseEnrollment: {
                    some: {
                      deleted: false,
                      Teacher: {
                        userId: teacherId,
                      },
                    },
                  },
                },
              }),
            AND: [
              {
                role:
                  filterBy === "HR"
                    ? UserRole.HR
                    : filterBy === "STUDENT"
                      ? UserRole.STUDENT
                      : filterBy === "TEACHER"
                        ? UserRole.TEACHER
                        : filterBy === "AGENT"
                          ? UserRole.AGENT
                          : filterBy === "SCHEDULER"
                            ? {
                                in: [
                                  UserRole.SCHEDULER,
                                  UserRole.MAIN_SCHEDULER,
                                ],
                              }
                            : {},
              },
              {
                role: { notIn: [UserRole.ADMIN] },
              },
            ],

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
                Scheduler: roleSearchCondition,
              },
              {
                Teacher: roleSearchCondition,
              },
              {
                MainScheduler: roleSearchCondition,
              },
              {
                Agent: roleSearchCondition,
              },
              {
                Student: studentSearchCondition,
              },
              {
                Hr: roleSearchCondition,
              },
            ],
          },
        });

        users = await db.user.findMany({
          skip,
          take,
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            ...(teacherId &&
              filterBy === "STUDENT" && {
                Student: {
                  CourseEnrollment: {
                    some: {
                      deleted: false,
                      Teacher: {
                        userId: teacherId,
                      },
                    },
                  },
                },
              }),
            AND: [
              {
                role:
                  filterBy === "HR"
                    ? UserRole.HR
                    : filterBy === "STUDENT"
                      ? UserRole.STUDENT
                      : filterBy === "TEACHER"
                        ? UserRole.TEACHER
                        : filterBy === "AGENT"
                          ? UserRole.AGENT
                          : filterBy === "SCHEDULER"
                            ? {
                                in: [
                                  UserRole.SCHEDULER,
                                  UserRole.MAIN_SCHEDULER,
                                ],
                              }
                            : {},
              },
              {
                role: { notIn: [UserRole.ADMIN] },
              },
            ],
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
                Scheduler: roleSearchCondition,
              },
              {
                Teacher: roleSearchCondition,
              },
              {
                MainScheduler: roleSearchCondition,
              },
              {
                Agent: roleSearchCondition,
              },
              {
                Student: studentSearchCondition,
              },
              {
                Hr: roleSearchCondition,
              },
            ],
          },
          select: {
            id: true,
            email: true,
            username: true,
            role: true,
            archived: true,
            File: { select: { id: true, url: true } },
            Agent: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                Student: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
            MainScheduler: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                Scheduler: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
            Scheduler: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                Teacher: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
            Teacher: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                availableTimeStart: true,
                availableTimeEnd: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Student: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["studentId"],
                  select: {
                    id: true,
                    Student: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        timezone: true,
                      },
                    },
                  },
                },
                Student: {
                  where: { deleted: false, User: { archived: false } },
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    timezone: true,
                  },
                },
              },
            },
            Student: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Teacher: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["teacherId"],
                  select: {
                    id: true,
                    Teacher: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                      },
                    },
                  },
                },
                Teacher: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
            Hr: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
              },
            },
          },
        });
      } else if (userInfo?.role === UserRole.ADMIN) {
        count = await db.user.count({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            ...(teacherId &&
              filterBy === "STUDENT" && {
                Student: {
                  CourseEnrollment: {
                    some: {
                      deleted: false,
                      Teacher: {
                        userId: teacherId,
                      },
                    },
                  },
                },
              }),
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
                Scheduler: roleSearchCondition,
              },
              {
                Teacher: roleSearchCondition,
              },
              {
                MainScheduler: roleSearchCondition,
              },
              {
                Agent: roleSearchCondition,
              },
              {
                Admin: adminSearchCondition,
              },
              {
                Student: studentSearchCondition,
              },
              {
                Hr: roleSearchCondition,
              },
            ],
            role:
              filterBy === "TEACHER"
                ? UserRole.TEACHER
                : filterBy === "AGENT"
                  ? UserRole.AGENT
                  : filterBy === "HR"
                    ? UserRole.HR
                    : filterBy === "STUDENT"
                      ? UserRole.STUDENT
                      : filterBy === "ADMIN"
                        ? UserRole.ADMIN
                        : filterBy === "SCHEDULER"
                          ? {
                              in: [UserRole.SCHEDULER, UserRole.MAIN_SCHEDULER],
                            }
                          : filterBy === "LMS_MANAGER"
                            ? { in: [UserRole.LMS_MANAGER] }
                            : {},
          },
        });
        users = await db.user.findMany({
          skip,
          take,
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            ...(teacherId &&
              filterBy === "STUDENT" && {
                Student: {
                  CourseEnrollment: {
                    some: {
                      deleted: false,
                      Teacher: {
                        userId: teacherId,
                      },
                    },
                  },
                },
              }),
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
                Scheduler: roleSearchCondition,
              },
              {
                Teacher: roleSearchCondition,
              },
              {
                MainScheduler: roleSearchCondition,
              },
              {
                Agent: roleSearchCondition,
              },
              {
                Admin: adminSearchCondition,
              },
              {
                LmsManager: adminSearchCondition,
              },
              {
                Student: studentSearchCondition,
              },
              {
                Hr: roleSearchCondition,
              },
            ],
            role:
              filterBy === "TEACHER"
                ? UserRole.TEACHER
                : filterBy === "AGENT"
                  ? UserRole.AGENT
                  : filterBy === "HR"
                    ? UserRole.HR
                    : filterBy === "STUDENT"
                      ? UserRole.STUDENT
                      : filterBy === "ADMIN"
                        ? UserRole.ADMIN
                        : filterBy === "SCHEDULER"
                          ? {
                              in: [UserRole.SCHEDULER, UserRole.MAIN_SCHEDULER],
                            }
                          : filterBy === "LMS_MANAGER"
                            ? { in: [UserRole.LMS_MANAGER] }
                            : {},
          },
          select: {
            id: true,
            email: true,
            username: true,
            role: true,
            archived: true,
            File: { select: { id: true, url: true } },
            Agent: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,

                Student: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    timezone: true,
                  },
                },
              },
            },
            MainScheduler: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                Scheduler: {
                  where: { deleted: false },
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    timezone: true,
                  },
                },
              },
            },
            Scheduler: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                Teacher: {
                  where: { deleted: false },
                  select: { firstName: true, lastName: true, timezone: true },
                },
              },
            },
            Teacher: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                availableTimeStart: true,
                availableTimeEnd: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Student: { User: { deleted: false, archived: false } },
                  },
                  distinct: ["studentId"],
                  select: {
                    id: true,
                    Student: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        timezone: true,
                      },
                    },
                  },
                },
                Student: {
                  where: { deleted: false, User: { archived: false } },
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    timezone: true,
                  },
                },
              },
            },
            Student: {
              where: { deleted: false },
              select: {
                firstName: true,
                lastName: true,
                id: true,
                timezone: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                  },
                  select: {
                    id: true,
                    Teacher: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        timezone: true,
                      },
                    },
                  },
                },
                Teacher: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
            Hr: { select: { id: true, firstName: true, lastName: true } },
            Admin: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
              },
            },
            LmsManager: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
              },
            },
          },
        });
      } else if (userInfo?.role === UserRole.LMS_MANAGER) {
        count = await db.user.count({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            ...(teacherId &&
              filterBy === "STUDENT" && {
                Student: {
                  CourseEnrollment: {
                    some: {
                      deleted: false,
                      Teacher: {
                        userId: teacherId,
                      },
                    },
                  },
                },
              }),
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

              {
                Student: studentSearchCondition,
              },
            ],
            role:
              filterBy === "TEACHER"
                ? UserRole.TEACHER
                : filterBy === "STUDENT"
                  ? UserRole.STUDENT
                  : {},
          },
        });
        users = await db.user.findMany({
          skip,
          take,
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            ...(teacherId &&
              filterBy === "STUDENT" && {
                Student: {
                  CourseEnrollment: {
                    some: {
                      deleted: false,
                      Teacher: {
                        userId: teacherId,
                      },
                    },
                  },
                },
              }),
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
              {
                Student: studentSearchCondition,
              },
            ],
            role:
              filterBy === "TEACHER"
                ? UserRole.TEACHER
                : filterBy === "STUDENT"
                  ? UserRole.STUDENT
                  : {},
          },
          select: {
            id: true,
            email: true,
            username: true,
            role: true,
            archived: true,
            File: { select: { id: true, url: true } },

            Teacher: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                availableTimeStart: true,
                availableTimeEnd: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                  },
                  select: {
                    id: true,
                    Student: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        timezone: true,
                      },
                    },
                  },
                },
                Student: {
                  where: { deleted: false, User: { archived: false } },
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    timezone: true,
                  },
                },
              },
            },
            Student: {
              where: { deleted: false },
              select: {
                firstName: true,
                lastName: true,
                id: true,
                timezone: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                  },
                  select: {
                    id: true,
                    Teacher: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        timezone: true,
                      },
                    },
                  },
                },
                Teacher: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
          },
        });
      } else if (userInfo?.role === UserRole.AGENT) {
        count = await db.user.count({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            role:
              filterBy === "TEACHER"
                ? UserRole.TEACHER
                : filterBy === "STUDENT"
                  ? UserRole.STUDENT
                  : {},
            AND: [
              {
                OR: [
                  {
                    role: UserRole.TEACHER,
                  },
                  {
                    role: UserRole.STUDENT,
                    Student: {
                      Agent: { id: userInfo?.Agent?.id },
                    },
                  },
                ],
              },
              {
                OR: [
                  {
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
                  {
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
                        Student: studentSearchCondition,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        });

        users = await db.user.findMany({
          where: {
            deleted: false,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
            role:
              filterBy === "TEACHER"
                ? UserRole.TEACHER
                : filterBy === "STUDENT"
                  ? UserRole.STUDENT
                  : {},
            AND: [
              {
                OR: [
                  {
                    role: UserRole.TEACHER,
                  },
                  {
                    role: UserRole.STUDENT,
                    Student: {
                      Agent: { id: userInfo?.Agent?.id },
                    },
                  },
                ],
              },
              {
                OR: [
                  {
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
                  {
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
                        Student: studentSearchCondition,
                      },
                    ],
                  },
                ],
              },
            ],
          },

          select: {
            id: true,
            // email: true,
            username: true,
            role: true,
            archived: true,
            File: { select: { id: true, url: true } },
            Teacher: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                availableTimeStart: true,
                availableTimeEnd: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                  },
                  select: {
                    id: true,
                    Student: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        timezone: true,
                      },
                    },
                  },
                },
                Student: {
                  where: { deleted: false, User: { archived: false } },
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    timezone: true,
                  },
                },
              },
            },
            Student: {
              where: { deleted: false },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    Teacher: {
                      deleted: false,
                      User: { archived: false, deleted: false },
                    },
                  },
                  distinct: ["teacherId"],
                  select: {
                    id: true,
                    Teacher: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                      },
                    },
                  },
                },
                Teacher: {
                  where: { deleted: false },
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
          },
          orderBy: { createdAt: "desc" },
          skip: skip,
          take: take,
        });
      }
    }

    const allUser = users.map((user) => {
      if (user.role === UserRole.TEACHER) {
        return {
          ...user,
          Teacher: user?.Teacher
            ? {
                ...user.Teacher,
                availableTimeStart: convertMinutesToHours({
                  minutes: user.Teacher.availableTimeStart,
                }),
                availableTimeEnd: convertMinutesToHours({
                  minutes: user.Teacher.availableTimeEnd,
                }),
                availableTimeStartw: user.Teacher.availableTimeStart,
                availableTimeEndw: user.Teacher.availableTimeEnd,
              }
            : null,
        };
      }
      return user;
    });

    return res.status(200).json({
      users: allUser,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

const getUserEnrollmentById = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const reqUserId = (req as any).userId;
    // const { startDate, endDate } = req?.query;
    console.log(
      "this is shahmir ali here how are >>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>",
    );
    // let start: Date;
    // let end: Date;

    // if (!startDate || !endDate) {
    //   start = moment()?.startOf("month").toDate();
    //   end = moment()?.endOf("month").toDate();
    // } else {
    //   start = moment(startDate as string)
    //     .startOf("day")
    //     .toDate();
    //   end = moment(endDate as string)
    //     .endOf("day")
    //     .toDate();
    // }

    const reqUser = await db.user.findFirst({
      where: {
        id: +reqUserId,
        deleted: false,
      },
    });

    if (!reqUser) {
      return res.status(404).json({ message: "User not found" });
    }

    const allowedRoles = allowedUserRoles({ userRole: reqUser.role });

    const userInfo = await db.user.findFirst({
      where: {
        id: +userId,
        deleted: false,
      },
    });

    if (!userInfo) {
      return res.status(404).json({ message: "User not found!" });
    }

    // only allowed roles can access user profile
    const isRoleAllowed = allowedRoles.includes(userInfo.role);

    if (!isRoleAllowed) {
      return res.status(403).json({ message: "Access Denied!" });
    }

    // user cannot be able to see same role profiles except admin
    if (reqUser?.role !== UserRole.ADMIN && userInfo?.role === reqUser?.role) {
      if (userInfo?.id !== reqUser?.id) {
        return res.status(403).json({ message: "Access Denied!" });
      }
    }

    const userData: any = await db.user.findFirst({
      where: {
        deleted: false,
        id: +userId,
      },
      select: {
        id: true,
        role: true,
        email: true,
        archived: true,
        username: true,
        createdAt: true,
        File: {
          where: { deleted: false },
          select: {
            id: true,
            url: true,
          },
        },
        Agent:
          userInfo?.role === UserRole.AGENT
            ? {
                include: {
                  BankDetail: true,
                  Student: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      User: { select: { id: true, username: true } },
                    },
                  },
                  File: {
                    where: { deleted: false },
                  },
                },
              }
            : false,
        Hr:
          userInfo?.role === UserRole.HR
            ? {
                include: {
                  BankDetail: true,
                  File: {
                    where: { deleted: false },
                  },
                },
              }
            : false,
        Scheduler:
          userInfo?.role === UserRole.SCHEDULER
            ? {
                include: {
                  BankDetail: true,
                  File: {
                    where: { deleted: false },
                  },
                  MainScheduler: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      User: { select: { File: { select: { url: true } } } },
                    },
                  },
                  Teacher: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      User: { select: { id: true, username: true } },
                      File: { select: { url: true } },
                    },
                  },
                },
              }
            : false,
        Teacher:
          userInfo?.role === UserRole.TEACHER
            ? {
                include: {
                  BankDetail: true,
                  File: {
                    where: { deleted: false },
                  },
                  Scheduler: {
                    select: {
                      id: true,
                      File: { select: { id: true, url: true } },
                      firstName: true,
                      lastName: true,
                      User: {
                        select: {
                          id: true,
                          username: true,
                          File: { select: { url: true } },
                        },
                      },
                    },
                  },
                  Course: {
                    select: { id: true, title: true },
                  },
                  DemoCourse: { select: { id: true, title: true } },
                  CourseEnrollment: {
                    where: {
                      deleted: false,
                      Student: {
                        deleted: false,
                        User: { deleted: false, archived: false },
                      },
                    },
                    distinct: ["studentId"],
                    select: {
                      id: true,
                      Student: {
                        select: {
                          id: true,
                          firstName: true,
                          lastName: true,
                          User: { select: { id: true, username: true } },
                        },
                      },
                    },
                  },
                },
              }
            : false,
        Student:
          userInfo?.role === UserRole.STUDENT
            ? {
                include: {
                  CourseEnrollment: {
                    where: {
                      deleted: false,
                      isSkipped: false,
                      OR: [
                        {
                          Course: { deleted: false },
                        },
                        {
                          DemoCourse: {
                            deleted: false,
                          },
                        },
                      ],
                    },
                    select: {
                      id: true,
                      isSkipped: true,
                      Course: { select: { id: true, title: true } },
                      DemoCourse: { select: { id: true, title: true } },
                      Teacher: {
                        select: {
                          id: true,
                          userId: true,
                          firstName: true,
                          lastName: true,
                        },
                      },
                    },
                  },
                  Teacher: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      User: { select: { id: true, username: true } },
                      File: { select: { url: true } },
                    },
                  },
                },
              }
            : false,
        MainScheduler:
          userInfo?.role === UserRole.MAIN_SCHEDULER
            ? {
                include: {
                  BankDetail: true,
                  File: {
                    where: { deleted: false },
                  },
                  Scheduler: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      User: {
                        select: {
                          id: true,
                          username: true,
                          File: { select: { url: true } },
                        },
                      },
                    },
                  },
                },
              }
            : false,
        Admin:
          userInfo?.role === UserRole.ADMIN
            ? {
                select: {
                  firstName: true,
                  lastName: true,
                  age: true,
                  phone: true,
                  alternatePhone: true,
                  shiftTimeStart: true,
                  shiftTimeEnd: true,
                  zoomId: true,
                  timezone: true,
                },
              }
            : false,
        LmsManager:
          userInfo?.role === UserRole.LMS_MANAGER
            ? {
                select: {
                  firstName: true,
                  lastName: true,
                  age: true,
                  phone: true,
                  alternatePhone: true,
                  shiftTimeStart: true,
                  shiftTimeEnd: true,
                  zoomId: true,
                  timezone: true,
                },
              }
            : false,
      },
    });

    let StudentBySlots;
    let TeacherBySlots;
    if (
      userData?.role === UserRole.TEACHER ||
      userData?.role === UserRole.STUDENT
    ) {
      const getUsersfromSlot = await db.slot.findMany({
        where: { User: { some: { id: userData?.id } } },
        select: {
          User: {
            where: {
              role:
                userData?.role === UserRole.STUDENT
                  ? UserRole.TEACHER
                  : UserRole.STUDENT,
            },
            select: {
              id: true,
              username: true,
              Student: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  gender: true,
                },
              },
              Teacher: {
                select: { id: true, firstName: true, lastName: true },
              },
            },
          },
        },
      });

      const combinedUsers = getUsersfromSlot?.flatMap((item) => item?.User);
      const uniqueUsers = Array?.from(
        combinedUsers
          ?.reduce((map, user) => map?.set(user?.id, user), new Map())
          ?.values(),
      );

      if (userData?.role === UserRole.STUDENT) {
        const transformedStudent = uniqueUsers?.map((user: any) => {
          if (!user?.User) {
            return {
              id: user?.Teacher ? user?.Teacher?.id : null,
              firstName: user?.Teacher ? user?.Teacher?.firstName : "",
              lastName: user?.Teacher ? user?.Teacher?.lastName : "",
              User: {
                id: user.id,
                username: user?.username || "",
                File: null,
              },
            };
          }
          return user;
        });

        TeacherBySlots = [
          ...userData?.Student?.Teacher,
          ...transformedStudent.filter(
            (teacher) =>
              !userData?.Student?.Teacher.some((t: any) => t.id === teacher.id),
          ),
        ];
      } else {
        // const transformedStudent = uniqueUsers?.map((user: any) => {
        //   if (!user?.User) {
        //     return {
        //       id: user?.Student ? user?.Student?.id : null,
        //       firstName: user?.Student ? user?.Student?.firstName : "",
        //       lastName: user?.Student ? user?.Student?.lastName : "",
        //       User: {
        //         id: user.id,
        //         username: user?.username || "",
        //         File: null,
        //       },
        //     };
        //   }
        //   return user;
        // });
        StudentBySlots = [
          // ...userData?.Teacher?.CourseEnrollment?.map((enrollment: any) => enrollment.Student),
          // ...transformedStudent.filter(
          //   (student) =>
          //     !userData?.Teacher?.CourseEnrollment?.some(
          //       (t: any) => t.Student?.id === student?.id
          //     )
          // ),
          ...userData?.Teacher?.CourseEnrollment?.map(
            (enrollment: any) => enrollment.Student,
          ),
        ];
      }
    }
    // console.log({StudentBySlots})
    const user = {
      ...userData,
      Agent:
        userData?.role === UserRole.AGENT && userData.Agent
          ? {
              ...userData.Agent,
              shiftTimeStart: convertMinutesToHours({
                minutes: userData?.Agent?.shiftTimeStart,
              }),
              shiftTimeEnd: convertMinutesToHours({
                minutes: userData?.Agent?.shiftTimeEnd,
              }),
            }
          : null,
      Scheduler:
        userData?.role === UserRole.SCHEDULER && userData.Scheduler
          ? {
              ...userData.Scheduler,
              shiftTimeStart: convertMinutesToHours({
                minutes: userData?.Scheduler?.shiftTimeStart,
              }),
              shiftTimeEnd: convertMinutesToHours({
                minutes: userData?.Scheduler?.shiftTimeEnd,
              }),
            }
          : null,
      MainScheduler:
        userData?.role === UserRole.MAIN_SCHEDULER && userData.MainScheduler
          ? {
              ...userData.MainScheduler,
              shiftTimeStart: convertMinutesToHours({
                minutes: userData?.MainScheduler?.shiftTimeStart,
              }),
              shiftTimeEnd: convertMinutesToHours({
                minutes: userData?.MainScheduler?.shiftTimeEnd,
              }),
            }
          : null,
      Admin:
        userData?.role === UserRole.ADMIN && userData.Admin
          ? {
              ...userData.Admin,
              shiftTimeStart: convertMinutesToHours({
                minutes: userData?.Admin?.shiftTimeStart,
              }),
              shiftTimeEnd: convertMinutesToHours({
                minutes: userData?.Admin?.shiftTimeEnd,
              }),
            }
          : null,
      LmsManager:
        userData?.role === UserRole.LMS_MANAGER && userData.LmsManager
          ? {
              ...userData.LmsManager,
              shiftTimeStart: convertMinutesToHours({
                minutes: userData?.LmsManager?.shiftTimeStart,
              }),
              shiftTimeEnd: convertMinutesToHours({
                minutes: userData?.LmsManager?.shiftTimeEnd,
              }),
            }
          : null,
      Hr:
        userData?.role === UserRole.HR && userData.Hr
          ? {
              ...userData.Hr,
              shiftTimeStart: convertMinutesToHours({
                minutes: userData?.Hr?.shiftTimeStart,
              }),
              shiftTimeEnd: convertMinutesToHours({
                minutes: userData?.Hr?.shiftTimeEnd,
              }),
            }
          : null,
      Teacher:
        userData?.role === UserRole.TEACHER && userData.Teacher
          ? {
              ...userData.Teacher,
              StudentBySlots,
              availableTimeStart: convertMinutesToHours({
                minutes: userData?.Teacher?.availableTimeStart,
              }),
              availableTimeEnd: convertMinutesToHours({
                minutes: userData?.Teacher?.availableTimeEnd,
              }),
              availableTimeStartw: userData?.Teacher?.availableTimeStart,
              availableTimeEndw: userData?.Teacher?.availableTimeEnd,
            }
          : null,
      Student:
        userData?.role === UserRole.STUDENT && userData.Student
          ? reqUser && reqUser?.role === UserRole.ADMIN
            ? {
                // show phone and email to admin only
                ...userData.Student,
                TeacherBySlots,
              }
            : {
                ...userData.Student,
                phone: null,
                email: null,

                alternateEmail: null,
                alternatePhone: null,
                TeacherBySlots,
              }
          : null,
    };

    return res.status(200).json({ user });
  } catch (error) {
    console.log({ error });
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getUserById = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const reqUserId = (req as any).userId;
    const reqUser = await db.user.findFirst({
      where: {
        id: +reqUserId,
        deleted: false,
      },
    });

    if (!reqUser) {
      return res.status(404).json({ message: "User not found" });
    }

    const allowedRoles = allowedUserRoles({ userRole: reqUser.role });

    const userInfo = await db.user.findFirst({
      where: {
        id: +userId,
        deleted: false,
      },
    });

    if (!userInfo) {
      return res.status(404).json({ message: "User not found!" });
    }

    // only allowed roles can access user profile
    const isRoleAllowed = allowedRoles.includes(userInfo.role);

    if (!isRoleAllowed) {
      return res.status(403).json({ message: "Access Denied!" });
    }

    // user cannot be able to see same role profiles except admin
    if (reqUser?.role !== UserRole.ADMIN && userInfo?.role === reqUser?.role) {
      if (userInfo?.id !== reqUser?.id) {
        return res.status(403).json({ message: "Access Denied!" });
      }
    }

    const userData: any = await db.user.findFirst({
      where: {
        deleted: false,
        id: +userId,
      },
      select: {
        id: true,
        role: true,
        email: true,
        archived: true,
        username: true,
        createdAt: true,
        createdBy: {
          where: { deleted: false },
          select: {
            id: true,
            role: true,
            username: true,
            Admin: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
            Agent: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
            Hr: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
            MainScheduler: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
            Scheduler: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        },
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
        File: {
          where: { deleted: false },
          select: {
            id: true,
            url: true,
          },
        },
        Agent:
          userInfo?.role === UserRole.AGENT
            ? {
                include: {
                  BankDetail: true,
                  Student: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      User: { select: { id: true, username: true } },
                    },
                  },
                  File: {
                    where: { deleted: false },
                  },
                },
              }
            : false,
        Hr:
          userInfo?.role === UserRole.HR
            ? {
                include: {
                  BankDetail: true,
                  File: {
                    where: { deleted: false },
                  },
                },
              }
            : false,
        Scheduler:
          userInfo?.role === UserRole.SCHEDULER
            ? {
                include: {
                  BankDetail: true,
                  File: {
                    where: { deleted: false },
                  },
                  MainScheduler: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      User: { select: { File: { select: { url: true } } } },
                    },
                  },
                  Teacher: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      User: { select: { id: true, username: true } },
                      File: { select: { url: true } },
                    },
                  },
                },
              }
            : false,
        Teacher:
          userInfo?.role === UserRole.TEACHER
            ? {
                include: {
                  BankDetail: true,
                  File: {
                    where: { deleted: false },
                  },
                  Scheduler: {
                    select: {
                      id: true,
                      File: { select: { id: true, url: true } },
                      firstName: true,
                      lastName: true,
                      User: {
                        select: {
                          id: true,
                          username: true,
                          File: { select: { url: true } },
                        },
                      },
                    },
                  },
                  Course: {
                    select: { id: true, title: true },
                  },
                  Mushaf: {
                    where: { deleted: false },
                    select: {
                      id: true,
                      title: true,
                    },
                  },
                  DemoCourse: { select: { id: true, title: true } },
                  CourseEnrollment: {
                    where: {
                      deleted: false,
                      Student: {
                        deleted: false,
                        User: { deleted: false, archived: false },
                      },
                    },
                    distinct: ["studentId"],
                    select: {
                      id: true,
                      Student: {
                        select: {
                          id: true,
                          firstName: true,
                          lastName: true,
                          User: { select: { id: true, username: true } },
                        },
                      },
                    },
                  },
                },
              }
            : false,
        Student:
          userInfo?.role === UserRole.STUDENT
            ? {
                include: {
                  ReferredStudent: {
                    where: { deleted: false },
                    select: {
                      id: true,
                      StudentName: true,
                    },
                  },
                  CourseEnrollment: {
                    where: { deleted: false, isSkipped: false },
                    select: {
                      id: true,
                      isSkipped: true,
                      Course: { select: { id: true, title: true } },
                      DemoCourse: { select: { id: true, title: true } },
                      Mushaf: {
                        where: { deleted: false },
                        select: {
                          id: true,
                          title: true,
                        },
                      },
                      Teacher: {
                        select: {
                          id: true,
                          userId: true,
                          firstName: true,
                          lastName: true,
                        },
                      },
                    },
                  },
                  Teacher: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      User: { select: { id: true, username: true } },
                      File: { select: { url: true } },
                    },
                  },
                },
              }
            : false,
        MainScheduler:
          userInfo?.role === UserRole.MAIN_SCHEDULER
            ? {
                include: {
                  BankDetail: true,
                  File: {
                    where: { deleted: false },
                  },
                  Scheduler: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      User: {
                        select: {
                          id: true,
                          username: true,
                          File: { select: { url: true } },
                        },
                      },
                    },
                  },
                },
              }
            : false,
        Admin:
          userInfo?.role === UserRole.ADMIN
            ? {
                select: {
                  firstName: true,
                  lastName: true,
                  age: true,
                  phone: true,
                  alternatePhone: true,
                  shiftTimeStart: true,
                  shiftTimeEnd: true,
                  zoomId: true,
                  timezone: true,
                },
              }
            : false,
        LmsManager:
          userInfo?.role === UserRole.LMS_MANAGER
            ? {
                select: {
                  firstName: true,
                  lastName: true,
                  age: true,
                  phone: true,
                  alternatePhone: true,
                  shiftTimeStart: true,
                  shiftTimeEnd: true,
                  zoomId: true,
                  timezone: true,
                },
              }
            : false,
      },
    });
    let StudentBySlots;
    let TeacherBySlots;
    if (
      userData?.role === UserRole.TEACHER ||
      userData?.role === UserRole.STUDENT
    ) {
      const getUsersfromSlot = await db.slot.findMany({
        where: { User: { some: { id: userData?.id } } },
        select: {
          User: {
            where: {
              role:
                userData?.role === UserRole.STUDENT
                  ? UserRole.TEACHER
                  : UserRole.STUDENT,
            },
            select: {
              id: true,
              username: true,
              Student: {
                select: { id: true, firstName: true, lastName: true },
              },
              Teacher: {
                select: { id: true, firstName: true, lastName: true },
              },
            },
          },
        },
      });

      const combinedUsers = getUsersfromSlot?.flatMap((item) => item?.User);
      const uniqueUsers = Array?.from(
        combinedUsers
          ?.reduce((map, user) => map?.set(user?.id, user), new Map())
          ?.values(),
      );

      if (userData?.role === UserRole.STUDENT) {
        const transformedStudent = uniqueUsers?.map((user: any) => {
          if (!user?.User) {
            return {
              id: user?.Teacher ? user?.Teacher?.id : null,
              firstName: user?.Teacher ? user?.Teacher?.firstName : "",
              lastName: user?.Teacher ? user?.Teacher?.lastName : "",
              User: {
                id: user.id,
                username: user?.username || "",
                File: null,
              },
            };
          }
          return user;
        });

        TeacherBySlots = [
          ...userData?.Student?.Teacher,
          ...transformedStudent.filter(
            (teacher) =>
              !userData?.Student?.Teacher.some((t: any) => t.id === teacher.id),
          ),
        ];
      } else {
        // const transformedStudent = uniqueUsers?.map((user: any) => {
        //   if (!user?.User) {
        //     return {
        //       id: user?.Student ? user?.Student?.id : null,
        //       firstName: user?.Student ? user?.Student?.firstName : "",
        //       lastName: user?.Student ? user?.Student?.lastName : "",
        //       User: {
        //         id: user.id,
        //         username: user?.username || "",
        //         File: null,
        //       },
        //     };
        //   }
        //   return user;
        // });
        StudentBySlots = [
          // ...userData?.Teacher?.CourseEnrollment?.map((enrollment: any) => enrollment.Student),
          // ...transformedStudent.filter(
          //   (student) =>
          //     !userData?.Teacher?.CourseEnrollment?.some(
          //       (t: any) => t.Student?.id === student?.id
          //     )
          // ),
          ...userData?.Teacher?.CourseEnrollment?.map(
            (enrollment: any) => enrollment.Student,
          ),
        ];
      }
    }
    // console.log({StudentBySlots})
    const user = {
      ...userData,
      Agent:
        userData?.role === UserRole.AGENT && userData.Agent
          ? {
              ...userData.Agent,
              shiftTimeStart: convertMinutesToHours({
                minutes: userData?.Agent?.shiftTimeStart,
              }),
              shiftTimeEnd: convertMinutesToHours({
                minutes: userData?.Agent?.shiftTimeEnd,
              }),
            }
          : null,
      Scheduler:
        userData?.role === UserRole.SCHEDULER && userData.Scheduler
          ? {
              ...userData.Scheduler,
              shiftTimeStart: convertMinutesToHours({
                minutes: userData?.Scheduler?.shiftTimeStart,
              }),
              shiftTimeEnd: convertMinutesToHours({
                minutes: userData?.Scheduler?.shiftTimeEnd,
              }),
            }
          : null,
      MainScheduler:
        userData?.role === UserRole.MAIN_SCHEDULER && userData.MainScheduler
          ? {
              ...userData.MainScheduler,
              shiftTimeStart: convertMinutesToHours({
                minutes: userData?.MainScheduler?.shiftTimeStart,
              }),
              shiftTimeEnd: convertMinutesToHours({
                minutes: userData?.MainScheduler?.shiftTimeEnd,
              }),
            }
          : null,
      Admin:
        userData?.role === UserRole.ADMIN && userData.Admin
          ? {
              ...userData.Admin,
              shiftTimeStart: convertMinutesToHours({
                minutes: userData?.Admin?.shiftTimeStart,
              }),
              shiftTimeEnd: convertMinutesToHours({
                minutes: userData?.Admin?.shiftTimeEnd,
              }),
            }
          : null,
      LmsManager:
        userData?.role === UserRole.LMS_MANAGER && userData.LmsManager
          ? {
              ...userData.LmsManager,
              shiftTimeStart: convertMinutesToHours({
                minutes: userData?.LmsManager?.shiftTimeStart,
              }),
              shiftTimeEnd: convertMinutesToHours({
                minutes: userData?.LmsManager?.shiftTimeEnd,
              }),
            }
          : null,
      Hr:
        userData?.role === UserRole.HR && userData.Hr
          ? {
              ...userData.Hr,
              shiftTimeStart: convertMinutesToHours({
                minutes: userData?.Hr?.shiftTimeStart,
              }),
              shiftTimeEnd: convertMinutesToHours({
                minutes: userData?.Hr?.shiftTimeEnd,
              }),
            }
          : null,
      Teacher:
        userData?.role === UserRole.TEACHER && userData.Teacher
          ? {
              ...userData.Teacher,
              StudentBySlots,
              availableTimeStart: convertMinutesToHours({
                minutes: userData?.Teacher?.availableTimeStart,
              }),
              availableTimeEnd: convertMinutesToHours({
                minutes: userData?.Teacher?.availableTimeEnd,
              }),
              availableTimeStartw: userData?.Teacher?.availableTimeStart,
              availableTimeEndw: userData?.Teacher?.availableTimeEnd,
            }
          : null,
      Student:
        userData?.role === UserRole.STUDENT && userData.Student
          ? reqUser && reqUser?.role === UserRole.ADMIN
            ? {
                // show phone and email to admin only
                ...userData.Student,
                TeacherBySlots,
              }
            : {
                ...userData.Student,
                phone: null,
                email: null,

                alternateEmail: null,
                alternatePhone: null,
                TeacherBySlots,
              }
          : null,
    };

    return res.status(200).json({ user });
  } catch (error) {
    console.log({ error });
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};
const getMainScheduler = async (req: Request, res: Response) => {
  try {
    const mainScheduers = await db.user.findMany({
      where: {
        deleted: false,
        role: UserRole.MAIN_SCHEDULER,
        NOT: { MainScheduler: { is: null } },
      },
      select: {
        MainScheduler: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    });

    return res.status(200).json(mainScheduers);
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getSchedulers = async (req: Request, res: Response) => {
  try {
    const schedulers = await db.user.findMany({
      where: {
        deleted: false,
        role: UserRole.SCHEDULER,
        NOT: { Scheduler: { is: null } },
      },
      select: {
        Scheduler: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    });

    return res.status(200).json(schedulers);
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getTeachers = async (req: Request, res: Response) => {
  const skip = Number(req.query.skip) || 0;
  const take = Number(req.query.take) || 10;
  const courseId = req.query.courseId && Number(req.query.courseId);
  const demoCourseId = req.query.demoCourseId && Number(req.query.demoCourseId);
  // the Mushaf course: only the teachers assigned to it (Teacher.mushafId)
  const mushafId = req.query.mushafId && Number(req.query.mushafId);
  const subjectId = req.query.subjectId && Number(req.query.subjectId);
  const search = typeof req.query.search === "string" ? req.query.search : "";
  const searchWords = search?.split(" ");
  const isFeatured = req?.query?.isFeatured || undefined;

  const roleSearchCondition = createSearchConditions(searchWords);
  try {
    if (isFeatured === "true" && !courseId && !subjectId) {
      return res
        .status(400)
        .json({ message: "Course or Subject id is required!" });
    }

    const count = await db.user.count({
      where: {
        deleted: false,
        archived: false,
        role: UserRole.TEACHER,
        ...(isFeatured === "false" &&
          courseId && {
            Teacher: {
              deleted: false,
              Course: { some: { id: courseId } },
            },
          }),
        ...(isFeatured === "true" &&
          courseId && {
            Teacher: {
              deleted: false,
              isFeatured: true,
              Course: { some: { id: courseId } },
            },
          }),
        ...(demoCourseId && {
          Teacher: {
            deleted: false,
            ...(isFeatured === "true" ? { isFeatured: true } : {}),
            DemoCourse: { some: { id: demoCourseId } },
          },
        }),
        ...(mushafId && {
          Teacher: {
            deleted: false,
            ...(isFeatured === "true" ? { isFeatured: true } : {}),
            mushafId,
          },
        }),
        ...(isFeatured === "true" &&
          subjectId && {
            Teacher: {
              deleted: false,
              isFeatured: true,
              Course: { some: { Subject: { deleted: false, id: subjectId } } },
            },
          }),

        NOT: { Teacher: { is: null } },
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
    });

    const teachers = await db.user.findMany({
      where: {
        deleted: false,
        archived: false,
        role: UserRole.TEACHER,
        ...(isFeatured === "true" && {
          Teacher: { deleted: false, isFeatured: true },
        }),
        ...(isFeatured === "false" &&
          courseId && {
            Teacher: {
              deleted: false,
              Course: { some: { id: courseId } },
            },
          }),
        ...(isFeatured === "true" &&
          courseId && {
            Teacher: {
              deleted: false,
              isFeatured: true,
              Course: { some: { id: courseId } },
            },
          }),
        ...(demoCourseId && {
          Teacher: {
            deleted: false,
            ...(isFeatured === "true" ? { isFeatured: true } : {}),
            DemoCourse: { some: { id: demoCourseId } },
          },
        }),
        ...(mushafId && {
          Teacher: {
            deleted: false,
            ...(isFeatured === "true" ? { isFeatured: true } : {}),
            mushafId,
          },
        }),
        ...(isFeatured === "true" &&
          subjectId && {
            Teacher: {
              deleted: false,
              isFeatured: true,
              Course: { some: { Subject: { deleted: false, id: subjectId } } },
            },
          }),
        NOT: { Teacher: { is: null } },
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
      select: {
        File: { where: { deleted: false } },
        Teacher: {
          where: {
            deleted: false,
            ...(isFeatured === "true" ? { isFeatured: true } : {}),
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            User: {
              select: {
                ReceivedRatings: {
                  where: { deleted: false },
                  select: {
                    id: true,
                    RatingAnswers: {
                      select: {
                        value: true,
                      },
                    },
                  },
                },
              },
            },
            _count: {
              select: {
                Student: { where: { deleted: false } },
                Course: { where: { deleted: false } },
              },
            },
          },
        },
      },
      ...(isFeatured === "true" ? {} : { skip, take }),
    });

    const formattedTeachers = teachers.map((teacher: any) => {
      const ratings = teacher?.Teacher?.User?.ReceivedRatings || [];

      const starCount: any = {
        1: 0,
        2: 0,
        3: 0,
        4: 0,
        5: 0,
      };

      let total = 0;
      let countAnswers = 0;

      ratings?.forEach((rating: any) => {
        rating?.RatingAnswers?.forEach((ans: any) => {
          const value = ans?.value;

          if (value >= 1 && value <= 5) {
            starCount[value]++;
            total += value;
            countAnswers++;
          }
        });
      });

      const averageRating = countAnswers
        ? Number((total / countAnswers).toFixed(2))
        : 0;

      return {
        ...teacher,
        Teacher: {
          ...teacher.Teacher,
          rating: {
            totalRatings: ratings.length,
            totalAnswers: countAnswers,
            averageRating,
            stars: starCount,
          },
        },
      };
    });

    // console.log("formattedTeachers", formattedTeachers);

    return res.status(200).json({
      data: formattedTeachers,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const deleteUser = async (req: Request, res: Response) => {
  try {
    if (!req?.params?.userId)
      return res.status(400).json({ message: "userId is required!" });
    const userId = +req?.params?.userId;
    const selectedTimezone: any = req?.query?.selectedTimezone;

    const isUser = await db.user.findFirst({
      where: { deleted: false, id: +userId },
      include: {
        Slot: {
          where: {
            deleted: false,
          },
        },
        MainScheduler: {
          include: {
            Scheduler: true,
          },
        },
        Scheduler: {
          include: {
            Teacher: true,
          },
        },
        Teacher: {
          include: {
            Student: true,
          },
        },
        Agent: {
          include: {
            Student: true,
          },
        },
      },
    });

    if (!isUser) return res.status(400).json({ message: "User not found!" });
    if (
      isUser?.role === UserRole.STUDENT ||
      isUser?.role === UserRole.TEACHER
    ) {
      if (!selectedTimezone) {
        return res
          .status(400)
          .json({ message: "selectedTimezone is required!" });
      }

      const tomorrow = moment()
        .startOf("day")
        .utc()
        .startOf("day")
        .add(1, "day")
        .format();

      const twoMonthLater = moment()
        .startOf("day")
        .utc()
        .startOf("day")
        .add(2, "months")
        .format();

      const nonRepeatedSlots = await db.slot.findFirst({
        where: {
          User: {
            some: {
              id: isUser.id,
            },
          },
          deleted: false,
          OR: [
            {
              slotType: SlotType.DEMO,
            },
            {
              slotType: SlotType.COVER_UP,
            },
            {
              slotType: SlotType.REGULAR,
            },
          ],
          status: SlotStatus.SCHEDULED,
          repeat: "no-repeat",
          addTimeStart: {
            gte: tomorrow,
          },
        },
      });

      if (nonRepeatedSlots) {
        return res.status(400).json({
          message: "Please first delete/transfer slot of the user!",
          openModal: true,
        });
      }

      const repeatedSlots = await db.slot.findMany({
        where: {
          User: {
            some: {
              id: isUser.id,
            },
          },
          deleted: false,
          OR: [
            {
              slotType: SlotType.DEMO,
            },
            {
              slotType: SlotType.COVER_UP,
            },
            {
              slotType: SlotType.REGULAR,
            },
          ],
          status: SlotStatus.SCHEDULED,
        },
        include: {
          Children: true,
        },
      });

      if (repeatedSlots?.length !== 0) {
        for (const slot of repeatedSlots) {
          if (slot?.repeat !== "no-repeat") {
            if (moment(slot.addTimeStart).utc().isSameOrAfter(tomorrow)) {
              return res.status(400).json({
                message: "Please first delete/transfer slot of the user!",
                openModal: true,
              });
            }

            const rruleSet = new RRuleSet();
            let freq;
            if (slot?.repeat === "Weekly") {
              freq = RRule.WEEKLY;
            } else if (slot?.repeat === "Yearly") {
              freq = RRule.YEARLY;
            } else if (slot?.repeat === "Monthly") {
              freq = RRule.MONTHLY;
            } else if (slot?.repeat === "Daily") {
              freq = RRule.DAILY;
            }

            // Add a rule to repeat
            rruleSet.rrule(
              new RRule({
                freq,
                dtstart: new Date(slot?.addTimeStart),
                byweekday:
                  freq === RRule.DAILY
                    ? weekdaysArray({
                        slotFullTime: slot.addTimeStart,
                        slotTimezone: slot.timezone,
                        userTimezone: selectedTimezone,
                      })
                    : undefined,
                until: new Date(slot?.rRuleEnd || twoMonthLater),
              }),
            );

            if (slot?.Children?.length !== 0) {
              const excludeDates = slot?.Children?.map(
                (child: any) => child?.addTimeStart,
              );

              excludeDates?.forEach((date: string) => {
                rruleSet?.exdate(new Date(date));
              });
            }

            // Calculate occurrences
            const occurrences = rruleSet
              .all()
              .map((date) => {
                if (
                  moment(date).tz(selectedTimezone).utc().format() >= tomorrow
                ) {
                  return moment(date).tz(selectedTimezone).format();
                }

                return null;
              })
              .filter((o: string | null) => o !== null);

            // console.log('occurrences===>>>', occurrences);

            if (occurrences?.length !== 0) {
              return res.status(400).json({
                message: "Please first delete/transfer slot of the user!",
                openModal: true,
              });
            }
          }
        }
      }
    }

    const validatioMessage = validateUserDeletion({ res, user: isUser });
    if (validatioMessage) {
      return res.status(400).json({ message: validatioMessage });
    }

    const userOpeartion = db.user.update({
      where: { id: +userId },
      data: {
        deleted: true,
        ...(isUser?.role === UserRole.SCHEDULER && {
          Scheduler: { update: { deleted: true } },
        }),
        ...(isUser?.role === UserRole.MAIN_SCHEDULER && {
          MainScheduler: { update: { deleted: true } },
        }),
        ...(isUser?.role === UserRole.AGENT && {
          Agent: { update: { deleted: true } },
        }),
        ...(isUser?.role === UserRole.STUDENT && {
          Student: { update: { deleted: true } },
        }),
        ...(isUser?.role === UserRole.TEACHER && {
          Teacher: { update: { deleted: true } },
        }),
        ...(isUser?.role === UserRole.HR && {
          Hr: { update: { deleted: true } },
        }),
      },
    });
    const logOperation = createlogOperation({
      action: LogAction.USER_UPDATED,
      description: `User "${isUser.username}" updated successfully!`,
      actionBy: +userId,
    });

    // Execute transaction
    await db.$transaction([userOpeartion, logOperation]);
    return res.status(200).json({ message: "Candidate deleted successfully!" });
  } catch (error) {
    return res
      .status(500)
      .json({ message: "User deleted Successfully!", error });
  }
};

// type offset = {
//   role: string;
//   skip: number;
//   take: number;
//   all?: boolean;
// };

// type RequestQuery = {
//   userRoles: UserRole[];
//   slotTimeStart: string;
//   slotTimeEnd: string;
//   search: string;
//   addDate: string;
//   timezone: string;
//   offset?: offset;
//   slotType: SlotType;
//   addTimeStart: any;
//   addTimeEnd: any;
//   repetitionValue: any;
//   studentId?: number;
//   userId?: number;
// };

// const availableUsersTransformed = async (req: Request, res: Response) => {
//   try {
//     const {
//       userRoles,
//       slotTimeStart,
//       slotTimeEnd,
//       addDate,
//       search,
//       timezone: tz,
//       offset,
//       addTimeStart,
//       addTimeEnd,
//       repetitionValue,
//       studentId,
//       userId,
//     } = req.query as unknown as RequestQuery;
//     console.log(
//       '**************************userRoles>>>>>>>>>>>>>>>>>>>>>>>>>>>>',
//       userRoles
//     );
//     const timezone = tz.split('-')[0];

//     console.log(addTimeStart, addTimeEnd);

//     if (userId) {
//       const userExists: any = db.user.findFirst({
//         where: { deleted: false, id: +userId },
//       });
//       if (!userExists) {
//         return res
//           .status(400)
//           .json({ message: `The user with id ${userId} not exists!` });
//       }

//       if (userExists.archived) {
//         return res
//           .status(400)
//           .json({ message: `${userExists.username} is archived!` });
//       }
//     }

//     if (!slotTimeStart || !slotTimeEnd) {
//       return res
//         .status(400)
//         .json({ message: 'slotTimeEnd or slotTimeEnd is missing' });
//     }

//     if (!userRoles || userRoles.length === 0)
//       return res.status(400).json({ message: 'user-role must be at least 1' });
//     const roleBasedConditions: any = generateRoleBasedConditions({
//       userRoles: userRoles,
//       search,
//     });
//     console.log('roleBasedConditions>>>>>>>>>>>', roleBasedConditions);

//     // const newAddTimeStart = +slotTimeStart;
//     // const newAddTimeEnd = +slotTimeEnd === 0 ? 1440 : +slotTimeEnd;
//     // let queryCondition;
//     // if (newAddTimeStart < newAddTimeEnd) {
//     //   queryCondition = {
//     //     startTime: { lte: newAddTimeEnd - 1 },
//     //     endTime: { gte: newAddTimeStart + 1 },
//     //   };
//     // } else {
//     //   queryCondition = {
//     //     OR: [
//     //       { startTime: { lte: newAddTimeEnd - 1 } },
//     //       { endTime: { gte: newAddTimeStart + 1 } },
//     //     ],
//     //   };
//     // }

//     // let userQueryCondition = {
//     //   ...(newAddTimeStart < newAddTimeEnd && {
//     //     UserTimeInfo: {
//     //       some: {
//     //         startTime: { lte: newAddTimeStart },
//     //         endTime: { gte: newAddTimeEnd },
//     //       },
//     //     },
//     //   }),
//     //   ...(newAddTimeStart > newAddTimeEnd && {
//     //     AND: [
//     //       {
//     //         UserTimeInfo: {
//     //           some: {
//     //             startTime: {
//     //               lte: newAddTimeStart,
//     //             },
//     //             endTime: {
//     //               equals: 1440,
//     //             },
//     //           },
//     //         },
//     //       },
//     //       {
//     //         UserTimeInfo: {
//     //           some: {
//     //             endTime: {
//     //               gte: newAddTimeEnd,
//     //             },
//     //             startTime: {
//     //               equals: 0,
//     //             },
//     //           },
//     //         },
//     //       },
//     //     ],
//     //   }),
//     // };

//     // console.log('newAddTimeStart===>>>', newAddTimeStart);
//     // console.log('newAddTimeEnd===>>>', newAddTimeEnd);

//     const whereCondition = {
//       deleted: false,
//       archived: false,
//       ...(userId ? { id: +userId } : {}),
//       // AND: [
//       //   {
//       //     OR: [
//       //       { Student: { deleted: false } },
//       //       {
//       //         Admin: userQueryCondition,
//       //       },
//       //       {
//       //         Teacher: userQueryCondition,
//       //       },
//       //       {
//       //         Scheduler: userQueryCondition,
//       //       },
//       //       {
//       //         MainScheduler: userQueryCondition,
//       //       },
//       //       {
//       //         Agent: userQueryCondition,
//       //       },
//       //       {
//       //         Hr: userQueryCondition,
//       //       },
//       //     ],
//       //   },
//       //   {
//       //     OR: [
//       //       {
//       //         Slot: {
//       //           some: {
//       //             OR: [
//       //               { slotType: SlotType.STUDENT_ON_LEAVE },
//       //               { status: SlotStatus.STUDENT_NO_SHOW },
//       //             ],
//       //           },
//       //         },
//       //       },
//       //       {
//       //         NOT: {
//       //           Slot: {
//       //             some: {
//       //               AND: [
//       //                 // time comparision
//       //                 {
//       //                   SlotTimeInfo: {
//       //                     some: queryCondition,
//       //                   },
//       //                   // deleted: false,
//       //                   // SlotType:SlotType.STUDENT_ON_LEAVE
//       //                 },
//       //                 // day or date comparison
//       //                 {
//       //                   addTimeStart: {
//       //                     gte: addTimeStart,
//       //                     // lte: addDateEndtOfDay,
//       //                   },
//       //                   addTimeEnd: {
//       //                     lte: addTimeEnd,
//       //                   },
//       //                 },
//       //                 {
//       //                   deleted: false,
//       //                 },
//       //               ],
//       //             },
//       //           },
//       //         },
//       //       },
//       //     ],
//       //   },
//       // ],
//       OR: roleBasedConditions,
//     };

//     const filteredRoles = offset?.role ? [offset?.role] : userRoles;

//     // console.log(
//     //   '-------------------------------Api Start-------------------------------'
//     // );

//     let users: any;
//     users = await Promise.all(
//       filteredRoles.map(async (role: any, index: number) => {
//         const skip = offset?.role === role && offset?.skip ? +offset?.skip : 0;
//         const take = offset?.role === role && offset?.take ? +offset?.take : 10;
//         // const count = await db.user.count({
//         //   where: {
//         //     ...whereCondition,
//         //     ...{ role },
//         //     // ...(studentId
//         //     //   ? {
//         //     //       Teacher: {
//         //     //         Student: {
//         //     //           some: {
//         //     //             userId: +studentId,
//         //     //           },
//         //     //         },
//         //     //       },
//         //     //     }
//         //     //   : {}),
//         //   },
//         // });

//         console.log(
//           '========================== START FORM HERE ====================='
//         );

//         const usersByRole = await db.user.findMany({
//           where: {
//             ...whereCondition,
//             ...{ role },
//             // ...(studentId
//             //   ? {
//             //       Teacher: {
//             //         Student: {
//             //           some: {
//             //             userId: +studentId,
//             //           },
//             //         },
//             //       },
//             //     }
//             //   : {}),
//           },
//           select: {
//             id: true,
//             username: true,
//             email: true,
//             // Slot: {
//             //   where: {
//             //     deleted: false,
//             //     OR: [
//             //       {
//             //         repeat: 'no-repeat',
//             //         addTimeStart: {
//             //           gte: moment(addTimeStart).utc().format(),
//             //         },
//             //       },
//             //       {
//             //         repeat: {
//             //           not: 'no-repeat',
//             //         },
//             //         rRuleEnd: {
//             //           gte: moment(addTimeStart).utc().format(),
//             //         },
//             //       },
//             //       {
//             //         repeat: {
//             //           not: 'no-repeat',
//             //         },
//             //         rRuleEnd: null,
//             //       },
//             //     ],
//             //   },
//             //   include: {
//             //     SlotTimeInfo: { select: { startTime: true, endTime: true } },
//             //     Children: { where: { addTimeStart } },
//             //   },
//             // },
//             ...userProfiles({ userRole: userRoles }),
//           },
//           // skip,
//           // take,
//         });

//         console.log(
//           '**********************************************usersByRole------->>>',
//           role,
//           usersByRole.map((u) => u.username)
//         );

//         // const filteredUsers = usersByRole?.filter((user) => {
//         //   // Check each slot of the user
//         //   return true;
//         //   // if (user?.Slot.length === 0) {
//         //   // } else {
//         //   //   // const slotsOther = user.Slot.some((slot) => {
//         //   //   //   if (
//         //   //   //     slot.slotType === SlotType.STUDENT_ON_LEAVE &&
//         //   //   //     slot.timeStartInMin === +slotTimeStart &&
//         //   //   //     slot.timeEndInMin === +slotTimeEnd &&
//         //   //   //     new Date(slot.addDate).getTime() === new Date(addDate).getTime()
//         //   //   //   ) {
//         //   //   //     if (repetitionValue !== 'no-repeat') return false;
//         //   //   //     return true;
//         //   //   //   }
//         //   //   // });

//         //   //   // if (slotsOther) {
//         //   //   //   return true;
//         //   //   // }

//         //   //   const slots = user.Slot.every((slot) => {
//         //   //     // console.log('slot===>>>', slot);
//         //   //     if (
//         //   //       ['Daily', 'Weekly', 'Monthly', 'Yearly', 'no-repeat'].includes(
//         //   //         slot.repeat
//         //   //       )
//         //   //     ) {
//         //   //       const slotTimeStartInMin = +slotTimeStart;
//         //   //       const slotTimeEndInMin =
//         //   //         +slotTimeEnd === 0 ? 1440 : +slotTimeEnd;
//         //   //       // do not add here teacher on leave or teacher no show
//         //   //       if (
//         //   //         (slot.slotType === SlotType.STUDENT_ON_LEAVE ||
//         //   //           slot.status === SlotStatus.STUDENT_NO_SHOW) &&
//         //   //         slot.timeStartInMin === slotTimeStartInMin &&
//         //   //         slot.timeEndInMin === slotTimeEndInMin &&
//         //   //         new Date(slot.addTimeStart).getTime() ===
//         //   //           new Date(addTimeStart).getTime()
//         //   //       ) {
//         //   //         console.log('yes here');
//         //   //         return true;
//         //   //         // if (repetitionValue !== 'no-repeat') return false;
//         //   //         // return true;
//         //   //       }

//         //   //       // I (musa) have comment this out because it makes class on another no-repete class
//         //   //       // if (repetitionValue === 'no-repeat') {
//         //   //       //   return true;
//         //   //       // }

//         //   //       // const newSlotDate = addDate;

//         //   //       //please check and put utc and remove moment from params of isBefore
//         //   //       if (
//         //   //         slot.rRuleEnd &&
//         //   //         moment(slot.rRuleEnd).isBefore(
//         //   //           moment(addTimeStart).utc().format()
//         //   //         )
//         //   //       ) {
//         //   //         console.log('========run========');
//         //   //         return true;
//         //   //       }

//         //   //       const slotInfo = convertTimeToMinsInPatches(
//         //   //         convertMinutesToHours({
//         //   //           minutes: extractTimeAndConvertToMins({
//         //   //             utcString: addTimeStart,
//         //   //           }),
//         //   //         }),
//         //   //         convertMinutesToHours({
//         //   //           minutes: extractTimeAndConvertToMins({
//         //   //             utcString: addTimeEnd,
//         //   //           }),
//         //   //         }),
//         //   //         'UTC'
//         //   //       )?.filter((slot: any) => slot.startTime !== slot.endTime);
//         //   //       // console.log("slotInfo========>>>",slotInfo)
//         //   //       const arrayMatched = isTimeRangeWithin({
//         //   //         timeArray1: slotInfo,
//         //   //         timeArray2: slot.SlotTimeInfo,
//         //   //       });

//         //   //       console.log('arrayMatched', arrayMatched);
//         //   //       console.log('slot.repeat', slot.repeat);

//         //   //       let isIncluded;
//         //   //       if (arrayMatched) {
//         //   //         if (slot?.Children?.length > 0) {
//         //   //           // do not add here teacher on leave or teacher no show
//         //   //           slot?.Children?.every((child) => {
//         //   //             if (
//         //   //               child.slotType !== SlotType.STUDENT_ON_LEAVE &&
//         //   //               child.status !== SlotStatus.STUDENT_NO_SHOW
//         //   //             ) {
//         //   //               isIncluded = false;
//         //   //               return isIncluded;
//         //   //             }
//         //   //             isIncluded = true;
//         //   //             return isIncluded;
//         //   //           });
//         //   //         } else {
//         //   //           isIncluded = isDateInFlow({
//         //   //             date: slot.addTimeStart,
//         //   //             chosenDate: addTimeStart,
//         //   //             // chosenDate: newSlotDate,
//         //   //             flow: slot.repeat,
//         //   //             repetitionValue,
//         //   //             timezone,
//         //   //             dbSlot: slot,
//         //   //           });
//         //   //           user?.username === 't001' &&
//         //   //             console.log('isIncluded', isIncluded);
//         //   //           // console.log(
//         //   //           //   '------------------------------------------------------------------------------------- EOL -------------------------------------------------------------------------------------'
//         //   //           // );
//         //   //           return !isIncluded;
//         //   //         }
//         //   //       } else {
//         //   //         // console.log(
//         //   //         //   '------------------------------------------------------------------------------------- EOL -------------------------------------------------------------------------------------'
//         //   //         // );
//         //   //         return true;
//         //   //       }
//         //   //       return isIncluded;
//         //   //     } else {
//         //   //       return true;
//         //   //     }
//         //   //   });
//         //   //   console.log('slot>>>>>', slots);
//         //   //   return slots;
//         //   // }
//         // });
//         const count = usersByRole?.length;
//         const availableUsers = paginate(usersByRole, skip, take);
//         return {
//           role,
//           data: availableUsers,
//           nextFrom: count > take + skip ? take + skip : false,
//         };
//       })
//     );

//     const allCounts = await Promise.all(
//       [
//         UserRole.ADMIN,
//         UserRole.AGENT,
//         UserRole.HR,
//         UserRole.MAIN_SCHEDULER,
//         UserRole.SCHEDULER,
//         UserRole.STUDENT,
//         UserRole.TEACHER,
//       ].map(async (role: any) => {
//         const nextFrom = users.find(
//           (user: any) => user.role === role
//         )?.nextFrom;

//         return {
//           nextFrom: nextFrom ? nextFrom : false,
//           role,
//         };
//       })
//     );

//     return res.status(200).json({
//       users,
//       allCounts,
//     });
//   } catch (error) {
//     console.log('error in available user====>>>', error);
//     return res.status(400).json({ message: 'Internal Server Error!', error });
//   }
// };

// this api has no changes
// const availableUsersTransformed = async (req: Request, res: Response) => {
//   try {
//     const {
//       userRoles,
//       slotTimeStart,
//       slotTimeEnd,
//       addDate,
//       search,
//       timezone: tz,
//       offset,
//       addTimeStart,
//       addTimeEnd,
//       repetitionValue,
//       studentId,
//       userId,
//     } = req.query as unknown as RequestQuery;
//     console.log(
//       '**************************userRoles>>>>>>>>>>>>>>>>>>>>>>>>>>>>',
//       userRoles
//     );
//     const timezone = tz.split('-')[0];

//     console.log(addTimeStart, addTimeEnd);

//     if (userId) {
//       const userExists: any = db.user.findFirst({
//         where: { deleted: false, id: +userId },
//       });
//       if (!userExists) {
//         return res
//           .status(400)
//           .json({ message: `The user with id ${userId} not exists!` });
//       }

//       if (userExists.archived) {
//         return res
//           .status(400)
//           .json({ message: `${userExists.username} is archived!` });
//       }
//     }

//     if (!slotTimeStart || !slotTimeEnd) {
//       return res
//         .status(400)
//         .json({ message: 'slotTimeEnd or slotTimeEnd is missing' });
//     }

//     if (!userRoles || userRoles.length === 0)
//       return res.status(400).json({ message: 'user-role must be at least 1' });
//     const roleBasedConditions: any = generateRoleBasedConditions({
//       userRoles: userRoles,
//       search,
//     });
//     console.log('roleBasedConditions>>>>>>>>>>>', roleBasedConditions);

//     const newAddTimeStart = +slotTimeStart;
//     const newAddTimeEnd = +slotTimeEnd === 0 ? 1440 : +slotTimeEnd;
//     let queryCondition;
//     if (newAddTimeStart < newAddTimeEnd) {
//       queryCondition = {
//         startTime: { lte: newAddTimeEnd - 1 },
//         endTime: { gte: newAddTimeStart + 1 },
//       };
//     } else {
//       queryCondition = {
//         OR: [
//           { startTime: { lte: newAddTimeEnd - 1 } },
//           { endTime: { gte: newAddTimeStart + 1 } },
//         ],
//       };
//     }

//     let userQueryCondition = {
//       ...(newAddTimeStart < newAddTimeEnd && {
//         UserTimeInfo: {
//           some: {
//             startTime: { lte: newAddTimeStart },
//             endTime: { gte: newAddTimeEnd },
//           },
//         },
//       }),
//       ...(newAddTimeStart > newAddTimeEnd && {
//         AND: [
//           {
//             UserTimeInfo: {
//               some: {
//                 startTime: {
//                   lte: newAddTimeStart,
//                 },
//                 endTime: {
//                   equals: 1440,
//                 },
//               },
//             },
//           },
//           {
//             UserTimeInfo: {
//               some: {
//                 endTime: {
//                   gte: newAddTimeEnd,
//                 },
//                 startTime: {
//                   equals: 0,
//                 },
//               },
//             },
//           },
//         ],
//       }),
//     };

//     console.log('newAddTimeStart===>>>', newAddTimeStart);
//     console.log('newAddTimeEnd===>>>', newAddTimeEnd);

//     const whereCondition = {
//       deleted: false,
//       archived: false,
//       ...(userId ? { id: +userId } : {}),
//       AND: [
//         {
//           OR: [
//             { Student: { deleted: false } },
//             {
//               Admin: userQueryCondition,
//             },
//             {
//               Teacher: userQueryCondition,
//             },
//             {
//               Scheduler: userQueryCondition,
//             },
//             {
//               MainScheduler: userQueryCondition,
//             },
//             {
//               Agent: userQueryCondition,
//             },
//             {
//               Hr: userQueryCondition,
//             },
//           ],
//         },
//         {
//           OR: [
//             {
//               Slot: {
//                 some: {
//                   OR: [
//                     { slotType: SlotType.STUDENT_ON_LEAVE },
//                     { status: SlotStatus.STUDENT_NO_SHOW },
//                   ],
//                 },
//               },
//             },
//             {
//               NOT: {
//                 Slot: {
//                   some: {
//                     AND: [
//                       // time comparision
//                       {
//                         SlotTimeInfo: {
//                           some: queryCondition,
//                         },
//                         // deleted: false,
//                         // SlotType:SlotType.STUDENT_ON_LEAVE
//                       },
//                       // day or date comparison
//                       {
//                         addTimeStart: {
//                           gte: addTimeStart,
//                           // lte: addDateEndtOfDay,
//                         },
//                         addTimeEnd: {
//                           lte: addTimeEnd,
//                         },
//                       },
//                       {
//                         deleted: false,
//                       },
//                     ],
//                   },
//                 },
//               },
//             },
//           ],
//         },
//       ],
//       OR: roleBasedConditions,
//     };

//     const filteredRoles = offset?.role ? [offset?.role] : userRoles;

//     // console.log(
//     //   '-------------------------------Api Start-------------------------------'
//     // );

//     let users: any;
//     users = await Promise.all(
//       filteredRoles.map(async (role: any, index: number) => {
//         const skip = offset?.role === role && offset?.skip ? +offset?.skip : 0;
//         const take = offset?.role === role && offset?.take ? +offset?.take : 10;
//         // const count = await db.user.count({
//         //   where: {
//         //     ...whereCondition,
//         //     ...{ role },
//         //     // ...(studentId
//         //     //   ? {
//         //     //       Teacher: {
//         //     //         Student: {
//         //     //           some: {
//         //     //             userId: +studentId,
//         //     //           },
//         //     //         },
//         //     //       },
//         //     //     }
//         //     //   : {}),
//         //   },
//         // });

//         console.log(
//           '========================== START FORM HERE ====================='
//         );

//         const usersByRole = await db.user.findMany({
//           where: {
//             ...whereCondition,
//             ...{ role },
//             // ...(studentId
//             //   ? {
//             //       Teacher: {
//             //         Student: {
//             //           some: {
//             //             userId: +studentId,
//             //           },
//             //         },
//             //       },
//             //     }
//             //   : {}),
//           },
//           select: {
//             id: true,
//             username: true,
//             email: true,
//             Slot: {
//               where: {
//                 deleted: false,
//                 OR: [
//                   {
//                     repeat: 'no-repeat',
//                     addTimeStart: {
//                       gte: moment(addTimeStart).utc().format(),
//                     },
//                   },
//                   {
//                     repeat: {
//                       not: 'no-repeat',
//                     },
//                     rRuleEnd: {
//                       gte: moment(addTimeStart).utc().format(),
//                     },
//                   },
//                   {
//                     repeat: {
//                       not: 'no-repeat',
//                     },
//                     rRuleEnd: null,
//                   },
//                 ],
//               },
//               include: {
//                 SlotTimeInfo: { select: { startTime: true, endTime: true } },
//                 Children: { where: { addTimeStart } },
//               },
//             },
//             ...userProfiles({ userRole: userRoles }),
//           },
//           // skip,
//           // take,
//         });

//         console.log(
//           'usersByRole------->>>',
//           role,
//           usersByRole.map((u) => u.username)
//         );

//         const filteredUsers = usersByRole?.filter((user) => {
//           // Check each slot of the user
//           if (user?.Slot.length === 0) {
//             return true;
//           } else {
//             // const slotsOther = user.Slot.some((slot) => {
//             //   if (
//             //     slot.slotType === SlotType.STUDENT_ON_LEAVE &&
//             //     slot.timeStartInMin === +slotTimeStart &&
//             //     slot.timeEndInMin === +slotTimeEnd &&
//             //     new Date(slot.addDate).getTime() === new Date(addDate).getTime()
//             //   ) {
//             //     if (repetitionValue !== 'no-repeat') return false;
//             //     return true;
//             //   }
//             // });

//             // if (slotsOther) {
//             //   return true;
//             // }

//             const slots = user.Slot.every((slot) => {
//               console.log('slot===>>>', slot);
//               if (
//                 ['Daily', 'Weekly', 'Monthly', 'Yearly', 'no-repeat'].includes(
//                   slot.repeat
//                 )
//               ) {
//                 const slotTimeStartInMin = +slotTimeStart;
//                 const slotTimeEndInMin =
//                   +slotTimeEnd === 0 ? 1440 : +slotTimeEnd;
//                 // do not add here teacher on leave or teacher no show
//                 if (
//                   (slot.slotType === SlotType.STUDENT_ON_LEAVE ||
//                     slot.status === SlotStatus.STUDENT_NO_SHOW) &&
//                   slot.timeStartInMin === slotTimeStartInMin &&
//                   slot.timeEndInMin === slotTimeEndInMin &&
//                   new Date(slot.addTimeStart).getTime() ===
//                     new Date(addTimeStart).getTime()
//                 ) {
//                   console.log('yes here');
//                   return true;
//                   // if (repetitionValue !== 'no-repeat') return false;
//                   // return true;
//                 }

//                 // I (musa) have comment this out because it makes class on another no-repete class
//                 // if (repetitionValue === 'no-repeat') {
//                 //   return true;
//                 // }

//                 // const newSlotDate = addDate;

//                 //please check and put utc and remove moment from params of isBefore
//                 if (
//                   slot.rRuleEnd &&
//                   moment(slot.rRuleEnd).isBefore(
//                     moment(addTimeStart).utc().format()
//                   )
//                 ) {
//                   console.log('========run========');
//                   return true;
//                 }

//                 const slotInfo = convertTimeToMinsInPatches(
//                   convertMinutesToHours({
//                     minutes: extractTimeAndConvertToMins({
//                       utcString: addTimeStart,
//                     }),
//                   }),
//                   convertMinutesToHours({
//                     minutes: extractTimeAndConvertToMins({
//                       utcString: addTimeEnd,
//                     }),
//                   }),
//                   'UTC'
//                 )?.filter((slot: any) => slot.startTime !== slot.endTime);
//                 // console.log("slotInfo========>>>",slotInfo)
//                 const arrayMatched = isTimeRangeWithin({
//                   timeArray1: slotInfo,
//                   timeArray2: slot.SlotTimeInfo,
//                 });

//                 console.log('arrayMatched', arrayMatched);
//                 console.log('slot.repeat', slot.repeat);

//                 let isIncluded;
//                 if (arrayMatched) {
//                   if (slot?.Children?.length > 0) {
//                     // do not add here teacher on leave or teacher no show
//                     slot?.Children?.every((child) => {
//                       if (
//                         child.slotType !== SlotType.STUDENT_ON_LEAVE &&
//                         child.status !== SlotStatus.STUDENT_NO_SHOW
//                       ) {
//                         isIncluded = false;
//                         return isIncluded;
//                       }
//                       isIncluded = true;
//                       return isIncluded;
//                     });
//                   } else {
//                     isIncluded = isDateInFlow({
//                       date: slot.addTimeStart,
//                       chosenDate: addTimeStart,
//                       // chosenDate: newSlotDate,
//                       flow: slot.repeat,
//                       repetitionValue,
//                       timezone,
//                       dbSlot: slot,
//                     });
//                     user?.username === 't001' &&
//                       console.log('isIncluded', isIncluded);
//                     // console.log(
//                     //   '------------------------------------------------------------------------------------- EOL -------------------------------------------------------------------------------------'
//                     // );
//                     return !isIncluded;
//                   }
//                 } else {
//                   // console.log(
//                   //   '------------------------------------------------------------------------------------- EOL -------------------------------------------------------------------------------------'
//                   // );
//                   return true;
//                 }
//                 return isIncluded;
//               } else {
//                 return true;
//               }
//             });
//             console.log('slot>>>>>', slots);
//             return slots;
//           }
//         });
//         const count = filteredUsers?.length;
//         const availableUsers = paginate(filteredUsers, skip, take);
//         return {
//           role,
//           data: availableUsers,
//           nextFrom: count > take + skip ? take + skip : false,
//         };
//       })
//     );

//     const allCounts = await Promise.all(
//       [
//         UserRole.ADMIN,
//         UserRole.AGENT,
//         UserRole.HR,
//         UserRole.MAIN_SCHEDULER,
//         UserRole.SCHEDULER,
//         UserRole.STUDENT,
//         UserRole.TEACHER,
//       ].map(async (role: any) => {
//         const nextFrom = users.find(
//           (user: any) => user.role === role
//         )?.nextFrom;

//         return {
//           nextFrom: nextFrom ? nextFrom : false,
//           role,
//         };
//       })
//     );

//     return res.status(200).json({
//       users,
//       allCounts,
//     });
//   } catch (error) {
//     console.log('error in available user====>>>', error);
//     return res.status(400).json({ message: 'Internal Server Error!', error });
//   }
// };

const actionPerformerUser = async (req: Request, res: Response) => {
  try {
    const skip = (req?.query?.skip && +req?.query?.skip) || 0;
    const take = (req?.query?.take && +req?.query?.take) || 10;
    const search =
      typeof req.query.search === "string" && req.query.search !== "undefined"
        ? req.query.search
        : "";
    const searchWords = search && search?.split(" ");
    const roleSearchCondition = searchConditions(searchWords);

    const count = await db.user.count({
      where: {
        deleted: false,

        AND: [
          {
            OR: [
              {
                role: UserRole.ADMIN,
              },
              {
                role: UserRole.HR,
              },
              {
                role: UserRole.SCHEDULER,
              },
              {
                role: UserRole.MAIN_SCHEDULER,
              },
              {
                role: UserRole.AGENT,
              },
            ],
          },
          {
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
                Admin: roleSearchCondition,
              },
              {
                Hr: roleSearchCondition,
              },
              {
                Agent: roleSearchCondition,
              },
              {
                Scheduler: roleSearchCondition,
              },
              {
                MainScheduler: roleSearchCondition,
              },
            ],
          },
        ],
      },
    });

    const users = await db.user.findMany({
      where: {
        deleted: false,

        AND: [
          {
            OR: [
              {
                role: UserRole.ADMIN,
              },
              {
                role: UserRole.HR,
              },
              {
                role: UserRole.SCHEDULER,
              },
              {
                role: UserRole.MAIN_SCHEDULER,
              },
              {
                role: UserRole.AGENT,
              },
            ],
          },
          {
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
                Admin: roleSearchCondition,
              },
              {
                Hr: roleSearchCondition,
              },
              {
                Agent: roleSearchCondition,
              },
              {
                Scheduler: roleSearchCondition,
              },
              {
                MainScheduler: roleSearchCondition,
              },
            ],
          },
        ],
      },
      select: {
        id: true,
        username: true,
        role: true,
        Admin: {
          select: { id: true, firstName: true, lastName: true },
        },
        Agent: {
          select: { id: true, firstName: true, lastName: true },
        },
        Scheduler: {
          select: { id: true, firstName: true, lastName: true },
        },
        MainScheduler: {
          select: { id: true, firstName: true, lastName: true },
        },
        Hr: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
      skip,
      take,
    });

    return res.status(200).json({
      users,
      count,
      nextFrom: count > take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log("error in available user=====>>>", error);
    return res.status(400).json({ message: "Internal Server Error!", error });
  }
};

const userArchived = async (req: Request, res: Response) => {
  try {
    const reqUserId = (req as any).userId;

    // checking whether user exists already
    const reqUser = await db.user.findFirst({
      where: {
        id: reqUserId,
        deleted: false,
      },
    });

    const { userId } = req.params;
    const {
      archived: archivedData,
      selectedTimezone,
    }: { archived: string; selectedTimezone: string } = req.body;

    if (!reqUser) {
      return res.status(400).json({
        message: "User Not Exist!",
      });
    }

    if (!userId) {
      return res.status(400).json({
        message: "userId is required to archive or unarchive the user!",
      });
    }

    if (!archivedData) {
      return res.status(400).json({
        message:
          "Archived status is required to archive or unarchive the user!",
      });
    }

    const archived = archivedData === "true" ? true : false;

    const isUser = await db.user.findFirst({
      where: { id: +userId, deleted: false },
      select: {
        id: true,
        username: true,
        role: true,
        archived: true,
        Slot: true,
      },
    });

    if (!isUser) {
      return res.status(400).json({ message: "User not found!" });
    }

    // check whether there is a slot existing of student and teacher
    if (
      (isUser?.role === UserRole.STUDENT ||
        isUser?.role === UserRole.TEACHER) &&
      archived
    ) {
      if (!selectedTimezone) {
        return res
          .status(400)
          .json({ message: "selectedTimezone is required!" });
      }

      const tomorrow = moment()
        .startOf("day")
        .utc()
        .startOf("day")
        .add(1, "day")
        .format();

      const twoMonthLater = moment()
        .startOf("day")
        .utc()
        .startOf("day")
        .add(2, "months")
        .format();

      const nonRepeatedSlots = await db.slot.findFirst({
        where: {
          User: {
            some: {
              id: isUser.id,
            },
          },
          deleted: false,
          OR: [
            {
              slotType: SlotType.DEMO,
            },
            {
              slotType: SlotType.COVER_UP,
            },
            {
              slotType: SlotType.REGULAR,
            },
          ],
          status: SlotStatus.SCHEDULED,
          repeat: "no-repeat",
          addTimeStart: {
            gte: tomorrow,
          },
        },
      });

      if (nonRepeatedSlots) {
        return res.status(400).json({
          message: "Please first delete/transfer slot of the user!",
          openModal: true,
        });
      }

      const repeatedSlots = await db.slot.findMany({
        where: {
          User: {
            some: {
              id: isUser.id,
            },
          },
          deleted: false,
          OR: [
            {
              slotType: SlotType.DEMO,
            },
            {
              slotType: SlotType.COVER_UP,
            },
            {
              slotType: SlotType.REGULAR,
            },
          ],
          status: SlotStatus.SCHEDULED,
        },
        include: {
          Children: true,
        },
      });

      if (repeatedSlots?.length !== 0) {
        for (const slot of repeatedSlots) {
          if (slot?.repeat !== "no-repeat") {
            if (
              slot &&
              moment(slot.addTimeStart).utc().isSameOrAfter(tomorrow) &&
              (!slot?.rRuleEnd ||
                moment(slot.rRuleEnd).utc().isSameOrAfter(tomorrow))
            ) {
              return res.status(400).json({
                message: "Please first delete/transfer slot of the user!",
                openModal: true,
              });
            }

            const rruleSet = new RRuleSet();
            let freq;
            if (slot?.repeat === "Weekly") {
              freq = RRule.WEEKLY;
            } else if (slot?.repeat === "Yearly") {
              freq = RRule.YEARLY;
            } else if (slot?.repeat === "Monthly") {
              freq = RRule.MONTHLY;
            } else if (slot?.repeat === "Daily") {
              freq = RRule.DAILY;
            }

            // Add a rule to repeat
            rruleSet.rrule(
              new RRule({
                freq,
                dtstart: new Date(slot?.addTimeStart),
                byweekday:
                  freq === RRule.DAILY
                    ? weekdaysArray({
                        slotFullTime: slot.addTimeStart,
                        slotTimezone: slot.timezone,
                        userTimezone: selectedTimezone,
                      })
                    : undefined,
                until: new Date(slot?.rRuleEnd || twoMonthLater),
              }),
            );

            if (slot?.Children?.length !== 0) {
              const excludeDates = slot?.Children?.map(
                (child: any) => child?.addTimeStart,
              );

              excludeDates?.forEach((date: string) => {
                rruleSet?.exdate(new Date(date));
              });
            }

            // Calculate occurrences
            const occurrences = rruleSet
              .all()
              .map((date) => {
                if (
                  moment(date).tz(selectedTimezone).utc().format() >= tomorrow
                ) {
                  return moment(date).tz(selectedTimezone).format();
                }

                return null;
              })
              .filter((o: string | null) => o !== null);

            if (occurrences?.length !== 0) {
              return res.status(400).json({
                message: "Please first delete/transfer slot of the user!",
                openModal: true,
              });
            }
          }
        }
      }
    }

    const archive = db.user.update({
      where: { id: +userId },
      data: {
        archived,
        tokenVersion: {
          increment: 1,
        },
      },
      select: {
        archived: true,
      },
    });

    const logProfileOperation = createlogOperation({
      action: archived ? LogAction.USER_ARCHIVED : LogAction.USER_UNARCHIVED,
      description: `User "${isUser?.username}" ${
        archived ? "archived" : "unarchived"
      } successfully!`,
      actionBy: reqUser?.id,
    });

    // get all admins for notifications
    const admins = await db.user.findMany({
      where: { deleted: false, role: UserRole.ADMIN },
    });

    const adminIds = admins
      .filter((admin) => admin?.id !== reqUser?.id)
      .map((admin) => admin.id);

    let notification: any = null;
    if (adminIds?.length > 0) {
      notification = db.notification.create({
        data: {
          description: `${isUser?.username} (${isUser?.role}) is ${
            archived ? "archived" : "unarchived"
          } by ${reqUser?.username} (${reqUser?.role})!`,
          type: archived
            ? NotificationType.USER_ARCHIVED
            : NotificationType.USER_UNARCHIVED,
          ...(isUser && {
            CreatedUser: {
              connect: { id: isUser?.id },
            },
          }),
          Users: {
            connect: adminIds.map((user: any) => ({ id: user })),
          },
          CreatedBy: {
            connect: { id: reqUser?.id },
          },
        },
      });
    }
    // Execute transaction
    notification
      ? await db.$transaction([logProfileOperation, archive, notification])
      : await db.$transaction([logProfileOperation, archive]);
    if (adminIds?.length > 0) {
      generateNotificationForUser({ userIds: adminIds });
    }
    return res.status(200).json({
      message: `User ${archived ? "archived" : "unarchived"} successfully!`,
    });
  } catch (error) {
    console.log("error in user archived api===>>", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getAllTeachersCount = async (req: Request, res: Response) => {
  try {
    const ignoreArchivedUsers: any = req.query.ignoreArchivedUsers || false;
    const totalTeachers = await db.user.count({
      where: {
        deleted: false,
        ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
        role: UserRole.TEACHER,
      },
    });

    return res.status(200).json({ totalTeachers });
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};
// for commit
const getCreators = async (req: Request, res: Response) => {
  try {
    const skip = Number(req?.query?.skip) || 0;
    const take = Number(req?.query?.take) || 10;
    const ignoreArchivedUsers = req?.query?.ignoreArchivedUsers || "false";
    const search =
      typeof req?.query?.search === "string" ? req?.query?.search : "";

    const excludedRoles: UserRole[] = [
      UserRole.TEACHER,
      UserRole.STUDENT,
      UserRole.HR,
    ];
    const searchCondition = [
      {
        email: {
          contains: search,
          mode: Prisma.QueryMode.insensitive,
        },
      },
      {
        username: {
          contains: search,
          mode: Prisma.QueryMode.insensitive,
        },
      },
      {
        Admin: {
          OR: [
            {
              firstName: {
                contains: search,
                mode: Prisma.QueryMode.insensitive,
              },
            },
            {
              lastName: {
                contains: search,
                mode: Prisma.QueryMode.insensitive,
              },
            },
          ],
        },
      },
      {
        Scheduler: {
          OR: [
            {
              firstName: {
                contains: search,
                mode: Prisma.QueryMode.insensitive,
              },
            },
            {
              lastName: {
                contains: search,
                mode: Prisma.QueryMode.insensitive,
              },
            },
          ],
        },
      },
      {
        MainScheduler: {
          OR: [
            {
              firstName: {
                contains: search,
                mode: Prisma.QueryMode.insensitive,
              },
            },
            {
              lastName: {
                contains: search,
                mode: Prisma.QueryMode.insensitive,
              },
            },
          ],
        },
      },
      {
        Agent: {
          OR: [
            {
              firstName: {
                contains: search,
                mode: Prisma.QueryMode.insensitive,
              },
            },
            {
              lastName: {
                contains: search,
                mode: Prisma.QueryMode.insensitive,
              },
            },
          ],
        },
      },
    ];

    let users: any[] = [];
    let count: number = 0;

    count = await db.user.count({
      where: {
        deleted: false,
        role: { notIn: excludedRoles },
        ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
        OR: searchCondition,
      },
    });
    users = await db.user.findMany({
      skip,
      take,
      where: {
        deleted: false,
        role: { notIn: excludedRoles },
        ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
        OR: searchCondition,
      },
      select: {
        id: true,
        username: true,
        role: true,
        Admin: { select: { firstName: true, lastName: true } },
        Scheduler: { select: { firstName: true, lastName: true } },
        MainScheduler: { select: { firstName: true, lastName: true } },
        Agent: { select: { firstName: true, lastName: true } },
      },
    });
    const formattedUsers = users?.map((user) => {
      return {
        id: user?.id,
        username: user?.username,
        role: user?.role,
        file: user?.File,
        ...sendingFirstLastName({ user }),
      };
    });
    res.json({
      creators: formattedUsers,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.error("getCreators error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};
export {
  getCreators,
  me,
  getUsers,
  getUserById,
  getMainScheduler,
  userArchived,
  getSchedulers,
  getTeachers,
  deleteUser,
  // availableUsersTransformed,
  getStudents,
  getStudentsByTeacherId,
  actionPerformerUser,
  getAllTeachersCount,
  getUserEnrollmentById,
};
