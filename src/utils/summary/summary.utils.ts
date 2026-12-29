/* eslint-disable no-plusplus */
/* eslint-disable function-paren-newline */
/* eslint-disable implicit-arrow-linebreak */
/* eslint-disable operator-linebreak */
import dayjs from "dayjs";
import { RRule, RRuleSet } from "rrule";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import customParseFormat from "dayjs/plugin/customParseFormat";
import moment from "moment-timezone";
import { Prisma, SlotStatus, SlotType, UserRole } from "@prisma/client";
import db from "../../db";
import {
  convertSlotTimes,
  extractTimeAndConvertToMins,
  firstNameLastName,
  sendingFirstLastName,
} from "../slot/slot.utils";

const convertTimeToMinutes = (time: string) => {
  const [hours, minutes] = time.split(":");
  return Number(hours) * 60 + Number(minutes);
};

function convertTimeToMinsInPatches(
  st: number,
  et: number,
  toTimezone: string,
) {
  const defaultDate = moment().utc().startOf("day"); // Default date

  // const startUTC = dayjs.utc(defaultDate).add(st, 'minute');
  // const endUTC = dayjs.utc(defaultDate).add(et, 'minute');
  // const start = dayjs.tz(startUTC, 'UTC').tz(toTimezone);
  // const end = dayjs.tz(endUTC, 'UTC').tz(toTimezone);
  const startUTC = moment(defaultDate).utc().add(st, "minutes");
  const endUTC = moment(defaultDate).utc().add(et, "minutes");
  const start = moment(startUTC.format()).tz(toTimezone);
  const end = moment(endUTC.format()).tz(toTimezone);

  const result = [];

  // Check if the end time is on the next day
  if (
    // eslint-disable-next-line operator-linebreak
    start.format("HH:mm") > end.format("HH:mm")
  ) {
    result.push({
      startTime: convertTimeToMinutes(start.format("HH:mm")),
      endTime: convertTimeToMinutes("24:00"),
    });
    result.push({
      startTime: convertTimeToMinutes("00:00"),
      endTime: convertTimeToMinutes(end.add(1, "day").format("HH:mm")),
    });
  } else {
    result.push({
      startTime: convertTimeToMinutes(start.format("HH:mm")),
      endTime: convertTimeToMinutes(end.format("HH:mm")),
    });
  }

  return result;
}

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(customParseFormat);

const getSlots = async ({
  startDate,
  endDate,
  teachers,
  students,
  slotTypes,
  statuses,
  multipleTimeRows,
  skipTeachers,
  takeTeachers,
  agentIds,
  ownDemosOnlyAgentId,
  ignoreArchivedUsers,
}: {
  startDate: string;
  endDate: string;
  teachers?: number[];
  agentIds?: number[];
  /** When set, DEMO slots are limited to the ones this agent created. */
  ownDemosOnlyAgentId?: number;
  students?: number[];
  slotTypes?: string[];
  statuses?: string[];
  multipleTimeRows?: any;
  skipTeachers?: number;
  takeTeachers?: number;
  ignoreArchivedUsers?: boolean | string;
}) => {
  let teachersIds: any = null;
  let selectedTeachers = null;
  let studentIds: any = null;
  let teachersofStudent: any = [];
  let selectedStudents = null;

  if (teachers) {
    teachersIds = teachers?.map((teacher) => Number(teacher));
    selectedTeachers = await db.user.findMany({
      where: {
        deleted: false,
        role: UserRole.TEACHER,
        ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
        ...(teachersIds.length !== 0 ? { id: { in: teachersIds } } : {}),
        NOT: { Teacher: null },
      },
      orderBy: [
        {
          Teacher: {
            firstName: "asc",
          },
        },
        {
          Teacher: {
            createdAt: "asc",
          },
        },
      ],
      include: { Teacher: { include: { UserTimeInfo: true } }, File: true },
    });
  } else {
    if (students && students?.length > 0) {
      selectedTeachers = null;
    } else {
      selectedTeachers = await db.user.findMany({
        where: {
          deleted: false,
          role: UserRole.TEACHER,
          ...(ignoreArchivedUsers === "true" ? { archived: false } : {}),
          NOT: { Teacher: null },
        },
        orderBy: [
          {
            Teacher: {
              firstName: "asc",
            },
          },
          {
            Teacher: {
              lastName: "asc",
            },
          },
        ],
        include: { Teacher: { include: { UserTimeInfo: true } }, File: true },
        // ...((slotTypes || statuses) && skipTeachers && takeTeachers
        //   ? { skip: 0, take: skipTeachers + takeTeachers }
        //   : { skip: skipTeachers, take: takeTeachers }),
        skip: skipTeachers,
        take: takeTeachers,
      });
      teachersIds = selectedTeachers?.map((teacher) => teacher.id);
    }
  }

  // filter only student id
  if (students && students?.length > 0) {
    studentIds = students?.map((student) => Number(student));
    selectedStudents = await db.user.findMany({
      where: {
        deleted: false,
        role: UserRole.STUDENT,
        ...(studentIds.length !== 0 ? { id: { in: studentIds } } : {}),
        NOT: { Student: null },
      },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        Slot: {
          where: {
            User: {
              some: {
                ...(teachersIds?.length > 0
                  ? {
                      AND: [
                        { id: { in: studentIds } },
                        { id: { in: teachersIds } },
                      ],
                    }
                  : { id: { in: studentIds } }),
              },
            },
          },
          include: { User: { include: { Teacher: true } } },
        },
        Student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            User: {
              select: {
                deleted: false,
                id: true,
                File: { where: { deleted: false } },
              },
            },
            // Teacher: {
            //   where: {
            //     Student: { some: { User: { id: { in: studentIds } } } },
            //   },
            //   include: {
            //     User: {
            //       select: { id: true, username: true, email: true, role: true },
            //     },
            //     File: true,
            //     UserTimeInfo: true,
            //   },
            // },
          },
        },

        File: true,
      },
    });
    selectedStudents?.forEach((student) => {
      student?.Slot?.forEach((slot) => {
        slot?.User?.forEach((user) => {
          const newUser = { ...user };
          delete (newUser as { password?: string }).password;
          if (user.role === UserRole.TEACHER) {
            teachersofStudent.push(user);
          }
        });
      });

      // student?.Student?.Teacher?.forEach((teacher) => {
      //   const teachers = {
      //     ...(teacher?.User || {}),
      //     Teacher: {
      //       ...teacher,
      //       User: undefined,
      //     },
      //   };
      //   teachersofStudent.push(teachers);
      // });
    });
  }

  // filter only student id
  let slotTypeEnums: any = null;
  if (slotTypes?.length !== 0) {
    slotTypeEnums = slotTypes?.map(
      (type) => SlotType[type as keyof typeof SlotType],
    );
  }

  let statusesEnums: any = null;
  if (statuses?.length !== 0) {
    statusesEnums = statuses?.map(
      (type) => SlotStatus[type as keyof typeof SlotStatus],
    );
  }

  const repeat = ["Weekly", "Monthly", "Yearly", "Daily"];

  let parentSlots: any = [];
  if (multipleTimeRows && multipleTimeRows?.length !== 0) {
    const result = await Promise.all(
      await multipleTimeRows?.map(async (row: any) => {
        if (row?.time) {
          return await Promise.all(
            row?.time?.map(async (timeRow: any) => {
              // console.log('timeRow[1]===>>>', moment(timeRow[1]).format());
              const startTime = moment(timeRow[0]).utc().format();
              const endTime = moment(timeRow[1]).utc().format();
              // console.log('startTime==>>', { startTime, endTime });

              let newAddTimeStart;
              let newAddTimeEnd;

              const newAddTimeStartOrg = extractTimeAndConvertToMins({
                utcString: startTime,
              });

              const newAddTimeEndOrg = extractTimeAndConvertToMins({
                utcString: endTime,
              });

              //  this logic is for getting slot one hour earlier and one hour later (for DST effect)
              if (newAddTimeStartOrg === 0) {
                newAddTimeStart = 1380;
              } else if (newAddTimeStartOrg === 30) {
                newAddTimeStart = 1410;
              } else {
                newAddTimeStart = newAddTimeStartOrg - 60;
              }

              if (newAddTimeEndOrg === 1440) {
                newAddTimeEnd = 60;
              } else if (newAddTimeEndOrg === 1410) {
                newAddTimeEnd = 30;
              } else {
                newAddTimeEnd = newAddTimeEndOrg + 60;
              }

              // console.log({ newAddTimeStart, newAddTimeEnd });

              let queryCondition;
              if (newAddTimeStart < newAddTimeEnd) {
                // Standard scenario
                queryCondition = {
                  startTime: { lte: newAddTimeEnd - 1 },
                  endTime: { gte: newAddTimeStart + 1 },
                };
              } else {
                // Across-midnight scenario
                queryCondition = {
                  OR: [
                    { startTime: { lte: newAddTimeEnd - 1 } },
                    { endTime: { gte: newAddTimeStart + 1 } },
                  ],
                };
              }

              const slots = await db.slot.findMany({
                where: {
                  deleted: false,
                  OR: [
                    {
                      AND: [
                        {
                          // repeat: { notIn: repeat }, // no-repeat
                          repeat: "no-repeat", // no-repeat
                        },
                        {
                          addTimeStart: {
                            gte: startDate,
                            lte: endDate,
                          },
                        },
                      ],
                    },
                    // me and shahmir did this (just to pick necessary repeated slots)
                    {
                      OR: [
                        { repeat: { in: repeat }, rRuleEnd: null },
                        {
                          repeat: { in: repeat },
                          rRuleEnd: {
                            gte: moment(startDate)
                              .utc()
                              .subtract(1, "hour")
                              .utc()
                              .format(),
                          },
                        },
                      ],
                    },
                  ],
                  SlotTimeInfo: {
                    some: queryCondition,
                  },
                  ...(agentIds &&
                    agentIds?.length > 0 && {
                      History: {
                        some: {
                          action: "SLOT_CREATED",
                          User: {
                            deleted: false,
                            archived: false,

                            role: UserRole.AGENT,
                            id: { in: agentIds },
                          },
                        },
                      },
                    }),
                  // An agent sees every slot, but only the DEMOs they created themselves.
                  ...(ownDemosOnlyAgentId && {
                    NOT: {
                      slotType: SlotType.DEMO,
                      History: {
                        none: {
                          action: "SLOT_CREATED",
                          userId: ownDemosOnlyAgentId,
                        },
                      },
                    },
                  }),

                  ...(slotTypeEnums ? { slotType: { in: slotTypeEnums } } : {}),
                  ...(statusesEnums ? { status: { in: statusesEnums } } : {}),
                  ...(slotTypeEnums && statusesEnums
                    ? {
                        AND: [
                          { slotType: { in: slotTypeEnums } },
                          { status: { in: statusesEnums } },
                        ],
                      }
                    : {}),
                  ...(teachersIds
                    ? {
                        User: { some: { id: { in: teachersIds } } },
                      }
                    : {}),
                  ...(studentIds
                    ? {
                        User: { some: { id: { in: studentIds } } },
                      }
                    : {}),
                },
                orderBy: {
                  createdAt: "desc",
                },
                select: {
                  RootParent: {
                    select: { id: true, addTimeStart: true, addTimeEnd: true },
                  },
                  id: true,
                  repeat: true,
                  addDate: true,
                  addTimeStart: true,
                  addTimeEnd: true,
                  slotType: true,
                  status: true,
                  timezone: true,
                  notes: true,
                  AssessmentAttempt: { where: { deleted: false } },
                  rRuleEnd: true,
                  Children: {
                    where: {
                      ...(agentIds &&
                        agentIds?.length > 0 && {
                          History: {
                            some: {
                              action: "SLOT_CREATED",
                              User: {
                                deleted: false,
                                archived: false,
                                role: UserRole.AGENT,
                                id: { in: agentIds },
                              },
                            },
                          },
                        }),
                    },
                    select: {
                      addTimeStart: true,
                    },
                  },
                  Course: true,
                  DemoCourse: { where: { deleted: false } },
                  Mushaf: { where: { deleted: false } },
                  User: {
                    select: {
                      id: true,
                      username: true,
                      role: true,
                      Student: {
                        select: {
                          firstName: true,
                          lastName: true,
                          guardianName: true,
                        },
                      },
                      Teacher: firstNameLastName,
                      File: {
                        select: {
                          url: true,
                          id: true,
                        },
                      },
                    },
                  },
                  History: {
                    where: {
                      action: "SLOT_CREATED",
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
                },
              });

              // slot formation for user
              return slots?.map((slot: any) => ({
                ...(slot?.RootParent
                  ? {
                      grandParentSlot: slot.RootParent.id,
                      grandParentAddTimeStart: slot.RootParent.addTimeStart,
                      grandParentAddTimeEnd: slot.RootParent.addTimeEnd,
                    }
                  : {
                      grandParentSlot: undefined,
                      grandParentAddTimeStart: undefined,
                      grandParentAddTimeEnd: undefined,
                    }),
                ...slot,
                ...(slot?.History?.length !== 0
                  ? {
                      Creator: {
                        role: slot?.History[0]?.User?.role,
                        ...sendingFirstLastName({
                          user: slot?.History[0]?.User,
                        }),
                      },
                    }
                  : { Creator: null }),
                User: slot?.User?.map((user: any) => ({
                  name: user?.username,
                  id: user.id,
                  role: user.role,
                  ...sendingFirstLastName({ user }),
                  ...(user.File
                    ? {
                        src: `${process.env.BACKEND_BASEURL}/${user.File.url}`,
                        imageId: user.File.id,
                      }
                    : {}),
                })),
              }));
            }),
          );
        } else {
          const slots = await db.slot.findMany({
            where: {
              deleted: false,
              OR: [
                {
                  AND: [
                    {
                      repeat: { notIn: repeat },
                    },
                    {
                      addDate: {
                        gte: startDate,
                        lte: endDate,
                      },
                    },
                  ],
                },
                // me and shahmir did this (just to pick necessary repeated slots)
                {
                  OR: [
                    { repeat: { in: repeat }, rRuleEnd: null },
                    {
                      repeat: { in: repeat },
                      rRuleEnd: {
                        gte: moment(startDate)
                          .utc()
                          .subtract(1, "hour")
                          .utc()
                          .format(),
                      },
                    },
                  ],
                },
              ],
              ...(agentIds &&
                agentIds?.length > 0 && {
                  History: {
                    some: {
                      action: "SLOT_CREATED",
                      User: {
                        deleted: false,
                        archived: false,
                        role: UserRole.AGENT,
                        id: { in: agentIds },
                      },
                    },
                  },
                }),
              // An agent sees every slot, but only the DEMOs they created themselves.
              ...(ownDemosOnlyAgentId && {
                NOT: {
                  slotType: SlotType.DEMO,
                  History: {
                    none: {
                      action: "SLOT_CREATED",
                      userId: ownDemosOnlyAgentId,
                    },
                  },
                },
              }),
              ...(slotTypeEnums ? { slotType: { in: slotTypeEnums } } : {}),
              ...(statusesEnums ? { status: { in: statusesEnums } } : {}),
              ...(slotTypeEnums && statusesEnums
                ? {
                    AND: [
                      { slotType: { in: slotTypeEnums } },
                      { status: { in: statusesEnums } },
                    ],
                  }
                : {}),
              ...(teachersIds
                ? {
                    User: { some: { id: { in: teachersIds } } },
                  }
                : {}),
              ...(studentIds
                ? {
                    User: { some: { id: { in: studentIds } } },
                  }
                : {}),
            },
            orderBy: {
              createdAt: "desc",
            },
            select: {
              RootParent: {
                select: { id: true, addTimeStart: true, addTimeEnd: true },
              },
              id: true,
              repeat: true,
              addDate: true,
              AssessmentAttempt: { where: { deleted: false } },
              addTimeStart: true,
              addTimeEnd: true,
              slotType: true,
              status: true,
              timezone: true,
              notes: true,
              rRuleEnd: true,
              Children: {
                where: {
                  ...(agentIds &&
                    agentIds?.length > 0 && {
                      History: {
                        some: {
                          action: "SLOT_CREATED",
                          User: {
                            deleted: false,
                            archived: false,
                            role: UserRole.AGENT,
                            id: { in: agentIds },
                          },
                        },
                      },
                    }),
                },
                select: {
                  addTimeStart: true,
                },
              },
              Course: true,
              DemoCourse: { where: { deleted: false } },
              Mushaf: { where: { deleted: false } },
              User: {
                select: {
                  id: true,
                  username: true,
                  role: true,
                  Student: {
                    select: {
                      firstName: true,
                      lastName: true,
                      guardianName: true,
                    },
                  },
                  Teacher: firstNameLastName,
                  File: {
                    select: {
                      url: true,
                      id: true,
                    },
                  },
                },
              },
              History: {
                where: {
                  action: "SLOT_CREATED",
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
            },
          });

          // slot formation for user
          return slots?.map((slot: any) => ({
            ...(slot?.RootParent
              ? {
                  grandParentSlot: slot.RootParent.id,
                  grandParentAddTimeStart: slot.RootParent.addTimeStart,
                  grandParentAddTimeEnd: slot.RootParent.addTimeEnd,
                }
              : {
                  grandParentSlot: undefined,
                  grandParentAddTimeStart: undefined,
                  grandParentAddTimeEnd: undefined,
                }),
            ...slot,
            ...(slot?.History?.length !== 0
              ? {
                  Creator: {
                    role: slot?.History[0]?.User?.role,
                    ...sendingFirstLastName({ user: slot?.History[0]?.User }),
                  },
                }
              : { Creator: null }),
            User: slot?.User?.map((user: any) => ({
              name: user?.username,
              id: user.id,
              role: user.role,
              ...sendingFirstLastName({ user }),
              ...(user.File
                ? {
                    src: `${process.env.BACKEND_BASEURL}/${user.File.url}`,
                    imageId: user.File.id,
                  }
                : {}),
            })),
          }));
        }
      }),
    );
    parentSlots = result.flat(2);
  } else {
    const slots = await db.slot.findMany({
      where: {
        deleted: false,
        OR: [
          {
            AND: [
              {
                repeat: { notIn: repeat },
              },
              {
                addTimeStart: {
                  gte: startDate,
                  lte: endDate,
                },
              },
            ],
          },
          // me and shahmir did this (just to pick necessary repeated slots)
          {
            OR: [
              { repeat: { in: repeat }, rRuleEnd: null },
              {
                repeat: { in: repeat },
                rRuleEnd: {
                  gte: moment(startDate)
                    .utc()
                    .subtract(1, "hour")
                    .utc()
                    .format(),
                },
              },
            ],
          },
        ],
        ...(agentIds &&
          agentIds?.length > 0 && {
            History: {
              some: {
                action: "SLOT_CREATED",
                User: {
                  deleted: false,
                  archived: false,
                  role: UserRole.AGENT,
                  id: { in: agentIds },
                },
              },
            },
          }),
        // An agent sees every slot, but only the DEMOs they created themselves.
        ...(ownDemosOnlyAgentId && {
          NOT: {
            slotType: SlotType.DEMO,
            History: {
              none: { action: "SLOT_CREATED", userId: ownDemosOnlyAgentId },
            },
          },
        }),
        ...(slotTypeEnums ? { slotType: { in: slotTypeEnums } } : {}),
        ...(statusesEnums ? { status: { in: statusesEnums } } : {}),
        ...(slotTypeEnums && statusesEnums
          ? {
              AND: [
                { slotType: { in: slotTypeEnums } },
                { status: { in: statusesEnums } },
              ],
            }
          : {}),
        ...(teachersIds
          ? {
              User: { some: { id: { in: teachersIds } } },
            }
          : {}),
        ...(studentIds
          ? {
              User: { some: { id: { in: studentIds } } },
            }
          : {}),
      },
      orderBy: {
        createdAt: "desc",
      },
      select: {
        RootParent: {
          select: { id: true, addTimeStart: true, addTimeEnd: true },
        },
        id: true,
        repeat: true,
        addDate: true,
        addTimeStart: true,
        addTimeEnd: true,
        slotType: true,
        status: true,
        timezone: true,
        notes: true,
        rRuleEnd: true,
        AssessmentAttempt: { where: { deleted: false } },
        Children: {
          where: {
            ...(agentIds &&
              agentIds?.length > 0 && {
                History: {
                  some: {
                    action: "SLOT_CREATED",
                    User: {
                      deleted: false,
                      archived: false,
                      role: UserRole.AGENT,
                      id: { in: agentIds },
                    },
                  },
                },
              }),
          },
          select: {
            addTimeStart: true,
          },
        },
        Course: true,
        DemoCourse: { where: { deleted: false } },
        Mushaf: { where: { deleted: false } },
        User: {
          select: {
            id: true,
            username: true,
            role: true,
            Student: {
              select: {
                firstName: true,
                lastName: true,
                guardianName: true,
              },
            },
            Teacher: firstNameLastName,
            File: {
              select: {
                url: true,
                id: true,
              },
            },
          },
        },
        History: {
          where: {
            action: "SLOT_CREATED",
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
      },
    });

    // slots formation for user
    parentSlots = slots?.map((slot: any) => ({
      ...(slot?.RootParent
        ? {
            grandParentSlot: slot.RootParent.id,
            grandParentAddTimeStart: slot.RootParent.addTimeStart,
            grandParentAddTimeEnd: slot.RootParent.addTimeEnd,
          }
        : {
            grandParentSlot: undefined,
            grandParentAddTimeStart: undefined,
            grandParentAddTimeEnd: undefined,
          }),
      ...slot,
      ...(slot?.History?.length !== 0
        ? {
            Creator: {
              role: slot?.History[0]?.User?.role,
              ...sendingFirstLastName({ user: slot?.History[0]?.User }),
            },
          }
        : { Creator: null }),
      User: slot?.User?.map((user: any) => ({
        name: user?.username,
        id: user.id,
        role: user.role,
        ...sendingFirstLastName({ user }),
        ...(user.File
          ? {
              src: `${process.env.BACKEND_BASEURL}/${user.File.url}`,
              imageId: user.File.id,
            }
          : {}),
      })),
    }));
  }

  let combinedArray;
  if (selectedTeachers && teachersofStudent?.length > 0) {
    combinedArray = [
      ...teachersofStudent,
      ...selectedTeachers.filter(
        (teacher) => !teachersofStudent.some((t: any) => t.id === teacher.id),
      ),
    ];
  } else {
    combinedArray = selectedTeachers ? selectedTeachers : teachersofStudent;
  }

  return {
    parentSlots,
    teachers: combinedArray,
    students: selectedStudents,
  };
};

function isTimeOverlap({
  time1,
  time2,
  bookedSlot,
  freeSlot,
}: {
  time1: string;
  time2: string;
  bookedSlot: any;
  freeSlot: any;
}) {
  if (
    bookedSlot.addDate === freeSlot.addDate &&
    +bookedSlot.teacherId === +freeSlot.teacherId
  ) {
    const format = "h:mm A"; // Format of the input time strings

    const parseTime = (time: any) => dayjs(time, format);
    // eslint-disable-next-line prefer-const
    let [start1, end1] = time1.split(" - ").map(parseTime);
    // eslint-disable-next-line prefer-const
    let [start2, end2] = time2.split(" - ").map(parseTime);

    // Adjust if end time is on the next day
    if (end1.isBefore(start1)) {
      end1 = end1.add(1, "day");
    }
    if (end2.isBefore(start2)) {
      end2 = end2.add(1, "day");
    }

    // Check for overlap
    return start2.isBefore(end1) && start1.isBefore(end2);
  }
  return false;
}

function convertTo24HourFormat(time: any) {
  // Split the time by space to separate the time and the period (AM/PM)
  const [timePart, period] = time.split(" ");
  // eslint-disable-next-line prefer-const
  let [hours, minutes] = timePart.split(":");

  // Convert hours to number to perform calculations
  hours = parseInt(hours, 10);

  // Adjust hours based on AM/PM
  if (period === "PM" && hours < 12) {
    hours += 12;
  } else if (period === "AM" && hours === 12) {
    hours = 0;
  }

  // Return the time in 24-hour format
  return `${hours.toString().padStart(2, "0")}:${minutes}`;
}

function compareStartTimes(slotStartTime: any, rangeStartTime: any) {
  // console.log('slotStartTime', slotStartTime, 'rangeStartTime', rangeStartTime);
  // Convert both times to 'Date' objects for today
  const date1 = new Date(`1970-01-01T${convertTo24HourFormat(slotStartTime)}Z`);
  const date2 = new Date(
    `1970-01-01T${convertTo24HourFormat(rangeStartTime)}Z`,
  );

  // Compare the 'Date' objects
  if (date1 >= date2) {
    return true;
  }
  return false;
}

function compareEndTimes(slotEndTime: any, rangeEndTime: any) {
  // console.log('slotEndTime==>>', slotEndTime, rangeEndTime);
  // Convert both times to 'Date' objects for today
  // const date1 = new Date(`1970-01-01T${convertTo24HourFormat(slotEndTime)}Z`);
  const date1 = new Date(
    slotEndTime === "12:00 AM"
      ? `1970-01-02T${convertTo24HourFormat(slotEndTime)}Z`
      : `1970-01-01T${convertTo24HourFormat(slotEndTime)}Z`,
  );
  const date2 = new Date(
    rangeEndTime === "12:00 AM"
      ? `1970-01-02T${convertTo24HourFormat(rangeEndTime)}Z`
      : `1970-01-01T${convertTo24HourFormat(rangeEndTime)}Z`,
  );

  // Compare the 'Date' objects
  if (date1 <= date2) {
    return true;
  }

  return false;
}

const isTimeWithinRange = (
  rangeTime: any,
  slotStartTime: any,
  slotEndTime: any,
) => {
  return moment(rangeTime, "hh:mm A").isBetween(
    moment(slotStartTime, "hh:mm A"),
    moment(slotEndTime, "hh:mm A"),
    undefined,
    "[]",
  );
};

const isTimeWithinRangeStartTime = (
  rangeTime: any,
  slotStartTime: any,
  slotEndTime: any,
  consoleShow?: any,
) => {
  // const rangeTime = rangeTime_ === '12:00 AM' ? '11:59 PM' : rangeTime_;
  // const slotStartTime =
  //   slotStartTime_ === '12:00 AM' ? '11:59 PM' : slotStartTime_;
  // const slotEndTime = slotEndTime_ === '12:00 AM' ? '11:59 PM' : slotEndTime_;
  if (moment(rangeTime, "hh:mm A").isSame(moment(slotEndTime, "hh:mm A"))) {
    return false;
  }

  return moment(rangeTime, "hh:mm A").isBetween(
    moment(slotStartTime, "hh:mm A"),
    moment(slotEndTime, "hh:mm A"),
    undefined,
    "[]",
  );
};
const isTimeWithinRangeEndTime = (
  rangeTime_: any,
  slotStartTime_: any,
  slotEndTime_: any,
  consoleShow?: any,
) => {
  const rangeTime = rangeTime_ === "12:00 AM" ? "11:59 PM" : rangeTime_;
  const slotStartTime =
    slotStartTime_ === "12:00 AM" ? "11:59 PM" : slotStartTime_;
  const slotEndTime = slotEndTime_ === "12:00 AM" ? "11:59 PM" : slotEndTime_;
  if (moment(rangeTime, "hh:mm A").isSame(moment(slotStartTime, "hh:mm A"))) {
    return false;
  }
  // if (consoleShow) {
  //   console.log(
  //     'RANGE END TIME FUNCTION',
  //     rangeTime,
  //     slotStartTime,
  //     slotEndTime
  //   );
  // }
  return moment(rangeTime, "hh:mm A").isBetween(
    moment(slotStartTime, "hh:mm A"),
    moment(slotEndTime, "hh:mm A"),
    undefined,
    "[]",
  );
};
// const isTimeWithinRange = (
//   rangeTime: any,
//   slotStartTime: any,
//   slotEndTime: any
// ) => {
//   return moment(rangeTime, 'hh:mm A').isBetween(
//     moment(slotStartTime, 'hh:mm A'),
//     moment(slotEndTime, 'hh:mm A'),
//     undefined,
//     '[]'
//   );
// };

const isSlotWithinTimeRanges = ({
  slotStart,
  slotEnd,
  multipleTimeRows,
  selectedTimezone,
  day,
  consoleShow,
}: any) =>
  multipleTimeRows.some((timeRow: any) => {
    // console.log('timeRow===>>>', timeRow);
    // Extract time in 'HH:mm' format
    let isStartSameOrAfter = true;
    let isEndSameOrBefore = true;
    let dayWise = true;
    if (Array.isArray(timeRow?.time) && timeRow?.time[0] !== null) {
      for (let i = 0; i < timeRow.time.length; i++) {
        const time = timeRow.time[i];
        const format = "hh:mm A";
        const rangeStartTime =
          time && moment(time[0]).tz(selectedTimezone).format(format);
        const rangeEndTime =
          time && moment(time[1]).tz(selectedTimezone).format(format);

        const slotStartTime = moment(slotStart)
          .tz(selectedTimezone)
          .format(format);
        let slotEndTime = moment(slotEnd).tz(selectedTimezone).format(format);

        // Compare times
        isStartSameOrAfter = compareStartTimes(slotStartTime, rangeStartTime);
        isEndSameOrBefore = compareEndTimes(slotEndTime, rangeEndTime);

        if (isStartSameOrAfter && isEndSameOrBefore) {
          // console.log('rangeTime===>>>>', rangeStartTime, rangeEndTime);
          // console.log('slotTime===>>>>', slotStartTime, slotEndTime);
          // Break out of loop if both conditions are true
          break;
        } else {
          // does slot lying in the range time
          if (
            isTimeWithinRangeStartTime(
              rangeStartTime,
              slotStartTime,
              slotEndTime,
            ) ||
            isTimeWithinRangeEndTime(rangeEndTime, slotStartTime, slotEndTime)
            // isTimeWithinRange(rangeStartTime, slotStartTime, slotEndTime) ||
            // isTimeWithinRange(rangeEndTime, slotStartTime, slotEndTime)
          ) {
            isStartSameOrAfter = true;
            isEndSameOrBefore = true;
            break;
          }
        }
      }
    }
    if (
      Array.isArray(timeRow?.day) &&
      timeRow?.day[0] !== null &&
      timeRow?.day.length !== 0
    ) {
      dayWise = timeRow.day.includes(day);
    }

    return isStartSameOrAfter && isEndSameOrBefore && dayWise;
  });

// function convertToISOWithAdjustment(day: any, startTime: any, endTime: any) {
//   // const dayy = dayjs(day).utc().startOf('day');
//   const dayy = dayjs(day).startOf('day');

//   const startDateTime = dayy.add(startTime, 'minute').format();
//   const endDateTime = dayy.add(endTime, 'minute').format();

//   return {
//     startTime: startDateTime,
//     endTime: endDateTime,
//   };
// }

const generateFreeSlots = ({
  availableTime,
  startDate,
  endDate,
  tz,
  firstName,
  lastName,
  teacherId,
  avatar,
  multipleTimeRows,
  selectedTimezone,
  username,
  SkipKey,
}: {
  availableTime: any;
  startDate: string;
  endDate: string;
  tz: string;
  firstName: string;
  lastName: string;
  teacherId: number;
  avatar: string;
  multipleTimeRows: any;
  selectedTimezone: string;
  username: string;
  SkipKey?: string;
}) => {
  const slots: any = [];
  // console.log('startDate, endDate===>>>', {
  //   startDate,
  //   endDate,
  //   tz,
  //   selectedTimezone,
  // });
  // // Create a rule for each day in the date range
  const dailyRule = new RRule({
    freq: RRule.DAILY,
    dtstart: dayjs(startDate).tz(tz).startOf("day").toDate(),
    until: dayjs(endDate).tz(tz).endOf("day").toDate(),
  });
  // console.log('availableTime ===>>>', availableTime);
  dailyRule.all().forEach((dayOrg) => {
    const day = moment(dayOrg).tz(selectedTimezone).toISOString();
    // console.log('day ===>>>', day);
    const isSunday =
      moment(day).tz(selectedTimezone).format("dddd") === "Sunday";
    if (!isSunday) {
      availableTime?.forEach((time: any) => {
        let slotStartTime = moment(day)
          .tz(selectedTimezone)
          .set("minutes", time.startTime);
        const slotEndTime = moment(day)
          .tz(selectedTimezone)
          .set("minutes", time.endTime);

        // console.log('time.startTime===>>>', time.startTime);
        // console.log('time.startTime===>>>', time.endTime);
        // Generate the slots for this day
        const startDateConverted = moment(startDate)
          .tz(selectedTimezone)
          .format();
        const endDateConverted = moment(endDate).tz(selectedTimezone).format();

        // console.log('slot===>>>', {
        //   startTime: slotStartTime.format(),
        //   endTime: slotEndTime.format(),
        //   startDateConverted,
        //   endDateConverted,
        // });

        while (slotStartTime.isBefore(slotEndTime)) {
          const slotEnd = moment(slotStartTime)
            .tz(selectedTimezone)
            .add(30, "minutes");

          let shouldAddSlot = true;
          if (
            slotStartTime.isSameOrAfter(startDateConverted) &&
            slotEnd.isAfter(startDateConverted) &&
            (slotEnd.isSameOrBefore(endDateConverted) ||
              moment(slotEnd)
                .tz(selectedTimezone)
                .subtract(1, "second")
                .isSame(endDateConverted))
          ) {
            // console.log('multipleTimeRows===>>>', multipleTimeRows);
            // console.log('condition true ===>>');
            if (multipleTimeRows && multipleTimeRows?.length !== 0) {
              shouldAddSlot = isSlotWithinTimeRanges({
                slotStart: slotStartTime,
                slotEnd,
                multipleTimeRows,
                day: slotStartTime.format("dddd"),
                selectedTimezone,
              });
            }

            if (shouldAddSlot) {
              // console.log({
              //   start: slotStartTime.format(),
              //   end: slotEnd.format(),
              // });
              slots.push({
                SkipKey,
                addDate: slotStartTime.format("DD-MMM-YYYY"),
                slotStartTime: slotStartTime.format(),
                slotEndTime: slotEnd.format(),
                teacherId,
                day: slotStartTime.format("dddd"),
                time: `${moment(slotStartTime.toISOString())
                  .tz(selectedTimezone)
                  .format("h:mm A")} - ${moment(slotEnd.toISOString())
                  .tz(selectedTimezone)
                  .format("h:mm A")}`,
                slot: "FREE",
                status: "FREE",
                avatar,
                firstName,
                lastName,
                username,
                teacher: `${firstName} ${lastName}`,
                student: null,
                guardian: null,
              });
            }
          }

          slotStartTime = slotEnd;

          // Break the loop if slotStartTime becomes equal to or after slotEndTime
          if (!slotStartTime.isBefore(slotEndTime)) {
            break;
          }
        }
      });
    }
  });

  return slots;
};

const filterSlots = ({
  slots,
  slotTypes,
  statuses,
}: {
  slots: any;
  slotTypes?: string[];
  statuses?: string[];
}) => {
  let filteredSlots = slots;

  if (slotTypes && slotTypes.length !== 0) {
    filteredSlots = filteredSlots?.filter((item: any) =>
      slotTypes?.includes(item?.slot),
    );
  }

  if (statuses && statuses.length !== 0) {
    filteredSlots = filteredSlots?.filter((item: any) =>
      statuses?.includes(item?.status),
    );
  }

  return filteredSlots;
};

export const populateStats = ({
  stats,
  combinedSlots,
  filterTotalStats,
}: {
  stats: any;
  combinedSlots: any;
  filterTotalStats: any;
}) => {
  // Create a map to hold the counts of each status for each sessionType
  const countsMap: any = {};
  // Initialize the map with session types
  stats.forEach((stat: any) => {
    countsMap[stat.sessionType] = {};
  });

  // Populate the countsMap with counts from combinedSlots
  combinedSlots.forEach((slot: any) => {
    const { slot: sessionType, status } = slot;

    if (!countsMap[sessionType]) {
      countsMap[sessionType] = {};
    }
    // Convert the status to a key that matches the target format
    const statusKey = status?.toLowerCase();
    if (!countsMap[sessionType][statusKey]) {
      countsMap[sessionType][statusKey] = 0;
    }
    countsMap[sessionType][statusKey]++;
  });

  // Initialize counters
  let currentId = 1;
  let schedulingTotal = 0;
  let completeTotal = 0;
  let teacherNSTotal = 0;
  let studentNSTotal = 0;
  let incompleteTotal = 0;
  let unavailableTotal = 0;
  let ramadan_breakTotal = 0;
  let ramadan_offTotal = 0;
  let freeTotal = 0;

  // Define a helper function to update totals
  const updateTotals = (sessionCounts: any) => {
    Object.entries(sessionCounts).forEach(([status, count]: any) => {
      if (status === "scheduled") schedulingTotal += count;
      else if (status === "complete") completeTotal += count;
      else if (status === "teacher_no_show") teacherNSTotal += count;
      else if (status === "student_no_show") studentNSTotal += count;
      else if (status === "incomplete") incompleteTotal += count;
      else if (status === "unavailable") unavailableTotal += count;
      else if (status === "free") freeTotal += count;
      else if (status === "ramadan_break") ramadan_breakTotal += count;
      else if (status === "ramadan_off") ramadan_offTotal += count;
    });
  };
  // Create resultStats with added totals
  const resultStats = stats.map((stat: any) => {
    const sessionCounts = countsMap[stat.sessionType] || {};
    // Update totals using the helper function
    updateTotals(sessionCounts);

    // Calculate the session total
    const total = Object.values(sessionCounts).reduce(
      (sum: any, count: any) => sum + (count || 0),
      0,
    );

    return {
      key: currentId++,
      sessionType: stat.sessionType,
      ...sessionCounts,
      total,
      ...(stat.sessionType === "TOTAL"
        ? {
            scheduled: schedulingTotal,
            complete: completeTotal,
            teacher_no_show: teacherNSTotal,
            student_no_show: studentNSTotal,
            incomplete: incompleteTotal,
            unavailable: unavailableTotal,
            ramadan_break: ramadan_breakTotal,
            ramadan_off: ramadan_offTotal,
            free: freeTotal,
            total:
              schedulingTotal +
              completeTotal +
              teacherNSTotal +
              studentNSTotal +
              incompleteTotal +
              unavailableTotal +
              ramadan_breakTotal +
              ramadan_offTotal +
              freeTotal,
          }
        : {}),
    };
  });
  let resultFilterStats = filterTotalStats?.map((filterStat: any) => {
    const statData = resultStats.find(
      (stat: any) => stat.sessionType === filterStat.machingTag,
    );

    if (statData && statData.sessionType !== "TOTAL") {
      return {
        ...filterStat,
        number: statData.total,
      };
    }

    return filterStat;
  });

  resultFilterStats = resultFilterStats?.map((rfs: any) => {
    const matchedObject = resultStats.find(
      (rs: any) => rs?.sessionType === "TOTAL",
    );

    if (matchedObject && rfs?.mainTitle && rfs?.mainTitle === "TOTAL") {
      return {
        ...rfs,
        number: matchedObject[rfs?.machingTag],
      };
    }
    return rfs;
  });

  return { resultStats, resultFilterStats };
};

const removeOverlappingSlots = ({
  bookedSlots,
  freeSlots,
  slotTypes,
  statuses,
  stats,
  filterTotalStats,
  multipleTimeRows,
  selectedTimezone,
}: {
  bookedSlots: any;
  freeSlots: any;
  slotTypes?: string[];
  statuses?: string[];
  stats: any;
  filterTotalStats: any;
  multipleTimeRows: any;
  selectedTimezone: string;
}) => {
  // Create an array to store the combined slots
  let combinedSlots: any = [];

  if (freeSlots?.length !== 0) {
    // Iterate through each teacher's key in the freeSlots object
    Object?.keys(freeSlots)?.forEach((teacherId) => {
      const teacherFreeSlots = freeSlots[teacherId];

      // Iterate through each free slot for this teacher
      teacherFreeSlots.forEach((freeSlot: any) => {
        // eslint-disable-next-line max-len
        // we need to store two free slots of same data if there are two booked slots of same time but change slot type (like std_on_leave and cover_up should be at same time and day)
        const sameTimeBookedSlots = bookedSlots.filter((slot: any) =>
          isTimeOverlap({
            time1: slot.time,
            time2: freeSlot.time,
            bookedSlot: slot,
            freeSlot,
          }),
        );

        if (sameTimeBookedSlots && sameTimeBookedSlots?.length !== 0) {
          sameTimeBookedSlots.forEach((overlappingBookedSlot: any) => {
            // we need to check here whether this booked slot is already pushed in the combinedSlots
            const slotExisted = combinedSlots.find(
              (slot: any) =>
                slot.addDate === overlappingBookedSlot.addDate &&
                slot.time === overlappingBookedSlot.time &&
                +slot.teacherId === +overlappingBookedSlot.teacherId &&
                slot.slot === overlappingBookedSlot.slot &&
                slot.status === overlappingBookedSlot.status &&
                slot.student === overlappingBookedSlot.student,
            );
            if (!slotExisted) {
              // If there is an overlapping booked slot, add it to the combinedSlots array
              combinedSlots.push(overlappingBookedSlot);
            }
          });
        } else {
          // If there is no overlap, add the free slot to the combinedSlots array
          combinedSlots.push(freeSlot);
        }
      });
    });
  }

  const sundaySlots = bookedSlots
    ?.filter((bookedSlot: any) => {
      let shouldAddSlot = true;
      if (multipleTimeRows && multipleTimeRows?.length !== 0) {
        shouldAddSlot = isSlotWithinTimeRanges({
          slotStart: bookedSlot.slotStartTime,
          slotEnd: bookedSlot.slotEndTime,
          multipleTimeRows,
          day: bookedSlot.day,
          selectedTimezone,
        });
      }

      if (shouldAddSlot && bookedSlot.day === "Sunday") {
        return bookedSlot;
      }

      return null;
    })
    .filter((s: any) => s !== null);

  // adding sunday slots
  if (multipleTimeRows && multipleTimeRows?.length !== 0) {
    // console.log('I am running--->>>');
    combinedSlots = [...combinedSlots, ...sundaySlots]?.filter((slot: any) => {
      // let isSlotLyingInBetween = false;
      // console.log('slot===>>>', slot);
      multipleTimeRows?.some((timeRow: any) => {
        // Extract time in 'HH:mm' format
        let isStartSameOrAfter = true;
        let isEndSameOrBefore = true;
        if (Array.isArray(timeRow?.time) && timeRow?.time[0] !== null) {
          for (let i = 0; i < timeRow.time.length; i++) {
            const time = timeRow.time[i];
            const format = "hh:mm A";
            const rangeStartTime =
              time && moment(time[0]).tz(selectedTimezone).format(format);
            const rangeEndTime =
              time && moment(time[1]).tz(selectedTimezone).format(format);

            const slotStartTime = moment(slot.slotStartTime)
              .tz(selectedTimezone)
              .format(format);
            let slotEndTime = moment(slot.slotEndTime)
              .tz(selectedTimezone)
              .format(format);

            // Compare times
            isStartSameOrAfter = compareStartTimes(
              slotStartTime,
              rangeStartTime,
            );
            isEndSameOrBefore = compareEndTimes(slotEndTime, rangeEndTime);

            // Break out of loop if both conditions are true
            if (isStartSameOrAfter && isEndSameOrBefore) {
              break;
            } else {
              // console.log(
              //   `  isTimeWithinRangeStartTime(
              //     rangeStartTime,
              //     slotStartTime,
              //     slotEndTime
              //   ) ||
              //   isTimeWithinRangeEndTime(
              //     rangeEndTime,
              //     slotStartTime,
              //     slotEndTime
              //   )`,
              //   isTimeWithinRangeStartTime(
              //     rangeStartTime,
              //     slotStartTime,
              //     slotEndTime
              //   ),
              //   isTimeWithinRangeEndTime(
              //     rangeEndTime,
              //     slotStartTime,
              //     slotEndTime
              //   )
              // );
              // does slot lying in the range time
              if (
                isTimeWithinRangeStartTime(
                  rangeStartTime,
                  slotStartTime,
                  slotEndTime,
                ) ||
                isTimeWithinRangeEndTime(
                  rangeEndTime,
                  slotStartTime,
                  slotEndTime,
                )
                // isTimeWithinRange(rangeStartTime, slotStartTime, slotEndTime) ||
                // isTimeWithinRange(rangeEndTime, slotStartTime, slotEndTime)
              ) {
                isStartSameOrAfter = true;
                isEndSameOrBefore = true;
                // isSlotLyingInBetween = true;
                // isSlotLyingInBetween = false;
                break;
              }
            }
          }
        }

        return isStartSameOrAfter && isEndSameOrBefore;
      });
      // if (isSlotLyingInBetween) {
      //   return false;
      // }
      return true;
    });
  } else {
    combinedSlots = [...combinedSlots, ...sundaySlots];
  }

  // console.log('combinedSlots===>>>', combinedSlots.length, combinedSlots);
  combinedSlots = filterSlots({
    slots: combinedSlots,
    slotTypes,
    statuses,
  });

  // eslint-disable-next-line no-confusing-arrow
  combinedSlots = combinedSlots.sort((a: any, b: any) =>
    dayjs(a.addDate).isAfter(dayjs(b.addDate)) ? 1 : -1,
  );

  const statsResult = populateStats({
    stats,
    combinedSlots,
    filterTotalStats,
  });
  return { combinedSlots, statsResult };
};

function isUniqueSlot(slot: any, index: any, self: any) {
  const uniqueKey = `${slot.addDate}-${slot.time}-${slot.teacherId}-${slot.slot}-${slot.status}-${slot.studentId}`;
  return (
    self.findIndex(
      (s: any) =>
        `${s.addDate}-${s.time}-${s.teacherId}-${s.slot}-${s.status}-${s.studentId}` ===
        uniqueKey,
    ) === index
  );
}

function checkTimeArray(mtrArray: any) {
  return mtrArray?.map((obj: any) => {
    // Check if 'time' is an array and does not consist solely of [null]
    const timeCheck =
      Array.isArray(obj.time) &&
      !(obj.time.length === 1 && obj.time[0] === null);
    return { ...obj, timeCheck };
  });
}

function isTeacherIdInArray(teacherId: any, teachers: any) {
  return teachers.some((teacher: any) => teacher.id === teacherId);
}

function weekdaysArray({
  slotFullTime,
  slotTimezone,
  userTimezone,
}: {
  slotFullTime: any;
  slotTimezone: any;
  userTimezone: any;
}) {
  const utcDate = dayjs(slotFullTime).utc().format("YYYY-MM-DD");

  const demandedDate = dayjs(slotFullTime)
    .utc()
    .tz(userTimezone)
    .format("YYYY-MM-DD");

  const slotTimezoneDate = dayjs(slotFullTime)
    .utc()
    .tz(slotTimezone)
    .format("YYYY-MM-DD");

  if (
    (demandedDate === utcDate && demandedDate < slotTimezoneDate) ||
    (demandedDate === slotTimezoneDate && demandedDate > utcDate)
  ) {
    return [
      RRule.MO,
      RRule.TU,
      RRule.WE,
      RRule.TH,
      RRule.FR,
      // RRule.SA,
      RRule.SU,
    ];
  }
  if (
    (demandedDate === slotTimezoneDate && utcDate > demandedDate) ||
    (utcDate === demandedDate && utcDate > slotTimezoneDate)
  ) {
    return [
      // RRule.MO,
      RRule.TU,
      RRule.WE,
      RRule.TH,
      RRule.FR,
      RRule.SA,
      RRule.SU,
    ];
  }

  return [
    RRule.MO,
    RRule.TU,
    RRule.WE,
    RRule.TH,
    RRule.FR,
    RRule.SA,
    // RRule.SU,
  ];
}

const slotsFormation = async ({
  parentSlots,
  startDate,
  endDate,
  teachers,
  slotTypes,
  statuses,
  stats,
  filterTotalStats,
  multipleTimeRows,
  selectedTimezone,
  students,
  SkipKey,
}: {
  parentSlots: any;
  startDate: string;
  endDate: string;
  slotTypes: string[] | undefined;
  statuses: string[] | undefined;
  teachers: any;
  stats: any;
  filterTotalStats: any;
  multipleTimeRows: any;
  selectedTimezone: string;
  students: any;
  SkipKey?: string;
}) => {
  // console.log('startDate, endDate====>>>', startDate, endDate);
  // console.log('parentSlot===>>>', parentSlots);
  const slots = parentSlots
    ?.map((slot: any) => {
      let slotsArray: any = [];
      if (slot?.repeat !== "no-repeat") {
        const rRuleArray = convertSlotTimes({
          slot,
          userTimezone: selectedTimezone,
          startDate,
          endDate,
        });

        rRuleArray.forEach((item: any) => {
          const rruleSet = item.rruleSet;
          // Calculate occurrences
          const occurrences = rruleSet
            .all()
            .map((date: any) => {
              if (
                moment(date).tz(selectedTimezone).utc().format() >= startDate
              ) {
                return moment(date).tz(selectedTimezone).format();
              }

              return null;
            })
            .filter((o: string | null) => o !== null);

          const commonTeachers = slot?.User?.filter(
            (user: any) => user.role === "TEACHER",
          );

          slotsArray.push(
            ...commonTeachers
              ?.flatMap((teacher: any) => {
                const isTeacherPresent = isTeacherIdInArray(
                  teacher.id,
                  teachers,
                );
                if (isTeacherPresent) {
                  return occurrences
                    .map((occurrence: any) => {
                      const student = slot?.User?.find(
                        (user: any) => user.role === "STUDENT",
                      );
                      let shouldAddSlot = true;
                      const slotStartTimeInSelectedTz = occurrence;

                      // find difference between addTimeStart and addTimeEnd of utc
                      const diffInMinutes = moment(slot?.addTimeEnd)
                        .utc()
                        .diff(slot?.addTimeStart, "minutes");

                      const slotEndTimeInSelectedTz = moment(occurrence)
                        .tz(selectedTimezone)
                        .add(diffInMinutes, "minutes")
                        .format();

                      const timeInTimeFormat = `${moment(
                        slotStartTimeInSelectedTz,
                      )
                        .tz(selectedTimezone)
                        .format("h:mm A")} - ${moment(slotEndTimeInSelectedTz)
                        .tz(selectedTimezone)
                        .format("h:mm A")}`;

                      // UTC CONVERSION START
                      const slotStartTimeInUtc = moment(
                        slotStartTimeInSelectedTz,
                      )
                        .tz(selectedTimezone)
                        .utc()
                        .format();
                      const slotEndTimeInUtc = moment(slotEndTimeInSelectedTz)
                        .tz(selectedTimezone)
                        .utc()
                        .format();
                      // UTC CONVERSION END

                      if (
                        multipleTimeRows &&
                        multipleTimeRows?.length !== 0 &&
                        checkTimeArray(multipleTimeRows)
                      ) {
                        shouldAddSlot = isSlotWithinTimeRanges({
                          slotStart: slotStartTimeInSelectedTz,
                          slotEnd: slotEndTimeInSelectedTz,
                          multipleTimeRows,
                          day: moment(occurrence)
                            .tz(selectedTimezone)
                            .format("dddd"),
                          selectedTimezone,
                        });
                      }

                      return shouldAddSlot &&
                        occurrence >=
                          moment(startDate).tz(selectedTimezone).format() &&
                        occurrence <=
                          moment(endDate).tz(selectedTimezone).format()
                        ? {
                            SkipKey,
                            addDate: moment(occurrence)
                              .tz(selectedTimezone)
                              .format("DD-MMM-YYYY"),
                            teacherId: teacher?.id,
                            studentId: student?.id,
                            creator: slot?.Creator,
                            users: slot?.User,
                            parentSlotId: slot.id,
                            day: moment(`${occurrence}`)
                              .tz(selectedTimezone)
                              .format("dddd"),
                            time: timeInTimeFormat,
                            slot: slot?.slotType,
                            status: slot?.status,
                            AssessmentAttempt: slot?.AssessmentAttempt,
                            firstName: teacher?.firstName,
                            lastName: teacher?.lastName,
                            username: teacher?.name,
                            avatar:
                              slot?.User?.find(
                                (user: any) => user?.role === "TEACHER",
                              )?.File?.url || null,
                            teacher: `${teacher?.firstName} ${teacher?.lastName}`,
                            student:
                              student &&
                              `${student?.firstName} ${student?.lastName}`,
                            guardian: student?.guardian,
                            timezone: slot?.timezone,
                            slotStartTime: slotStartTimeInUtc,
                            slotEndTime: slotEndTimeInUtc,
                            courses: slot?.Course,
                            demoCourse: slot?.DemoCourse,
                            mushafCourse: slot?.Mushaf,
                            notes: slot?.notes,
                          }
                        : null;
                    })
                    .filter((s: any) => s !== null);
                }
                return null;
              })
              .filter((s: any) => s !== null),
          );
        });
      } else {
        // console.log('slot===>>>', {
        //   slot: { type: slot.slotType, timeStart: slot.addTimeStart },
        // });
        const commonTeachers = slot?.User?.filter(
          (user: any) => user.role === "TEACHER",
        );
        const student = slot?.User?.find(
          (user: any) => user?.role === "STUDENT",
        );

        // console.log('commonTeachers', commonTeachers);

        let shouldAddSlot = true;
        // console.log('addTimeStart', slot?.addTimeStart);

        if (multipleTimeRows && multipleTimeRows?.length !== 0) {
          shouldAddSlot = isSlotWithinTimeRanges({
            slotStart: moment(slot?.addTimeStart).tz(selectedTimezone).format(),
            slotEnd: moment(slot?.addTimeEnd).tz(selectedTimezone).format(),
            multipleTimeRows,
            day: moment(slot?.addTimeStart).tz(selectedTimezone).format("dddd"),
            selectedTimezone,
          });
        }

        // console.log('shouldAddSlot===>>>', shouldAddSlot);
        if (
          shouldAddSlot &&
          moment(slot.addTimeStart).utc().isSameOrAfter(startDate) &&
          moment(slot.addTimeStart).utc().isBefore(endDate)
        ) {
          // console.log('slot===>>>', slot);
          slotsArray = commonTeachers
            ?.map((teacher: any) => {
              const isTeacherPresent = isTeacherIdInArray(teacher.id, teachers);
              if (isTeacherPresent) {
                return {
                  SkipKey,
                  addDate: moment(slot?.addTimeStart)
                    .tz(selectedTimezone)
                    .format("DD-MMM-YYYY"),
                  creator: slot?.Creator,
                  orgDate: slot?.addDate,
                  teacherId: teacher?.id,
                  studentId: student?.id,
                  username: teacher?.name,
                  parentSlotId: slot.id,
                  AssessmentAttempt: slot?.AssessmentAttempt,
                  users: slot?.User,
                  day: moment(moment(slot?.addTimeStart).utc().format())
                    .tz(selectedTimezone)
                    .format("dddd"),
                  time: `${moment(moment(slot?.addTimeStart).utc().format())
                    .tz(selectedTimezone)
                    .format("h:mm A")} - ${moment(
                    moment(slot?.addTimeEnd).utc().format(),
                  )
                    .tz(selectedTimezone)
                    .format("h:mm A")}`,
                  slot: slot?.slotType,
                  status: slot?.status,
                  avatar:
                    slot?.User?.find((user: any) => user?.role === "TEACHER")
                      ?.File?.url || null,
                  teacher: `${teacher?.firstName} ${teacher?.lastName}`,
                  firstName: teacher?.firstName,
                  lastName: teacher?.lastName,
                  student:
                    student && `${student?.firstName} ${student?.lastName}`,
                  guardian: student?.guardian,
                  timezone: slot?.timezone,
                  slotStartTime: moment(slot?.addTimeStart)
                    .tz(selectedTimezone)
                    .format(),
                  slotEndTime: moment(slot?.addTimeEnd)
                    .tz(selectedTimezone)
                    .format(),
                  courses: slot?.Course,
                  demoCourse: slot?.DemoCourse,
                  mushafCourse: slot?.Mushaf,
                  notes: slot?.notes,
                };
              }
              return null;
            })
            ?.filter((s: any) => s !== null);
        }
      }
      return slotsArray;
    })
    .flat()
    .filter(isUniqueSlot);

  // console.log('generated slots===>>>', slots.length, slots);
  // console.log('multipleTimeRows===>>>>', multipleTimeRows);

  // create free slots only when slotType includes either FREE or contains nothing
  if (
    (slotTypes?.includes("FREE") || !slotTypes || slotTypes?.length === 0) &&
    (statuses?.includes("FREE") || !statuses || statuses?.length === 0) &&
    (!students || students?.length === 0)
  ) {
    // console.log('teachers====>>>', teachers);
    const freeSlotsAllTeachers = teachers?.reduce((acc: any, teacher: any) => {
      const availableTime = convertTimeToMinsInPatches(
        teacher?.Teacher?.availableTimeStart,
        teacher?.Teacher?.availableTimeEnd,
        selectedTimezone,
      )?.filter((time: any) => time.startTime !== time.endTime);

      // Generate free slots for each teacher
      const freeSlots = generateFreeSlots({
        availableTime,
        endDate,
        startDate,
        tz: selectedTimezone,
        firstName: teacher?.Teacher?.firstName,
        lastName: teacher?.Teacher?.lastName,
        username: teacher?.username,
        teacherId: teacher?.id,
        multipleTimeRows,
        avatar: teacher?.File?.url || null,
        selectedTimezone,
        SkipKey,
      });

      // Add the slots to the accumulator object under the teacher's ID
      acc[teacher?.id] = freeSlots;
      return acc;
    }, {});

    // console.log('freeSlotsAllTeachers===>>>', freeSlotsAllTeachers);

    const { combinedSlots, statsResult } = removeOverlappingSlots({
      bookedSlots: slots,
      freeSlots: freeSlotsAllTeachers,
      ...(slotTypes ? { slotTypes } : {}),
      ...(statuses ? { statuses } : {}),
      stats,
      filterTotalStats,
      multipleTimeRows,
      selectedTimezone,
    });

    // console.log('combinedSlots==+>>>', combinedSlots);

    // setStats(result.statsResult);
    return { combinedSlots, statsResult };
  }

  // stat handling if there are no free slots
  const statsResult = populateStats({
    stats,
    combinedSlots: slots,
    filterTotalStats,
  });

  const teachersIds = teachers?.length
    ? teachers.filter((t: any) => t?.id).map((t: any) => t?.id)
    : [];
  const studentIds = students?.length ? students.map((s: any) => s?.id) : [];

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
  JOIN "User" t ON t.id = su1."B" AND t.role = 'TEACHER'
  JOIN "_SlotToUser" su2 ON su2."A" = s.id
  JOIN "User" st ON st.id = su2."B" AND st.role = 'STUDENT'
  WHERE s.deleted = false
    AND s."slotType" = 'REGULAR'
    ${teachers?.length ? Prisma.sql`AND t.id = ANY(ARRAY[${teachersIds}]::int[])` : Prisma.sql``}
    ${students?.length ? Prisma.sql`AND st.id = ANY(ARRAY[${studentIds}]::int[])` : Prisma.sql``}
  GROUP BY s."courseId", t.id, st.id
`;

  const firstSlotMap = new Map<string, Date>();

  for (const fs of firstSlots) {
    const key = `${fs.courseId}-${fs.teacherId}-${fs.studentId}`;
    firstSlotMap.set(key, fs.firstTime);
  }

  const slotsWithColor = slots?.map((slot: any) => {
    if (slot?.slot !== "REGULAR") {
      return slot;
    }
    let teacherId: number | undefined;
    let studentId: number | undefined;

    for (const u of slot.users) {
      if (u.role === "TEACHER") teacherId = u.id;
      else if (u.role === "STUDENT") studentId = u.id;
    }

    const key = `${slot?.courses?.id}-${teacherId}-${studentId}`;
    const firstTime = firstSlotMap?.get(key);
    const isFirstSlot =
      firstTime &&
      moment(firstTime).tz(slot?.timezone).isSame(moment(slot?.slotStartTime));

    return {
      ...slot,
      SlotColor: isFirstSlot && "#6926b5",
    };
  });
  // eslint-disable-next-line no-confusing-arrow
  let result = slotsWithColor.sort((a: any, b: any) =>
    dayjs(a.addDate).isAfter(dayjs(b.addDate)) ? 1 : -1,
  );

  result = filterSlots({
    slots: result,
    ...slotTypes,
    ...statuses,
  });

  // return result;
  return { combinedSlots: result, statsResult };
};

export const getColor = ({ tag }: { tag: string }) => {
  let color;
  if (tag === "REGULAR") {
    color = "#cc7429";
  } else if (tag === "DEMO") {
    color = "#29cc39";
  } else if (tag === "COVER_UP") {
    color = "#005C53";
  } else if (tag === "TRAINING") {
    color = "#D6D58E";
  } else if (tag === "INTERVIEW") {
    color = "#0FC2C0 ";
  } else if (tag === "MEETING") {
    color = "#A6BC09";
  } else if (tag === "SCHEDULED") {
    color = "#0755ba";
  } else if (tag === "COMPLETE") {
    color = "#D363FF";
  } else if (tag === "STUDENT_NO_SHOW") {
    color = "#506266";
  } else if (tag === "TEACHER_NO_SHOW") {
    color = "#A60303";
  } else if (tag === "INCOMPLETE") {
    color = "#F28705";
  } else if (tag === "UNAVAILABLE") {
    color = "#45214A";
  } else if (tag === "RAMADAN_BREAK") {
    color = "rgb(209, 130, 130)";
  } else if (tag === "RAMADAN_OFF") {
    color = "#F22E52";
  }

  return color;
};

export function flattenArray(nestedArray: any) {
  return nestedArray.reduce(
    (acc: any, innerArray: any) => acc.concat(innerArray),
    [],
  );
}

export { slotsFormation, getSlots };
