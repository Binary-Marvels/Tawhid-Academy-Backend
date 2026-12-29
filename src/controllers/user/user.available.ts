import { Request, Response } from "express";
import db from "../../db";
import { SlotStatus, SlotType, UserRole } from "@prisma/client";
import {
  generateRoleBasedConditions,
  userProfiles,
} from "../../utils/user/user.utils";
import {
  isTimeRangeWithin,
  convertMinutesToHours,
  convertTimeToMinsInPatches,
  extractTimeAndConvertToMins,
  isDateInFlow,
  paginate,
  isDateInFlowWithDST,
  calculateDurationInMinutes,
} from "../../utils/slot/slot.utils";
import moment, { isDate } from "moment-timezone";

type offset = {
  role: string;
  skip: number;
  take: number;
  all?: boolean;
};

type RequestQuery = {
  userRoles: UserRole[];
  slotTimeStart: string;
  slotTimeEnd: string;
  search: string;
  addDate: string;
  timezone: string;
  offset?: offset;
  slotType: SlotType;
  addTimeStart: any;
  addTimeEnd: any;
  repetitionValue: any;
  studentId?: number;
  userId?: number;
  courseId?: number;
};

// this api has no changes
const availableUsersTransformed = async (req: Request, res: Response) => {
  try {
    const {
      userRoles,
      slotTimeStart,
      slotTimeEnd,
      search,
      slotType,
      timezone: tz,
      offset,
      addTimeStart,
      addTimeEnd,
      repetitionValue,
      userId,
      courseId,
    } = req.query as unknown as RequestQuery;
    // console.log(
    //   '**************************userRoles>>>>>>>>>>>>>>>>>>>>>>>>>>>>',
    //   userRoles
    // );
    const timezone = tz.split("-")[0];

    // console.log(addTimeStart, addTimeEnd);

    if (userId) {
      const userExists: any = db.user.findFirst({
        where: { deleted: false, id: +userId },
      });
      if (!userExists) {
        return res
          .status(400)
          .json({ message: `The user with id ${userId} not exists!` });
      }

      if (userExists.archived) {
        return res
          .status(400)
          .json({ message: `${userExists.username} is archived!` });
      }
    }

    if (!slotTimeStart || !slotTimeEnd) {
      return res
        .status(400)
        .json({ message: "slotTimeEnd or slotTimeEnd is missing" });
    }

    if (!userRoles || userRoles.length === 0)
      return res.status(400).json({ message: "user-role must be at least 1" });
    const roleBasedConditions: any = generateRoleBasedConditions({
      userRoles: userRoles,
      search,
    });
    // console.log('roleBasedConditions>>>>>>>>>>>', roleBasedConditions);

    const newAddTimeStart = +slotTimeStart;
    const newAddTimeEnd = +slotTimeEnd === 0 ? 1440 : +slotTimeEnd;

    let queryCondition: any;
    if (newAddTimeStart < newAddTimeEnd) {
      queryCondition = {
        startTime: { lte: newAddTimeEnd - 1 },
        endTime: { gte: newAddTimeStart + 1 },
      };
    } else {
      queryCondition = {
        OR: [
          { startTime: { lte: newAddTimeEnd - 1 } },
          { endTime: { gte: newAddTimeStart + 1 } },
        ],
      };
    }

    let userQueryCondition = {
      ...(newAddTimeStart < newAddTimeEnd && {
        UserTimeInfo: {
          some: {
            startTime: { lte: newAddTimeStart },
            endTime: { gte: newAddTimeEnd },
          },
        },
      }),
      ...(newAddTimeStart > newAddTimeEnd && {
        AND: [
          {
            UserTimeInfo: {
              some: {
                startTime: {
                  lte: newAddTimeStart,
                },
                endTime: {
                  equals: 1440,
                },
              },
            },
          },
          {
            UserTimeInfo: {
              some: {
                endTime: {
                  gte: newAddTimeEnd,
                },
                startTime: {
                  equals: 0,
                },
              },
            },
          },
        ],
      }),
    };
    const teacherQueryCondition = courseId
      ? {
          ...userQueryCondition,
          Course: { some: { id: +courseId } },
        }
      : userQueryCondition;
    // console.log('newAddTimeStart===>>>', newAddTimeStart);
    // console.log('newAddTimeEnd===>>>', newAddTimeEnd);
    if (slotType === SlotType.REGULAR && !courseId) {
      return res.status(400).json({ message: "courseId is required!" });
    }
    const whereCondition = {
      deleted: false,
      archived: false,
      ...(userId ? { id: +userId } : {}),
      AND: [
        {
          OR: [
            { Student: { deleted: false } },
            {
              Admin: userQueryCondition,
            },
            {
              LmsManager: userQueryCondition,
            },
            {
              Teacher: teacherQueryCondition,
            },
            {
              Scheduler: userQueryCondition,
            },
            {
              MainScheduler: userQueryCondition,
            },
            {
              Agent: userQueryCondition,
            },
            {
              Hr: userQueryCondition,
            },
          ],
        },
        // {
        //   OR: [
        //     {
        //       Slot: {
        //         some: {
        //           OR: [
        //             { slotType: SlotType.STUDENT_ON_LEAVE },
        //             { status: SlotStatus.STUDENT_NO_SHOW },
        //           ],
        //         },
        //       },
        //     },
        //     {
        //       Slot: {
        //         some: {
        //           AND: [
        //             // time comparision
        //             {
        //               SlotTimeInfo: {
        //                 some: queryCondition,
        //               },
        //               // deleted: false,
        //               // SlotType:SlotType.STUDENT_ON_LEAVE
        //             },
        //             {
        //               OR: [
        //                 { rRuleEnd: null },
        //                 {
        //                   rRuleEnd: {
        //                     gte: moment(addTimeStart)
        //                       .utc()
        //                       .subtract(1, 'hour')
        //                       .utc()
        //                       .format(),
        //                   },
        //                 },
        //               ],
        //             },
        //             // day or date comparison
        //             {
        //               addTimeStart: {
        //                 gte: addTimeStart,
        //                 // lte: addTimeStart,
        //               },
        //               addTimeEnd: {
        //                 lte: addTimeEnd,
        //               },
        //             },
        //             {
        //               deleted: false,
        //             },
        //           ],
        //         },
        //       },
        //     },
        //     // {
        //     //   NOT: {
        //     //     Slot: {
        //     //       some: {
        //     //         AND: [
        //     //           // time comparision
        //     //           {
        //     //             SlotTimeInfo: {
        //     //               some: queryCondition,
        //     //             },
        //     //             // deleted: false,
        //     //             // SlotType:SlotType.STUDENT_ON_LEAVE
        //     //           },
        //     //           {
        //     //             OR: [
        //     //               { rRuleEnd: null },
        //     //               {
        //     //                 rRuleEnd: {
        //     //                   gte: moment(addTimeStart)
        //     //                     .utc()
        //     //                     .subtract(1, 'hour')
        //     //                     .utc()
        //     //                     .format(),
        //     //                 },
        //     //               },
        //     //             ],
        //     //           },
        //     //           // day or date comparison
        //     //           {
        //     //             addTimeStart: {
        //     //               gte: addTimeStart,
        //     //               // lte: addTimeStart,
        //     //             },
        //     //             addTimeEnd: {
        //     //               lte: addTimeEnd,
        //     //             },
        //     //           },
        //     //           {
        //     //             deleted: false,
        //     //           },
        //     //         ],
        //     //       },
        //     //     },
        //     //   },
        //     // },
        //   ],
        // },
      ],
      OR: roleBasedConditions,
    };

    const filteredRoles = offset?.role ? [offset?.role] : userRoles;

    let users: any;
    users = await Promise.allSettled(
      filteredRoles.map(async (role: any, index: number) => {
        const skip = offset?.role === role && offset?.skip ? +offset?.skip : 0;
        const take = offset?.role === role && offset?.take ? +offset?.take : 10;

        const usersByRole: any = await db.user.findMany({
          where: {
            ...whereCondition,
            ...{ role },
          },
          select: {
            id: true,
            username: true,
            email: true,
            ...userProfiles({ userRole: userRoles }),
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
        // console.log('usersByRole', usersByRole);

        // Step One
        // optimize query for get user slots for better efficiency
        await Promise.allSettled(
          usersByRole?.map(async (user: any, index: number) => {
            const totalSlotsCount =
              (await db.slot.count({
                where: {
                  User: { some: { id: +user.id } },
                  deleted: false,
                  OR: [
                    {
                      repeat: "no-repeat",
                      OR: [
                        {
                          addTimeStart: {
                            gte: moment(addTimeStart).utc().format(),
                          },
                        },
                        {
                          addTimeEnd: {
                            gte: moment(addTimeStart).utc().format(),
                          },
                        },
                      ],
                    },
                    {
                      repeat: {
                        not: "no-repeat",
                      },
                      rRuleEnd: {
                        gte: moment(addTimeStart)
                          .utc()
                          .subtract(1, "hour")
                          .utc()
                          .format(),
                      },
                    },
                    {
                      repeat: {
                        not: "no-repeat",
                      },
                      rRuleEnd: null,
                    },
                  ],
                },
              })) || 0;

            // console.log({ totalSlotsCount });

            const PAGE_SIZE = 1000; // Customize based on performance needs
            let currentSlotsSize = 0;
            // console.log('===============================', {
            //   totalSlotsCount,
            //   username: user.username,
            // });
            const slots: any = [];
            do {
              const userSlots = await db.slot.findMany({
                where: {
                  User: { some: { id: +user.id } },
                  deleted: false,
                  OR: [
                    {
                      repeat: "no-repeat",
                      OR: [
                        {
                          addTimeStart: {
                            gte: moment(addTimeStart).utc().format(),
                          },
                        },
                        {
                          addTimeEnd: {
                            gte: moment(addTimeStart).utc().format(),
                          },
                        },
                      ],
                    },
                    {
                      repeat: {
                        not: "no-repeat",
                      },
                      rRuleEnd: {
                        gte: moment(addTimeStart)
                          .utc()
                          .subtract(1, "hour")
                          .utc()
                          .format(),
                      },
                    },
                    {
                      repeat: {
                        not: "no-repeat",
                      },
                      rRuleEnd: null,
                    },
                  ],
                },
                include: {
                  SlotTimeInfo: { select: { startTime: true, endTime: true } },
                  Children: { where: { addTimeStart } },
                },
                skip: currentSlotsSize,
                take: PAGE_SIZE,
              });

              slots.push(...userSlots);
              // console.log({ currentSlotsSize });
              currentSlotsSize += userSlots.length;
              // } while (false);
            } while (currentSlotsSize < totalSlotsCount);
            // console.log({ slotsLength: slots.length });
            // insert slot object
            usersByRole[index].Slot = slots;
            // console.log({ slotsLength: slots?.length });
            // console.log({
            //   slots: slots?.map((s: any) => ({
            //     addTimeStart: s.addTimeStart,
            //     addTimeEnd: s.addTimeEnd,
            //   })),
            // });
            return user;
          })
        );

        // Step Two
        // optimize query
        const fUsers: any = [];
        await Promise.allSettled(
          usersByRole.map(async (user: any) => {
            if (user?.Slot.length === 0) {
              fUsers.push(user);
              return;
            } else {
              // console.log(
              //   'slots length ===>>>',
              //   user?.Slot?.length,
              //   user?.Slot
              // );
              const slots: any = [];
              const slotPromises = user.Slot?.map(async (slot: any) => {
                const slotTimeStartInMin = +slotTimeStart;
                const slotTimeEndInMin =
                  +slotTimeEnd === 0 ? 1440 : +slotTimeEnd;
                // do not add here teacher on leave or teacher no show
                if (
                  (slot.slotType === SlotType.STUDENT_ON_LEAVE ||
                    slot.status === SlotStatus.STUDENT_NO_SHOW) &&
                  slot.timeStartInMin === slotTimeStartInMin &&
                  slot.timeEndInMin === slotTimeEndInMin &&
                  new Date(slot.addTimeStart).getTime() ===
                    new Date(addTimeStart).getTime()
                ) {
                  slots.push(true);
                  return;
                }

                //please check and put utc and remove moment from params of isBefore
                if (
                  slot.rRuleEnd &&
                  moment(slot.rRuleEnd).isBefore(
                    moment(addTimeStart)
                      .utc()
                      .subtract(1, "hour")
                      .utc()
                      .format()
                  )
                ) {
                  // console.log(
                  //   '================= this condition is true (slot contains rRuleEnd) ================= '
                  // );
                  slots.push(true);
                  return;
                }

                const slotInfo = convertTimeToMinsInPatches(
                  convertMinutesToHours({
                    minutes: extractTimeAndConvertToMins({
                      utcString: addTimeStart,
                    }),
                  }),
                  convertMinutesToHours({
                    minutes: extractTimeAndConvertToMins({
                      utcString: addTimeEnd,
                    }),
                  }),
                  "UTC"
                )?.filter((slot: any) => slot.startTime !== slot.endTime);

                // Save the original slot info without mutation
                const originalSlotInfo = JSON.parse(JSON.stringify(slotInfo));

                // logic to add time for DST effect
                //  this logic is for getting slot one hour earlier and one hour later (for DST effect)
                if (slotInfo[0].startTime === 0) {
                  slotInfo[0].startTime = 1380;
                } else if (slotInfo[0].startTime === 30) {
                  slotInfo[0].startTime = 1410;
                } else {
                  slotInfo[0].startTime = slotInfo[0].startTime - 60;
                }

                if (slotInfo[0].endTime === 1440) {
                  slotInfo[0].endTime = 60;
                } else if (slotInfo[0].endTime === 1410) {
                  slotInfo[0].endTime = 30;
                } else {
                  slotInfo[0].endTime = slotInfo[0].endTime + 60;
                }

                // console.log({
                //   slotInfoOrg: originalSlotInfo,
                //   slotInfo,
                //   dbSlotInfo: slot.SlotTimeInfo,
                // });
                const arrayMatched = isTimeRangeWithin({
                  timeArray1: slotInfo,
                  timeArray2: slot.SlotTimeInfo,
                });

                // console.log({ slotId: slot.id });

                // finding grand parent slots to check whether slot is created on DST or not
                let grandParentFound: undefined | {} = {};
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
                    grandParentFound = {
                      grandParentSlot: grandParent[0].id,
                      grandParentAddTimeStart: grandParent[0].addTimeStart,
                      grandParentAddTimeEnd: grandParent[0].addTimeEnd,
                      grandParentRRuleEnd: grandParent[0].rRuleEnd,
                    };
                  } else {
                    grandParentFound = undefined;
                  }
                }

                // console.log({ arrayMatched });

                let isIncluded = false;
                if (arrayMatched) {
                  if (slot?.Children?.length > 0) {
                    // console.log('slot.children ===>>>', slot?.Children);
                    // do not add here teacher on leave or teacher no show
                    const result = slot?.Children?.every((child: any) => {
                      if (
                        child.slotType !== SlotType.STUDENT_ON_LEAVE &&
                        child.status !== SlotStatus.STUDENT_NO_SHOW
                      ) {
                        // isIncluded = false;
                        return false;
                      }
                      // isIncluded = true;
                      return true;
                    });

                    slots.push(result);
                    return;
                  } else {
                    const targetDuration = calculateDurationInMinutes({
                      targetEndTime: addTimeEnd,
                      targetStartTime: addTimeStart,
                    });
                    const slotDuration = calculateDurationInMinutes({
                      targetEndTime: slot.addTimeEnd,
                      targetStartTime: slot.addTimeStart,
                    });

                    // console.log('slot child not found', grandParentFound);
                    const isDateFound = isDateInFlowWithDST({
                      date: slot.addTimeStart,
                      chosenDate: addTimeStart,
                      targetDuration,
                      slotDuration,
                      flow: slot.repeat,
                      repetitionValue,
                      timezone,
                      dbSlot: { ...slot, ...grandParentFound },
                      grandParentFound,
                      originalSlotInfo,
                    });

                    // if (isDateFound) {
                    //   console.log({
                    //     slot,
                    //     startTimeInGmt: moment(slot?.addTimeStart)
                    //       .tz('Europe/London')
                    //       .format(),
                    //   });
                    // }
                    // console.log({ isDateFound });
                    // console.log(
                    //   '===================================================='
                    // );
                    isIncluded = !isDateFound;
                    // console.log({
                    //   isDateFound,
                    //   isIncluded,
                    // });
                    slots.push(!isDateFound);
                    return;
                  }
                } else {
                  slots.push(true);
                  return;
                }
              });
              await Promise.all(slotPromises);

              // const userAvailable = slots.every((s: any) => s === true);
              const uniqueSlots = new Set(slots);
              const userAvailable =
                uniqueSlots.size === 1 && uniqueSlots.has(true);
              // console.log({ userAvailable, slots });
              fUsers.push(userAvailable ? user : null);
              // if (userAvailable) {
              //   fUsers.push(user);
              //   return;
              // } else {
              //   fUsers.push(null);
              //   return;
              // }
              // return slots.some((result) => result) ? user : null;
            }
          })
        );
        // data
        //   .filter((r: any) => r.status === 'fulfilled')
        //   .map((r: any) => r.value);
        // Filter out null values after processing
        const filteredUsers = fUsers.filter((user: any) => user !== null);

        // console.log('filteredUsers ===>>>', { filteredUsers });
        const count = filteredUsers?.length;
        const availableUsers = paginate(filteredUsers, skip, take);
        // console.log({ availableUsers });
        return {
          role,
          data: availableUsers,
          nextFrom: count > take + skip ? take + skip : false,
        };
      })
    );
    users = users
      .filter((r: any) => r.status === "fulfilled")
      .map((r: any) => r.value);

    const allCounts = await Promise.all(
      [
        UserRole.ADMIN,
        UserRole.AGENT,
        UserRole.HR,
        UserRole.MAIN_SCHEDULER,
        UserRole.SCHEDULER,
        UserRole.STUDENT,
        UserRole.TEACHER,
        UserRole.LMS_MANAGER,
      ].map(async (role: any) => {
        const nextFrom = users.find(
          (user: any) => user.role === role
        )?.nextFrom;

        return {
          nextFrom: nextFrom ? nextFrom : false,
          role,
        };
      })
    );

    return res.status(200).json({
      users,
      allCounts,
    });
  } catch (error) {
    console.log("error in available user====>>>", error);
    return res.status(400).json({ message: "Internal Server Error!", error });
  }
};

export { availableUsersTransformed };
