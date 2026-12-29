import { Request, Response } from "express";
import { SlotType } from "@prisma/client";
import db from "../../db";
import moment from "moment-timezone";
import { RRule, RRuleSet } from "rrule";
import {
  adjustDate,
  getCourseProgress,
} from "../../utils/slot/upcomming.slot.utils";
import { slotDateDstReverseResult } from "../../utils/slot/delete.slot.utils";
import { weekdaysArrayForSummAndCal } from "../../utils/slot/slot.utils";
import { getSlots, slotsFormation } from "../../utils/summary/summary.utils";
import { upcommingSessionDetails } from "../../utils/session/upcomming.utils";

const upcomingSlots = async (req: Request, res: Response) => {
  try {
    const userId = req?.params?.userId;
    const viewAll = req?.params?.viewAll || false;
    const timezone: any = req?.query?.timezone || "Asia/Karachi";
    let startDate = moment().utc().tz(timezone).startOf("day").toDate();
    let currentSlotTimeStart = moment().utc().startOf("day");
    const formattedDate = moment(currentSlotTimeStart).format("YYYY-MM-DD");
    let endDate = moment().utc().tz(timezone).endOf("day").toDate();

    if (!userId) {
      return res.status(400).json({ message: "User id is required!" });
    }

    const user = await db.user.findFirst({
      where: { id: +userId, deleted: false },
      select: {
        Slot: {
          where: {
            OR: [
              {
                AND: [
                  {
                    repeat: { not: "no-repeat" },
                  },
                  {
                    addDate: {
                      lte: endDate,
                    },
                  },
                  {
                    NOT: [
                      { slotType: SlotType.LEAVE },
                      { slotType: SlotType.BREAK },
                      { slotType: SlotType.NOT_AVAILABLE },
                      { slotType: SlotType.TEACHER_ON_LEAVE },
                      { slotType: SlotType.STUDENT_ON_LEAVE },
                    ],
                  },
                ],
              },
              {
                AND: [
                  {
                    repeat: "no-repeat",
                  },
                  {
                    parentId: null,
                  },
                  {
                    addTimeStart: {
                      gte: startDate,
                      lte: endDate,
                    },
                  },
                  {
                    NOT: [
                      { slotType: SlotType.LEAVE },
                      { slotType: SlotType.BREAK },
                      { slotType: SlotType.NOT_AVAILABLE },
                      { slotType: SlotType.TEACHER_ON_LEAVE },
                      { slotType: SlotType.STUDENT_ON_LEAVE },
                    ],
                  },
                ],
              },
            ],
            deleted: false,
          },
          select: {
            id: true,
            addDate: true,
            addTimeStart: true,
            addTimeEnd: true,
            status: true,
            slotType: true,
            repeat: true,
            Course: true,
            timezone: true,
            rRuleEnd: true,
            Children: {
              where: { deleted: false },
              include: {
                LessonAttempt: {
                  where: { deleted: false },
                  select: {
                    id: true,
                    Unit: { select: { id: true, title: true } },
                    Lesson: { select: { id: true, title: true } },
                    courseEnrollmentId: true,
                  },
                },
              },
            },
            LessonAttempt: {
              where: { deleted: false },
              select: {
                id: true,
                Unit: { select: { id: true, title: true } },
                Lesson: { select: { id: true, title: true } },
                courseEnrollmentId: true,
              },
            },
            User: {
              select: {
                id: true,
                username: true,
                email: true,
                role: true,
                Hr: {
                  select: { id: true, firstName: true, lastName: true },
                },
                MainScheduler: {
                  select: { id: true, firstName: true, lastName: true },
                },
                Scheduler: {
                  select: { id: true, firstName: true, lastName: true },
                },
                Admin: {
                  select: { id: true, firstName: true, lastName: true },
                },
                Student: {
                  select: { id: true, firstName: true, lastName: true },
                },
                Teacher: {
                  select: { id: true, firstName: true, lastName: true },
                },
              },
            },
          },
          orderBy: { addTimeEnd: "asc" },
        },
      },
    });

    const upcomingSlots = [];
    if (user && user?.Slot?.length > 0)
      for (const slot of user?.Slot) {
        let slotDate;
        const LessonAttempt: any = slot?.LessonAttempt;
        if (slot.repeat !== "no-repeat") {
          const rruleSet = new RRuleSet();
          let freq;
          if (slot.repeat === "Weekly") {
            freq = RRule.WEEKLY;
          } else if (slot.repeat === "Yearly") {
            freq = RRule.YEARLY;
          } else if (slot.repeat === "Monthly") {
            freq = RRule.MONTHLY;
          } else if (slot.repeat === "Daily") {
            freq = RRule.DAILY;
          }

          if (slot.repeat !== "no-repeat") {
            const query = `
                    WITH RECURSIVE parent AS (
                        SELECT s.*
                        FROM "Slot" s
                        WHERE s.id = ${slot?.id} -- Start with the current slot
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
              slot.addTimeStart = grandParent[0].addTimeStart;
              slot.addTimeEnd = grandParent[0].addTimeEnd;
            }
          }

          startDate = slotDateDstReverseResult({
            parentSlotDate: slot.addTimeStart,
            slotDate: startDate,
            timezone: slot.timezone,
          });

          endDate = slotDateDstReverseResult({
            parentSlotDate: slot.addTimeStart,
            slotDate: endDate,
            timezone: slot.timezone,
          });

          // Add a rule to repeat
          const rRule = slot?.rRuleEnd ? slot?.rRuleEnd : endDate;
          rruleSet.rrule(
            new RRule({
              freq,
              // dtstart: new Date(slot?.addTimeStart),
              dtstart: moment(slot?.addTimeStart)
                .tz(slot.timezone)
                .utc()
                .toDate(),
              byweekday:
                freq === RRule.DAILY
                  ? weekdaysArrayForSummAndCal({
                      slotFullTime: slot.addTimeStart,
                      slotTimezone: slot.timezone,
                      userTimezone: timezone,
                      currentSlotTimeStart,
                      eventStartDate: formattedDate,
                    })
                  : undefined,
              until: rRule ? rRule : undefined,
            }),
          );
          // if there are then check for those to get the upcomming slot
          if (slot?.Children?.length > 0) {
            const excludeDates = slot?.Children?.map(
              (child: any) => child?.addTimeStart,
            );
            excludeDates?.forEach((date: string) => {
              const dateExclude = moment(date).utc().toDate();
              rruleSet?.exdate(dateExclude);
            });
          }
          const occurrences = rruleSet
            .all()
            .map((date: any) => moment(date).format());
          const lastOccurrence = occurrences[occurrences?.length - 1];

          const isTodaySlotStart = lastOccurrence
            ? moment(moment(lastOccurrence).tz(timezone).utc().format())
                .tz(slot.timezone)
                .utc()
                .isSameOrAfter(startDate)
            : moment(slot.addTimeStart).utc().isSameOrAfter(startDate);

          const isTodaySlotEnd = lastOccurrence
            ? moment(lastOccurrence).utc().isSameOrBefore(endDate)
            : moment(slot.addTimeStart).utc().isSameOrBefore(endDate);

          if (!lastOccurrence && isTodaySlotEnd && isTodaySlotStart) {
            slotDate = slot.addTimeStart;
          } else if (lastOccurrence && isTodaySlotEnd && isTodaySlotStart) {
            slotDate = lastOccurrence;
          }
        } else {
          slotDate = slot.addTimeStart;
        }
        // if there are existing date of slot then add that slot for upcomming slot

        if (slotDate) {
          const upcomingDate = moment(slotDate)
            .tz(slot?.timezone)
            .utc()
            .format();
          let addTimeStart: any;
          let addTimeEnd: any = adjustDate({
            addDateEnd: slot.addTimeEnd,
            addDateStart: slot.addTimeStart,
            date: upcomingDate,
            timezone: slot.timezone,
          });

          addTimeStart = slotDateDstReverseResult({
            parentSlotDate: slot.addTimeStart,
            slotDate: upcomingDate,
            timezone: slot.timezone,
          });
          addTimeEnd = slotDateDstReverseResult({
            parentSlotDate: slot.addTimeEnd,
            slotDate: addTimeEnd,
            timezone: slot.timezone,
          });

          slot.addTimeStart = addTimeStart;
          slot.addTimeEnd = addTimeEnd;
          let progress: any;
          if (slot?.Course?.id && slot?.LessonAttempt?.length > 0) {
            progress = await getCourseProgress({
              courseId: slot.Course.id,
              lessonId: LessonAttempt[0]?.Lesson?.id,
              unitId: LessonAttempt[0]?.Unit?.id,
              users: slot.User,
            });
          }
          const upcomingSlot: any = { ...slot, upcomingDate, progress };
          delete upcomingSlot?.Children;
          upcomingSlots?.push(upcomingSlot);
        }
      }
    let newSlots: any = [];
    if (viewAll === false) {
      upcomingSlots?.filter((slot) => {
        if (
          moment(slot?.addTimeEnd)?.tz(timezone)?.isSameOrAfter() &&
          newSlots?.length < 3
        ) {
          newSlots?.push(slot);
        }
      });
    }

    return res.status(200).json({
      upcomingSlots: viewAll === false ? newSlots.slice(0, 3) : upcomingSlots,
    });
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error" });
  }
};

const initialStats: any[] = [
  {
    key: 1,
    sessionType: "REGULAR",
  },
  {
    key: 2,
    sessionType: "DEMO",
  },
  {
    key: 3,
    sessionType: "COVER_UP",
  },
  {
    key: 4,
    sessionType: "TRAINING",
  },
  {
    key: 5,
    sessionType: "INTERVIEW",
  },
  {
    key: 6,
    sessionType: "MEETING",
  },
];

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
];

const upcommingSessions = async (req: Request, res: Response) => {
  try {
    let selectedTeacher = req?.params?.userId
      ? +req?.params?.userId
      : undefined;
    // const user = await db.user.findFirst({ where: { id: +userId } });
    const viewAll = req?.params?.viewAll || false;
    const timezone: any = req?.query?.timezone;
    let startDate = moment()
      .utc()
      .tz(timezone)
      .subtract(30, "minutes")
      .toISOString();
    let endDate = moment().utc().tz(timezone).add(24, "hours").toISOString();
    if (!selectedTeacher) {
      return res.status(400).json({ message: "Teacher id is required!" });
    }

    const slotTypes = [
      "REGULAR",
      "COVER_UP",
      "DEMO",
      "TRAINING",
      "BREAK",
      "MEETING",
      "INTERVIEW",
    ];
    const statuses = ["SCHEDULED", "COMPLETE"];
    const ignoreArchivedUsers = "true";

    const stats = initialStats;
    const filterTotalStats = initialFilterStats;

    // if slotType is FREE and some other status is comming then donot return any slot

    const {
      parentSlots,
      teachers: selectedTea,
      students: selectedStu,
    }: any = await getSlots({
      startDate,
      endDate,
      teachers: [selectedTeacher],
      slotTypes, // disclude FREE from the list
      statuses: statuses,
      multipleTimeRows: [],
      ignoreArchivedUsers,
    });

    const formattedParentSlots: any = [];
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

    // console.log(
    //   "formattedParentSlots <<<<<---->>>>>>---->>>",
    //   formattedParentSlots,
    // );

    const { combinedSlots } = await slotsFormation({
      parentSlots: formattedParentSlots,
      startDate,
      endDate,
      slotTypes,
      statuses: ["SCHEDULED", "COMPLETE"],
      teachers: selectedTea,
      stats,
      filterTotalStats,
      multipleTimeRows: [],
      selectedTimezone: timezone,
      students: selectedStu,
    });

    // console.log("combinedSlots---->>>>", combinedSlots);

    let newSlots: any = [];
    if (viewAll === false) {
      const sortedSlots = combinedSlots.sort((a: any, b: any) => {
        return (
          moment(a.slotStartTime).tz(timezone).valueOf() -
          moment(b.slotStartTime).tz(timezone).valueOf()
        );
      });
      for (const slot of sortedSlots) {
        const courseId: any = slot?.courses?.id;
        const demoCourseId: any = slot?.demoCourse?.id;
        const mushafId: any = slot?.mushafCourse?.id;

        if (
          moment(slot?.slotEndTime)?.tz(timezone)?.isSameOrAfter(startDate) &&
          newSlots?.length < 3
        ) {
          const upcommingSlot = await upcommingSessionDetails({
            slot,
            courseId,
            demoCourseId,
            mushafId,
          });
          newSlots.push(upcommingSlot);
        }
      }
    } else {
      for (const slot of combinedSlots) {
        const courseId: any = slot?.courses?.id;
        const demoCourseId: any = slot?.demoCourse?.id;
        const mushafId: any = slot?.mushafCourse?.id;
        if (moment(slot.slotStartTime).tz(timezone).isSameOrAfter()) {
          const upcommingSlot = await upcommingSessionDetails({
            slot,
            courseId,
            demoCourseId,
            mushafId,
          });
          newSlots.push(upcommingSlot);
        }
      }
    }

    return res.status(200).json({
      upcomingSlots: viewAll === false ? newSlots : upcomingSlots,
    });
  } catch (error) {
    console.log("error in getting slots ===>>>", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

export { upcomingSlots, upcommingSessions };
