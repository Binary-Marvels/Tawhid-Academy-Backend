import { RRule } from 'rrule';
import db from '../../db';
import { findPreviousOccurrence } from '../../utils/slot/slot.utils';
import moment from 'moment-timezone';
import {
  LogAction,
  SlotHistoryAction,
  SlotType,
  UserRole,
} from '@prisma/client';
import {
  slotDateDstResult,
  slotDateDstReverseResult,
} from '../../utils/slot/delete.slot.utils';
import {
  findLastOccurrence,
  findRepetedRecursiveChild,
} from '../../utils/transfer/transfer.utils';
import { createlogOperation } from '../../services/logOperation/logOperation';

// A copied slot row still holds relation id columns (rootParentId, demoCourseId,
// mushafId, assessmentAttemptId). Prisma rejects those next to `connect`, which
// made every transfer fail, so drop them and re-link Mushaf / demo course.
const slotCopyData = (slot: any) => {
  const {
    rootParentId,
    demoCourseId,
    mushafId,
    assessmentAttemptId,
    ...rest
  } = slot || {};
  return {
    ...rest,
    ...(mushafId ? { Mushaf: { connect: { id: +mushafId } } } : {}),
    ...(demoCourseId ? { DemoCourse: { connect: { id: +demoCourseId } } } : {}),
  };
};

export const transferSingleOneByOne = async ({
  reason,
  totalSlotsFormation,
  reqUser,
}: {
  reason: string;
  totalSlotsFormation: any;
  reqUser: any;
}) => {
  try {
    let totalOperations: any[] = [];

    for (const ts of totalSlotsFormation) {
      const { slotId, toTeacher: newteacherId, rRuleEnd } = ts;
      if (!rRuleEnd) {
        return { message: 'Please  add date from where you want to transfer!' };
      }
      if (!newteacherId) {
        return { message: 'toTeacher is required in params!' };
      }
      if (!slotId) {
        return { message: 'SlotId is required in params!' };
      }

      const toTeacher = +newteacherId;
      const fromTeacherSlot = await db.slot.findFirst({
        where: {
          id: +slotId,
          deleted: false,
        },
        include: {
          SlotTimeInfo: true,
          User: { select: { id: true, username: true, role: true } },
          Course: true,
          QuitDetails: true,
          History: true,
        },
      });
      if (!fromTeacherSlot) {
        return { message: 'There is no Slot for fromTeacher!' };
      }

      // destract needed data from old slot information
      const { SlotTimeInfo, Course, QuitDetails } = fromTeacherSlot;
      const newSlot = { ...fromTeacherSlot } as any;
      // delete unnecessary data from old slot information
      delete newSlot.id;
      delete newSlot.Course;
      delete newSlot.SlotTimeInfo;
      delete newSlot.Children;
      delete newSlot.QuitDetails;
      delete newSlot.courseId;
      delete newSlot.parentId;
      delete newSlot.addTimeEnd;
      delete newSlot.addTimeStart;
      delete newSlot.addDate;
      delete newSlot.History;

      const oldTeacher = fromTeacherSlot.User.find(
        (user) => user.role === UserRole.TEACHER
      );
      const student = fromTeacherSlot.User.find(
        (user) => user.role === UserRole.STUDENT
      );

      const newUsers = [{ id: toTeacher }, { id: student?.id }];
      if (!oldTeacher) {
        return { message: 'There is no Slot for fromTeacher!' };
      }

      const newDate = moment(
        slotDateDstResult({
          parentSlotDate: fromTeacherSlot.addDate,
          slotDate: rRuleEnd,
          timezone: fromTeacherSlot.timezone,
        })
      )
        .tz(fromTeacherSlot.timezone)
        .utc();

      let addDate;
      let addTimeStart;
      let addTimeEnd;

      // find the last occurrence of addTimeStart and addTimeEnd
      addDate = findLastOccurrence({
        addTimeStart: fromTeacherSlot?.addDate,
        repeat: fromTeacherSlot?.repeat,
        rRuleEnd,
        slotRRuleEnd: fromTeacherSlot?.rRuleEnd,
      });
      addTimeStart = findLastOccurrence({
        addTimeStart: fromTeacherSlot?.addTimeStart,
        repeat: fromTeacherSlot?.repeat,
        rRuleEnd,
        slotRRuleEnd: fromTeacherSlot?.rRuleEnd,
      });
      addTimeEnd = findLastOccurrence({
        addTimeStart: fromTeacherSlot?.addTimeEnd,
        repeat: fromTeacherSlot?.repeat,
        rRuleEnd,
        slotRRuleEnd: fromTeacherSlot?.rRuleEnd,
      });

      // Replace the last occurrence with dst
      addDate = slotDateDstReverseResult({
        parentSlotDate: fromTeacherSlot.addDate,
        slotDate: addDate,
        timezone: fromTeacherSlot.timezone,
      });
      addTimeStart = slotDateDstReverseResult({
        parentSlotDate: fromTeacherSlot.addDate,
        slotDate: addTimeStart,
        timezone: fromTeacherSlot.timezone,
      });
      addTimeEnd = slotDateDstReverseResult({
        parentSlotDate: fromTeacherSlot.addDate,
        slotDate: addTimeEnd,
        timezone: fromTeacherSlot.timezone,
      });
      // find the RRule frequency
      let freq;
      if (fromTeacherSlot?.repeat === 'Weekly') {
        freq = RRule.WEEKLY;
      } else if (fromTeacherSlot?.repeat === 'Yearly') {
        freq = RRule.YEARLY;
      } else if (fromTeacherSlot?.repeat === 'Monthly') {
        freq = RRule.MONTHLY;
      } else if (fromTeacherSlot?.repeat === 'Daily') {
        freq = RRule.DAILY;
      }

      const isAddDateBefore =
        fromTeacherSlot?.addDate && newDate
          ? moment(fromTeacherSlot?.addDate).isBefore(newDate)
          : false;
      const isAddDateAfter =
        fromTeacherSlot?.addDate && newDate
          ? moment(fromTeacherSlot?.addDate).isAfter(newDate)
          : false;

      // when add date of old slot is before new date "transfer from " date then update old slot and create new slot
      if (isAddDateBefore) {
        const isRRuleBefore =
          fromTeacherSlot?.rRuleEnd && newDate
            ? moment(fromTeacherSlot?.rRuleEnd).isBefore(newDate)
            : false;

        // if the r-Rule end of old slot is  before the 'transfer slot'
        if (isRRuleBefore) {
          // getting first child for creating new slot with new teacher
          console.log(
            '********************************** i am here because add date is before and RRule end of slot is also before condition is running ********************************'
          );
          try {
            const recursive = `WITH RECURSIVE children AS (
                                  SELECT s.*
                                  FROM "Slot" s
                                  WHERE s.id = ${slotId} AND s."deleted" = FALSE
                                  UNION ALL
                                  SELECT s.*
                                  FROM "Slot" s
                                  INNER JOIN children c ON s."parentId" = c.id
                                  WHERE s."deleted" = FALSE
        )
                                  SELECT s.*
                                  FROM children s
                                  WHERE s."deleted" = FALSE AND s."repeat" != 'no-repeat' AND (
                                  s."rRuleEnd" > '${newDate?.toISOString()} '
                                  OR s."rRuleEnd" IS NULL   )
                                  ORDER BY s."addTimeStart" ASC
                                  LIMIT 1;
        `;
            const query: any = await db.$queryRawUnsafe(recursive);
            const firstChild = query[0];

            // find the last occurrence of addTimeStart and addTimeEnd
            addDate = findLastOccurrence({
              addTimeStart: firstChild?.addDate,
              repeat: firstChild?.repeat,
              rRuleEnd,
              slotRRuleEnd: firstChild?.rRuleEnd,
            });
            addTimeStart = findLastOccurrence({
              addTimeStart: firstChild?.addTimeStart,
              repeat: firstChild?.repeat,
              rRuleEnd,
              slotRRuleEnd: firstChild?.rRuleEnd,
            });
            addTimeEnd = findLastOccurrence({
              addTimeStart: firstChild?.addTimeEnd,
              repeat: firstChild?.repeat,
              rRuleEnd,
              slotRRuleEnd: firstChild?.rRuleEnd,
            });
            // chaning time and Date on DST base for new slot
            addDate = slotDateDstReverseResult({
              parentSlotDate: fromTeacherSlot?.addDate,
              slotDate: addDate,
              timezone: firstChild.timezone,
            });
            addTimeStart = slotDateDstReverseResult({
              parentSlotDate: fromTeacherSlot?.addTimeStart,
              slotDate: addTimeStart,
              timezone: firstChild.timezone,
            });
            addTimeEnd = slotDateDstReverseResult({
              parentSlotDate: fromTeacherSlot?.addTimeEnd,
              slotDate: addTimeEnd,
              timezone: firstChild.timezone,
            });
            const prevOccurrence = findPreviousOccurrence(addTimeEnd, freq);

            // connect firstChild slot with new teacher and update Date and time based on DST
            const update = await db.slot.update({
              where: {
                id: firstChild?.id,
                deleted: false,
              },
              data: {
                rRuleEnd: prevOccurrence,
              },
              include: { History: true },
            });
            const firstChildForNewClass = { ...firstChild };
            delete firstChildForNewClass.id;
            delete firstChildForNewClass.courseId;
            delete firstChildForNewClass.Course;
            delete firstChildForNewClass.User;
            delete firstChildForNewClass.SlotTimeInfo;
            delete firstChildForNewClass.parentId;
            const createdSlot = await db.slot.create({
              data: {
                ...slotCopyData(firstChildForNewClass),
                addDate,
                addTimeEnd,
                addTimeStart,
                Course: {
                  connect: { id: Course?.id },
                },
                User: {
                  connect: newUsers?.map((user: any) => ({
                    id: user?.id,
                  })),
                },
                SlotTimeInfo: {
                  create: SlotTimeInfo?.map((slot: any) => ({
                    startTime: slot?.startTime,
                    endTime: slot?.endTime,
                  })),
                },
              },
            });

            const children = await findRepetedRecursiveChild({
              slotId: update.id,
              date: newDate,
              noRepeat: true,
            });
            for (const child of children) {
              if (child?.slotType === SlotType.TEACHER_ON_LEAVE) {
                await db.slot.update({
                  where: { id: child.id, deleted: false },
                  data: {
                    deleted: true,
                    parentId: createdSlot?.id,
                    User: {
                      set: [],
                      connect: newUsers?.map((user: any) => ({
                        id: user?.id,
                      })),
                    },
                  },
                });
              } else {
                await db.slot.update({
                  where: { id: child.id, deleted: false },
                  data: {
                    parentId: createdSlot?.id,
                    User: {
                      set: [],
                      connect: newUsers?.map((user: any) => ({
                        id: user?.id,
                      })),
                    },
                  },
                });
              }
            }
            // Create slot history
            const description = `SlotType is ${update?.slotType} and slotStatus is ${update?.status}`;

            // working for Quit details start from here
            const othersSlots = await db.slot.findMany({
              where: {
                deleted: false,
                AND: [
                  { User: { some: { id: toTeacher } } },
                  { User: { some: { id: student?.id } } },
                  { Course: { id: fromTeacherSlot?.Course?.id } },
                  {
                    OR: [{ rRuleEnd: { gte: addTimeEnd } }, { rRuleEnd: null }],
                  },
                ],
              },
            });
            // quit detail exist with old teacher
            const isQuitDetailWOT = await db.quitDetails.findFirst({
              where: {
                deleted: false,
                AND: [
                  { Teacher: { User: { id: oldTeacher?.id } } },
                  { Student: { User: { id: student?.id } } },
                  { Slot: { courseId: fromTeacherSlot?.Course?.id } },
                  {
                    OR: [{ quitDate: { gte: addTimeEnd } }, { quitDate: null }],
                  },
                ],
              },
            });
            const quitDetail = [];
            if (isQuitDetailWOT) {
              const updateQuit = db.quitDetails.update({
                where: { deleted: false, id: isQuitDetailWOT?.id },
                data: {
                  quitDate: addTimeEnd,
                  reason,
                  TransferTo: { connect: { userId: toTeacher } },
                },
              });
              quitDetail.push(updateQuit);
            }
            if (othersSlots?.length > 0) {
              // quit detail exist with old teacher
              const isQuitDetailWNT = await db.quitDetails.findFirst({
                where: {
                  deleted: false,
                  AND: [
                    { Teacher: { User: { id: toTeacher } } },
                    { Student: { User: { id: student?.id } } },
                    { Slot: { courseId: fromTeacherSlot?.Course?.id } },
                    {
                      OR: [
                        { quitDate: { gte: addTimeEnd } },
                        { quitDate: null },
                      ],
                    },
                  ],
                },
              });
              if (!isQuitDetailWNT) {
                const createQuit = db.quitDetails.create({
                  data: {
                    Slot: { connect: { id: createdSlot?.id } },
                    Student: { connect: { userId: student?.id } },
                    Teacher: { connect: { userId: toTeacher } },
                  },
                });
                quitDetail.push(createQuit);
              }
            } else {
              const createQuit = db.quitDetails.create({
                data: {
                  Slot: { connect: { id: createdSlot?.id } },
                  Student: { connect: { userId: student?.id } },
                  Teacher: { connect: { userId: toTeacher } },
                },
              });
              quitDetail.push(createQuit);
            }
            await db.$transaction(quitDetail);

            // working for Quit details end here
            const newSlotHistoryObject = {
              action: SlotHistoryAction.SLOT_TRANSFERED,
              description,
              slotId: update?.id,
              userId: reqUser?.id,
            };
            const updatedSlotWithNewIds = update.History?.map(
              ({ id, ...slot }: any) => ({
                ...slot,
                slotId: update?.id,
              })
            );
            const updatedSlotHistory = [
              ...updatedSlotWithNewIds,
              newSlotHistoryObject,
            ];

            await db.slotHistory.createMany({
              data: updatedSlotHistory,
            });
          } catch (error: any) {
            console.log(
              'error in transfer date is before and RRule end of slot is also before',
              error
            );
            return { message: error.message };
          }
        }
        // if the r-Rule end of old slot is not exist or after the 'transfer slot'
        else {
          try {
            // find previous occurrence of addTimeEnd
            const prevOccurrence = findPreviousOccurrence(addTimeEnd, freq);

            // Add a rule to repeated slot
            await db.slot.update({
              where: {
                id: fromTeacherSlot?.id,
                deleted: false,
              },
              data: { rRuleEnd: prevOccurrence },
            });

            if (addTimeEnd && addTimeStart) {
              const isRRuleAfter =
                newDate && fromTeacherSlot?.rRuleEnd
                  ? moment(fromTeacherSlot?.rRuleEnd).isAfter(newDate)
                  : false;

              let newRRuleEnd;
              if (isRRuleAfter) {
                newRRuleEnd = slotDateDstReverseResult({
                  parentSlotDate: fromTeacherSlot.addDate,
                  slotDate: newSlot?.rRuleEnd,
                  timezone: fromTeacherSlot.timezone,
                });
              }
              const createdSlot = await db.slot.create({
                data: {
                  ...slotCopyData(newSlot),
                  addDate: newDate,
                  addTimeEnd,
                  addTimeStart,
                  ...(newRRuleEnd && { rRuleEnd: newRRuleEnd }),
                  Course: {
                    connect: { id: Course?.id },
                  },
                  User: {
                    connect: newUsers?.map((user: any) => ({
                      id: user?.id,
                    })),
                  },
                  SlotTimeInfo: {
                    create: SlotTimeInfo?.map((slot: any) => ({
                      startTime: slot?.startTime,
                      endTime: slot?.endTime,
                    })),
                  },
                },
              });
              const recursiveChild: any = await findRepetedRecursiveChild({
                slotId: fromTeacherSlot?.id,
                date: newDate,
                noRepeat: false,
              });
              // working for Quit details start from here
              const othersSlots = await db.slot.findMany({
                where: {
                  deleted: false,
                  AND: [
                    { User: { some: { id: toTeacher } } },
                    { User: { some: { id: student?.id } } },
                    { Course: { id: fromTeacherSlot?.Course?.id } },
                    {
                      OR: [
                        { rRuleEnd: { gte: addTimeEnd } },
                        { rRuleEnd: null },
                      ],
                    },
                  ],
                },
              });
              // quit detail exist with old teacher
              const isQuitDetailWOT = await db.quitDetails.findFirst({
                where: {
                  deleted: false,
                  AND: [
                    { Teacher: { User: { id: oldTeacher?.id } } },
                    { Student: { User: { id: student?.id } } },
                    { Slot: { courseId: fromTeacherSlot?.Course?.id } },
                    {
                      OR: [
                        { quitDate: { gte: addTimeEnd } },
                        { quitDate: null },
                      ],
                    },
                  ],
                },
              });
              const quitDetail = [];
              if (isQuitDetailWOT) {
                const updateQuit = db.quitDetails.update({
                  where: { deleted: false, id: isQuitDetailWOT?.id },
                  data: {
                    quitDate: addTimeEnd,
                    reason,
                    TransferTo: { connect: { userId: toTeacher } },
                  },
                });
                quitDetail.push(updateQuit);
              }
              if (othersSlots?.length > 0) {
                // quit detail exist with old teacher
                const isQuitDetailWNT = await db.quitDetails.findFirst({
                  where: {
                    deleted: false,
                    AND: [
                      { Teacher: { User: { id: toTeacher } } },
                      { Student: { User: { id: student?.id } } },
                      { Slot: { courseId: fromTeacherSlot?.Course?.id } },
                      {
                        OR: [
                          { quitDate: { gte: addTimeEnd } },
                          { quitDate: null },
                        ],
                      },
                    ],
                  },
                });
                if (!isQuitDetailWNT) {
                  const createQuit = db.quitDetails.create({
                    data: {
                      Slot: { connect: { id: createdSlot?.id } },
                      Student: { connect: { userId: student?.id } },
                      Teacher: { connect: { userId: toTeacher } },
                    },
                  });
                  quitDetail.push(createQuit);
                }
              } else {
                const createQuit = db.quitDetails.create({
                  data: {
                    Slot: { connect: { id: createdSlot?.id } },
                    Student: { connect: { userId: student?.id } },
                    Teacher: { connect: { userId: toTeacher } },
                  },
                });
                quitDetail.push(createQuit);
              }
              await db.$transaction(quitDetail);

              // working for Quit details end here
              if (recursiveChild.length > 0) {
                const childSot = recursiveChild[0];
                addDate = slotDateDstReverseResult({
                  parentSlotDate: fromTeacherSlot.addDate,
                  slotDate: childSot?.addDate,
                  timezone: fromTeacherSlot.timezone,
                });
                addTimeStart = slotDateDstReverseResult({
                  parentSlotDate: fromTeacherSlot.addDate,
                  slotDate: childSot?.addTimeStart,
                  timezone: fromTeacherSlot.timezone,
                });
                addTimeEnd = slotDateDstReverseResult({
                  parentSlotDate: fromTeacherSlot.addDate,
                  slotDate: childSot?.addTimeEnd,
                  timezone: fromTeacherSlot.timezone,
                });
                const update = await db.slot.update({
                  where: { deleted: false, id: childSot?.id },
                  data: {
                    addDate,
                    addTimeEnd,
                    addTimeStart,
                    ...(createdSlot?.id
                      ? { parentId: createdSlot.id }
                      : { parentId: null }),

                    User: {
                      set: [],
                      connect: newUsers?.map((user: any) => ({
                        id: user?.id,
                      })),
                    },
                  },
                });
                const recursive: any = await findRepetedRecursiveChild({
                  slotId: recursiveChild[0]?.id,
                  date: newDate,
                  noRepeat: true,
                });

                for (const child of recursive) {
                  if (child?.repeat !== 'no-repeat') {
                    addDate = slotDateDstReverseResult({
                      parentSlotDate: fromTeacherSlot?.addDate,
                      slotDate: child?.addDate,
                      timezone: child.timezone,
                    });

                    addTimeStart = slotDateDstReverseResult({
                      parentSlotDate: fromTeacherSlot?.addTimeStart,
                      slotDate: child?.addTimeStart,
                      timezone: child.timezone,
                    });

                    addTimeEnd = slotDateDstReverseResult({
                      parentSlotDate: fromTeacherSlot?.addTimeEnd,
                      slotDate: child?.addTimeEnd,
                      timezone: child.timezone,
                    });
                  }
                  await db.slot.update({
                    where: { id: child.id, deleted: false },
                    data: {
                      ...(child?.repeat !== 'no-repeat' && { addDate }),
                      ...(child?.repeat !== 'no-repeat' && { addTimeStart }),
                      ...(child?.repeat !== 'no-repeat' && { addTimeEnd }),
                      User: {
                        set: [],
                        connect: newUsers?.map((user: any) => ({
                          id: user?.id,
                        })),
                      },
                    },
                  });
                }

                // Create slot history
                const description = `SlotType is ${update?.slotType} and slotStatus is ${update?.status}`;

                const newSlotHistoryObject = {
                  action: SlotHistoryAction.SLOT_TRANSFERED,
                  description,
                  slotId: update?.id,
                  userId: reqUser?.id,
                };
                const updatedSlotWithNewIds = fromTeacherSlot.History?.map(
                  ({ id, ...slot }: any) => ({
                    ...slot,
                    slotId: update?.id,
                  })
                );
                const updatedSlotHistory = [
                  ...updatedSlotWithNewIds,
                  newSlotHistoryObject,
                ];

                await db.slotHistory.createMany({
                  data: updatedSlotHistory,
                });
              } else {
                // if there is not child of parent slot then get all children and update parent id for each
                const recursive: any = await findRepetedRecursiveChild({
                  slotId: fromTeacherSlot?.id,
                  date: newDate,
                  noRepeat: true,
                });

                for (const child of recursive) {
                  if (createdSlot?.id) {
                    if (child?.slotType === SlotType.TEACHER_ON_LEAVE) {
                      await db.slot.update({
                        where: { id: child.id, deleted: false },
                        data: {
                          deleted: false,
                          User: {
                            set: [],
                            connect: newUsers?.map((user: any) => ({
                              id: user?.id,
                            })),
                          },
                        },
                      });
                    } else {
                      await db.slot.update({
                        where: { id: child.id, deleted: false },
                        data: {
                          parentId: createdSlot?.id,
                          User: {
                            set: [],
                            connect: newUsers?.map((user: any) => ({
                              id: user?.id,
                            })),
                          },
                        },
                      });
                    }
                  }
                }

                // Create slot history
                const description = `SlotType is ${createdSlot?.slotType} and slotStatus is ${createdSlot?.status}`;

                const newSlotHistoryObject = {
                  action: SlotHistoryAction.SLOT_TRANSFERED,
                  description,
                  slotId: createdSlot?.id,
                  userId: reqUser?.id,
                };
                const updatedSlotWithNewIds = fromTeacherSlot.History?.map(
                  ({ id, ...slot }: any) => ({
                    ...slot,
                    slotId: createdSlot?.id,
                  })
                );
                const updatedSlotHistory = [
                  ...updatedSlotWithNewIds,
                  newSlotHistoryObject,
                ];

                await db.slotHistory.createMany({
                  data: updatedSlotHistory,
                });
              }
            }
          } catch (error: any) {
            return { message: error.message };
          }
        }
      } else if (isAddDateAfter) {
        // when add date of old slot is after new date "transfer from" date then create new slot with new teacher
        console.log(
          '********************************** i am here because add date is after  condition is running ********************************'
        );

        try {
          const update = await db.slot.update({
            where: { deleted: false, id: fromTeacherSlot?.id },
            data: {
              User: {
                set: [],
                connect: newUsers?.map((user: any) => ({
                  id: user?.id,
                })),
              },
            },
          });

          const children = await findRepetedRecursiveChild({
            slotId: update.id,
            date: newDate,
            noRepeat: true,
          });
          for (const child of children) {
            if (child?.slotType === SlotType.TEACHER_ON_LEAVE) {
              await db.slot.update({
                where: { id: child.id, deleted: false },
                data: {
                  deleted: true,
                  User: {
                    set: [],
                    connect: newUsers?.map((user: any) => ({
                      id: user?.id,
                    })),
                  },
                },
              });
            } else {
              await db.slot.update({
                where: { id: child.id, deleted: false },
                data: {
                  User: {
                    set: [],
                    connect: newUsers?.map((user: any) => ({
                      id: user?.id,
                    })),
                  },
                },
              });
            }
          }
          // working for Quit details start from here
          const othersSlots = await db.slot.findMany({
            where: {
              deleted: false,
              AND: [
                { User: { some: { id: toTeacher } } },
                { User: { some: { id: student?.id } } },
                { Course: { id: fromTeacherSlot?.Course?.id } },
                {
                  OR: [{ rRuleEnd: { gte: addTimeEnd } }, { rRuleEnd: null }],
                },
              ],
            },
            include: { QuitDetails: { select: { id: true } } },
          });
          // a class can hold only one quit record: when this class already has
          // one (e.g. it is being transferred back), keep the new teacher's
          // record on another of their classes with this student, and if there
          // is none, skip it instead of failing the transfer halfway
          const quitSlotId = fromTeacherSlot?.QuitDetails
            ? othersSlots.find(
                (other: any) =>
                  !other?.QuitDetails &&
                  // the classes the student quit report reads
                  ((other?.isParent && other?.repeat !== 'no-repeat') ||
                    (other?.repeat === 'no-repeat' && !other?.parentId))
              )?.id
            : update?.id;
          // quit detail exist with old teacher
          const isQuitDetailWOT = await db.quitDetails.findFirst({
            where: {
              deleted: false,
              AND: [
                { Teacher: { User: { id: oldTeacher?.id } } },
                { Student: { User: { id: student?.id } } },
                { Slot: { courseId: fromTeacherSlot?.Course?.id } },
                {
                  OR: [{ quitDate: { gte: addTimeEnd } }, { quitDate: null }],
                },
              ],
            },
          });
          const quitDetail = [];
          if (isQuitDetailWOT) {
            const updateQuit = db.quitDetails.update({
              where: { deleted: false, id: isQuitDetailWOT?.id },
              data: {
                quitDate: addTimeEnd,
                reason,
                TransferTo: { connect: { userId: toTeacher } },
              },
            });
            quitDetail.push(updateQuit);
          }
          if (othersSlots?.length > 0) {
            // quit detail exist with old teacher
            const isQuitDetailWNT = await db.quitDetails.findFirst({
              where: {
                deleted: false,
                AND: [
                  { Teacher: { User: { id: toTeacher } } },
                  { Student: { User: { id: student?.id } } },
                  { Slot: { courseId: fromTeacherSlot?.Course?.id } },
                  {
                    OR: [{ quitDate: { gte: addTimeEnd } }, { quitDate: null }],
                  },
                ],
              },
            });
            if (!isQuitDetailWNT && quitSlotId) {
              const createQuit = db.quitDetails.create({
                data: {
                  Slot: { connect: { id: quitSlotId } },
                  Student: { connect: { userId: student?.id } },
                  Teacher: { connect: { userId: toTeacher } },
                },
              });
              quitDetail.push(createQuit);
            }
          } else if (quitSlotId) {
            const createQuit = db.quitDetails.create({
              data: {
                Slot: { connect: { id: quitSlotId } },
                Student: { connect: { userId: student?.id } },
                Teacher: { connect: { userId: toTeacher } },
              },
            });
            quitDetail.push(createQuit);
          }
          await db.$transaction(quitDetail);

          // working for Quit details end here
          // Create slot history
          const description = `SlotType is ${update?.slotType} and slotStatus is ${update?.status}`;

          const newSlotHistoryObject = {
            action: SlotHistoryAction.SLOT_TRANSFERED,
            description,
            slotId: update?.id,
            userId: reqUser?.id,
          };
          const updatedSlotWithNewIds = fromTeacherSlot.History?.map(
            ({ id, ...slot }: any) => ({
              ...slot,
              slotId: update?.id,
            })
          );
          const updatedSlotHistory = [
            ...updatedSlotWithNewIds,
            newSlotHistoryObject,
          ];

          await db.slotHistory.createMany({
            data: updatedSlotHistory,
          });
        } catch (error: any) {
          return { message: error.message };
        }
      } else {
        console.log(
          '********************************** i am here because else condition is running ********************************'
        );
        try {
          const update = await db.slot.update({
            where: { deleted: false, id: fromTeacherSlot?.id },
            data: {
              User: {
                set: [],
                connect: newUsers?.map((user: any) => ({
                  id: user?.id,
                })),
              },
            },
          });

          const children = await findRepetedRecursiveChild({
            slotId: update?.id,
            date: moment(newDate).tz(fromTeacherSlot.timezone).utc(),
            noRepeat: true,
          });
          for (const child of children) {
            if (child?.slotType === SlotType.TEACHER_ON_LEAVE) {
              await db.slot.update({
                where: { id: child.id, deleted: false },
                data: {
                  deleted: true,
                  User: {
                    set: [],
                    connect: newUsers?.map((user: any) => ({
                      id: user?.id,
                    })),
                  },
                },
              });
            } else {
              await db.slot.update({
                where: { id: child.id, deleted: false },
                data: {
                  User: {
                    set: [],
                    connect: newUsers?.map((user: any) => ({
                      id: user?.id,
                    })),
                  },
                },
              });
            }
          }

          // working for Quit details start from here
          const othersSlots = await db.slot.findMany({
            where: {
              deleted: false,
              AND: [
                { User: { some: { id: toTeacher } } },
                { User: { some: { id: student?.id } } },
                { Course: { id: fromTeacherSlot?.Course?.id } },
                {
                  OR: [{ rRuleEnd: { gte: addTimeEnd } }, { rRuleEnd: null }],
                },
              ],
            },
            include: { QuitDetails: { select: { id: true } } },
          });
          // a class can hold only one quit record: when this class already has
          // one (e.g. it is being transferred back), keep the new teacher's
          // record on another of their classes with this student, and if there
          // is none, skip it instead of failing the transfer halfway
          const quitSlotId = fromTeacherSlot?.QuitDetails
            ? othersSlots.find(
                (other: any) =>
                  !other?.QuitDetails &&
                  // the classes the student quit report reads
                  ((other?.isParent && other?.repeat !== 'no-repeat') ||
                    (other?.repeat === 'no-repeat' && !other?.parentId))
              )?.id
            : update?.id;
          // quit detail exist with old teacher
          const isQuitDetailWOT = await db.quitDetails.findFirst({
            where: {
              deleted: false,
              AND: [
                { Teacher: { User: { id: oldTeacher?.id } } },
                { Student: { User: { id: student?.id } } },
                { Slot: { courseId: fromTeacherSlot?.Course?.id } },
                {
                  OR: [{ quitDate: { gte: addTimeEnd } }, { quitDate: null }],
                },
              ],
            },
          });
          const quitDetail = [];
          if (isQuitDetailWOT) {
            const updateQuit = db.quitDetails.update({
              where: { deleted: false, id: isQuitDetailWOT?.id },
              data: {
                quitDate: addTimeEnd,
                reason,
                TransferTo: { connect: { userId: toTeacher } },
              },
            });
            quitDetail.push(updateQuit);
          }
          if (othersSlots?.length > 0) {
            // quit detail exist with old teacher
            const isQuitDetailWNT = await db.quitDetails.findFirst({
              where: {
                deleted: false,
                AND: [
                  { Teacher: { User: { id: toTeacher } } },
                  { Student: { User: { id: student?.id } } },
                  { Slot: { courseId: fromTeacherSlot?.Course?.id } },
                  {
                    OR: [{ quitDate: { gte: addTimeEnd } }, { quitDate: null }],
                  },
                ],
              },
            });
            if (!isQuitDetailWNT && quitSlotId) {
              const createQuit = db.quitDetails.create({
                data: {
                  Slot: { connect: { id: quitSlotId } },
                  Student: { connect: { userId: student?.id } },
                  Teacher: { connect: { userId: toTeacher } },
                },
              });
              quitDetail.push(createQuit);
            }
          } else if (quitSlotId) {
            const createQuit = db.quitDetails.create({
              data: {
                Slot: { connect: { id: quitSlotId } },
                Student: { connect: { userId: student?.id } },
                Teacher: { connect: { userId: toTeacher } },
              },
            });
            quitDetail.push(createQuit);
          }
          await db.$transaction(quitDetail);

          // working for Quit details end here
          // Create slot history
          const description = `SlotType is ${update?.slotType} and slotStatus is ${update?.status}`;

          const newSlotHistoryObject = {
            action: SlotHistoryAction.SLOT_TRANSFERED,
            description,
            slotId: update?.id,
            userId: reqUser?.id,
          };
          const updatedSlotWithNewIds = fromTeacherSlot.History?.map(
            ({ id, ...slot }: any) => ({
              ...slot,
              slotId: update?.id,
            })
          );
          const updatedSlotHistory = [
            ...updatedSlotWithNewIds,
            newSlotHistoryObject,
          ];

          await db.slotHistory.createMany({
            data: updatedSlotHistory,
          });
        } catch (error: any) {
          return { message: error.message };
        }
      }
      await createlogOperation({
        action: LogAction.SLOT_TRANSFERED,
        description: `Slot Transfered successfully by "${reqUser.username}"!`,
        actionBy: +reqUser?.id,
      });
    }
    return totalOperations;
  } catch (error: any) {
    return { message: error.message };
  }
};
