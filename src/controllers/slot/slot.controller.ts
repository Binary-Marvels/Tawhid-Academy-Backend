import { Request, Response } from "express";
import db from "../../db";
import {
  firstNameLastName,
  sendingFirstLastName,
  shiftTime,
  convertTimezoneNew,
  findNextOccurrence,
  weekdaysArray,
  findPreviousOccurrence,
  firstNameLastNameConvert,
  getUsersData,
  convertSlotTimes,
  extractTimeAndConvertToMins,
  convertTimeToMinsInPatches,
  convertMinutesToHours,
  utcTimeToUtcMinutes,
  findRootSlotFor,
} from "../../utils/slot/slot.utils";
import { RRule, RRuleSet } from "rrule";
import {
  LogAction,
  NotificationType,
  SlotHistoryAction,
  SlotStatus,
  SlotType,
  UserRole,
} from "@prisma/client";
import { createlogOperation } from "../../services/logOperation/logOperation";
import moment from "moment";
import { createNotification } from "../../services/notification/notification.services";

import { GreatestRRuleEnd } from "../../utils/quitDetail/quitDetail";
import { slotsInSequence } from "../../utils/slot/slots-in-sequence";
import { acquireLock, releaseLock } from "../../utils/redis/lock";

const statusColors: any = {
  SCHEDULED: {
    borderColor: "rgb(136,51,255)",
    backgroundColor: "rgba(136,51,255,0.05)",
  },
  COMPLETE: {
    borderColor: "rgb(51,97,255)",
    backgroundColor: "rgba(51,97,255,0.05)",
  },
  STUDENT_NO_SHOW: {
    borderColor: "rgb(230,46,46)",
    backgroundColor: "rgba(230,46,46, 0.05)",
  },
  TEACHER_NO_SHOW: {
    borderColor: "rgb(26,34,51)",
    backgroundColor: "rgba(26,34,51,0.05)",
  },
  INCOMPLETE: {
    borderColor: "rgb(107, 36, 12)",
    backgroundColor: "rgba(107, 36, 12,0.05)",
  },
  UNAVAILABLE: {
    borderColor: "rgb(20,204,176)",
    backgroundColor: "rgba(20,204,176,0.05)",
  },
  FREE: {
    borderColor: "rgb(250, 250, 250)",
    backgroundColor: "rgba(250, 250, 250,0.05)",
  },
  RAMADAN_BREAK: {
    borderColor: "rgb(209, 130, 130)",
    backgroundColor: "rgba(250, 250, 250,0.05)",
  },
  RAMADAN_OFF: {
    borderColor: "#F22E52",
    backgroundColor: "rgb(209, 130, 130)",
  },
};

const getSlots = async (req: Request, res: Response) => {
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
      include: {
        Teacher: {
          include: {
            UserTimeInfo: true,
          },
        },
        MainScheduler: {
          include: {
            UserTimeInfo: true,
          },
        },
        Scheduler: {
          include: {
            UserTimeInfo: true,
          },
        },
        Agent: {
          include: {
            UserTimeInfo: true,
          },
        },
        Hr: {
          include: {
            UserTimeInfo: true,
          },
        },
        Admin: {
          include: {
            UserTimeInfo: true,
          },
        },
      },
    });

    // console.log('user===>>>', user);

    let shiftTimeStart, shiftTimeEnd, timezone, UserTimeInfoArray;
    // console.log('user===>>>', user?.Teacher?.UserTimeInfo, user);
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
            addTimeStart:
              viewCalAs === "dayGridMonth"
                ? {
                    gte: moment(startDate).subtract(8, "day").utc().format(),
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
      include: {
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
          include: {
            User: {
              select: {
                id: true,
                username: true,
                role: true,
                email: true,
                Student: firstNameLastNameConvert,
                Admin: firstNameLastName,
                Agent: firstNameLastName,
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
            QuitDetails: { where: { deleted: false } },
            Course: true,
          },
        },
        QuitDetails: { where: { deleted: false } },
        Course: true,
        User: {
          select: {
            id: true,
            username: true,
            role: true,
            email: true,
            Student: firstNameLastNameConvert,
            Admin: firstNameLastName,
            Agent: firstNameLastName,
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
      },
    });

    // console.log({ parentSlots });

    const slotsFormation = parentSlots?.map((slot: any) => {
      if (slot.repeat !== "no-repeat") {
        // Create an RRuleSet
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

        if (slot.Children.length !== 0) {
          const excludeDates = slot?.Children?.map(
            (child: any) => child.addTimeStart,
          );

          excludeDates?.forEach((date: string) => {
            rruleSet?.exdate(new Date(date));
          });
        }
        // Add a rule to repeat
        rruleSet.rrule(
          new RRule({
            freq,
            dtstart: new Date(slot.addTimeStart),
            byweekday:
              freq === RRule.DAILY
                ? weekdaysArray({
                    slotFullTime: slot.addTimeStart,
                    slotTimezone: slot.timezone,
                    userTimezone,
                  })
                : undefined,
            until: slot?.rRuleEnd ? new Date(slot?.rRuleEnd) : undefined,
          }),
        );

        // console.log(
        //   'rrule all +++>>> ',
        //   rruleSet.all().map((date) => moment(date).format())
        // );

        return {
          id: slot.id,
          parentSlotId: slot?.id,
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
          rRuleEnd: slot.rRuleEnd,
          borderColor: slot.borderColor,
          backgroundColor: slot.backgroundColor,
          rrule: rruleSet.toString(),
          reason: slot.reason,
          duration: slot.duration,
          courses: slot.Course,
          addDate: slot.addDate,
          timezone: slot.timezone,
          slotStartTime: slot.addTimeStart,
          slotEndTime: slot.addTimeEnd,
          slotType: slot.slotType,
          status: slot.status,
          notes: slot?.notes,
          QuitDetails: slot?.QuitDetails,
        };
      } else {
        return {
          id: slot.id,
          parentSlotId: slot?.id,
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
          rRuleEnd: slot.rRuleEnd,
          borderColor: slot.borderColor,
          reason: slot.reason,

          QuitDetails: slot.QuitDetails,
          backgroundColor: slot.backgroundColor,
          start: slot.addTimeStart,
          end: slot.addTimeEnd,
          slotStartTime: slot.addTimeStart, //don't remove this
          slotEndTime: slot.addTimeEnd, //don't remove this
          courses: slot.Course,
          addDate: slot.addDate,
          timezone: slot.timezone,
          slotType: slot.slotType,
          status: slot.status,
          notes: slot?.notes,
        };
      }
    });

    console.log(
      "shiftTime===>>",
      convertTimezoneNew(
        shiftTimeStart,
        shiftTimeEnd,
        "UTC",
        // 'Etc/GMT',
        userTimezone,
        startDate,
        endDate,
      ),
    );

    return res.status(200).json({
      slots: slotsFormation,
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

const updateSlot = async (req: Request, res: Response) => {
  try {
    const {
      addDate,
      addTimeStart,
      addTimeEnd,
      notes,
      slotId,
      status,
      users,
      slotType,
      reason,
      timezone,
      courseId,
      converted,
      unpaidReason,
      lateMinutes,
    }: {
      addDate: string;
      addTimeStart: string;
      addTimeEnd: string;
      notes: string;
      slotId: number;
      status: SlotStatus;
      users: any;
      slotType: SlotType;
      timezone: string;
      courseId: number;
      reason?: string;
      converted?: string;
      unpaidReason?: string;
      lateMinutes?: number | null;
    } = req.body;
    const userId = (req as any)?.userId;
    const isUser = await db.user.findFirst({
      where: { id: userId, deleted: false },
      select: { id: true, username: true, role: true },
    });
    if (!isUser) {
      return res.status(400).json({ message: "User not found!" });
    }

    if (!slotId)
      return res.status(400).json({ message: "slotId is required!" });

    if (
      lateMinutes !== undefined &&
      lateMinutes !== null &&
      (!Number.isInteger(Number(lateMinutes)) || Number(lateMinutes) < 0)
    ) {
      return res.status(400).json({
        message: "lateMinutes must be a non-negative integer!",
      });
    }

    const slotInfo = await db.slot.findFirst({
      where: { deleted: false, id: +slotId },
    });

    if (!slotInfo) return res.status(400).json({ message: "Slot not found!" });

    // Normalise to a canonical instant. The raw request strings were used
    // before, so two clients sending the same moment in different formats
    // ("...T18:00:00Z" vs "...T18:00:00.000Z", or with an offset) took two
    // different locks and both proceeded.
    const toInstantKey = (value: string) => {
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime())
        ? String(value)
        : parsed.toISOString();
    };

    // Build a lock key scoped to the exact slot/time being modified
    const lockKey = slotInfo.isParent
      ? `slot-lock:${slotId}:${toInstantKey(addTimeStart)}:${toInstantKey(
          addTimeEnd,
        )}`
      : `slot-lock:${slotId}`;

    const lockValue = await acquireLock(lockKey);

    if (!lockValue) {
      return res.status(409).json({
        message:
          "This slot is currently being updated by someone else. Please try again in a moment.",
      });
    }

    try {
      // The calendar can still offer the recurring parent for an occurrence
      // that already has a child (stale/duplicated render). Rejecting with
      // "Class status is already X" forced users to refresh repeatedly; the
      // intent is to update that occurrence, so route to the existing child.
      const existingChild =
        slotInfo?.isParent === true && addTimeStart && addTimeEnd
          ? await db.slot.findFirst({
              where: {
                parentId: +slotId,
                deleted: false,
                addTimeStart,
                addTimeEnd,
              },
              select: { id: true },
              orderBy: { id: "desc" },
            })
          : null;
      const targetSlotId = existingChild ? existingChild.id : +slotId;

      let slot = null;
      if (slotInfo?.isParent === true && !existingChild) {
        if (
          !addDate ||
          !addTimeStart ||
          !addTimeEnd ||
          !slotType ||
          !timezone ||
          users.length === 0
        )
          return res.status(400).json({
            message: `These fields "title, addDate, addTimeStart, addTimeEnd, slotType,
        timezone, users" are required`,
          });

        slot = await db.slot.findFirst({
          where: { id: +slotId, deleted: false },
          include: {
            SlotTimeInfo: true,
            User: true,
            Children: {
              // An occurrence is identified by its instant, not by addDate.
              // addDate is a client-computed "local midnight" and therefore
              // differs per caller timezone (19:00Z, 20:00Z, 23:00Z... all mean
              // the same day), so including it here let the same session be
              // re-created once per timezone instead of matching the existing
              // child. Comparing Dates also makes string formatting irrelevant.
              where: {
                deleted: false,
                addTimeStart,
                addTimeEnd,
              },
            },
          },
        });

        if (!slot)
          return res.status(400).json({ message: "Parent Slot not found!" });

        if (slot?.Children?.length > 0) {
          return res.status(400).json({
            message: `Class status is already ${slot?.Children[0]?.status}!`,
          });
        }

        if (slotType !== SlotType.BREAK && slotType !== SlotType.LEAVE) {
          if (courseId) {
            const course = await db.course.findFirst({
              where: { deleted: false, id: +courseId },
            });

            if (!course)
              return res.status(400).json({ message: "Course not found!" });
          }
        }

        const borderColor: string = statusColors[status].borderColor;
        const backgroundColor: string = statusColors[status].backgroundColor;

        if (status === SlotStatus.INCOMPLETE) {
          if (!unpaidReason) {
            return res
              .status(400)
              .json({ message: "Reason for unpaid is required!" });
          }
        }

        const startTimeInUTCMins = extractTimeAndConvertToMins({
          utcString: addTimeStart,
        });

        const endTimeInUTCMins = extractTimeAndConvertToMins({
          utcString: addTimeEnd,
        });

        const slotInfo = convertTimeToMinsInPatches(
          convertMinutesToHours({
            minutes: startTimeInUTCMins,
          }),
          convertMinutesToHours({
            minutes: endTimeInUTCMins,
          }),
          "UTC",
        )?.filter((slot: any) => slot.startTime !== slot.endTime);

        const timeStartInMin = +utcTimeToUtcMinutes({
          date: addTimeStart,
        }).toString();
        const timeEndInMin = +utcTimeToUtcMinutes({
          date: addTimeEnd,
        }).toString();
        // if slot is unpaid
        const { teacher, student } = await getUsersData({ users });

        const root = await findRootSlotFor(+slotId);
        let rootParentId: number = +slotId;
        if (root) {
          rootParentId = root.id;
        }
        // console.log({ rootParentId });
        const updateSlot = db.slot.create({
          data: {
            ...(unpaidReason && status === SlotStatus.INCOMPLETE
              ? {
                  UnPaidSlot: {
                    create: {
                      reason: unpaidReason,
                      Teacher: {
                        connect: {
                          id: teacher?.Teacher?.id,
                        },
                      },
                      Student: {
                        connect: {
                          id: student?.Student?.id,
                        },
                      },
                    },
                  },
                }
              : {}),
            SlotTimeInfo: {
              createMany: {
                data: slotInfo?.map((slot: any) => ({
                  startTime: slot.startTime,
                  endTime: slot.endTime,
                })),
              },
            },
            addDate,
            addTimeEnd,
            addTimeStart,
            reason,
            timeStartInMin,
            timeEndInMin: +timeEndInMin === 0 ? 1440 : +timeEndInMin,
            lateMinutes,
            ...(slotType === "BREAK" || slotType === "LEAVE"
              ? { backgroundColor: "#EDEFF2", borderColor: "#334466" }
              : {
                  backgroundColor,
                  borderColor,
                }),
            slotType,
            timezone,
            status,
            repeat: "no-repeat",
            ...(slotType !== SlotType.BREAK && slotType !== SlotType.LEAVE
              ? courseId
                ? {
                    Course: {
                      connect: { id: +courseId },
                    },
                  }
                : slot?.courseId
                  ? {
                      Course: {
                        connect: { id: +slot.courseId },
                      },
                    }
                  : slot?.demoCourseId
                    ? {
                        DemoCourse: {
                          connect: { id: +slot.demoCourseId },
                        },
                      }
                    : {}
              : {}),
            notes,
            User: {
              connect: users.map((user: any) => ({
                id: user.id,
              })),
            },
            Parent: {
              connect: {
                id: +slotId, // Connect to the parent slot
              },
            },
            RootParent: {
              connect: {
                id: rootParentId,
              },
            },
          },
          include: {
            Parent: true, // Include the parent slot in the response
            Children: {
              include: {
                User: true,
              },
            },
          },
        });

        const performedOn = users?.map((id: number) => id);

        const usersDetail = await db.user.findMany({
          where: { id: { in: performedOn?.map((id: any) => id?.id) } },
        });
        const logDescription = `
 
<p>${slot?.slotType
          ?.toLowerCase()
          ?.split("_")
          ?.map((word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1))
          ?.join(" ")} - ${slot?.status
          ?.toLowerCase()
          ?.split("_")
          ?.map((word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1))
          ?.join(" ")} slot updated successfully to ${slotType
          .toLowerCase()
          .split("_")
          .map((word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1))
          .join(" ")} - ${status
          ?.toLowerCase()
          ?.split("_")
          ?.map((word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1))
          .join(" ")} by "${isUser?.username}"!</p>
        
          <p>This implies to:</p>
       
        <ol style="padding-left: 15px;">
    ${usersDetail
      ?.map(
        (user: any) =>
          `<li>${user?.username} (${
            user?.role?.charAt(0)?.toUpperCase() +
            user.role?.slice(1)?.toLowerCase()
          })</li>`,
      )
      ?.join("")}
  </ol>
  
`;

        const logOperation = createlogOperation({
          action: LogAction.SLOT_UPDATED,
          description: logDescription,
          actionBy: +userId,
          performedOn,
        });

        // Execute transaction
        const [updatedSlot] = await db.$transaction([updateSlot, logOperation]);

        // create slot history
        const oldSlotHistory = await db.slotHistory.findMany({
          where: { slotId: slot?.id },
          select: {
            action: true,
            description: true,
            slotId: true,
            userId: true,
            createdAt: true,
            updatedAt: true,
          },
        });

        const description = `SlotType is ${updatedSlot?.slotType} and slotStatus is ${updatedSlot?.status}`;

        const newSlotHistoryObject = {
          action: SlotHistoryAction.SLOT_UPDATED,
          description,
          slotId: updatedSlot?.id,
          userId,
        };
        const updatedSlotWithNewIds = oldSlotHistory?.map((slot: any) => ({
          ...slot,
          slotId: updatedSlot?.id,
        }));
        const updatedSlotHistory = [
          ...updatedSlotWithNewIds,
          newSlotHistoryObject,
        ];

        await db.slotHistory.createMany({
          data: updatedSlotHistory,
        });
      } else {
        slot = await db.slot.findFirst({
          where: { id: targetSlotId, deleted: false },
          include: { User: { select: { id: true, role: true } } },
        });

        if (!slot) return res.status(400).json({ message: "Slot not found!" });

        const borderColor: string = statusColors[status].borderColor;
        const backgroundColor: string = statusColors[status].backgroundColor;
        if (
          slot.slotType === SlotType.DEMO &&
          status === "COMPLETE" &&
          slotType === SlotType.DEMO
        ) {
          if (!converted) {
            return res.status(400).json({ message: "Is this user converted?" });
          }

          const student = slot?.User?.filter(
            (user) => user?.role === UserRole.STUDENT,
          );
          await db.user.update({
            where: { id: student[0]?.id },
            data: {
              Student: {
                update: { converted: converted === "false" ? false : true },
              },
            },
          });
        }

        // if slot is incomplete, then ask for unpaid reason, if slot is already incomplete and going to update to anyother status then delete the prev unpaid slot model
        if (
          status === SlotStatus.INCOMPLETE &&
          !unpaidReason &&
          (slot.slotType === "COVER_UP" ||
            slot.slotType === "REGULAR" ||
            slot.slotType === "DEMO")
        ) {
          return res
            .status(400)
            .json({ message: "Reason for unpaid is required!" });
        } else if (slot.status === SlotStatus.INCOMPLETE) {
          if (status !== SlotStatus.INCOMPLETE) {
            const unPaidSlot = await db.unPaidSlot.findFirst({
              where: { slotId: slot.id },
            });
            if (unPaidSlot) {
              await db.unPaidSlot.delete({ where: { id: unPaidSlot.id } });
            }
          }
        }

        // if slot is unpaid
        const { teacher, student } = await getUsersData({ users });

        const updateSlot = db.slot.update({
          where: { id: targetSlotId },
          data: {
            ...(unpaidReason && status === SlotStatus.INCOMPLETE
              ? {
                  UnPaidSlot: {
                    create: {
                      reason: unpaidReason,
                      Teacher: {
                        connect: {
                          id: teacher?.Teacher?.id,
                        },
                      },
                      Student: {
                        connect: {
                          id: student?.Student?.id,
                        },
                      },
                    },
                  },
                }
              : {}),
            ...(slotType === "BREAK" || slotType === "LEAVE"
              ? { backgroundColor: "#EDEFF2", borderColor: "#334466" }
              : {
                  backgroundColor,
                  borderColor,
                }),
            slotType,
            reason,
            notes,
            converted: converted === "false" ? false : true,
            status,
            lateMinutes,
          },
          include: {
            User: {
              include: {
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

        const performedOn = users?.map((id: number) => id);

        const usersDetail = await db.user.findMany({
          where: { id: { in: performedOn?.map((id: any) => id?.id) } },
        });
        const logDescription = ` 
          <p>${slot?.slotType
            ?.toLowerCase()
            ?.split("_")
            ?.map(
              (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1),
            )
            ?.join(" ")} - ${slot?.status
            ?.toLowerCase()
            ?.split("_")
            ?.map(
              (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1),
            )
            ?.join(" ")} slot updated successfully to ${slotType
            .toLowerCase()
            .split("_")
            .map((word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1))
            .join(" ")} - ${status
            ?.toLowerCase()
            ?.split("_")
            ?.map(
              (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1),
            )
            .join(" ")} by "${isUser?.username}"!
        
          <p>This implies to:</p>

        <ol style="padding-left: 15px;">
    ${usersDetail
      ?.map(
        (user: any) =>
          `<li>${user?.username} (${
            user?.role?.charAt(0)?.toUpperCase() +
            user.role?.slice(1)?.toLowerCase()
          })</li>`,
      )
      ?.join("")}
  </ol>
  
`;

        const logOperation = createlogOperation({
          action: LogAction.SLOT_UPDATED,
          description: logDescription,
          actionBy: +userId,
          performedOn,
        });

        // Execute transaction
        const [updatedSlot] = await db.$transaction([updateSlot, logOperation]);
        slot = updatedSlot;
        // create slot history

        const description = `SlotType is ${updatedSlot?.slotType} and slotStatus is ${updatedSlot?.status}`;

        const newSlotHistoryObject = {
          action: SlotHistoryAction.SLOT_UPDATED,
          description,
          slotId: updatedSlot?.id,
          userId,
        };

        await db.slotHistory.create({
          data: newSlotHistoryObject,
        });
      }
      let nextCourse: any;
      if (slot?.slotType === "REGULAR" && slot?.status === "COMPLETE") {
        nextCourse = await slotsInSequence({
          courseId,
          users: slot.User,
        });
        if (nextCourse?.status && nextCourse?.message) {
          return res
            .status(nextCourse?.status)
            .json({ message: nextCourse?.message });
        }
      }
      let message: undefined;
      if (nextCourse?.message) {
        message = nextCourse?.message;
      }
      await createNotification({
        createdBy: userId,
        description: `A slot is Updated by ${
          isUser.role + " " + isUser.username
        }!`,
        res,
        type: NotificationType.SLOT_UPDATED,
        users: slot?.User?.map((u) => u.id),
        slotId: slot.id,
      });

      return res.status(200).json({
        message: message
          ? `Slot updated successfully. ${message}`
          : "Slot updated successfully!",
        slotsInSequence:
          nextCourse?.newSlots?.length > 0 && nextCourse?.newSlots,
      });
    } finally {
      await releaseLock(lockKey, lockValue);
    }
  } catch (error) {
    console.log("error in creating or updating sub slot ===>>>", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

// DON'T DELETE FOLLOWING BOTH (RECURSIVE FUNC AS SPARE)
// async function deleteSlotAndDescendants(slotId: any, slotDate: any) {
//   // Find all descendants
//   const allDescendants = await findAllDescendants(slotId);

//   // Start a transaction
//   const result = await db.$transaction(async (prisma) => {
//     // Delete all descendants
//     await Promise.all(
//       allDescendants.map((descendant: any) => {
//         if (new Date(descendant.addDate) >= new Date(slotDate)) {
//           return prisma.slot.update({
//             where: { id: descendant.id },
//             data: {
//               deleted: true,
//             },
//           });
//         }
//       })
//     );

//     return { message: 'Parent slot and all descendants deleted successfully' };
//   });

//   return result;
// }

// async function findAllDescendants(slotId: number) {
//   const children = await db.slot.findMany({
//     where: { parentId: slotId },
//   });

//   const descendantsPromises: any = children.map(async (child) => {
//     const descendantsOfChild: any = await findAllDescendants(child.id);
//     return [child, ...descendantsOfChild];
//   });

//   // Resolve all promises and flatten the array of arrays
//   const descendantsArrays = await Promise.all(descendantsPromises);
//   const allDescendants = [].concat(...descendantsArrays);

//   return allDescendants;
// }

const deleteSlotByStuId = async (req: Request, res: Response) => {
  try {
    const { userId, reason, deleteFrom } = req.body;

    const reqUserId = (req as any).userId;
    const isUser = await db.user.findFirst({
      where: { id: reqUserId, deleted: false },
      select: { id: true, username: true },
    });

    if (!isUser) {
      return res.status(400).json({
        message: "User not found!",
      });
    }

    if (!userId) {
      return res.status(400).json({
        message: "User id is required!",
      });
    }

    if (!deleteFrom) {
      return res.status(400).json({
        message: "Please add date from where you want to delete the classes!",
      });
    }
    const isStudentOrTeacher = await db.user.findFirst({
      where: {
        id: +userId,
        deleted: false,
        OR: [{ role: UserRole.STUDENT }, { role: UserRole.TEACHER }],
      },
      include: {
        Slot: {
          where: {
            deleted: false,
            OR: [
              {
                AND: [
                  {
                    repeat: { not: "no-repeat" },
                  },
                  {
                    OR: [
                      {
                        rRuleEnd: {
                          gte: deleteFrom,
                        },
                      },
                      {
                        rRuleEnd: null,
                      },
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
                    addDate: {
                      gte: deleteFrom,
                    },
                  },
                ],
              },
            ],
          },
        },
      },
    });

    if (!isStudentOrTeacher) {
      res.status(400).json({ message: "User not exist!" });
    }

    const operation: any = [];
    if (
      isStudentOrTeacher?.Slot?.length !== 0 &&
      isStudentOrTeacher?.Slot !== undefined
    ) {
      for (const slot of isStudentOrTeacher?.Slot) {
        if (slot.repeat !== "no-repeat") {
          const isDateAfter = moment(slot?.addTimeStart).isSameOrAfter(
            deleteFrom,
          );

          // delete the slot if slot  date same to date of transfer from date slot

          if (isDateAfter) {
            const updateSlot = db.slot.update({
              where: { id: slot.id },
              data: { deleted: true },
            });
            operation.push(updateSlot);
          } else {
            const updateSlot = db.slot.update({
              where: { id: slot?.id },
              data: {
                rRuleEnd: deleteFrom,
              },
            });
            operation.push(updateSlot);
          }

          // Second, delete all children slots after the target date
          let deleteQuery = `
                         WITH RECURSIVE children AS (
                         SELECT id FROM "Slot" WHERE "parentId" = ${slot.id} AND "addDate" >= '${deleteFrom}'
                          UNION ALL
                          SELECT s.id FROM "Slot" s
                                INNER JOIN children c ON s."parentId" = c.id
                                  WHERE s."addDate" >= '${deleteFrom}'
                                   )
                                  UPDATE "Slot"
                                   SET deleted = true
                                   WHERE id IN (SELECT id FROM children)
                                  `;
          const deleteSlot = db.$queryRawUnsafe(deleteQuery);

          //   // Execute transaction
          operation.push(deleteSlot);
          // await db.$transaction([deleteSlot]);
        } else {
          console.log("else condition is called");
          const noRepeat = db.slot.update({
            where: {
              id: slot?.id,
            },
            data: { deleted: true },
          });
          operation.push(noRepeat);
        }
      }
    } else {
      return res.status(400).json({ message: "There is No Slot to delete!" });
    }

    if (
      isStudentOrTeacher?.role === UserRole.TEACHER ||
      isStudentOrTeacher?.role === UserRole.STUDENT
    ) {
      console.log(
        "this is logged in because this is teacher>>>>>>>>>>>>>>>>>>>.",
      );
      const updateAllQuitDeials = db.quitDetails.updateMany({
        where: {
          deleted: false,
          OR: [{ quitDate: { gte: deleteFrom } }, { quitDate: null }],
          ...(isStudentOrTeacher?.role === UserRole.STUDENT && {
            Student: { User: { id: isStudentOrTeacher?.id } },
          }),
          ...(isStudentOrTeacher?.role === UserRole.TEACHER && {
            Teacher: { User: { id: isStudentOrTeacher?.id } },
          }),
        },
        data: { reason, quitDate: deleteFrom },
      });

      operation.push(updateAllQuitDeials);
    }
    await db.$transaction(operation);
    return res.status(200).json({ message: "Slots deleted successfully!" });
  } catch (error) {
    console.log("error===>>>", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getInvalidDateSlot = async (req: Request, res: Response) => {
  try {
    const slots = await db.$queryRaw`
  SELECT * FROM "Slot" 
  WHERE "deleted" = 'false' AND "addTimeStart" > "addTimeEnd";
`;

    return res.status(200).json(slots);
  } catch (error) {
    console.log("error in getInvalidDateSlots===>>>", error);
    return res.status(500).json({ message: "Internal server error!", error });
  }
};

const getAttendance = async (req: Request, res: Response) => {
  try {
    const {
      startDate,
      endDate,
      studentId,
      teacherId,
      status,
      classType,
      take = "20",
      skip = "0",
    } = req.query as {
      startDate?: string;
      endDate?: string;
      studentId?: string;
      teacherId?: string;
      status?: string;
      classType?: string;
      take?: string;
      skip?: string;
    };

    // Required date filters
    if (!startDate || !endDate) {
      return res.status(400).json({
        message: "startDate and endDate are required!",
      });
    }

    const parsedStartDate = new Date(startDate);
    const parsedEndDate = new Date(endDate);

    if (
      Number.isNaN(parsedStartDate.getTime()) ||
      Number.isNaN(parsedEndDate.getTime())
    ) {
      return res.status(400).json({
        message: "Invalid startDate or endDate!",
      });
    }

    if (parsedStartDate > parsedEndDate) {
      return res.status(400).json({
        message: "startDate cannot be greater than endDate!",
      });
    }

    // Pagination
    const takeNumber = Math.min(Math.max(Number(take) || 20, 1), 100);

    const skipNumber = Math.max(Number(skip) || 0, 0);

    // Attendance conditions
    const attendanceConditions: any[] = [
      {
        User: {
          some: {
            role: UserRole.STUDENT,
          },
        },
      },
      {
        User: {
          some: {
            role: UserRole.TEACHER,
          },
        },
      },
    ];

    // Student filter
    if (studentId) {
      const parsedStudentId = Number(studentId);

      if (!Number.isInteger(parsedStudentId)) {
        return res.status(400).json({
          message: "Invalid studentId!",
        });
      }

      attendanceConditions.push({
        User: {
          some: {
            id: parsedStudentId,
            role: UserRole.STUDENT,
          },
        },
      });
    }

    // Teacher filter
    if (teacherId) {
      const parsedTeacherId = Number(teacherId);

      if (!Number.isInteger(parsedTeacherId)) {
        return res.status(400).json({
          message: "Invalid teacherId!",
        });
      }

      attendanceConditions.push({
        User: {
          some: {
            deleted: false,
            Teacher: {
              id: parsedTeacherId,
            },
            role: UserRole.TEACHER,
          },
        },
      });
    }

    // Class type filter
    if (classType) {
      attendanceConditions.push({
        slotType: classType,
      });
    }

    // Earlier duplicate-creation bugs left several child slots for the same
    // occurrence (same parent + time), only one of which holds the lesson
    // attempt. Keep one per occurrence, preferring the one with a lesson, so
    // attendance neither double counts nor hides the lesson.
    const redundantRows = await db.$queryRaw<{ id: number }[]>`
      SELECT id FROM (
        SELECT s.id,
          ROW_NUMBER() OVER (
            PARTITION BY s."parentId", s."addTimeStart", s."addTimeEnd"
            ORDER BY
              (EXISTS (SELECT 1 FROM "_LessonAttemptToSlot" x WHERE x."B" = s.id)) DESC,
              s.id DESC
          ) AS rn
        FROM "Slot" s
        WHERE s.deleted = false
          AND s."isParent" = false
          AND s."parentId" IS NOT NULL
          AND s."addTimeStart" >= ${parsedStartDate}
          AND s."addTimeStart" <= ${parsedEndDate}
      ) t WHERE t.rn > 1`;
    const redundantSlotIds = redundantRows.map((row) => row.id);

    // Base WHERE
    const baseWhere: any = {
      deleted: false,
      ...(redundantSlotIds.length > 0
        ? { id: { notIn: redundantSlotIds } }
        : {}),

      // Parent recurring slots are not actual classes
      isParent: false,
      repeat: "no-repeat",

      status: {
        in: [
          SlotStatus.STUDENT_NO_SHOW,
          SlotStatus.COMPLETE,
          SlotStatus.TEACHER_NO_SHOW,
          SlotStatus.INCOMPLETE,
          SlotStatus.SCHEDULED,
        ],
      },

      addTimeStart: {
        gte: parsedStartDate,
        lte: parsedEndDate,
      },

      AND: attendanceConditions,
    };

    // Attendance status filter
    const where: any = {
      ...baseWhere,
    };

    if (status) {
      const normalizedStatus = status.toUpperCase();

      if (
        !["LATE", "ABSENT", "PRESENT", "PENDING"].includes(normalizedStatus)
      ) {
        return res.status(400).json({
          message:
            "Invalid status. Allowed values are PRESENT, ABSENT, LATE, and PENDING.",
        });
      }

      if (normalizedStatus === "LATE") {
        where.lateMinutes = {
          gt: 0,
        };

        // A student marked no-show should remain ABSENT,
        // not LATE, even if lateMinutes contains a value.
        where.status = {
          not: SlotStatus.STUDENT_NO_SHOW,
        };
      }

      if (normalizedStatus === "ABSENT") {
        where.status = SlotStatus.STUDENT_NO_SHOW;

        where.OR = [
          {
            lateMinutes: null,
          },
          {
            lateMinutes: {
              lte: 0,
            },
          },
        ];
      }

      if (normalizedStatus === "PRESENT") {
        where.status = {
          in: [SlotStatus.COMPLETE, SlotStatus.INCOMPLETE],
        };

        where.OR = [
          {
            lateMinutes: null,
          },
          {
            lateMinutes: {
              lte: 0,
            },
          },
        ];
      }
    }

    // Total records for current filters
    const count = await db.slot.count({
      where,
    });

    // Get attendance slots
    const slots = await db.slot.findMany({
      where,
      orderBy: {
        addTimeStart: "desc",
      },
      skip: skipNumber,
      take: takeNumber,
      include: {
        User: {
          select: {
            id: true,
            username: true,
            email: true,
            role: true,
            Student: firstNameLastNameConvert,
            Teacher: firstNameLastName,
            File: {
              select: {
                id: true,
                url: true,
              },
            },
          },
        },
        Course: true,
        QuitDetails: {
          where: {
            deleted: false,
          },
        },
        LessonAttempt: {
          where: {
            deleted: false,
          },
          include: {
            Lesson: true,
          },
        },
      },
    });

    // Format attendance
    const attendance = slots.map((slot: any) => {
      const student = slot.User?.find(
        (user: any) => user.role === UserRole.STUDENT,
      );

      const teacher = slot.User?.find(
        (user: any) => user.role === UserRole.TEACHER,
      );

      // Calculate attendance status
      let attendanceStatus: string | null = null;

      switch (slot.status) {
        case SlotStatus.STUDENT_NO_SHOW:
          attendanceStatus = "ABSENT";
          break;

        case SlotStatus.COMPLETE:
        case SlotStatus.INCOMPLETE:
          attendanceStatus = "PRESENT";
          break;

        case SlotStatus.TEACHER_NO_SHOW:
          attendanceStatus = "TEACHER_NO_SHOW";
          break;

        case SlotStatus.SCHEDULED:
          attendanceStatus = "PENDING";
          break;

        default:
          attendanceStatus = null;
          break;
      }

      // Lesson
      const lessonAttempt = slot.LessonAttempt?.[0];
      const lesson = lessonAttempt?.Lesson;

      // Response
      console.dir({ slot }, { depth: null });

      return {
        id: slot.id,
        date: slot.addTimeStart,
        start: slot.addTimeStart,
        end: slot.addTimeEnd,
        timezone: slot.timezone,

        // Attendance
        status: attendanceStatus,

        // Original slot status
        slotStatus: slot.status,
        lateMinutes: slot.lateMinutes || 0,

        // Class
        classType: slot.slotType,
        duration: slot.duration,
        notes: slot.notes,
        reason: slot.reason,
        time: slot.updatedAt,

        // Student
        student: student
          ? {
              id: student.id,
              username: student.username,
              email: student.email,

              ...sendingFirstLastName({
                user: student,
              }),

              ...(student.File
                ? {
                    src: `${process.env.BACKEND_BASEURL}/${student.File.url}`,
                    imageId: student.File.id,
                  }
                : {}),
            }
          : null,

        // Teacher
        teacher: teacher
          ? {
              id: teacher.id,
              username: teacher.username,
              email: teacher.email,

              ...sendingFirstLastName({
                user: teacher,
              }),

              ...(teacher.File
                ? {
                    src: `${process.env.BACKEND_BASEURL}/${teacher.File.url}`,
                    imageId: teacher.File.id,
                  }
                : {}),
            }
          : null,

        // Course
        course: slot.Course,

        // Lesson
        lesson: lesson
          ? {
              id: lesson.id,
              title: lesson.title,
            }
          : null,

        // Remarks
        remarks:
          slot.lateMinutes && slot.lateMinutes > 0
            ? `Join ${slot.lateMinutes} min late`
            : slot.status === SlotStatus.STUDENT_NO_SHOW
              ? "No Show"
              : slot.status === SlotStatus.TEACHER_NO_SHOW
                ? "Teacher No Show"
                : null,

        QuitDetails: slot.QuitDetails,
      };
    });

    // RESPONSE
    return res.status(200).json({
      attendance,
      count,
      nextFrom:
        count >= takeNumber + skipNumber ? takeNumber + skipNumber : false,
    });
  } catch (error) {
    console.log("error in getting attendance ===>>>", error);

    return res.status(500).json({
      message: "Internal Server Error!",
    });
  }
};

const getAttendanceStats = async (req: Request, res: Response) => {
  try {
    const { startDate, endDate, studentId, teacherId, status, classType } =
      req.query as {
        startDate?: string;
        endDate?: string;
        studentId?: string;
        teacherId?: string;
        status?: string;
        classType?: string;
      };

    // Required date filters
    if (!startDate || !endDate) {
      return res.status(400).json({
        message: "startDate and endDate are required!",
      });
    }

    const parsedStartDate = new Date(startDate);
    const parsedEndDate = new Date(endDate);

    if (
      Number.isNaN(parsedStartDate.getTime()) ||
      Number.isNaN(parsedEndDate.getTime())
    ) {
      return res.status(400).json({
        message: "Invalid startDate or endDate!",
      });
    }

    if (parsedStartDate > parsedEndDate) {
      return res.status(400).json({
        message: "startDate cannot be greater than endDate!",
      });
    }

    // Attendance conditions
    const attendanceConditions: any[] = [
      {
        User: {
          some: {
            role: UserRole.STUDENT,
          },
        },
      },
      {
        User: {
          some: {
            role: UserRole.TEACHER,
          },
        },
      },
    ];

    // Student filter
    if (studentId) {
      const parsedStudentId = Number(studentId);

      if (!Number.isInteger(parsedStudentId)) {
        return res.status(400).json({
          message: "Invalid studentId!",
        });
      }

      attendanceConditions.push({
        User: {
          some: {
            id: parsedStudentId,
            role: UserRole.STUDENT,
          },
        },
      });
    }

    // Teacher filter
    if (teacherId) {
      const parsedTeacherId = Number(teacherId);

      if (!Number.isInteger(parsedTeacherId)) {
        return res.status(400).json({
          message: "Invalid teacherId!",
        });
      }

      attendanceConditions.push({
        User: {
          some: {
            deleted: false,
            Teacher: {
              id: parsedTeacherId,
            },
            role: UserRole.TEACHER,
          },
        },
      });
    }

    // Class type filter
    if (classType) {
      attendanceConditions.push({
        slotType: classType,
      });
    }

    // Earlier duplicate-creation bugs left several child slots for the same
    // occurrence (same parent + time), only one of which holds the lesson
    // attempt. Keep one per occurrence, preferring the one with a lesson, so
    // attendance neither double counts nor hides the lesson.
    const redundantRows = await db.$queryRaw<{ id: number }[]>`
      SELECT id FROM (
        SELECT s.id,
          ROW_NUMBER() OVER (
            PARTITION BY s."parentId", s."addTimeStart", s."addTimeEnd"
            ORDER BY
              (EXISTS (SELECT 1 FROM "_LessonAttemptToSlot" x WHERE x."B" = s.id)) DESC,
              s.id DESC
          ) AS rn
        FROM "Slot" s
        WHERE s.deleted = false
          AND s."isParent" = false
          AND s."parentId" IS NOT NULL
          AND s."addTimeStart" >= ${parsedStartDate}
          AND s."addTimeStart" <= ${parsedEndDate}
      ) t WHERE t.rn > 1`;
    const redundantSlotIds = redundantRows.map((row) => row.id);

    // Base WHERE
    const baseWhere: any = {
      deleted: false,
      ...(redundantSlotIds.length > 0
        ? { id: { notIn: redundantSlotIds } }
        : {}),

      // Parent recurring slots are not actual classes
      isParent: false,
      repeat: "no-repeat",

      status: {
        in: [
          SlotStatus.STUDENT_NO_SHOW,
          SlotStatus.COMPLETE,
          SlotStatus.TEACHER_NO_SHOW,
          SlotStatus.INCOMPLETE,
          SlotStatus.SCHEDULED,
        ],
      },

      addTimeStart: {
        gte: parsedStartDate,
        lte: parsedEndDate,
      },

      AND: attendanceConditions,
    };

    // Attendance status filter
    const where: any = {
      ...baseWhere,
    };

    if (status) {
      const normalizedStatus = status.toUpperCase();

      if (
        !["LATE", "ABSENT", "PRESENT", "PENDING"].includes(normalizedStatus)
      ) {
        return res.status(400).json({
          message:
            "Invalid status. Allowed values are PRESENT, ABSENT, LATE, and PENDING.",
        });
      }

      if (normalizedStatus === "LATE") {
        where.lateMinutes = {
          gt: 0,
        };

        // A student marked no-show should remain ABSENT,
        // not LATE, even if lateMinutes contains a value.
        where.status = {
          not: SlotStatus.STUDENT_NO_SHOW,
        };
      }

      if (normalizedStatus === "ABSENT") {
        where.status = SlotStatus.STUDENT_NO_SHOW;

        where.OR = [
          {
            lateMinutes: null,
          },
          {
            lateMinutes: {
              lte: 0,
            },
          },
        ];
      }

      if (normalizedStatus === "PRESENT") {
        where.status = {
          in: [SlotStatus.COMPLETE, SlotStatus.INCOMPLETE],
        };

        where.OR = [
          {
            lateMinutes: null,
          },
          {
            lateMinutes: {
              lte: 0,
            },
          },
        ];
      }
    }

    // ATTENDANCE SUMMARY
    const summaryWhere = {
      ...baseWhere,
    };

    const [totalClasses, presentClasses, lateClasses, absentClasses] =
      await Promise.all([
        db.slot.count({
          where: summaryWhere,
        }),
        // PRESENT CLASSES
        // COMPLETE / INCOMPLETE
        // AND lateMinutes is null or <= 0.
        db.slot.count({
          where: {
            ...summaryWhere,

            status: {
              in: [SlotStatus.COMPLETE, SlotStatus.INCOMPLETE],
            },

            OR: [
              {
                lateMinutes: null,
              },
              {
                lateMinutes: {
                  lte: 0,
                },
              },
            ],
          },
        }),

        // LATE CLASSES
        // LATE means the student DID attend.
        // Therefore LATE is included in attendedClasses.
        db.slot.count({
          where: {
            ...summaryWhere,

            lateMinutes: {
              gt: 0,
            },

            status: {
              notIn: [SlotStatus.STUDENT_NO_SHOW, SlotStatus.TEACHER_NO_SHOW],
            },
          },
        }),

        // ABSENT CLASSES
        // Student no-show = ABSENT.
        db.slot.count({
          where: {
            ...summaryWhere,

            status: SlotStatus.STUDENT_NO_SHOW,

            OR: [
              {
                lateMinutes: null,
              },
              {
                lateMinutes: {
                  lte: 0,
                },
              },
            ],
          },
        }),
      ]);

    const attendedClasses = presentClasses + lateClasses;
    const attendanceTotal = attendedClasses + absentClasses;

    const attendancePercentage =
      attendanceTotal > 0
        ? Number(((attendedClasses / attendanceTotal) * 100).toFixed(2))
        : 0;

    // RESPONSE
    return res.status(200).json({
      summary: {
        totalClasses,
        attendedClasses,
        absentClasses,
        lateClasses,
        attendancePercentage,
      },
    });
  } catch (error) {
    console.log("error in getting attendance ===>>>", error);

    return res.status(500).json({
      message: "Internal Server Error!",
    });
  }
};

export {
  getSlots,
  updateSlot,
  getInvalidDateSlot,
  deleteSlotByStuId,
  getAttendance,
  getAttendanceStats,
};
