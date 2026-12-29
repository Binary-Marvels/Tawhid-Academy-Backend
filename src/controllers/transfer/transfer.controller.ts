import {
  LogAction,
  SlotHistoryAction,
  SlotStatus,
  SlotType,
  UserRole,
} from '@prisma/client';
import db from '../../db';
import {
  addSlotIfEntryUniqueForTransfer,
  convertMinutesToHours,
  convertTimeToMinsInPatches,
  extractTimeAndConvertToMins,
  findGreatestDate,
  findNextSameRRule,
  findPreviousOccurrence,
  isDateInFlow,
  isDateInFlowWithDST,
  isTimeRangeWithin,
  mergeDate,
  mergeDate2,
  mergeDateWithTimezone,
  paginate,
} from '../../utils/slot/slot.utils';
import { Request, Response } from 'express';
import { SlotToShift } from '../slot/slot.interface';
import moment from 'moment-timezone';
import { RRule, RRuleSet } from 'rrule';
import dayjs from 'dayjs';
import { createlogOperation } from '../../services/logOperation/logOperation';
import {
  generateRoleBasedConditions,
  userProfiles,
} from '../../utils/user/user.utils';
import { transfer } from './transferSingle';
import { findLastOccurrence } from '../../utils/transfer/transfer.utils';
import { transferSingleOneByOne } from './transferSingleNew';

const getSlotsByTeacherId = async (req: Request, res: Response) => {
  try {
    const {
      teacherId,
      todayDate,
      studentId,
    }: { teacherId: number; todayDate: string; studentId: number | null } =
      req.query as unknown as {
        teacherId: number;
        todayDate: string;
        studentId: number | null;
      };
    const skip = (req?.query?.skip && +req?.query?.skip) || 0;
    const take = (req?.query?.take && +req?.query?.take) || 10;

    const teacherExist = await db.user.findFirst({
      where: { id: +teacherId, deleted: false },
      include: { Teacher: true },
    });
    if (!teacherExist) {
      return res
        .status(400)
        .json({ message: `Teacher not exist by id ${teacherId}!` });
    }
    // recursive api for new added

    if (teacherExist?.Teacher?.id) {
      const showSlots = await db.user.findFirst({
        where: {
          role: UserRole.TEACHER,
          deleted: false,
          Teacher: {
            id: teacherExist.Teacher.id,
          },
        },
        select: {
          Teacher: {
            select: {
              id: true,
              timezone: true,
            },
          },
          Slot: {
            where: {
              ...(studentId
                ? {
                    User: {
                      some: {
                        id: +studentId,
                      },
                    },
                  }
                : {}),

              parentId: null,
              deleted: false,
              NOT: [
                { slotType: SlotType.LEAVE },
                { slotType: SlotType.BREAK },
                { slotType: SlotType.TEACHER_ON_LEAVE },
                { slotType: SlotType.TRAINING },
                { slotType: SlotType.MEETING },
                { slotType: SlotType.INTERVIEW },
                { slotType: SlotType.NOT_AVAILABLE },
                { slotType: SlotType.STUDENT_ON_LEAVE },
              ],
            },
            orderBy: {
              addTimeStart: 'asc',
            },
            include: {
              Children: {
                where: {
                  deleted: false,
                  NOT: [
                    { slotType: SlotType.LEAVE },
                    { slotType: SlotType.BREAK },
                  ],
                },
              },
              User: {
                where: {
                  OR: [
                    { role: UserRole.STUDENT, NOT: { Student: null } },
                    { role: UserRole.TEACHER },
                  ],
                },
                select: {
                  role: true,
                  Teacher: { select: { id: true } },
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
              Course: {
                select: {
                  id: true,
                  title: true,
                },
              },
            },
          },
        },
      });
      const uniqueCombinationsSet = new Set();
      let getSlots: any = [];
      let count;
      if (showSlots?.Slot && showSlots?.Slot?.length > 0) {
        for (const slot of showSlots?.Slot) {
          const rRuleEnd = slot?.rRuleEnd as Date | undefined;

          if (slot.Children.length > 0 && slot.rRuleEnd !== null) {
            const getChilds: any = await db.$queryRaw`
    WITH RECURSIVE children AS (
        SELECT *
        FROM "Slot"
        WHERE "parentId" = ${slot.id}
        AND "isParent" = 'true'
        AND "deleted"= false
        AND ("rRuleEnd" > ${new Date(todayDate)} OR "rRuleEnd" IS NULL)
        UNION ALL
        SELECT s.*
        FROM "Slot" s
        INNER JOIN children c ON s."parentId" = c.id
        WHERE (s."rRuleEnd" > ${new Date(
          todayDate
        )} OR s."rRuleEnd" IS NULL) AND s."deleted"= false
    )
    SELECT * FROM children
    ORDER BY id ASC
`;

            if (getChilds && getChilds?.length > 0) {
              const slotToShow: any = { ...slot };
              delete slotToShow.rRuleEnd;

              //  this filter is for 'no-repeat' filtring to add rRuleEnd in for the slot that has to show
              const existRRuleEnd = findGreatestDate(getChilds);
              slotToShow.rRuleEnd = existRRuleEnd?.rRuleEnd;
              // check the uniqueness of the slot
              addSlotIfEntryUniqueForTransfer({
                result: getSlots,
                slot,
                uniqueCombinationsSet,
                slotToShow,
              });
              // getSlots.push(slotToShow);
            }
          }
          if (slot.Children.length > 0 && slot.rRuleEnd === null) {
            let recursiveChild = `
              WITH RECURSIVE children AS (
            -- Start with the immediate children of the parent slot
            SELECT *
            FROM "Slot"
            WHERE "parentId" = $1
            AND "isParent" = 'false'
            AND "deleted"= false
          
            UNION ALL

            -- Recursively add child slots
            SELECT s.*
            FROM "Slot" s
            INNER JOIN children c ON s."parentId" = c.id
            WHERE s."deleted"= false
        )
        SELECT * FROM children;
            `;

            const getChilds: any = await db.$queryRawUnsafe(
              recursiveChild,
              slot.id
            );

            // inner validation
            if (getChilds && getChilds?.length > 0) {
              addSlotIfEntryUniqueForTransfer({
                result: getSlots,
                slot,
                uniqueCombinationsSet,
                slotToShow: slot,
              });
              // getSlots.push(slot);
            }
            // inner validation
          }

          if (
            slot?.Children?.length === 0 &&
            slot?.rRuleEnd == null &&
            slot?.isParent == true &&
            !getSlots?.includes(slot)
          ) {
            addSlotIfEntryUniqueForTransfer({
              result: getSlots,
              slot,
              uniqueCombinationsSet,
              slotToShow: slot,
            });
            // getSlots.push(slot);
          }
          if (
            slot?.Children?.length === 0 &&
            slot?.rRuleEnd == null &&
            slot?.isParent == false &&
            slot?.addDate >= new Date(todayDate) &&
            !getSlots?.includes(slot)
          ) {
            addSlotIfEntryUniqueForTransfer({
              result: getSlots,
              slot,
              uniqueCombinationsSet,
              slotToShow: slot,
            });
            // getSlots.push(slot);
          }
          if (
            slot?.Children?.length === 0 &&
            slot?.rRuleEnd &&
            slot?.rRuleEnd > new Date(todayDate) &&
            !getSlots?.includes(slot)
          ) {
            addSlotIfEntryUniqueForTransfer({
              result: getSlots,
              slot,
              uniqueCombinationsSet,
              slotToShow: slot,
            });
            // getSlots.push(slot);
          }
          if (
            slot?.Children?.length > 0 &&
            (slot?.rRuleEnd == null ||
              (rRuleEnd && rRuleEnd > new Date(todayDate))) &&
            slot?.isParent == true &&
            slot?.addDate < new Date(todayDate) &&
            !getSlots?.includes(slot)
          ) {
            addSlotIfEntryUniqueForTransfer({
              result: getSlots,
              slot,
              uniqueCombinationsSet,
              slotToShow: slot,
            });
            // getSlots.push(slot);
          }
        }
        const slotsWithPagination = paginate(getSlots, skip, take);
        count = getSlots?.length;
        return res.status(200).json({
          getSlots: slotsWithPagination,
          count,
          nextFrom: count > take + skip ? take + skip : false,
          timezone: showSlots?.Teacher?.timezone,
        });
      } else {
        const slotsWithPagination = paginate(getSlots, skip, take);
        count = getSlots?.length;
        return res.status(200).json({
          getSlots: slotsWithPagination,
          count,
          nextFrom: count > take + skip ? take + skip : false,
          timezone: showSlots?.Teacher?.timezone,
        });
      }
    }
  } catch (error) {
    console.log(
      'error in getting slots by teacherId for transfer modal ===>>>',
      error
    );
    return res.status(500).json({ message: 'Internal Server Error!' });
  }
};

const shiftSlots = async (req: Request, res: Response) => {
  try {
    console.log('transfer modal is called');
    const reason: any = req?.query?.reason;
    const slotsToShift: SlotToShift[] = Array.isArray(req.body)
      ? req.body.map((slot: any) => {
          const {
            toTeacher,
            slotId,
            rRuleEnd,
            slotTimeStart,
            slotTimeEnd,
            addTimeStart,
            linkedSlots,
            addTimeEnd,
            timezone,
            repeat,
          } = slot;
          return {
            toTeacher: +toTeacher,
            slotId: +slotId,
            rRuleEnd: rRuleEnd,
            slotTimeStart,
            linkedSlots,
            slotTimeEnd,
            addTimeStart,
            addTimeEnd,
            timezone,
            repeat,
          };
        })
      : [];
    const userId = (req as any).userId;

    const isUser = await db.user.findFirst({
      where: { id: userId, deleted: false },
      select: { id: true, username: true },
    });
    if (!isUser) {
      return res.status(400).json({
        message: 'User not found!',
      });
    }
    for (const slot of slotsToShift) {
      const slotIds = slot?.linkedSlots
        ? [...[+slot?.slotId], ...slot?.linkedSlots]
        : [+slot?.slotId];
      const totalSlots = await db.slot.findMany({
        where: {
          id: {
            in: slotIds,
          },
          deleted: false,
        },
        include: {
          SlotTimeInfo: true,
          User: { select: { id: true, username: true, role: true } },
          Course: true,
          Children: true,
        },
      });

      const totalSlotsFormation = totalSlots?.map((ts: any) => ({
        ...ts,
        slotId: ts?.id,
        toTeacher: slot?.toTeacher,
        rRuleEnd: slot?.rRuleEnd,
      }));

      const totalOperations: any = await transferSingleOneByOne({
        reason,
        totalSlotsFormation,
        reqUser: isUser,
      });

      if (totalOperations?.message) {
        return res.status(400).json({ message: totalOperations?.message });
      }
    }
    return res.status(200).json({ message: 'Slot Transferred successfully!' });
  } catch (error) {
    console.log('error in shift slot===>>>', error);
    return res.status(500).json({ message: 'Internal Server Error!', error });
  }
};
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
  selectedDate: any;
  slotType: SlotType;
  addTimeStart: any;
  addTimeEnd: any;
  repetitionValue: any;
  studentId?: number;
  userId?: number;
  linkedSlots: any;
};

const findCommonUsers = (users: any[], totalUsers: any[]) => {
  // Extract usernames from the nested 'data' arrays in totalUsers
  const totalUsersSet = new Set(
    totalUsers.flatMap((group: any) =>
      group.data.map((user: any) => user.username)
    )
  );

  // Extract all users from the nested 'data' arrays in users
  const allUsers = users.flatMap((group: any) =>
    group.data.map((user: any) => ({
      ...user,
      role: group.role,
    }))
  );

  // Filter allUsers array to include only those users whose username exists in totalUsersSet
  const commonUsersData = allUsers.filter((user) =>
    totalUsersSet.has(user.username)
  );

  // Group the common users by their roles
  const commonUsersGrouped = commonUsersData.reduce((acc: any[], user: any) => {
    const roleGroup = acc.find((group) => group.role === user.role);
    if (roleGroup) {
      roleGroup.data.push(user);
    } else {
      acc.push({
        role: user.role,
        data: [user],
        nextFrom: false, // Assuming you want to keep nextFrom attribute as well
      });
    }
    return acc;
  }, []);

  return commonUsersGrouped;
};

// const availableUsersForMultiSlots = async (req: Request, res: Response) => {
//   try {
//     const {
//       userRoles,
//       slotTimeStart: parentSlotStartTime,
//       slotTimeEnd: parentSlotEndTime,
//       selectedDate,
//       search,
//       timezone: tz,
//       offset,
//       addTimeStart: parentSlotTimeStart,
//       addTimeEnd: parentSlotTimeEnd,
//       repetitionValue: parentSlotRepeat,
//       linkedSlots,
//     } = req.query as unknown as RequestQuery;
//     console.log(
//       '======================================== QUERY START ================================='
//     );
//     const timezone = tz.split('-')[0];

//     if (!parentSlotStartTime || !parentSlotEndTime) {
//       return res
//         .status(400)
//         .json({ message: 'slotTimeEnd or slotTimeEnd is missing' });
//     }

//     const linkedSlotsDetail = await db.slot.findMany({
//       where: {
//         deleted: false,
//         ...(linkedSlots && linkedSlots.length !== 0
//           ? {
//               id: {
//                 in: linkedSlots?.map((id: any) => +id),
//               },
//             }
//           : {}),
//       },
//       select: {
//         timeStartInMin: true,
//         timeEndInMin: true,
//         addTimeStart: true,
//         addTimeEnd: true,
//         repeat: true,
//       },
//     });

//     const formateLinkedSlots = linkedSlotsDetail.map((slot: any) => ({
//       addTimeStart: moment(slot.addTimeStart).utc().format(),
//       addTimeEnd: moment(slot.addTimeEnd).utc().format(),
//       slotTimeStart: slot.timeStartInMin + '',
//       slotTimeEnd: slot.timeEndInMin + '',
//       repetitionValue: slot.repeat,
//     }));

//     const totalSlots = [
//       {
//         addTimeStart: parentSlotTimeStart,
//         addTimeEnd: parentSlotTimeEnd,
//         repetitionValue: parentSlotRepeat,
//         slotTimeStart: parentSlotStartTime,
//         slotTimeEnd: parentSlotEndTime,
//       },
//       ...(linkedSlots && linkedSlots?.length !== 0 ? formateLinkedSlots : []),
//     ];
//     let totalUsers: any = [];

//     if (!userRoles || userRoles.length === 0)
//       return res.status(400).json({ message: 'user-role must be at least 1' });
//     // console.log('userRoles>>>>>>>>>>>', userRoles);
//     const roleBasedConditions: any = generateRoleBasedConditions({
//       userRoles: userRoles,
//       search,
//     });
//     // console.log(
//     //   'roleBasedConditions>>>>>>>>>>>',
//     //   roleBasedConditions[0]?.Teacher?.AND[0]?.OR
//     // );

//     let queryCondition: any = { OR: [] };
//     let userQueryCondition: any = { AND: [] };

//     totalSlots?.forEach((ts: any) => {
//       const newAddTimeStart = +ts?.slotTimeStart;
//       const newAddTimeEnd = +ts?.slotTimeEnd === 0 ? 1440 : +ts?.slotTimeEnd;

//       if (newAddTimeStart < newAddTimeEnd) {
//         queryCondition.OR.push({
//           startTime: { lte: newAddTimeEnd - 1 },
//           endTime: { gte: newAddTimeStart + 1 },
//         });
//       } else {
//         queryCondition.OR.push({
//           OR: [
//             { startTime: { lte: newAddTimeEnd - 1 } },
//             { endTime: { gte: newAddTimeStart + 1 } },
//           ],
//         });
//       }

//       if (newAddTimeStart < newAddTimeEnd) {
//         userQueryCondition.AND.push({
//           UserTimeInfo: {
//             some: {
//               startTime: { lte: newAddTimeStart },
//               endTime: { gte: newAddTimeEnd },
//             },
//           },
//         });
//       } else if (newAddTimeStart > newAddTimeEnd) {
//         userQueryCondition.AND.push({
//           AND: [
//             {
//               UserTimeInfo: {
//                 some: {
//                   startTime: {
//                     lte: newAddTimeStart,
//                   },
//                   endTime: {
//                     equals: 1440,
//                   },
//                 },
//               },
//             },
//             {
//               UserTimeInfo: {
//                 some: {
//                   endTime: {
//                     gte: newAddTimeEnd,
//                   },
//                   startTime: {
//                     equals: 0,
//                   },
//                 },
//               },
//             },
//           ],
//         });
//       }
//     });

//     const whereCondition = {
//       deleted: false,
//       archived: false,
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
//                       },
//                       {
//                         OR: [
//                           {
//                             repeat: {
//                               not: 'no-repeat',
//                             },
//                             rRuleEnd: null,
//                           },
//                           {
//                             repeat: {
//                               not: 'no-repeat',
//                             },
//                             rRuleEnd: {
//                               gte: selectedDate,
//                             },
//                           },
//                           {
//                             repeat: 'no-repeat',
//                             addTimeStart: {
//                               gte: parentSlotTimeStart,
//                               // lte: addDateEndtOfDay,
//                             },
//                             addTimeEnd: {
//                               lte: parentSlotTimeEnd,
//                             },
//                           },
//                         ],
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

//     // const filteredRoles = offset?.role ? [offset?.role] : userRoles;

//     // const users = await Promise.all(
//     // filteredRoles.map(async (role: any, index: number) => {
//     const skip = offset?.role === 'TEACHER' && offset?.skip ? +offset?.skip : 0;
//     const take =
//       offset?.role === 'TEACHER' && offset?.take ? +offset?.take : 10;

//     const usersByRole = await db.user.findMany({
//       where: {
//         ...whereCondition,
//         ...{ role: UserRole.TEACHER },
//       },
//       select: {
//         id: true,
//         username: true,
//         email: true,
//         Slot: {
//           where: {
//             deleted: false,
//             OR: [
//               {
//                 repeat: 'no-repeat',
//                 addTimeStart: {
//                   gte: moment(selectedDate).utc().format(),
//                 },
//               },
//               {
//                 repeat: {
//                   not: 'no-repeat',
//                 },
//                 rRuleEnd: {
//                   gte: moment(selectedDate)
//                     .utc()
//                     .subtract(1, 'day')
//                     .utc()
//                     .format(),
//                 },
//               },
//               {
//                 repeat: {
//                   not: 'no-repeat',
//                 },
//                 rRuleEnd: null,
//               },
//             ],
//           },
//           include: {
//             SlotTimeInfo: { select: { startTime: true, endTime: true } },
//             Children: {
//               where: {
//                 addTimeStart: {
//                   gte: selectedDate,
//                 },
//               },
//             },
//           },
//         },
//         ...userProfiles({ userRole: userRoles }),
//       },
//     });

//     const fUsers: any = [];
//     for (const user of usersByRole) {
//       console.log({ username: user.username, slots: user?.Slot?.length != 0 });
//       if (user?.Slot?.length === 0) {
//         fUsers.push(user);
//         continue;
//       } else {
//         const slotsAll: any = [];
//         for (const ts of totalSlots) {
//           const slots: any = [];
//           for (const slot of user.Slot) {
//             // console.log('slot ===>>>', slot);
//             const slotTimeStartInMin = +ts?.slotTimeStart;
//             const slotTimeEndInMin =
//               +ts?.slotTimeEnd === 0 ? 1440 : +ts?.slotTimeEnd;
//             // do not add here teacher on leave or teacher no show
//             if (
//               (slot.slotType === SlotType.STUDENT_ON_LEAVE ||
//                 slot.status === SlotStatus.STUDENT_NO_SHOW) &&
//               slot.timeStartInMin === slotTimeStartInMin &&
//               slot.timeEndInMin === slotTimeEndInMin &&
//               new Date(slot.addTimeStart).getTime() ===
//                 new Date(ts?.addTimeStart).getTime()
//             ) {
//               slots.push(true);
//               continue;
//             }

//             //please check and put utc and remove moment from params of isBefore
//             if (
//               slot.rRuleEnd &&
//               moment(slot.rRuleEnd).isBefore(
//                 moment(ts?.addTimeStart).utc().subtract(1, 'day').utc().format()
//               )
//             ) {
//               slots.push(true);
//               continue;
//             }

//             const slotInfo = convertTimeToMinsInPatches(
//               convertMinutesToHours({
//                 minutes: extractTimeAndConvertToMins({
//                   utcString: ts?.addTimeStart,
//                 }),
//               }),
//               convertMinutesToHours({
//                 minutes: extractTimeAndConvertToMins({
//                   utcString: ts?.addTimeEnd,
//                 }),
//               }),
//               'UTC'
//             )?.filter((slot: any) => slot.startTime !== slot.endTime);

//             // Save the original slot info without mutation
//             const originalSlotInfo = JSON.parse(JSON.stringify(slotInfo));

//             // logic to add time for DST effect
//             //  this logic is for getting slot one hour earlier and one hour later (for DST effect)
//             if (slotInfo[0].startTime === 0) {
//               slotInfo[0].startTime = 1380;
//             } else if (slotInfo[0].startTime === 30) {
//               slotInfo[0].startTime = 1410;
//             } else {
//               slotInfo[0].startTime = slotInfo[0].startTime - 60;
//             }

//             if (slotInfo[0].endTime === 1440) {
//               slotInfo[0].endTime = 60;
//             } else if (slotInfo[0].endTime === 1410) {
//               slotInfo[0].endTime = 30;
//             } else {
//               slotInfo[0].endTime = slotInfo[0].endTime + 60;
//             }

//             const arrayMatched = isTimeRangeWithin({
//               timeArray1: slotInfo,
//               timeArray2: slot.SlotTimeInfo,
//             });

//             // finding grand parent slots to check whether slot is created on DST or not
//             let grandParentFound: undefined | {} = {};
//             if (slot.repeat !== 'no-repeat') {
//               const query = `
// WITH RECURSIVE parent AS (
//     SELECT s.*
//     FROM "Slot" s
//     WHERE s.id = ${slot?.id} -- Start with the current slot
//     UNION ALL
//     SELECT p.*
//     FROM "Slot" p
//     INNER JOIN parent c ON p.id = c."parentId" -- Traverse upwards through the hierarchy
//     WHERE c."parentId" IS NOT NULL
// )
// SELECT *
// FROM parent
// ORDER BY id ASC -- Ensure the first parent comes first
// LIMIT 1; -- Fetch only the first parent
// `;

//               const grandParent: any = await db.$queryRawUnsafe(query);
//               if (grandParent && grandParent?.length > 0) {
//                 grandParentFound = {
//                   grandParentSlot: grandParent[0].id,
//                   grandParentAddTimeStart: grandParent[0].addTimeStart,
//                   grandParentAddTimeEnd: grandParent[0].addTimeEnd,
//                 };
//               } else {
//                 grandParentFound = undefined;
//               }
//             }

//             if (arrayMatched) {
//               if (slot?.Children?.length > 0) {
//                 // do not add here teacher on leave or teacher no show
//                 const result = slot?.Children?.every((child) => {
//                   if (
//                     child.slotType !== SlotType.STUDENT_ON_LEAVE &&
//                     child.status !== SlotStatus.STUDENT_NO_SHOW
//                   ) {
//                     return false;
//                   }
//                   return true;
//                 });

//                 slots.push(result);
//                 continue;
//               } else {
//                 // console.log('slot child not found');
//                 const isDateFound = isDateInFlowWithDST({
//                   date: slot.addTimeStart,
//                   chosenDate: ts?.addTimeStart,
//                   flow: slot.repeat,
//                   repetitionValue: ts?.repetitionValue,
//                   timezone,
//                   dbSlot: slot,
//                   grandParentFound,
//                   originalSlotInfo,
//                 });
//                 slots.push(!isDateFound);
//                 continue;
//               }
//             } else {
//               slots.push(true);
//               continue;
//             }
//           }
//           const userAvailableInSlot = slots.every((s: any) => s === true);
//           console.log({ userAvailableInSlot });
//           if (userAvailableInSlot) {
//             slotsAll.push(slots);
//             continue;
//           } else {
//             slotsAll.push(null);
//             continue;
//           }
//         }
//         const userAvailable = slotsAll.every((s: any) => s === true);
//         console.log({ userAvailable });
//         if (userAvailable) {
//           fUsers.push(user);
//           continue;
//         } else {
//           fUsers.push(null);
//           continue;
//         }
//       }
//     }
//     // Filter out null values after processing
//     const filteredUsers = fUsers.filter((user: any) => user !== null);

//     console.log({ filteredUsers });

//     const count = filteredUsers?.length;
//     const availableUsers = paginate(filteredUsers, skip, take);
//     totalUsers = [
//       {
//         role: 'TEACHER',
//         data: availableUsers,
//         nextFrom: count > take + skip ? take + skip : false,
//       },
//     ];
//     // })
//     // );
//     // totalUsers = users;
//     // if (index === 0) {
//     // } else {
//     //   totalUsers = findCommonUsers(users, totalUsers);
//     // }
//     // }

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
//         const nextFrom = totalUsers.find(
//           (user: any) => user.role === role
//         )?.nextFrom;

//         return {
//           nextFrom: nextFrom ? nextFrom : false,
//           role,
//         };
//       })
//     );

//     return res.status(200).json({
//       users: totalUsers,
//       allCounts,
//     });
//   } catch (error) {
//     console.log('error in available user====>>>', error);
//     return res.status(400).json({ message: 'Internal Server Error!', error });
//   }
// };

const availableUsersForMultiSlots = async (req: Request, res: Response) => {
  try {
    const {
      userRoles,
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
    } = req.query as unknown as RequestQuery;
    // console.log(
    //   '======================================== QUERY START ================================='
    // );
    const timezone = tz.split('-')[0];

    if (!parentSlotStartTime || !parentSlotEndTime) {
      return res
        .status(400)
        .json({ message: 'slotTimeEnd or slotTimeEnd is missing' });
    }

    // only when the class has linked classes: without them this loaded every
    // class in the system (and the result was not used)
    const hasLinkedSlots = !!linkedSlots && linkedSlots.length !== 0;
    const linkedSlotsDetail = !hasLinkedSlots ? [] : await db.slot.findMany({
      where: {
        deleted: false,
        id: {
          in: linkedSlots?.map((id: any) => +id),
        },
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

    if (!userRoles || userRoles.length === 0)
      return res.status(400).json({ message: 'user-role must be at least 1' });

    const roleBasedConditions: any = generateRoleBasedConditions({
      userRoles: userRoles,
      search,
    });

    let queryCondition: any = { OR: [] };
    let userQueryCondition: any = { AND: [] };
    let timeValidation: any = { AND: [] };
    // console.log('totalSlots>>>>>>>>>>>>>>>>', totalSlots);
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
      deleted: false,
      archived: false,
      AND: [
        {
          OR: [
            { Student: { deleted: false } },
            {
              Admin: userQueryCondition,
            },
            {
              // Teacher: userQueryCondition,
              Teacher: { delete: false },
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
        //       NOT: {
        //         Slot: {
        //           some: {
        //             AND: [
        //               // time comparision
        //               {
        //                 SlotTimeInfo: {
        //                   some: queryCondition,
        //                 },
        //               },

        //               {
        //                 OR: [
        //                   {
        //                     repeat: {
        //                       not: 'no-repeat',
        //                     },
        //                     rRuleEnd: null,
        //                   },
        //                   {
        //                     repeat: {
        //                       not: 'no-repeat',
        //                     },
        //                     rRuleEnd: {
        //                       gte: selectedDate,
        //                     },
        //                   },
        //                   {
        //                     repeat: 'no-repeat',
        //                     addTimeStart: {
        //                       gte: parentSlotTimeStart,
        //                     },
        //                     addTimeEnd: {
        //                       lte: parentSlotTimeEnd,
        //                     },
        //                   },
        //                 ],
        //               },
        //               {
        //                 deleted: false,
        //               },
        //             ],
        //           },
        //         },
        //       },
        //     },
        //   ],
        // },
      ],
      OR: roleBasedConditions,
    };

    const skip = offset?.role === 'TEACHER' && offset?.skip ? +offset?.skip : 0;
    const take =
      offset?.role === 'TEACHER' && offset?.take ? +offset?.take : 10;

    const batchSize = 27000; // Set the batch size for slots

    // the teachers matching the search (name or username), in a stable order
    // so "Load More" pages do not repeat or skip anyone
    const users = await db.user.findMany({
      where: {
        // ...whereCondition,
        deleted: false,
        archived: false,
        role: UserRole.TEACHER,
        // the class times must be inside the teacher's working hours, the
        // same check the add-class teacher list uses
        Teacher: userQueryCondition,
        ...(search?.trim() ? { OR: roleBasedConditions } : {}),
      },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        username: true,
        email: true,
        ...userProfiles({ userRole: userRoles }), // Assuming this is a helper function
      },
    });

    // the teachers' slots from the selected date on, loaded for several
    // teachers per query (one query per teacher made this take a minute)
    const loadSlotsOfTeachers = async (teacherUserIds: number[]) => {
      let slotSkip = 0;
      let hasMoreSlots = true;
      let teacherSlots: any = [];
      while (hasMoreSlots) {
        const batchSlots = await db.slot.findMany({
          skip: slotSkip,
          take: batchSize,
          orderBy: { id: 'asc' },
          where: {
            deleted: false,
            User: { some: { id: { in: teacherUserIds } } },
            OR: [
              {
                repeat: 'no-repeat',
                addTimeStart: {
                  gte: moment(selectedDate).utc().format(),
                },
              },
              {
                repeat: { not: 'no-repeat' },
                rRuleEnd: {
                  gte: moment(selectedDate).utc().format(),
                },
              },
              {
                repeat: { not: 'no-repeat' },
                rRuleEnd: null,
              },
            ],
          },
          include: {
            SlotTimeInfo: {
              select: {
                startTime: true,
                endTime: true,
              },
            },
            Children: {
              where: {
                addTimeStart: {
                  gte: selectedDate,
                },
              },
            },
            // which of these teachers the slot belongs to
            User: {
              where: { id: { in: teacherUserIds } },
              select: { id: true },
            },
          },
        });
        teacherSlots = [...teacherSlots, ...batchSlots];
        hasMoreSlots = batchSlots.length === batchSize;
        slotSkip += batchSize;
      }
      return teacherSlots;
    };

    // whether the teacher is free for every slot being transferred
    const isUserAvailable = (user: any, index: any = -1) => {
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
    };

    // check teachers a group at a time, and stop once this page is full and
    // it is known whether there is a next page
    const TEACHERS_PER_QUERY = 20;
    const needed = skip + take + 1;
    const filteredUsers: any[] = [];
    for (
      let i = 0;
      i < users.length && filteredUsers.length < needed;
      i += TEACHERS_PER_QUERY
    ) {
      const group = users.slice(i, i + TEACHERS_PER_QUERY);
      const groupSlots = await loadSlotsOfTeachers(group.map((user) => user.id));
      for (const user of group) {
        const Slot = groupSlots.filter((slot: any) =>
          slot.User.some((slotUser: any) => slotUser.id === user.id)
        );
        if (isUserAvailable({ ...user, Slot })) filteredUsers.push(user);
      }
    }

    const count = filteredUsers.length;
    const availableUsers = paginate(filteredUsers, skip, take);
    totalUsers = [
      {
        role: 'TEACHER',
        data: availableUsers,
        nextFrom: count > take + skip ? take + skip : false,
      },
    ];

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
        const nextFrom = totalUsers.find(
          (user: any) => user.role === role
        )?.nextFrom;

        return {
          nextFrom: nextFrom ? nextFrom : false,
          role,
        };
      })
    );

    return res.status(200).json({
      users: totalUsers,
      allCounts,
    });
  } catch (error) {
    console.log('error in available user====>>>', error);
    return res.status(400).json({ message: 'Internal Server Error!', error });
  }
};

export { getSlotsByTeacherId, shiftSlots, availableUsersForMultiSlots };
