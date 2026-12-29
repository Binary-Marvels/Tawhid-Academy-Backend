import moment from 'moment-timezone';
import db from '../../db';
import { generateRoleBasedConditions, userProfiles } from '../user/user.utils';
import { SlotStatus, SlotType, UserRole } from '@prisma/client';
import {
  calculateDurationInMinutes,
  convertMinutesToHours,
  convertTimeToMinsInPatches,
  extractTimeAndConvertToMins,
  isDateInFlow,
  isDateInFlowWithDST,
  isTimeRangeWithin,
  paginate,
} from './slot.utils';
// this api has no changees
const availableUsersTransformed = async (newSlot: any, role: any) => {
  try {
    const {
      slotTimeStart,
      slotTimeEnd,
      timezone: tz,
      offset,
      addTimeStart,
      addTimeEnd,
      repeat: repetitionValue,
    } = newSlot;
    console.log('');
    const userIds = newSlot?.users?.map((user: any) => user?.id);

    const usersSlot = await db.user.findMany({
      where: { id: { in: userIds } },
    });

    const status =
      role === 'STUDENT'
        ? SlotStatus.TEACHER_NO_SHOW
        : SlotStatus.STUDENT_NO_SHOW;
    const type =
      role === 'TEACHER'
        ? SlotType.STUDENT_ON_LEAVE
        : SlotType.TEACHER_ON_LEAVE;

    const userByRole = usersSlot?.filter((user: any) => user?.role === role);
    const userId = userByRole[0].id;
    const userRoles = [userByRole[0]?.role];
    const timezone = tz.split('-')[0];

    if (userId) {
      const userExists = db.user.findFirst({
        where: { deleted: false, id: +userId },
      });
      if (!userExists) {
        return `The user with id ${userId} not exists!`;
      }
    }

    if (!slotTimeStart || !slotTimeEnd) {
      return 'slotTimeEnd or slotTimeEnd is missing';
    }

    if (!userRoles || userRoles.length === 0)
      return 'user-role must be at least 1';

    const roleBasedConditions: any = generateRoleBasedConditions({
      userRoles: userRoles,
      search: '',
    });

    const newAddTimeStart = +slotTimeStart;
    const newAddTimeEnd = +slotTimeEnd === 0 ? 1440 : +slotTimeEnd;
    let queryCondition;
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

    const whereCondition = {
      deleted: false,
      ...(userId ? { id: +userId } : {}),
      AND: [
        {
          OR: [
            { Student: { deleted: false } },
            {
              Admin: userQueryCondition,
            },
            {
              Teacher: userQueryCondition,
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
        {
          OR: [
            {
              Slot: {
                some: {
                  OR: [{ slotType: type }, { status: status }],
                },
              },
            },
            {
              NOT: {
                Slot: {
                  some: {
                    AND: [
                      {
                        SlotTimeInfo: {
                          some: queryCondition,
                        },
                      },
                      {
                        OR: [
                          { rRuleEnd: null },
                          {
                            rRuleEnd: {
                              gte: moment(addTimeStart)
                                .utc()
                                .subtract(1, 'hour')
                                .utc()
                                .format(),
                            },
                          },
                        ],
                      },
                      {
                        addTimeStart: {
                          gte: addTimeStart,
                          // lte: addDateEndtOfDay,
                        },
                        addTimeEnd: {
                          lte: addTimeEnd,
                        },
                      },
                      {
                        deleted: false,
                      },
                    ],
                  },
                },
              },
            },
          ],
        },
      ],
      OR: roleBasedConditions,
    };

    const filteredRoles = offset?.role ? [offset?.role] : userRoles;

    let users: any;
    users = await Promise.all(
      filteredRoles.map(async (role: any, index: number) => {
        const skip = offset?.role === role && offset?.skip ? +offset?.skip : 0;
        const take = offset?.role === role && offset?.take ? +offset?.take : 10;
        const count = await db.user.count({
          where: {
            ...whereCondition,
            ...{ role },
          },
        });

        const usersByRole = await db.user.findMany({
          where: {
            ...whereCondition,
            ...{ role },
          },
          select: {
            id: true,
            username: true,
            email: true,
            Slot: {
              where: {
                deleted: false,
                OR: [
                  {
                    repeat: 'no-repeat',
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
                      not: 'no-repeat',
                    },
                    rRuleEnd: {
                      gte: moment(addTimeStart)
                        .utc()
                        .subtract(1, 'hour')
                        .utc()
                        .format(),
                    },
                  },
                  {
                    repeat: {
                      not: 'no-repeat',
                    },
                    rRuleEnd: null,
                  },
                ],
              },
              include: {
                SlotTimeInfo: { select: { startTime: true, endTime: true } },
                Children: { where: { addTimeStart } },
              },
            },
            ...userProfiles({ userRole: userRoles }),
          },
          skip,
          take,
        });

        const fUsers: any = [];
        for (const user of usersByRole) {
          if (user?.Slot.length === 0) {
            console.log(
              '================= no slots found ====================='
            );
            fUsers.push(user);
            continue;
          } else {
            console.log('==== running ===');
            console.log('slots length ===>>>', user?.Slot?.length);
            const slots: any = [];
            for (const slot of user.Slot) {
              console.log('slot ===>>>', slot);
              const slotTimeStartInMin = +slotTimeStart;
              const slotTimeEndInMin = +slotTimeEnd === 0 ? 1440 : +slotTimeEnd;
              // do not add here teacher on leave or teacher no show

              if (
                (slot.slotType === type || slot.status === status) &&
                slot.timeStartInMin === slotTimeStartInMin &&
                slot.timeEndInMin === slotTimeEndInMin &&
                new Date(slot.addTimeStart).getTime() ===
                  new Date(addTimeStart).getTime()
              ) {
                slots.push(true);
                continue;
              }

              //please check and put utc and remove moment from params of isBefore
              if (
                slot.rRuleEnd &&
                moment(slot.rRuleEnd).isBefore(
                  moment(addTimeStart).utc().subtract(1, 'hour').utc().format()
                )
              ) {
                console.log(
                  '================= this condition is true (slot contains rRuleEnd) ================= '
                );
                slots.push(true);
                continue;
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
                'UTC'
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

              // finding grand parent slots to check whether slot is created on DST or not
              let grandParentFound: undefined | {} = {};
              if (slot.repeat !== 'no-repeat') {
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
                const rRuleEndGreater = grandParent[0]?.rRuleEnd
                  ? moment(grandParent[0].rRuleEnd).isAfter(
                      moment(addTimeStart).utc()
                    )
                  : true;
                if (grandParent && grandParent?.length > 0 && rRuleEndGreater) {
                  grandParentFound = {
                    grandParentSlot: grandParent[0].id,
                    grandParentAddTimeStart: grandParent[0].addTimeStart,
                    grandParentAddTimeEnd: grandParent[0].addTimeEnd,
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
                  const result = slot?.Children?.every((child) => {
                    if (child.slotType !== type && child.status !== status) {
                      // isIncluded = false;
                      return false;
                    }
                    // isIncluded = true;
                    return true;
                  });

                  slots.push(result);
                  continue;
                } else {
                  console.log('slot child not found');
                  const targetDuration = calculateDurationInMinutes({
                    targetEndTime: addTimeEnd,
                    targetStartTime: addTimeStart,
                  });
                  const slotDuration = calculateDurationInMinutes({
                    targetEndTime: addTimeEnd,
                    targetStartTime: addTimeStart,
                  });
                  const isDateFound = isDateInFlowWithDST({
                    date: slot.addTimeStart,
                    chosenDate: addTimeStart,
                    targetDuration,
                    flow: slot.repeat,
                    repetitionValue,
                    slotDuration,
                    timezone,
                    dbSlot: slot,
                    grandParentFound,
                    originalSlotInfo,
                  });
                  isIncluded = !isDateFound;

                  // if (isDateFound) {
                  //   console.log({
                  //     slot,
                  //     startTimeInGmt: moment(slot?.addTimeStart)
                  //       .tz('Europe/London')
                  //       .format(),
                  //   });
                  // }
                  // console.log({
                  //   isDateFound,
                  //   isIncluded,
                  // });
                  slots.push(!isDateFound);
                  continue;
                }
              } else {
                slots.push(true);
                continue;
              }
            }

            const userAvailable = slots.every((s: any) => s === true);
            // console.log({ userAvailable, slots });
            if (userAvailable) {
              fUsers.push(user);
              continue;
            } else {
              fUsers.push(null);
              continue;
            }
            // return slots.some((result) => result) ? user : null;
          }
        }

        // Filter out null values after processing
        const filteredUsers = fUsers.filter((user: any) => user !== null);

        return {
          role,
          data: filteredUsers,
          nextFrom: count > take + skip ? take + skip : false,
        };
      })
    );

    const allCounts = await Promise.all(
      [
        UserRole.ADMIN,
        UserRole.AGENT,
        UserRole.HR,
        UserRole.MAIN_SCHEDULER,
        UserRole.SCHEDULER,
        UserRole.STUDENT,
        UserRole.TEACHER,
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
    return { users, userByRole, allCounts };
  } catch (error) {
    console.log('error in available user====>>>', error);
    return error;
  }
};

const availableUsersMultiTransformed = async (slot: any, role: string) => {
  try {
    const {
      slotTimeStart: parentSlotStartTime,
      slotTimeEnd: parentSlotEndTime,
      selectedDate,
      search,
      timezone: tz,
      offset,
      addTimeStart: parentSlotTimeStart,
      addTimeEnd: parentSlotTimeEnd,
      repetitionValue: parentSlotRepeat,
      linkedSlots,
      userId,
    } = slot;
    console.log(
      '======================================== QUERY START ================================='
    );
    // console.log('userId>>>>>>>>>>>>>>>>>>', userId);
    const timezone = tz.split('-')[0];
    if (userId) {
      const userExists: any = db.user.findFirst({
        where: { deleted: false, id: +userId },
      });
      if (!userExists) {
        return `The user with id ${userId} not exists!`;
      }

      if (userExists.archived) {
        return `${userExists.username} is archived!`;
      }
    }

    if (!parentSlotStartTime || !parentSlotEndTime) {
      return 'slotTimeEnd or slotTimeEnd is missing';
    }

    const linkedSlotsDetail = await db.slot.findMany({
      where: {
        deleted: false,
        ...(linkedSlots && linkedSlots.length !== 0
          ? {
              id: {
                in: linkedSlots?.map((id: any) => +id),
              },
            }
          : {}),
      },
      select: {
        timeStartInMin: true,
        timeEndInMin: true,
        addTimeStart: true,
        addTimeEnd: true,
        repeat: true,
      },
    });

    const formateLinkedSlots = linkedSlotsDetail.map((slot: any) => ({
      addTimeStart: moment(slot.addTimeStart).utc().format(),
      addTimeEnd: moment(slot.addTimeEnd).utc().format(),
      slotTimeStart: slot.timeStartInMin + '',
      slotTimeEnd: slot.timeEndInMin + '',
      repetitionValue: slot.repeat,
    }));

    const totalSlots = [
      {
        addTimeStart: parentSlotTimeStart,
        addTimeEnd: parentSlotTimeEnd,
        repetitionValue: parentSlotRepeat,
        slotTimeStart: parentSlotStartTime,
        slotTimeEnd: parentSlotEndTime,
      },
      ...(linkedSlots && linkedSlots?.length !== 0 ? formateLinkedSlots : []),
    ];
    let totalUsers: any = [];

    const userRoles = [role];
    if (!userRoles || userRoles.length === 0)
      return 'user-role must be at least 1';
    const roleBasedConditions: any = generateRoleBasedConditions({
      userRoles: userRoles,
      search,
    });

    let queryCondition: any = { OR: [] };
    let userQueryCondition: any = { AND: [] };
    let timeValidation: any = { AND: [] };

    totalSlots?.forEach((ts: any) => {
      const newAddTimeStart = +ts?.slotTimeStart;
      const newAddTimeEnd = +ts?.slotTimeEnd === 0 ? 1440 : +ts?.slotTimeEnd;

      if (newAddTimeStart < newAddTimeEnd) {
        queryCondition.OR.push({
          startTime: { lte: newAddTimeEnd - 1 },
          endTime: { gte: newAddTimeStart + 1 },
        });
      } else {
        queryCondition.OR.push({
          OR: [
            { startTime: { lte: newAddTimeEnd - 1 } },
            { endTime: { gte: newAddTimeStart + 1 } },
          ],
        });
      }

      if (newAddTimeStart < newAddTimeEnd) {
        userQueryCondition.AND.push({
          UserTimeInfo: {
            some: {
              startTime: { lte: newAddTimeStart },
              endTime: { gte: newAddTimeEnd },
            },
          },
        });
      } else if (newAddTimeStart > newAddTimeEnd) {
        userQueryCondition.AND.push({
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
        });
      }

      timeValidation.AND.push({
        addTimeStart: {
          gte: ts?.addTimeStart,
          // lte: addDateEndtOfDay,
        },
        addTimeEnd: {
          lte: ts?.addTimeEnd,
        },
      });
    });

    const whereCondition = {
      // ...(8 ? { id: +8 } : {}),
      deleted: false,
      archived: false,

      AND: [
        {
          Teacher: userQueryCondition,
        },
        {
          OR: [
            {
              Slot: {
                some: {
                  OR: [
                    { slotType: SlotType.STUDENT_ON_LEAVE },
                    { status: SlotStatus.STUDENT_NO_SHOW },
                  ],
                },
              },
            },
            {
              NOT: {
                Slot: {
                  some: {
                    AND: [
                      // time comparision
                      {
                        SlotTimeInfo: {
                          some: queryCondition,
                        },
                      },

                      {
                        OR: [
                          {
                            repeat: {
                              not: 'no-repeat',
                            },
                            rRuleEnd: null,
                          },
                          {
                            repeat: {
                              not: 'no-repeat',
                            },
                            rRuleEnd: {
                              gte: selectedDate,
                            },
                          },
                          {
                            repeat: 'no-repeat',
                            addTimeStart: {
                              gte: parentSlotTimeStart,
                              // lte: addDateEndtOfDay,
                            },
                            addTimeEnd: {
                              lte: parentSlotTimeEnd,
                            },
                          },
                        ],
                      },
                      {
                        deleted: false,
                      },
                    ],
                  },
                },
              },
            },
          ],
        },
      ],
      OR: roleBasedConditions,
    };

    const usersByRole = await db.user.findMany({
      where: {
        ...whereCondition,
        ...{ role: UserRole.TEACHER },
      },
      select: {
        id: true,
        username: true,
        email: true,
        Slot: {
          where: {
            deleted: false,
            OR: [
              {
                repeat: 'no-repeat',
                addTimeStart: {
                  gte: moment(selectedDate).utc().format(),
                },
              },
              {
                repeat: {
                  not: 'no-repeat',
                },
                rRuleEnd: {
                  gte: moment(selectedDate).utc().format(),
                },
              },
              {
                repeat: {
                  not: 'no-repeat',
                },
                rRuleEnd: null,
              },
            ],
          },
          include: {
            SlotTimeInfo: { select: { startTime: true, endTime: true } },
            Children: {
              where: {
                addTimeStart: {
                  gte: selectedDate,
                },
              },
            },
          },
        },
        ...userProfiles({ userRole: userRoles }),
      },
      // skip,
      // take,
    });

    // console.log('usersByRole===>>>', usersByRole?.length, usersByRole);
    // console.log('i am here>>>>>>>>>>>>>>>>>>>>>>>>>>>>>', usersByRole);

    const filteredUsers = usersByRole?.filter((user: any, index: any) => {
      // Check each slot of the user
      if (user?.Slot?.length === 0) {
        return true;
      } else {
        const slotsAll = totalSlots?.every((ts: any) => {
          const slots = user.Slot.every((slot: any) => {
            if (
              ['Daily', 'Weekly', 'Monthly', 'Yearly', 'no-repeat'].includes(
                slot.repeat
              )
            ) {
              const slotTimeStartInMin = +ts?.slotTimeStart;
              const slotTimeEndInMin =
                +ts?.slotTimeEnd === 0 ? 1440 : +ts?.slotTimeEnd;
              // do not add here teacher on leave or teacher no show
              if (
                (slot.slotType === SlotType.STUDENT_ON_LEAVE ||
                  slot.status === SlotStatus.STUDENT_NO_SHOW) &&
                slot.timeStartInMin === slotTimeStartInMin &&
                slot.timeEndInMin === slotTimeEndInMin &&
                new Date(slot.addTimeStart).getTime() ===
                  new Date(ts?.addTimeStart).getTime()
              ) {
                return true;
              }

              //please check and put utc and remove moment from params of isBefore
              if (
                slot.rRuleEnd &&
                moment(slot.rRuleEnd).isBefore(
                  moment(ts?.addTimeStart).utc().format()
                )
              ) {
                // console.log('========run========');
                return true;
              }

              const slotInfo = convertTimeToMinsInPatches(
                convertMinutesToHours({
                  minutes: extractTimeAndConvertToMins({
                    utcString: ts?.addTimeStart,
                  }),
                }),
                convertMinutesToHours({
                  minutes: extractTimeAndConvertToMins({
                    utcString: ts?.addTimeEnd,
                  }),
                }),
                'UTC'
              )?.filter((slot: any) => slot.startTime !== slot.endTime);

              const arrayMatched = isTimeRangeWithin({
                timeArray1: slotInfo,
                timeArray2: slot.SlotTimeInfo,
              });

              let isIncluded;
              if (arrayMatched) {
                if (slot?.Children?.length > 0) {
                  // do not add here teacher on leave or teacher no show
                  slot?.Children?.every((child: any) => {
                    if (
                      child.slotType !== SlotType.STUDENT_ON_LEAVE &&
                      child.status !== SlotStatus.STUDENT_NO_SHOW
                    ) {
                      isIncluded = false;
                      return isIncluded;
                    }
                    isIncluded = true;
                    return isIncluded;
                  });
                } else {
                  isIncluded = isDateInFlow({
                    date: slot.addTimeStart,
                    chosenDate: ts?.addTimeStart,

                    flow: slot.repeat,
                    repetitionValue: ts?.repetitionValue,
                    timezone,
                    dbSlot: slot,
                  });

                  ('------------------------------------------------------------------------------------- EOL -------------------------------------------------------------------------------------');
                  // );
                  return !isIncluded;
                }
              } else {
                return true;
              }
              return isIncluded;
            } else {
              return true;
            }
          });
          if (index === 0) {
            // console.log('slot>>>>>', slots);
          }
          return slots;
        });
        if (index === 0) {
          // console.log('slotsAll===>>>', slotsAll);
        }
        return slotsAll;
      }
    });

    totalUsers = [
      {
        role: 'TEACHER',
        data: filteredUsers,
      },
    ];

    return {
      users: totalUsers,
    };
  } catch (error) {
    console.log('error in available user====>>>', error);
    return error;
  }
};

export { availableUsersTransformed, availableUsersMultiTransformed };
