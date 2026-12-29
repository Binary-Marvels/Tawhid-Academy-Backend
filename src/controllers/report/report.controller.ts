import { Request, Response } from "express";
import db from "../../db";
import { Parser } from "json2csv";
import { SlotStatus, SlotType, UserRole } from "@prisma/client";
import {
  addSlotIfEntryUnique,
  calculateSalary,
  isOccLieInGivenDate,
  sortData,
} from "../../utils/report/report.utils";
import { paginate, sendingFirstLastName } from "../../utils/slot/slot.utils";
import { initialFilterStats, initialStats } from "../summary/summary.data";
import { getSlots, slotsFormation } from "../../utils/summary/summary.utils";
import moment from "moment-timezone";

const getSalaryReports = async (req: Request, res: Response) => {
  try {
    const skip = (req?.query?.skip && +req?.query?.skip) || 0;
    const take = (req?.query?.take && +req?.query?.take) || 10;
    const order: any = req?.query?.order || undefined;
    const orderBy: any = req?.query?.orderBy || undefined;
    const sDate: any = req?.query?.startDate || undefined;
    const selectedTimezone: any = req?.query?.selectedTimezone || undefined;
    const isWorkingHours: any = req?.query?.isWorkingHours || undefined;
    const ignoreArchivedUsers: any = req?.query?.ignoreArchivedUsers || "true";

    const eDate: any = req?.query?.endDate || undefined;

    let startDate: any = sDate;
    let endDate: any = eDate;

    if (isWorkingHours === "true") {
      const stPkt = moment(sDate).tz("Asia/Karachi").set("hours", 15).format();
      const enDate = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("date");
      const enMonth = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("month");
      const enYear = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("year");
      const etPkt = moment(stPkt)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .set("date", enDate)
        .set("month", enMonth)
        .set("year", enYear)
        .format();
      startDate = moment(stPkt).tz(selectedTimezone).utc().format();
      endDate = moment(etPkt).tz(selectedTimezone).utc().format();
      console.log("startDate inner UTC ===>>>", startDate, endDate);
    }

    const userIds: any =
      req?.query?.userIds && typeof req?.query?.userIds === "string"
        ? JSON.parse(req?.query?.userIds)
        : [];

    let usersCount = null;
    if (!order && !orderBy) {
      usersCount = await db.user.count({
        where: {
          deleted: false,
          role: UserRole.TEACHER,
          ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
          ...(userIds?.length > 0
            ? {
                id: {
                  in: userIds,
                },
              }
            : {}),
        },
      });
    }
    const rawUsers = await db.user.findMany({
      where: {
        deleted: false,
        role: UserRole.TEACHER,
        ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
        ...(userIds?.length > 0
          ? {
              id: {
                in: userIds,
              },
            }
          : {}),
      },
      skip,
      take,
    });

    // Batch load relations per user
    const users = await Promise.all(
      rawUsers.map(async (user: any) => {
        const [teacher, slots] = await Promise.all([
          db.teacher.findFirst({
            where: { userId: user.id },
            include: {
              CourseEnrollment: {
                where: {
                  deleted: false,
                  Student: {
                    User: {
                      ...(ignoreArchivedUsers === "true"
                        ? { archived: false }
                        : {}),
                      deleted: false,
                    },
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
                      User: { select: { username: true } },
                    },
                  },
                },
              },
            },
          }),
          db.slot.findMany({
            where: {
              deleted: false,
              User: { some: { id: user.id } },
              OR: [
                { slotType: SlotType.COVER_UP },
                { slotType: SlotType.DEMO },
                { slotType: SlotType.REGULAR },
              ],
              status: SlotStatus.COMPLETE,
              addTimeStart: { gte: startDate, lte: endDate },
            },
            include: { User: true },
          }),
        ]);
        return {
          ...user,
          Teacher: teacher,
          Slot: slots,
        };
      })
    );

    const salaries = calculateSalary({ users });

    const sortedSalaries =
      orderBy && orderBy !== "undefiend" && order && order !== "undefiend"
        ? sortData(salaries, orderBy, order)
        : salaries;
    const count = order && orderBy ? salaries?.length : usersCount;

    const pagenationSalries =
      order && orderBy ? paginate(sortedSalaries, skip, take) : sortedSalaries;
    return res.status(200).json({
      user: pagenationSalries,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log({ error });
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const downloadSalaryReports = async (req: Request, res: Response) => {
  try {
    const order: any = req?.query?.order || undefined;
    const orderBy: any = req?.query?.orderBy || undefined;
    const sDate: any = req?.query?.startDate || undefined;
    const selectedTimezone: any = req?.query?.selectedTimezone || undefined;
    const isWorkingHours: any = req?.query?.isWorkingHours || undefined;
    const ignoreArchivedUsers: any = req?.query?.ignoreArchivedUsers || "true";

    const eDate: any = req?.query?.endDate || undefined;

    let startDate: any = sDate;
    let endDate: any = eDate;

    if (isWorkingHours === "true") {
      const stPkt = moment(sDate).tz("Asia/Karachi").set("hours", 15).format();
      const enDate = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("date");
      const enMonth = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("month");
      const enYear = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("year");
      const etPkt = moment(stPkt)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .set("date", enDate)
        .set("month", enMonth)
        .set("year", enYear)
        .format();
      startDate = moment(stPkt).tz(selectedTimezone).utc().format();
      endDate = moment(etPkt).tz(selectedTimezone).utc().format();
      console.log("startDate inner UTC ===>>>", startDate, endDate);
    }

    const userIds: any =
      req?.query?.userIds && typeof req?.query?.userIds === "string"
        ? JSON.parse(req?.query?.userIds)
        : [];

    const users: any = await db.user.findMany({
      where: {
        deleted: false,
        role: UserRole.TEACHER,
        ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
        ...(userIds?.length > 0 && {
          id: {
            in: userIds,
          },
        }),
      },
      select: {
        id: true,
        username: true,
        role: true,
        Teacher: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            wageRate: true,
            PayType: true,
            Student: {
              where: {
                deleted: false,
                User: {
                  ...(ignoreArchivedUsers === "true"
                    ? { archived: false }
                    : {}),
                  deleted: false,
                },
              },
              select: { id: true, firstName: true, lastName: true },
            },
          },
        },
      },
    });
    for (const user of users) {
      const slot = await db.slot.findMany({
        where: {
          User: { some: { id: user?.id } },
          deleted: false,
          OR: [
            { slotType: SlotType.COVER_UP },
            { slotType: SlotType.DEMO },
            { slotType: SlotType.REGULAR },
          ],
          status: SlotStatus.COMPLETE,
          addTimeStart: { gte: startDate, lte: endDate },
        },
        select: {
          id: true,
          addTimeEnd: true,
          addTimeStart: true,
          repeat: true,
          slotType: true,
          status: true,
        },
      });
      user.Slot = slot;
    }
    const salaries = calculateSalary({ users });

    const sortedSalaries =
      orderBy && orderBy !== "undefiend" && order && order !== "undefiend"
        ? sortData(salaries, orderBy, order)
        : salaries;
    const reportData = sortedSalaries?.map(
      ({
        userId,
        firstNameLastName,
        salary,
        wageRate,
        slotsCompleted,
        students,
        totalMinutesWorked,
        demoCount,
        coverUpCount,
        regularCount,
        ...rest
      }: any) => ({
        Name: firstNameLastName,
        Students: students,
        Wage: wageRate,
        Demo: demoCount,
        Cover_Up: coverUpCount,
        Regular: regularCount,
        Worked_Time: totalMinutesWorked,
        Complete_Classes: slotsCompleted,
        Salary: salary,
        ...rest,
      })
    );

    if (reportData.length !== 0) {
      // Convert the users data to CSV
      const json2csvParser = new Parser();
      const csv = json2csvParser.parse(reportData);

      // Set headers to inform the browser to download the file
      res.header("Content-Type", "text/csv");
      res.attachment("report.csv");

      return res.status(200).send(csv);
    } else {
      return res
        .status(400)
        .json({ message: "Your keyword tracking is empty!" });
    }
  } catch (error) {
    console.log("error in saraly csv>>>>>>", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getTeacherStats = async (req: Request, res: Response) => {
  try {
    const skip = (req?.query?.skip && +req?.query?.skip) || 0;
    const take = (req?.query?.take && +req?.query?.take) || 1;
    const sDate: any = req?.query?.startDate || undefined;
    const selectedTimezone: any = req?.query?.selectedTimezone || undefined;
    const isWorkingHours: any = req?.query?.isWorkingHours || undefined;
    const ignoreArchivedUsers: any = req?.query?.ignoreArchivedUsers || "true";
    const eDate: any = req?.query?.endDate || undefined;

    let startDate: any = sDate;
    let endDate: any = eDate;

    if (isWorkingHours === "true") {
      const stPkt = moment(sDate).tz("Asia/Karachi").set("hours", 15).format();
      const enDate = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("date");
      const enMonth = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("month");
      const enYear = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("year");
      const etPkt = moment(stPkt)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .set("date", enDate)
        .set("month", enMonth)
        .set("year", enYear)
        .format();
      startDate = moment(stPkt).tz(selectedTimezone).utc().format();
      endDate = moment(etPkt).tz(selectedTimezone).utc().format();
    }

    const userIds: any =
      req?.query?.userIds && typeof req?.query?.userIds === "string"
        ? JSON.parse(req?.query?.userIds)
        : [];
    // const isoDatePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

    // if (
    //   (startDate && !isoDatePattern?.test(startDate)) ||
    //   (endDate && !isoDatePattern?.test(endDate))
    // ) {
    //   return res.status(400).json({
    //     message:
    //       'Invalid start or end date format. Date must be in the ISO-String!',
    //   });
    // }

    const count = await db.user.count({
      where: {
        deleted: false,
        role: UserRole.TEACHER,
        ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
        ...(userIds?.length > 0 && {
          id: {
            in: userIds,
          },
        }),
      },
    });
    const users = await db.user.findMany({
      where: {
        deleted: false,
        role: UserRole.TEACHER,
        ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
        ...(userIds?.length > 0 && {
          id: {
            in: userIds,
          },
        }),
      },
      select: {
        id: true,
        username: true,
        role: true,
        Teacher: { select: { id: true, firstName: true, lastName: true } },
      },
      skip,
      take,
    });
    const teachersStats = [];
    for (const user of users) {
      const stats = initialStats;
      const filterTotalStats = initialFilterStats;
      const teachers: any = [];
      teachers.push(user?.id);
      const { parentSlots, teachers: selectedTea }: any = await getSlots({
        startDate,
        endDate,
        teachers,
      });
      const formattedParentSlots: any = [];
      // find the grand parent of slot
      for (const parentSlot of parentSlots) {
        const query = `
              WITH RECURSIVE parent AS (
                  SELECT s.*
                  FROM "Slot" s
                  WHERE s.id = ${parentSlot?.id} -- Start with the current slot
                  UNION ALL
                  SELECT p.*
                  FROM "Slot" p
                  INNER JOIN parent c ON p.id = c."parentId" -- Traverse upwards through the hierarchy
                  WHERE c."parentId" IS NOT NULL
              )
              SELECT *
              FROM parent
              ORDER BY id ASC -- Ensure the first parent comes first
              LIMIT 1; -- Fetch only the first parent
`;

        const grandParent: any = await db.$queryRawUnsafe(query);
        if (grandParent && grandParent?.length > 0) {
          formattedParentSlots.push({
            ...parentSlot,
            grandParentSlot: grandParent[0].id,
            grandParentAddTimeStart: grandParent[0].addTimeStart,
            grandParentAddTimeEnd: grandParent[0].addTimeEnd,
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

      const { statsResult } = await slotsFormation({
        parentSlots: formattedParentSlots,
        startDate,
        endDate,
        slotTypes: undefined,
        statuses: undefined,
        teachers: selectedTea,
        stats,
        filterTotalStats,
        multipleTimeRows: undefined,
        selectedTimezone,
        students: undefined,
      });

      const userWithStats = {
        ...user,
        stats: statsResult.resultStats,
      };
      teachersStats.push(userWithStats);
    }
    return res.status(200).json({
      teachersStats: teachersStats,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const teacherStatsCsv = async (req: Request, res: Response) => {
  try {
    const sDate: any = req?.query?.startDate || undefined;
    const selectedTimezone: any = req?.query?.selectedTimezone || undefined;
    const isWorkingHours: any = req?.query?.isWorkingHours || undefined;
    const ignoreArchivedUsers: any = req?.query?.ignoreArchivedUsers || "true";
    const eDate: any = req?.query?.endDate || undefined;

    let startDate: any = sDate;
    let endDate: any = eDate;

    if (isWorkingHours === "true") {
      const stPkt = moment(sDate).tz("Asia/Karachi").set("hours", 15).format();
      const enDate = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("date");
      const enMonth = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("month");
      const enYear = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("year");
      const etPkt = moment(stPkt)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .set("date", enDate)
        .set("month", enMonth)
        .set("year", enYear)
        .format();
      startDate = moment(stPkt).tz(selectedTimezone).utc().format();
      endDate = moment(etPkt).tz(selectedTimezone).utc().format();
    }

    const userIds: any =
      req?.query?.userIds && typeof req?.query?.userIds === "string"
        ? JSON.parse(req?.query?.userIds)
        : [];

    const users = await db.user.findMany({
      where: {
        deleted: false,
        role: UserRole.TEACHER,
        ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
        ...(userIds?.length > 0 && {
          id: {
            in: userIds,
          },
        }),
      },
      select: {
        id: true,
        username: true,
        role: true,
        Teacher: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    const teachersStats = [];
    for (const user of users) {
      const stats = initialStats;
      const filterTotalStats = initialFilterStats;
      const teachers: any = [];
      teachers.push(user?.id);
      const { parentSlots, teachers: selectedTea }: any = await getSlots({
        startDate,
        endDate,
        teachers,
      });

      const formattedParentSlots: any = [];
      // find the grand parent of slot
      for (const parentSlot of parentSlots) {
        const query = `
              WITH RECURSIVE parent AS (
                  SELECT s.*
                  FROM "Slot" s
                  WHERE s.id = ${parentSlot?.id} -- Start with the current slot
                  UNION ALL
                  SELECT p.*
                  FROM "Slot" p
                  INNER JOIN parent c ON p.id = c."parentId" -- Traverse upwards through the hierarchy
                  WHERE c."parentId" IS NOT NULL
              )
              SELECT *
              FROM parent
              ORDER BY id ASC -- Ensure the first parent comes first
              LIMIT 1; -- Fetch only the first parent
`;

        const grandParent: any = await db.$queryRawUnsafe(query);
        if (grandParent && grandParent?.length > 0) {
          formattedParentSlots.push({
            ...parentSlot,
            grandParentSlot: grandParent[0].id,
            grandParentAddTimeStart: grandParent[0].addTimeStart,
            grandParentAddTimeEnd: grandParent[0].addTimeEnd,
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

      const { statsResult } = await slotsFormation({
        parentSlots: formattedParentSlots,
        startDate,
        endDate,
        slotTypes: undefined,
        statuses: undefined,
        teachers: selectedTea,
        stats,
        filterTotalStats,
        multipleTimeRows: undefined,
        selectedTimezone,
        students: undefined,
      });

      const userWithStats = {
        ...user,
        stats: statsResult.resultStats,
      };
      teachersStats.push(userWithStats);
    }
    if (teachersStats.length !== 0) {
      const formateddata = teachersStats
        ?.flatMap((teacher: any) =>
          teacher.stats.map((session: any) => {
            const teacherName = `${teacher?.Teacher.firstName} ${teacher?.Teacher.lastName}`;

            return {
              Teacher: teacherName,
              SessionType: session.sessionType.includes("_")
                ? session.sessionType.replace(/_/g, " ")
                : session.sessionType,
              Scheduled: session.scheduled || "-",
              Complete: session.complete || "-",
              ["Teacher No Show"]: session.teacher_no_show || "-",
              ["Student No Show"]: session.student_no_show || "-",
              Incomplete: session.incomplete || "-",
              Unavailable: session.unavailable || "-",
              Free: session.free || "-",
              Total: session.total || "-",
            };
          })
        )
        .filter(Boolean); // Filter out the null values

      // Convert the users data to CSV
      const json2csvParser = new Parser();
      const csv = json2csvParser.parse(formateddata);

      // Set headers to inform the browser to download the file
      res.header("Content-Type", "text/csv");
      res.attachment("teacher-stats.csv");

      return res.status(200).send(csv);
    } else {
      return res
        .status(400)
        .json({ message: "Your keyword tracking is empty!" });
    }
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const demoReport = async (req: Request, res: Response) => {
  try {
    const {
      startDate: sDate,
      endDate: eDate,
      teacherId,
      studentId,
      selectedTimezone,
      isWorkingHours,
      ignoreArchivedUsers = "true",
      creatorId,
    } = req.query as any;
    const skip = (req?.query?.skip && +req.query.skip) || 0;
    const take = (req?.query?.take && +req.query.take) || 10;

    let startDate: any = sDate;
    let endDate: any = eDate;

    if (isWorkingHours === "true") {
      console.log("sDate====>>>", sDate, eDate);
      const stPkt = moment(sDate).tz("Asia/Karachi").set("hours", 15).format();
      const enDate = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("date");
      const enMonth = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("month");
      const enYear = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("year");
      const etPkt = moment(stPkt)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .set("date", enDate)
        .set("month", enMonth)
        .set("year", enYear)
        .format();
      startDate = moment(stPkt).tz(selectedTimezone).utc().format();
      endDate = moment(etPkt).tz(selectedTimezone).utc().format();
      console.log("startDate inner UTC ===>>>", startDate, endDate);
    }

    if (!startDate || !endDate) {
      return res
        .status(400)
        .json({ message: `"startDate and endDate" are required!` });
    }

    if (teacherId) {
      const teacher = await db.user.findFirst({
        where: { id: +teacherId, deleted: false, role: UserRole.TEACHER },
      });
      if (!teacher) {
        return res.status(400).json({ message: "Teacher not found!" });
      }
    }

    if (studentId) {
      const student = await db.user.findFirst({
        where: { id: +studentId, deleted: false, role: UserRole.STUDENT },
      });
      if (!student) {
        return res.status(400).json({ message: "Student not found!" });
      }
    }

    const count = await db.slot.count({
      where: {
        deleted: false,
        slotType: SlotType.DEMO,
        addTimeStart: {
          gte: startDate,
          lte: endDate,
        },
        User: {
          some: {
            role: UserRole.TEACHER,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
          },
        },
        ...(teacherId
          ? {
              User: {
                some: {
                  id: +teacherId,
                },
              },
            }
          : {}),
        ...(studentId
          ? {
              User: {
                some: {
                  id: +studentId,
                },
              },
            }
          : {}),
        ...(creatorId
          ? {
              History: {
                some: {
                  action: "SLOT_CREATED",
                  deleted: false,
                  userId: +creatorId,
                },
              },
            }
          : {}),
      },
    });

    // demos
    const demos = await db.slot.findMany({
      where: {
        deleted: false,
        slotType: SlotType.DEMO,
        addTimeStart: {
          gte: startDate,
          lte: endDate,
        },
        User: {
          some: {
            role: UserRole.TEACHER,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
          },
        },
        ...(teacherId
          ? {
              User: {
                some: {
                  id: +teacherId,
                },
              },
            }
          : {}),
        ...(studentId
          ? {
              User: {
                some: {
                  id: +studentId,
                },
              },
            }
          : {}),
        ...(creatorId
          ? {
              History: {
                some: {
                  action: "SLOT_CREATED",
                  deleted: false,
                  userId: +creatorId,
                },
              },
            }
          : {}),
      },
      select: {
        id: true,
        addTimeStart: true,
        addTimeEnd: true,
        converted: true,
        status: true,
        User: {
          select: {
            role: true,
            Teacher: {
              select: {
                firstName: true,
                lastName: true,
                User: { select: { username: true } },
              },
            },
            Student: {
              select: {
                firstName: true,
                lastName: true,
                guardianName: true,
                User: { select: { username: true } },
              },
            },
          },
        },
        History: {
          where: {
            action: "SLOT_CREATED",
            deleted: false,
          },
          select: {
            User: {
              select: {
                role: true,
                username: true,
                Admin: true,
                Agent: true,
                Hr: true,
                MainScheduler: true,
                Scheduler: true,
              },
            },
          },
        },
        notes: true,
      },
      skip,
      take,
    });

    const data = demos.map((demo: any) => ({
      id: demo?.id,
      addTimeStart: demo?.addTimeStart,
      addTimeEnd: demo?.addTimeEnd,
      Teacher: demo?.User?.find((user: any) => user?.role === UserRole.TEACHER),
      Student: demo?.User?.find((user: any) => user?.role === UserRole.STUDENT),
      ...(demo?.History?.length !== 0
        ? {
            Creator: {
              role: demo?.History[0]?.User?.role,
              ...sendingFirstLastName({ user: demo?.History[0]?.User }),
            },
          }
        : { Creator: null }),
      notes: demo?.notes,
      status: demo?.converted ? true : false,
      slotStatus: demo?.status,
    }));

    return res.status(200).json({ demo: data, count });
  } catch (error) {
    console.log("error in demoReport===>>", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const demoReportCsv = async (req: Request, res: Response) => {
  try {
    const {
      startDate: sDate,
      endDate: eDate,
      teacherId,
      studentId,
      selectedTimezone,
      isWorkingHours,
      ignoreArchivedUsers = "true",
    } = req.query as any;

    let startDate: any = sDate;
    let endDate: any = eDate;

    if (isWorkingHours === "true") {
      console.log("sDate====>>>", sDate, eDate);
      const stPkt = moment(sDate).tz("Asia/Karachi").set("hours", 15).format();
      const enDate = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("date");
      const enMonth = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("month");
      const enYear = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("year");
      const etPkt = moment(stPkt)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .set("date", enDate)
        .set("month", enMonth)
        .set("year", enYear)
        .format();
      startDate = moment(stPkt).tz(selectedTimezone).utc().format();
      endDate = moment(etPkt).tz(selectedTimezone).utc().format();
      console.log("startDate inner UTC ===>>>", startDate, endDate);
    }

    if (!startDate || !endDate) {
      return res
        .status(400)
        .json({ message: `"startDate and endDate" are required!` });
    }

    if (teacherId && teacherId !== "null") {
      const teacher = await db.user.findFirst({
        where: { id: +teacherId, deleted: false, role: UserRole.TEACHER },
      });
      if (!teacher) {
        return res.status(400).json({ message: "Teacher not found!" });
      }
    }

    if (studentId && studentId !== "null") {
      const student = await db.user.findFirst({
        where: { id: +studentId, deleted: false, role: UserRole.STUDENT },
      });
      if (!student) {
        return res.status(400).json({ message: "Student not found!" });
      }
    }

    const demos = await db.slot.findMany({
      where: {
        deleted: false,
        slotType: SlotType.DEMO,
        addTimeStart: {
          gte: startDate,
          lte: endDate,
        },
        User: {
          some: {
            role: UserRole.TEACHER,
            ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
          },
        },
        ...(teacherId && teacherId !== "null"
          ? {
              User: {
                some: {
                  id: +teacherId,
                },
              },
            }
          : {}),
        ...(studentId && studentId !== "null"
          ? {
              User: {
                some: {
                  id: +studentId,
                },
              },
            }
          : {}),
      },
      select: {
        id: true,
        addTimeStart: true,
        converted: true,
        User: {
          select: {
            role: true,
            Teacher: {
              select: {
                firstName: true,
                lastName: true,
                User: { select: { username: true } },
              },
            },
            Student: {
              select: {
                firstName: true,
                lastName: true,
                User: { select: { username: true } },
              },
            },
          },
        },
        History: {
          where: {
            action: "SLOT_CREATED",
            deleted: false,
          },
          select: {
            User: {
              select: {
                role: true,
                username: true,
                Admin: true,
                Agent: true,
                Hr: true,
                MainScheduler: true,
                Scheduler: true,
              },
            },
          },
        },
        notes: true,
      },
    });

    const data = demos?.map((demo: any) => ({
      Teacher: `${
        demo?.User?.find((user: any) => user?.role === UserRole.TEACHER)
          ?.Teacher?.firstName
      }-${
        demo?.User?.find((user: any) => user?.role === UserRole.TEACHER)
          ?.Teacher?.lastName
      }`,
      Student: `${
        demo?.User?.find((user: any) => user?.role === UserRole.STUDENT)
          ?.Student?.firstName
      }-${
        demo?.User?.find((user: any) => user?.role === UserRole.STUDENT)
          ?.Student?.lastName
      }`,
      ...(demo?.History?.length !== 0
        ? {
            Creator: `${demo?.History[0]?.User?.Admin.firstName}-${demo?.History[0]?.User?.Admin.lastName}`,
          }
        : { Creator: null }),
      notes: demo?.notes ? demo?.notes : "-",
      status: demo?.converted ? true : false,
    }));
    if (data.length !== 0) {
      // Convert the users data to CSV
      const json2csvParser = new Parser();
      const csv = json2csvParser.parse(data);

      // Set headers to inform the browser to download the file
      res.header("Content-Type", "text/csv");
      res.attachment("demo-report.csv");

      return res.status(200).send(csv);
    } else {
      return res
        .status(400)
        .json({ message: "Your keyword tracking is empty!" });
    }
  } catch (error) {
    console.log("error in demoReport Csv===>>", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const teacherPerformance = async (req: Request, res: Response) => {
  try {
    const {
      startDate: sDate,
      endDate: eDate,
      teacherId,
      selectedTimezone,
      isWorkingHours,
      // ignoreArchivedUsers = 'true',
    } = req.query as any;

    if (!sDate || !eDate || !selectedTimezone || !teacherId) {
      return res.status(400).json({
        message: `"startDate, endDate and selectedTimezone" are required!`,
      });
    }

    let startDate: any = sDate;
    let endDate: any = eDate;

    console.log("endDate===>>>>", endDate);

    if (isWorkingHours === "true") {
      console.log("sDate====>>>", sDate, eDate);
      const stPkt = moment(sDate).tz("Asia/Karachi").set("hours", 15).format();
      const enDate = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("date");
      const enMonth = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("month");
      const enYear = moment(eDate)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .get("year");
      const etPkt = moment(stPkt)
        .tz("Asia/Karachi")
        .add(16, "hours")
        .set("date", enDate)
        .set("month", enMonth)
        .set("year", enYear)
        .format();
      startDate = moment(stPkt).tz(selectedTimezone).utc().format();
      endDate = moment(etPkt).tz(selectedTimezone).utc().format();
      // console.log('startDate inner UTC ===>>>', startDate, endDate);
    }

    // check teacher exists with this id
    const teacherExists = await db.user.findFirst({
      where: {
        id: +teacherId,
        deleted: false,
        role: UserRole.TEACHER,
        // ...(ignoreArchivedUsers === 'true' ? { archived: false } : {}),
      },
    });

    if (!teacherExists) {
      return res.status(400).json({ message: "Teacher not found!" });
    }

    const quitDetails = await db.quitDetails.findMany({
      where: {
        deleted: false,
        Teacher: { User: { id: +teacherId } },
        Slot: {
          deleted: false,
          slotType: SlotType.REGULAR,
          OR: [
            {
              isParent: true,
              repeat: { not: "no-repeat" },
              addTimeStart: {
                lte: endDate,
              },
            },
            {
              isParent: false,
              repeat: "no-repeat",
              parentId: null,
              // dont add below ristriction (data will be incorrect)
              // addTimeStart: {
              //   gte: startDate,
              //   lte: endDate,
              // },
            },
          ],
        },
      },
      select: {
        id: true,
        reason: true,
        quitDate: true,
        Student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            User: {
              select: {
                username: true,
              },
            },
          },
        },
        Teacher: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            User: {
              select: {
                username: true,
              },
            },
          },
        },
        TransferTo: {
          select: {
            firstName: true,
            lastName: true,
            User: {
              select: {
                username: true,
              },
            },
          },
        },
        Slot: {
          select: {
            addTimeStart: true,
            repeat: true,
            rRuleEnd: true,
            isParent: true,
            timezone: true,
            Children: true,
            Course: {
              select: {
                id: true,
                title: true,
              },
            },
            User: {
              select: {
                Teacher: true,
              },
            },
          },
        },
      },
      // skip,
      // take,
    });

    console.log("quitDetails===>>>", quitDetails?.length);
    // set for the uniqueness of the entries
    const uniqueCombinationsSet = new Set();
    let result: any = [];
    let teacherReported: any = [];
    for (const detail of quitDetails) {
      const slot = detail.Slot;
      // if slot is repeatable then go for rRule
      if (detail.Slot.isParent && detail.Slot.repeat !== "no-repeat") {
        // go for rRule
        const { shouldSlotAdd } = isOccLieInGivenDate({
          slot,
          endDate,
          startDate,
          selectedTimezone,
        });

        if (shouldSlotAdd) {
          addSlotIfEntryUnique({
            courseId: slot?.Course?.id,
            detail,
            result,
            teacherReported,
            uniqueCombinationsSet,
          });
        } else {
          // if not then find other slots for these users and for same course
          const tId = detail?.Teacher?.id;
          const sId = detail?.Student?.id;
          const courseId = slot?.Course?.id;

          if (tId && sId && courseId) {
            // find slots for these users with same course
            const remainingSlots = await db.slot.findMany({
              where: {
                deleted: false,
                slotType: SlotType.REGULAR,
                AND: [
                  {
                    User: {
                      some: {
                        Teacher: {
                          id: +tId,
                        },
                      },
                    },
                  },
                  {
                    User: {
                      some: {
                        Student: {
                          id: +sId,
                        },
                      },
                    },
                  },
                ],
                Course: {
                  id: +courseId,
                },
                OR: [
                  {
                    isParent: true,
                    repeat: { not: "no-repeat" },
                    addTimeStart: {
                      lte: endDate,
                    },
                  },
                  {
                    isParent: false,
                    repeat: "no-repeat",
                    parentId: null,
                    addTimeStart: {
                      gte: startDate,
                      lte: endDate,
                    },
                  },
                ],
              },
              select: {
                addTimeStart: true,
                repeat: true,
                rRuleEnd: true,
                isParent: true,
                timezone: true,
                Children: true,
                User: {
                  include: {
                    Teacher: true,
                    Student: true,
                  },
                },
                Course: {
                  select: {
                    id: true,
                    title: true,
                  },
                },
              },
            });

            if (remainingSlots.length !== 0) {
              for (const [index, remSlot] of remainingSlots.entries()) {
                // if slot is repeatable then go for rRule
                if (remSlot.isParent && remSlot.repeat !== "no-repeat") {
                  // go for rRule
                  const { shouldSlotAdd } = isOccLieInGivenDate({
                    slot: remSlot,
                    endDate,
                    startDate,
                    selectedTimezone,
                  });

                  if (shouldSlotAdd) {
                    addSlotIfEntryUnique({
                      courseId: remSlot?.Course?.id,
                      detail,
                      result,
                      teacherReported,
                      uniqueCombinationsSet,
                    });
                  }
                } else {
                  //if slot is not repeatbable then check whether it lies under start and end date
                  if (
                    moment(remSlot.addTimeStart)
                      .utc()
                      .isBetween(moment(startDate).utc(), moment(endDate).utc())
                  ) {
                    addSlotIfEntryUnique({
                      courseId: remSlot?.Course?.id,
                      detail,
                      result,
                      teacherReported,
                      uniqueCombinationsSet,
                    });
                  }
                }
              }
            }
          }
        }
      } else {
        // if slot is not repeat then check whether it lies in between start and end Date
        if (
          moment(moment(slot.addTimeStart).utc()).isBetween(
            moment(startDate).utc(),
            moment(endDate).utc()
          )
        ) {
          addSlotIfEntryUnique({
            courseId: slot?.Course?.id,
            detail,
            result,
            teacherReported,
            uniqueCombinationsSet,
          });
        } else {
          // if not then find other slots for these same users and course
          const tId = detail?.Teacher?.id;
          const sId = detail?.Student?.id;
          const courseId = slot?.Course?.id;

          if (tId && sId && courseId) {
            const remainingSlots = await db.slot.findMany({
              where: {
                deleted: false,
                slotType: SlotType.REGULAR,
                AND: [
                  {
                    User: {
                      some: {
                        Teacher: {
                          id: +tId,
                        },
                      },
                    },
                  },
                  {
                    User: {
                      some: {
                        Student: {
                          id: +sId,
                        },
                      },
                    },
                  },
                ],
                Course: {
                  id: +courseId,
                },
                OR: [
                  {
                    isParent: true,
                    repeat: { not: "no-repeat" },
                    addTimeStart: {
                      lte: endDate,
                    },
                  },
                  {
                    isParent: false,
                    repeat: "no-repeat",
                    parentId: null,
                    addTimeStart: {
                      gte: startDate,
                      lte: endDate,
                    },
                  },
                ],
              },
              select: {
                addTimeStart: true,
                repeat: true,
                rRuleEnd: true,
                isParent: true,
                timezone: true,
                Children: true,
                User: {
                  include: {
                    Teacher: true,
                    Student: true,
                  },
                },
                Course: {
                  select: {
                    id: true,
                    title: true,
                  },
                },
              },
            });

            if (remainingSlots.length !== 0) {
              for (const [index, remSlot] of remainingSlots.entries()) {
                // if repeat able then go for rRule
                if (remSlot.isParent && remSlot.repeat !== "no-repeat") {
                  // go for rRule
                  const { shouldSlotAdd } = isOccLieInGivenDate({
                    slot: remSlot,
                    endDate,
                    startDate,
                    selectedTimezone,
                  });

                  if (shouldSlotAdd) {
                    addSlotIfEntryUnique({
                      courseId: remSlot?.Course?.id,
                      detail,
                      result,
                      teacherReported,
                      uniqueCombinationsSet,
                    });
                  }
                } else {
                  // else check whether slots exists in between startDate and endDate
                  if (
                    moment(remSlot.addTimeStart)
                      .utc()
                      .isBetween(moment(startDate).utc(), moment(endDate).utc())
                  ) {
                    addSlotIfEntryUnique({
                      courseId: remSlot?.Course?.id,
                      detail,
                      result,
                      teacherReported,
                      uniqueCombinationsSet,
                    });
                  }
                }
              }
            }
          }
        }
      }
    }

    const tempDetials = quitDetails.map((dt: any) => {
      delete dt.Slot.Children;
      return dt;
    });

    return res.status(200).json({
      count: result?.length,
      teacherReported,
      result,
      quitDetails: tempDetials,
    });
  } catch (error) {
    console.log("error in teacher Performance===>>>", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

export {
  getSalaryReports,
  getTeacherStats,
  downloadSalaryReports,
  teacherPerformance,
  teacherStatsCsv,
  demoReport,
  demoReportCsv,
};
