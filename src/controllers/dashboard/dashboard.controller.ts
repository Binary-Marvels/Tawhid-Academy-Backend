import { Request, Response } from "express";
import db from "../../db";
import Redis from "ioredis";
import dayjs from "dayjs";
import { SlotStatus, SlotType, UserRole } from "@prisma/client";
import { stats } from "../../utils/dashboard/dashboard.utils";
import moment from "moment-timezone";
// import slotsFormation from '../../utils/dashboard/dashboard-filters';
import { getSlots, slotsFormation } from "../../utils/summary/summary.utils";

// Create an ioredis client
const redisClient = new Redis({
  host: "localhost", // Redis server hostname
  port: 6379, // Redis server port
});

const initialFilterStats = [
  {
    id: 1,
    title: "Regular",
    machingTag: "REGULAR",
    sameKey: "REGULAR",
    number: 0,
    color: "#cc7429",
    type: "slot",
    isDashboard: true,
  },
  {
    id: 2,
    title: "Demo",
    machingTag: "DEMO",
    sameKey: "DEMO",
    number: 0,
    color: "#29cc39",
    type: "slot",
    isDashboard: true,
  },
  {
    id: 3,
    title: "Cover Up",
    machingTag: "COVER_UP",
    sameKey: "COVER_UP",
    number: 0,
    color: "#005C53",
    type: "slot",
    isDashboard: true,
  },
  {
    id: 14,
    title: "Student On Leave",
    machingTag: "STUDENT_ON_LEAVE",
    sameKey: "STUDENT_ON_LEAVE",
    number: 0,
    color: "#000000",
    type: "slot",
    isDashboard: false,
  },
  {
    id: 4,
    title: "Training",
    machingTag: "TRAINING",
    sameKey: "TRAINING",
    number: 0,
    color: "#D6D58E",
    type: "slot",
    isDashboard: false,
  },
  {
    id: 5,
    title: "Interview",
    machingTag: "INTERVIEW",
    sameKey: "INTERVIEW",
    number: 0,
    color: "#0FC2C0 ",
    type: "slot",
    isDashboard: false,
  },
  {
    id: 6,
    title: "Meeting",
    machingTag: "MEETING",
    sameKey: "MEETING",
    number: 0,
    color: "#A6BC09",
    type: "slot",
    isDashboard: false,
  },
  {
    id: 7,
    title: "Scheduled",
    machingTag: "scheduled",
    sameKey: "SCHEDULED",
    mainTitle: "TOTAL",
    number: 0,
    color: "#0755ba",
    type: "status",
    isDashboard: true,
  },
  {
    id: 8,
    title: "Complete",
    machingTag: "complete",
    sameKey: "COMPLETE",
    mainTitle: "TOTAL",
    number: 0,
    color: "#D363FF",
    type: "status",
    isDashboard: true,
  },
  {
    id: 9,
    title: "Student NS",
    machingTag: "student_no_show",
    sameKey: "STUDENT_NO_SHOW",
    mainTitle: "TOTAL",
    number: 0,
    color: "#506266",
    type: "status",
    isDashboard: false,
  },
  {
    id: 10,
    title: "Teacher NS",
    machingTag: "teacher_no_show",
    sameKey: "TEACHER_NO_SHOW",
    mainTitle: "TOTAL",
    number: 0,
    color: "#A60303",
    type: "status",
    isDashboard: false,
  },
  {
    id: 11,
    title: "Incomplete",
    machingTag: "incomplete",
    sameKey: "INCOMPLETE",
    mainTitle: "TOTAL",
    number: 0,
    color: "#F28705",
    type: "status",
    isDashboard: true,
  },
  {
    id: 12,
    title: "Unavailable",
    machingTag: "unavailable",
    sameKey: "UNAVAILABLE",
    mainTitle: "TOTAL",
    number: 0,
    color: "#45214A",
    type: "status",
    isDashboard: false,
  },
  {
    id: 13,
    title: "Ramadan Break",
    machingTag: "ramadan_break",
    sameKey: "RAMADAN_BREAK",
    mainTitle: "TOTAL",
    number: 0,
    color: "rgb(209, 130, 130)",
    type: "status",
    isDashboard: false,
  },
  {
    id: 13,
    title: "Ramadan Off",
    machingTag: "ramadan_off",
    sameKey: "RAMADAN_OFF",
    mainTitle: "TOTAL",
    number: 0,
    color: "#F22E52",
    type: "status",
    isDashboard: false,
  },
];

const getCompleteSlots = async (req: Request, res: Response) => {
  try {
    const { duration, todayInUtc } = req.query as {
      duration: string;
      todayInUtc: string;
    };

    const userId = (req as any).userId;

    const user = await db.user.findFirst({
      where: { id: +userId, deleted: false },
    });

    let completeSlots: any = [];

    let startDate,
      endDate,
      commandAbbr,
      commandDuration = null;

    if (duration === "Week") {
      startDate = dayjs(todayInUtc)
        .subtract(1, "week")
        .add(1, "day")
        .startOf("day")
        .toISOString();
      endDate = dayjs(todayInUtc).endOf("day").toISOString();

      commandAbbr = "DOW";
      commandDuration = "dayOfWeek";
    } else if (duration === "Month") {
      startDate = dayjs(todayInUtc)
        .subtract(1, "month")
        .add(1, "day")
        .toISOString();
      endDate = dayjs(todayInUtc).endOf("day").toISOString(); // Until today
      commandAbbr = "DAY";
      commandDuration = "dayOfMonth";
    } else if (duration === "Year") {
      startDate = dayjs(todayInUtc)
        .subtract(1, "year")
        .add(1, "month")
        .toISOString();
      endDate = dayjs(todayInUtc).endOf("day").toISOString();
      commandAbbr = "MONTH";
      commandDuration = "monthOfYear";
    }

    // console.log('dates ==>', duration, startDate, endDate);

    // if (duration === 'Week') {
    //   startDate = dayjs(todayInUtc).startOf('week').toISOString();
    //   endDate = dayjs(todayInUtc).endOf('week').toISOString();

    //   commandAbbr = 'DOW';
    //   commandDuration = 'dayOfWeek';
    // } else if (duration === 'Month') {
    //   startDate = dayjs(todayInUtc).startOf('month').toISOString();
    //   endDate = dayjs(todayInUtc).endOf('month').toISOString();

    //   commandAbbr = 'DAY';
    //   commandDuration = 'dayOfMonth';
    // } else if (duration === 'Year') {
    //   startDate = dayjs(todayInUtc).startOf('year').toISOString();
    //   endDate = dayjs(todayInUtc).endOf('year').toISOString();
    //   commandAbbr = 'MONTH';
    //   commandDuration = 'monthOfYear';
    // }

    if (!startDate || !endDate) {
      return res.status(400).json({ message: "Duration is required!" });
    }

    // console.log("user?.role====>>>>", user?.role);

    if (
      user?.role === "ADMIN" ||
      user?.role === "MAIN_SCHEDULER" ||
      user?.role === "HR" ||
      user?.role === "AGENT" ||
      user?.role === "STUDENT" ||
      user?.role === "TEACHER"
    ) {
      const rawQuery = `
                SELECT
                  EXTRACT(${commandAbbr} FROM s."addDate") AS "${commandDuration}",
                  s."slotType",
                  COUNT(DISTINCT s."id")::INTEGER AS "slotcount"
                FROM
                  "Slot" s
                INNER JOIN (
                  SELECT DISTINCT "A", "B"
                  FROM "_SlotToUser"
                ) stu ON s."id" = stu."A"
                INNER JOIN
                  "User" u ON stu."B" = u."id"
                ${
                  user?.role === "STUDENT"
                    ? `
                INNER JOIN
                  "Student" st ON u."id" = st."userId"
                `
                    : user?.role === "TEACHER"
                    ? `
                INNER JOIN
                  "Teacher" t ON u."id" = t."userId"
                `
                    : ""
                }
                WHERE
                  s."deleted" = FALSE
                  AND s."status" = 'COMPLETE'
                  AND s."addDate" >= '${startDate}'
                  AND s."addDate" < '${endDate}'
                  AND s."slotType" IN ('REGULAR', 'DEMO', 'COVER_UP')
                  ${
                    user?.role === "STUDENT"
                      ? `AND st."userId" = ${userId}`
                      : user?.role === "TEACHER"
                      ? `AND t."userId" = ${userId}`
                      : ""
                  }
                GROUP BY
                  EXTRACT(${commandAbbr} FROM s."addDate"),
                  s."slotType"
                ORDER BY
                  EXTRACT(${commandAbbr} FROM s."addDate") ASC,
                  s."slotType" ASC;
              `;

      completeSlots = await db.$queryRawUnsafe(rawQuery);
    } else if (user?.role === "SCHEDULER") {
      const scheduler = await db.scheduler.findFirst({
        where: { deleted: false, userId: +userId },
        select: { id: true },
      });
      if (!scheduler) {
        return res.status(400).json({ message: "No scheduler found!" });
      }
      const rawQuery = `
            SELECT
            EXTRACT(${commandAbbr} FROM s."addDate") AS "${commandDuration}",
                  s."slotType",
                  COUNT(DISTINCT s."id")::INTEGER AS "slotcount"
            FROM
                "Slot" s
            INNER JOIN
                "_SlotToUser" stu ON s."id" = stu."A"
            INNER JOIN
                "User" u ON stu."B" = u."id"
            INNER JOIN
                "Teacher" t ON u."id" = t."userId"
            INNER JOIN
                "Scheduler" sch ON t."schedulerId" = sch."id"
            WHERE
                s."deleted" = FALSE
                AND s."status" = 'COMPLETE'
                AND s."addDate" >= '${startDate}'
                AND s."addDate" < '${endDate}'
                AND sch."id" = ${scheduler.id} 
	              AND u."role" = 'TEACHER'
          GROUP BY
                  EXTRACT(${commandAbbr} FROM s."addDate"),
                  s."slotType"
                ORDER BY
                  EXTRACT(${commandAbbr} FROM s."addDate") ASC,
                  s."slotType" ASC;
`;

      completeSlots = await db.$queryRawUnsafe(rawQuery);
    }
    return res.status(200).json({ completeSlots });
  } catch (error) {
    console.log("error=======>>>>>>", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const fetchSlots = async ({
  user,
  userId,
  startDate,
  endDate,
  selectedTimezone,
}: {
  user: any;
  userId: number;
  startDate: any;
  endDate: any;
  selectedTimezone: string;
}) => {
  if (user?.role === UserRole.STUDENT) {
    const students = await db.user.findMany({
      where: {
        deleted: false,
        role: UserRole.STUDENT,
        id: userId,
      },
    });
    const studentsIds = students?.map((teach) => teach.id);

    const { parentSlots, teachers: selectedTea }: any = await getSlots({
      startDate,
      endDate,
      students: studentsIds,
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
      stats: stats,
      filterTotalStats: initialFilterStats,
      multipleTimeRows: [],
      selectedTimezone,
      students: null,
    });
    return statsResult.resultFilterStats;
  } else if (user?.role === UserRole.TEACHER) {
    const teachers = await db.user.findMany({
      where: {
        deleted: false,
        role: UserRole.TEACHER,
        id: userId,
      },
    });
    const teacherIds = teachers?.map((teach) => teach.id);

    const { parentSlots, teachers: selectedTea }: any = await getSlots({
      startDate,
      endDate,
      teachers: teacherIds,
    });
    const { statsResult } = await slotsFormation({
      parentSlots: parentSlots,
      startDate,
      endDate,
      slotTypes: undefined,
      statuses: undefined,
      teachers: selectedTea,
      stats: stats,
      filterTotalStats: initialFilterStats,
      multipleTimeRows: [],
      selectedTimezone,
      students: null,
    });
    return statsResult.resultFilterStats;
  } else {
    const { parentSlots, teachers: selectedTea }: any = await getSlots({
      startDate,
      endDate,
    });

    const { statsResult } = await slotsFormation({
      parentSlots: parentSlots,
      startDate,
      endDate,
      slotTypes: undefined,
      statuses: undefined,
      teachers: selectedTea,
      stats: stats,
      filterTotalStats: initialFilterStats,
      multipleTimeRows: [],
      selectedTimezone,
      students: null,
    });
    return statsResult.resultFilterStats;
  }
};

// Helper function to generate a cache key
const generateCacheKey = ({
  startDate,
  endDate,
  selectedTimezone,
  userRole,
}: any) => {
  return userRole === UserRole.STUDENT || UserRole.TEACHER
    ? `data:sd-${startDate}:ed-${endDate}:tz-${selectedTimezone}:role-${userRole}`
    : `data:sd-${startDate}:ed-${endDate}:tz-${selectedTimezone}`;
};

const dashboardFilters = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const {
      selectedTimezone,
      startDate: sDate,
      endDate: eDate,
    } = req.query as {
      selectedTimezone: string;
      startDate: any;
      endDate: any;
    };

    if (!selectedTimezone) {
      return res.status(400).json({ message: "selectedTimezone is required!" });
    }

    let startDate: any = sDate;
    let endDate: any = eDate;

    const stPkt = moment(sDate).tz("Asia/Karachi").set("hours", 15).format();
    const enDate = moment(eDate).tz("Asia/Karachi").add(16, "hours");
    const etPkt = moment(stPkt)
      .tz("Asia/Karachi")
      .add(16, "hours")
      .set({ date: enDate.date(), month: enDate.month(), year: enDate.year() })
      .format();
    startDate = moment(stPkt).tz(selectedTimezone).utc().format();
    endDate = moment(etPkt).tz(selectedTimezone).utc().format();
    console.log("startDate inner UTC ===>>>", startDate, endDate);

    const user = await db.user.findFirst({
      where: { id: +userId, deleted: false },
      include: { Scheduler: true },
    });

    if (!user) {
      return res.status(500).json({ message: "User not exist!" });
    }

    const cacheKey = generateCacheKey({
      startDate,
      endDate,
      selectedTimezone,
      userRole: user.role,
    });

    // Check if data exists in Redis
    const data = await redisClient.get(cacheKey);

    if (data) {
      res.status(200).json({ slots: JSON.parse(data) });

      const slotsByStatus: any = await fetchSlots({
        endDate,
        startDate,
        selectedTimezone,
        user,
        userId,
      });

      redisClient.setex(cacheKey, 60, JSON.stringify(slotsByStatus));
    } else {
      const slotsByStatus: any = await fetchSlots({
        endDate,
        startDate,
        selectedTimezone,
        user,
        userId,
      });

      // donot write "return" here, I am storing data in redis after this
      res.status(200).json({ slots: slotsByStatus });
      // Store the fetched data in Redis with an expiration time of 60 seconds
      await redisClient.setex(cacheKey, 60, JSON.stringify(slotsByStatus));
    }
  } catch (error) {
    console.log("error in dashboardFilters ===>>> ", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const allPossibleStatuses = [
  SlotStatus.COMPLETE,
  SlotStatus.STUDENT_NO_SHOW,
  SlotStatus.TEACHER_NO_SHOW,
  SlotStatus.UNAVAILABLE,
  SlotStatus.INCOMPLETE,
  SlotType.DEMO,
  SlotType.COVER_UP,
];

const getDashboardStatus = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    let { startDate, endDate, teacherId } = req.query as any;

    const user = await db.user.findFirst({
      where: { id: userId, deleted: false },
      select: { id: true, role: true, Scheduler: true },
    });

    if (!user) return res.status(400).json({ message: "User not found!" });

    // ✅ Base where
    let where: any = {
      deleted: false,
      AND: [{ addDate: { gte: startDate } }, { addDate: { lte: endDate } }],
    };

    // ✅ Admin/Scheduler roles -> teacherId required
    const adminRoles: UserRole[] = [
      UserRole.ADMIN,
      UserRole.AGENT,
      UserRole.MAIN_SCHEDULER,
      UserRole.SCHEDULER,
      UserRole.HR,
    ];

    if (adminRoles.includes(user?.role)) {
      if (teacherId) {
        where.User = { some: { id: +teacherId } };
      } else {
        where.User = { some: { deleted: false } };
      }
    }

    // ✅ Teacher role logic
    else if (user.role === UserRole.TEACHER) {
      // If teacherId provided manually -> use it
      if (teacherId) {
        where.User = { some: { id: +teacherId } };
      } else {
        // Otherwise use logged-in teacher ID
        where.User = { some: { id: +userId } };
      }
    }

    // ✅ Student -> only own slots
    else if (user.role === UserRole.STUDENT) {
      where.User = { some: { id: +userId } };
    }

    // ✅ Scheduler hierarchy
    else {
      where.User = {
        some: {
          deleted: false,
          Teacher: { schedulerId: user?.Scheduler?.id },
        },
      };
    }

    // ✅ Status counts
    const statusCounts = await db.slot.groupBy({
      by: ["status"],
      where: {
        ...where,
        status: {
          in: [
            SlotStatus.COMPLETE,
            SlotStatus.STUDENT_NO_SHOW,
            SlotStatus.TEACHER_NO_SHOW,
            SlotStatus.UNAVAILABLE,
            SlotStatus.INCOMPLETE,
          ],
        },
      },
      _count: { _all: true },
    });

    // ✅ DEMO + COVER_UP counts
    const typeCounts = await db.slot.groupBy({
      by: ["slotType"],
      where: {
        ...where,
        slotType: { in: [SlotType.DEMO, SlotType.COVER_UP] },
      },
      _count: { _all: true },
    });

    // ✅ Merge into one map
    const resultMap: any = {};

    statusCounts.forEach((item) => {
      resultMap[item.status] = item._count._all;
    });

    typeCounts.forEach((item) => {
      resultMap[item.slotType] = item._count._all;
    });

    // ✅ Final UI format
    const result = allPossibleStatuses.map((label) => ({
      status: label,
      _count: { _all: resultMap[label] || 0 },
    }));

    return res.status(200).json({ allStatusCounts: result });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Something went wrong" });
  }
};

export { dashboardFilters, getCompleteSlots, getDashboardStatus };
