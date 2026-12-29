import { Request, Response } from 'express';
import db from '../../db';
import {
  findNextOccurrence,
  findPreviousOccurrence,
  findRootSlotFor,
  mergeDateWithTimezone,
} from '../../utils/slot/slot.utils';
import { RRule, RRuleSet } from 'rrule';
import {
  LogAction,
  NotificationType,
  SlotHistoryAction,
  SlotType,
  UserRole,
} from '@prisma/client';
import { createlogOperation } from '../../services/logOperation/logOperation';
import moment from 'moment';
import { createNotification } from '../../services/notification/notification.services';
import { GreatestRRuleEnd } from '../../utils/quitDetail/quitDetail';
import { slotDateDstResult } from '../../utils/slot/delete.slot.utils';

// a slot copied to continue a series keeps its mushaf
const mushafLink = (mushafId?: number | null) =>
  mushafId ? { Mushaf: { connect: { id: mushafId } } } : {};

const deleteSlot = async (req: Request, res: Response) => {
  try {
    const userId = (req as any)?.userId;

    const { slotId } = req.params;
    const {
      deleteTill,
      slotDate: addDate,
      slotStartTime: startTime,
      slotEndTime: endTime,
      reason,
    } = req.query as {
      deleteTill: string;
      slotDate: string;
      slotStartTime: string;
      slotEndTime: string;
      reason?: string;
    };
    const isUser = await db.user.findFirst({
      where: { id: userId, deleted: false },
      select: { id: true, username: true, role: true },
    });

    if (!isUser) {
      return res.status(400).json({ message: 'User not found!' });
    }

    if (!slotId) {
      return res.status(400).json({ message: 'SlotId is required in params!' });
    }

    if (!deleteTill || !addDate) {
      return res.status(400).json({
        message: 'deleteTill and slotDate are required in query params!',
      });
    }

    const slot = await db.slot.findFirst({
      where: { deleted: false, id: +slotId },
      include: {
        User: true,
        Children: true,
        SlotTimeInfo: true,
        Course: true,
        QuitDetails: true,
        Parent: true,
      },
    });

    if (!slot) {
      return res
        .status(400)
        .json({ message: `Slot not found with id ${slotId}` });
    }

    if (
      isUser?.role === UserRole.AGENT &&
      slot.slotType !== SlotType.REGULAR &&
      slot.slotType !== SlotType.COVER_UP &&
      slot.slotType !== SlotType.DEMO
    ) {
      return res.status(400).json({ message: "You can't delete this Slot!" });
    }
    const slotDate = slotDateDstResult({
      parentSlotDate: slot.addDate,
      timezone: slot.timezone,
      slotDate: addDate,
    });

    let slotStartTime: any = mergeDateWithTimezone({
      addDate: startTime,
      time: slot.addTimeStart?.toISOString(),
      timezone: slot?.timezone,
    });

    let slotEndTime: any = mergeDateWithTimezone({
      addDate: endTime,
      time: slot.addTimeEnd?.toISOString(),
      timezone: slot?.timezone,
    });

    // find the grand parent of slot

    const root = await findRootSlotFor(+slotId);
    let rootParentId: number = +slotId;
    if (root) {
      rootParentId = root.id;
    }

    // validation for DST effects
    // check slot created on dst
    const isSlotCreatedOnDST = moment
      .tz(root ? root.addTimeStart : slot.addTimeStart, slot.timezone)
      .isDST();
    const isEventDateOnDst = moment.tz(startTime, slot.timezone).isDST();

    if (isSlotCreatedOnDST && !isEventDateOnDst) {
      slotStartTime = moment(startTime).utc().subtract(1, 'hour').utc();
      slotEndTime = moment(endTime).utc().subtract(1, 'hour').utc();
    } else if (!isSlotCreatedOnDST && isEventDateOnDst) {
      slotStartTime = moment(startTime).utc().add(1, 'hour').utc();
      slotEndTime = moment(endTime).utc().add(1, 'hour').utc();
    } else {
      slotStartTime = startTime;
      slotEndTime = endTime;
    }
    // else if (!isSlotCreatedOnDST && isEventDateOnDst) {
    //           slotStartTime = moment(slotStartTime).utc().add(1, 'day').utc();
    //           slotEndTime = moment(slotEndTime).utc().add(1, 'day').utc();
    //         }

    console.log({
      slotStartTime,
      slotEndTime,
      isEventDateOnDst,
      isSlotCreatedOnDST,
    });

    // the slot which is updated
    if (slot.isParent === false) {
      if (slot?.parentId) {
        if (deleteTill === 'This & followings') {
          const parentSlot = await db.slot.findFirst({
            where: { id: slot?.parentId, deleted: false },
            include: {
              User: true,
              SlotTimeInfo: true,
              QuitDetails: { where: { deleted: false } },
            },
          });

          if (!parentSlot) {
            return res.status(400).json({ message: 'Parent slot not found!' });
          }

          const rruleSet = new RRuleSet();
          let freq;
          if (parentSlot?.repeat === 'Weekly') {
            freq = RRule.WEEKLY;
          } else if (parentSlot?.repeat === 'Yearly') {
            freq = RRule.YEARLY;
          } else if (parentSlot?.repeat === 'Monthly') {
            freq = RRule.MONTHLY;
          } else if (parentSlot?.repeat === 'Daily') {
            freq = RRule.DAILY;
          }

          const nextOccurrence = findNextOccurrence(
            slotDate,
            freq
          )?.toISOString();
          // const prevOccurrence = findPreviousOccurrence(slotDate, freq);
          const prevOccurrence = findPreviousOccurrence(slotEndTime, freq);
          const firstSlotOfParent = moment(slotStartTime)
            .utc()
            .isSame(parentSlot?.addTimeStart);
          console.log(
            'nextOccurrence',
            nextOccurrence,
            prevOccurrence,
            firstSlotOfParent
          );

          if (firstSlotOfParent && slot?.parentId) {
            let updateQuery = `
                      UPDATE "Slot"
                      SET "deleted" = true
                      WHERE id = ${slot.parentId}
                 `;
            const updateQueryOperator = db.$queryRawUnsafe(updateQuery);
            // Second, delete all children slots after the target date

            let deleteQuery = `
                      WITH RECURSIVE children AS (
                          SELECT id FROM "Slot" WHERE "parentId" = ${slot.parentId} 
                      AND "addDate" >=  '${slotDate}'
                          UNION ALL
                          SELECT s.id FROM "Slot" s
                          INNER JOIN children c ON s."parentId" = c.id
                          WHERE s."addDate" >= '${slotDate}'
                      )
                      UPDATE "Slot"
                      SET "deleted" = true
                      WHERE id IN (SELECT id FROM children)
                  `;

            const deleteSlot = db.$queryRawUnsafe(deleteQuery);

            const performedOn: any = slot?.User?.map((user: any) => ({
              id: user?.id,
            }));

            const usersDetail = await db.user.findMany({
              where: { id: { in: performedOn?.map((id: any) => id?.id) } },
            });
            const description = `
 
<p>${slot?.slotType
              ?.toLowerCase()
              ?.split('_')
              ?.map(
                (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
              )
              ?.join(' ')} - ${slot?.status
              ?.toLowerCase()
              ?.split('_')
              ?.map(
                (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
              )
              ?.join(' ')} slot deleted successfully  by "${
              isUser?.username
            }"!</p>
          <p>This implies to:</p>
        <ol style="padding-left: 15px;">
    ${usersDetail
      ?.map(
        (user: any) =>
          `<li>${user?.username} (${
            user?.role?.charAt(0)?.toUpperCase() +
            user.role?.slice(1)?.toLowerCase()
          })</li>`
      )
      ?.join('')}
  </ol>
  
`;

            const logOperation = createlogOperation({
              action: LogAction.SLOT_DELETED,
              description,
              actionBy: +userId,
              performedOn,
            });

            // Quit detail update , create or delete while deleting this and following slot
            if (parentSlot?.slotType === SlotType.REGULAR) {
              if (parentSlot?.QuitDetails) {
                await db.quitDetails.update({
                  where: { id: parentSlot?.QuitDetails?.id },
                  data: { deleted: true },
                });
              } else {
                const teacher = slot?.User?.find(
                  (teach) => teach?.role === UserRole.TEACHER
                )?.id;
                const student = slot?.User?.find(
                  (stu) => stu?.role === UserRole.STUDENT
                )?.id;
                const otherSlotsExist = await db.slot.findMany({
                  where: {
                    deleted: false,
                    id: { not: slot?.parentId },
                    repeat: { not: 'no-repeat' },
                    OR: [{ rRuleEnd: { gt: slotDate } }, { rRuleEnd: null }],
                    AND: [
                      { User: { some: { id: student } } },
                      { User: { some: { id: teacher } } },
                    ],
                    Course: { id: slot?.Course?.id },
                  },
                });
                if (otherSlotsExist?.length === 0) {
                  const quitDateExist = await db.quitDetails.findFirst({
                    where: {
                      deleted: false,
                      OR: [{ quitDate: { gte: slotDate } }, { quitDate: null }],
                      Slot: {
                        AND: [
                          { User: { some: { id: teacher } } },
                          { User: { some: { id: student } } },
                        ],
                      },
                    },
                  });
                  if (quitDateExist && !reason) {
                    return res
                      .status(400)
                      .json({ message: 'Reason is required!' });
                  }
                  let quitDate = quitDateExist?.quitDate
                    ? moment(quitDateExist?.quitDate).isAfter(slotDate)
                      ? slotDate
                      : quitDateExist?.quitDate
                    : slotDate;
                  await db.quitDetails.update({
                    where: { id: quitDateExist?.id },
                    data: { reason, quitDate },
                  });
                } else {
                  const isRRuleNull = otherSlotsExist?.find(
                    (rRule) => rRule?.rRuleEnd === null
                  );

                  if (!isRRuleNull) {
                    const existQuitDetail = await db.quitDetails.findFirst({
                      where: {
                        deleted: false,
                        OR: [
                          { quitDate: { gte: slotDate } },
                          { quitDate: null },
                        ],
                        Slot: {
                          AND: [
                            { User: { some: { id: student } } },
                            { User: { some: { id: teacher } } },
                          ],
                        },
                      },
                    });
                    if (!reason && existQuitDetail) {
                      return res
                        .status(400)
                        .json({ message: 'Reason is required!' });
                    }

                    const biggerRRule = GreatestRRuleEnd(otherSlotsExist);
                    let quitDate = biggerRRule?.rRuleEnd
                      ? moment(biggerRRule?.rRuleEnd).isAfter(
                          existQuitDetail?.quitDate
                        )
                        ? existQuitDetail?.quitDate
                        : biggerRRule?.rRuleEnd
                      : existQuitDetail?.quitDate;
                    if (existQuitDetail) {
                      await db.quitDetails.update({
                        where: { id: existQuitDetail?.id },
                        data: { reason, quitDate },
                      });
                    }
                  }
                }
              }
            }
            // Execute transaction
            await db.$transaction([
              deleteSlot,
              updateQueryOperator,
              logOperation,
            ]);
          } else {
            let updateQuery = `
                                UPDATE "Slot"
                                SET "rRuleEnd" = '${prevOccurrence}'
                                WHERE id = ${slot.parentId} 
                            `;
            const updateQueryOperator = db.$queryRawUnsafe(updateQuery);
            // Second, delete all children slots after the target date
            let deleteQuery = `
                                WITH RECURSIVE children AS (
                                    SELECT id FROM "Slot" WHERE "parentId" = ${slot.parentId} AND "addDate" >= '${slotDate}'
                                    UNION ALL
                                    SELECT s.id FROM "Slot" s
                                    INNER JOIN children c ON s."parentId" = c.id
                                    WHERE s."addDate" >= '${slotDate}'
                                )
                                UPDATE "Slot"
                                SET deleted = true
                                WHERE id IN (SELECT id FROM children)
                            `;
            const deleteSlot = db.$queryRawUnsafe(deleteQuery);

            const performedOn: any = slot?.User?.map((user: any) => ({
              id: user?.id,
            }));

            const usersDetail = await db.user.findMany({
              where: { id: { in: performedOn?.map((id: any) => id?.id) } },
            });
            const description = `
 
<p>${slot?.slotType
              ?.toLowerCase()
              ?.split('_')
              ?.map(
                (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
              )
              ?.join(' ')} - ${slot?.status
              ?.toLowerCase()
              ?.split('_')
              ?.map(
                (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
              )
              ?.join(' ')} slot deleted successfully  by "${
              isUser?.username
            }"!</p>
        
          <p>This implies to:</p>
       
        <ol style="padding-left: 15px;">
    ${usersDetail
      ?.map(
        (user: any) =>
          `<li>${user?.username} (${
            user?.role?.charAt(0)?.toUpperCase() +
            user.role?.slice(1)?.toLowerCase()
          })</li>`
      )
      ?.join('')}
  </ol>
  
`;

            const logOperation = createlogOperation({
              action: LogAction.SLOT_DELETED,
              description,
              actionBy: +userId,
              performedOn,
            });
            if (
              parentSlot?.slotType === SlotType.REGULAR &&
              parentSlot?.repeat !== 'no-repeat'
            ) {
              if (parentSlot?.QuitDetails?.id) {
                const teacher = slot?.User?.find(
                  (teach) => teach?.role === UserRole.TEACHER
                )?.id;
                const student = slot?.User?.find(
                  (stu) => stu?.role === UserRole.STUDENT
                )?.id;
                const otherSlotsExist = await db.slot.findMany({
                  where: {
                    deleted: false,
                    id: { not: slot?.parentId },
                    repeat: { not: 'no-repeat' },
                    OR: [{ rRuleEnd: { gt: slotDate } }, { rRuleEnd: null }],
                    AND: [
                      { User: { some: { id: student } } },
                      { User: { some: { id: teacher } } },
                    ],
                    Course: { id: slot?.Course?.id },
                  },
                });

                if (otherSlotsExist?.length === 0) {
                  const quitDateExist = await db.quitDetails.findFirst({
                    where: {
                      deleted: false,
                      OR: [{ quitDate: { gte: slotDate } }, { quitDate: null }],
                      Slot: {
                        AND: [
                          { User: { some: { id: teacher } } },
                          { User: { some: { id: student } } },
                        ],
                      },
                    },
                  });
                  if (quitDateExist && !reason) {
                    return res
                      .status(400)
                      .json({ message: 'Reason is required!' });
                  }
                  let quitDate = quitDateExist?.quitDate
                    ? moment(quitDateExist?.quitDate).isAfter(slotDate)
                      ? slotDate
                      : quitDateExist?.quitDate
                    : slotDate;
                  await db.quitDetails.update({
                    where: { id: quitDateExist?.id },
                    data: { reason, quitDate },
                  });
                } else {
                  const isRRuleNull = otherSlotsExist?.find(
                    (rRule) => rRule?.rRuleEnd === null
                  );

                  if (!isRRuleNull) {
                    const existQuitDetail = await db.quitDetails.findFirst({
                      where: {
                        deleted: false,
                        OR: [
                          { quitDate: { gte: slotDate } },
                          { quitDate: null },
                        ],
                        Slot: {
                          AND: [
                            { User: { some: { id: student } } },
                            { User: { some: { id: teacher } } },
                          ],
                        },
                      },
                    });
                    if (!reason && existQuitDetail) {
                      return res
                        .status(400)
                        .json({ message: 'Reason is required!' });
                    }

                    const biggerRRule = GreatestRRuleEnd(otherSlotsExist);
                    let quitDate = biggerRRule?.rRuleEnd
                      ? moment(biggerRRule?.rRuleEnd).isAfter(
                          existQuitDetail?.quitDate
                        )
                        ? existQuitDetail?.quitDate
                        : biggerRRule?.rRuleEnd
                      : existQuitDetail?.quitDate;
                    if (existQuitDetail) {
                      await db.quitDetails.update({
                        where: { id: existQuitDetail?.id },
                        data: { reason, quitDate },
                      });
                    }
                  }
                }
              } else {
                const teacher = slot?.User?.find(
                  (teach) => teach?.role === UserRole.TEACHER
                )?.id;
                const student = slot?.User?.find(
                  (stu) => stu?.role === UserRole.STUDENT
                )?.id;
                const otherSlotsExist = await db.slot.findMany({
                  where: {
                    deleted: false,
                    id: { not: slot?.parentId },
                    repeat: { not: 'no-repeat' },
                    OR: [{ rRuleEnd: { gt: slotDate } }, { rRuleEnd: null }],
                    AND: [
                      { User: { some: { id: student } } },
                      { User: { some: { id: teacher } } },
                    ],
                    Course: { id: slot?.Course?.id },
                  },
                });

                if (otherSlotsExist?.length === 0) {
                  const quitDateExist = await db.quitDetails.findFirst({
                    where: {
                      deleted: false,
                      OR: [{ quitDate: { gte: slotDate } }, { quitDate: null }],
                      Slot: {
                        AND: [
                          { User: { some: { id: teacher } } },
                          { User: { some: { id: student } } },
                        ],
                      },
                    },
                  });
                  if (quitDateExist && !reason) {
                    return res
                      .status(400)
                      .json({ message: 'Reason is required!' });
                  }
                  let quitDate = quitDateExist?.quitDate
                    ? moment(quitDateExist?.quitDate).isAfter(slotDate)
                      ? slotDate
                      : quitDateExist?.quitDate
                    : slotDate;
                  await db.quitDetails.update({
                    where: { id: quitDateExist?.id },
                    data: { reason, quitDate },
                  });
                } else {
                  const isRRuleNull = otherSlotsExist?.find(
                    (rRule) => rRule?.rRuleEnd === null
                  );

                  if (!isRRuleNull) {
                    const existQuitDetail = await db.quitDetails.findFirst({
                      where: {
                        deleted: false,
                        OR: [
                          { quitDate: { gte: slotDate } },
                          { quitDate: null },
                        ],
                        Slot: {
                          AND: [
                            { User: { some: { id: student } } },
                            { User: { some: { id: teacher } } },
                          ],
                        },
                      },
                    });
                    if (!reason && existQuitDetail) {
                      return res
                        .status(400)
                        .json({ message: 'Reason is required!' });
                    }

                    const biggerRRule = GreatestRRuleEnd(otherSlotsExist);
                    let quitDate = biggerRRule?.rRuleEnd
                      ? moment(biggerRRule?.rRuleEnd).isAfter(
                          existQuitDetail?.quitDate
                        )
                        ? existQuitDetail?.quitDate
                        : biggerRRule?.rRuleEnd
                      : existQuitDetail?.quitDate;
                    if (existQuitDetail) {
                      await db.quitDetails.update({
                        where: { id: existQuitDetail?.id },
                        data: { reason, quitDate },
                      });
                    }
                  }
                }
              }
            }
            // Execute transaction
            await db.$transaction([
              updateQueryOperator,
              deleteSlot,
              logOperation,
            ]);
          }
        } else {
          const parentSlot = await db.slot.findFirst({
            where: { id: slot?.parentId, deleted: false },
            include: {
              User: true,
              Children: true,
              SlotTimeInfo: true,
              Course: true,
            },
          });

          if (!parentSlot) {
            
            return res.status(400).json({ message: "Parent slot not found!" });
          }

          const slotdata: any = { ...parentSlot };
          delete slotdata?.id;
          delete slotdata?.createdAt;
          delete slotdata?.updatedAt;
          delete slotdata?.courseId;
          delete slotdata?.parentId;
          delete slotdata?.rootParentId;
          delete slotdata?.RootParent;
          delete slotdata?.demoCourseId;
          delete slotdata?.assessmentAttemptId;
          // scalar ids cannot be mixed with the connects used when the copy is created;
          // the mushaf is connected again below (mushafLink)
          delete slotdata?.mushafId;

          let freq;
          if (parentSlot.repeat === 'Weekly') {
            freq = RRule.WEEKLY;
          } else if (parentSlot.repeat === 'Yearly') {
            freq = RRule.YEARLY;
          } else if (parentSlot.repeat === 'Monthly') {
            freq = RRule.MONTHLY;
          } else if (parentSlot.repeat === 'Daily') {
            freq = RRule.DAILY;
          }

          const nextOccurrence = findNextOccurrence(slotDate, freq);
          // const prevOccurrence = findPreviousOccurrence(slotDate, freq);
          const prevOccurrence = findPreviousOccurrence(slotEndTime, freq);
          const nextOccurrenceTimeStart = findNextOccurrence(
            slotStartTime,
            freq
          );
          const nextOccurrenceTimeEnd = findNextOccurrence(slotEndTime, freq);

          const childrenSlot =
            nextOccurrence &&
            (await db.slot.findMany({
              where: {
                deleted: false,
                addDate: {
                  gte: nextOccurrence,
                },
                parentId: +slot.parentId,
              },
              select: { id: true },
            }));

          const childrenIds: any = childrenSlot?.map((child) => ({
            id: child.id,
          }));
          const firstSlotOfParent = moment(parentSlot.addDate)
            .utc()
            .isSame(slotDate);

          // it means this is a not a first slot of Parent (doesn't matter it has grand percent)
          if (!firstSlotOfParent) {
            const updateSlot = db.slot.update({
              where: { id: +slotId },
              data: {
                deleted: true,
              },
            });
            const parentUpdate = db.slot.update({
              where: { id: +slot?.parentId },
              data: {
                rRuleEnd: prevOccurrence,
                Children: { disconnect: childrenIds },
              },
            });
            const shiftSlot = db.slot.create({
              data: {
                ...slotdata,
                ...mushafLink(parentSlot?.mushafId),
                RootParent: { connect: { id: rootParentId } },
                addDate: nextOccurrence,
                addTimeStart: nextOccurrenceTimeStart,
                addTimeEnd: nextOccurrenceTimeEnd,
                Parent: { connect: { id: +slot?.parentId } },
                Course: {
                  connect: { id: parentSlot?.Course?.id },
                },
                Children: {
                  connect: childrenIds,
                },
                User: {
                  connect: parentSlot.User?.map((user: any) => ({
                    id: user.id,
                  })),
                },
                SlotTimeInfo: {
                  create: parentSlot?.SlotTimeInfo?.map((slot: any) => ({
                    startTime: slot.startTime,
                    endTime: slot.endTime,
                  })),
                },
              },
            });

            const performedOn: any = slot?.User?.map((user: any) => ({
              id: user?.id,
            }));

            const usersDetail = await db.user.findMany({
              where: { id: { in: performedOn?.map((id: any) => id?.id) } },
            });
            const description = `
 
<p>${slot?.slotType
              ?.toLowerCase()
              ?.split('_')
              ?.map(
                (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
              )
              ?.join(' ')} - ${slot?.status
              ?.toLowerCase()
              ?.split('_')
              ?.map(
                (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
              )
              ?.join(' ')} slot deleted successfully  by "${
              isUser?.username
            }"!</p>
        
          <p>This implies to:</p>
       
        <ol style="padding-left: 15px;">
    ${usersDetail
      ?.map(
        (user: any) =>
          `<li>${user?.username} (${
            user?.role?.charAt(0)?.toUpperCase() +
            user.role?.slice(1)?.toLowerCase()
          })</li>`
      )
      ?.join('')}
  </ol>
  
`;

            const logOperation = createlogOperation({
              action: LogAction.SLOT_DELETED,
              description,
              actionBy: +userId,
              performedOn,
            });

            // Execute transaction
            await db.$transaction([
              updateSlot,
              shiftSlot,
              parentUpdate,
              logOperation,
            ]);
          }
          // // this means this is the first slot but it's parent also has a parent
          else if (firstSlotOfParent && slot?.parentId) {
            const deleteCurrentSlot = db.slot.update({
              where: { id: +slotId },
              data: {
                deleted: true,
                Children: { disconnect: childrenIds },
              },
            });

            const deleteParent = db.slot.update({
              where: { id: +slot?.parentId },
              data: {
                deleted: true,
              },
            });

            const shiftSlot = db.slot.create({
              data: {
                ...slotdata,
                ...mushafLink(parentSlot?.mushafId),
                RootParent: { connect: { id: rootParentId } },
                addDate: nextOccurrence,
                addTimeStart: nextOccurrenceTimeStart,
                addTimeEnd: nextOccurrenceTimeEnd,
                Parent: { connect: { id: +slotId } },
                ...(parentSlot.Course
                  ? {
                      Course: {
                        connect: { id: parentSlot?.Course.id },
                      },
                    }
                  : {}),
                Children: {
                  connect: childrenIds,
                },
                User: {
                  connect: parentSlot.User?.map((user: any) => ({
                    id: user.id,
                  })),
                },
                SlotTimeInfo: {
                  create: parentSlot?.SlotTimeInfo?.map((slot: any) => ({
                    startTime: slot.startTime,
                    endTime: slot.endTime,
                  })),
                },
              },
            });

            const performedOn: any = slot?.User?.map((user: any) => ({
              id: user?.id,
            }));

            const usersDetail = await db.user.findMany({
              where: { id: { in: performedOn?.map((id: any) => id?.id) } },
            });
            const description = `
 
<p>${slot?.slotType
              ?.toLowerCase()
              ?.split('_')
              ?.map(
                (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
              )
              ?.join(' ')} - ${slot?.status
              ?.toLowerCase()
              ?.split('_')
              ?.map(
                (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
              )
              ?.join(' ')} slot deleted successfully  by "${
              isUser?.username
            }"!</p>
        
          <p>This implies to:</p>
       
        <ol style="padding-left: 15px;">
    ${usersDetail
      ?.map(
        (user: any) =>
          `<li>${user?.username} (${
            user?.role?.charAt(0)?.toUpperCase() +
            user.role?.slice(1)?.toLowerCase()
          })</li>`
      )
      ?.join('')}
  </ol>
  
`;

            const logOperation = createlogOperation({
              action: LogAction.SLOT_DELETED,
              description,
              actionBy: +userId,
              performedOn,
            });
            // Execute transaction

            await db.$transaction([
              deleteCurrentSlot,
              deleteParent,
              shiftSlot,
              logOperation,
            ]);
          }
          // this means it is a first slot of first parent (means it doesn't have any grand parent)
          else {
            const deleteCurrentSlot = db.slot.update({
              where: { id: +slotId },
              data: {
                deleted: true,
              },
            });

            const deleteParent = db.slot.update({
              where: { id: +slot?.parentId },
              data: {
                deleted: true,
              },
            });

            const shiftSlot = db.slot.create({
              data: {
                ...slotdata,
                ...mushafLink(parentSlot?.mushafId),
                RootParent: { connect: { id: rootParentId } },
                addDate: nextOccurrence,
                addTimeStart: nextOccurrenceTimeStart,
                addTimeEnd: nextOccurrenceTimeEnd,
                ...(parentSlot.Course
                  ? {
                      Course: {
                        connect: { id: parentSlot?.Course.id },
                      },
                    }
                  : {}),
                Children: {
                  connect: childrenIds,
                },
                User: {
                  connect: parentSlot.User?.map((user: any) => ({
                    id: user.id,
                  })),
                },
                SlotTimeInfo: {
                  create: slot?.SlotTimeInfo?.map((slot: any) => ({
                    startTime: slot.startTime,
                    endTime: slot.endTime,
                  })),
                },
              },
            });

            const performedOn: any = slot?.User?.map((user: any) => ({
              id: user?.id,
            }));

            const usersDetail = await db.user.findMany({
              where: { id: { in: performedOn?.map((id: any) => id?.id) } },
            });
            const description = `
 
<p>${slot?.slotType
              ?.toLowerCase()
              ?.split('_')
              ?.map(
                (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
              )
              ?.join(' ')} - ${slot?.status
              ?.toLowerCase()
              ?.split('_')
              ?.map(
                (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
              )
              ?.join(' ')} slot deleted successfully  by "${
              isUser?.username
            }"!</p>
        
          <p>This implies to:</p>
       
        <ol style="padding-left: 15px;">
    ${usersDetail
      ?.map(
        (user: any) =>
          `<li>${user?.username} (${
            user?.role?.charAt(0)?.toUpperCase() +
            user.role?.slice(1)?.toLowerCase()
          })</li>`
      )
      ?.join('')}
  </ol>
  
`;

            const logOperation = createlogOperation({
              action: LogAction.SLOT_DELETED,
              description,
              actionBy: +userId,
              performedOn,
            });

            // Execute transaction
            await db.$transaction([
              deleteCurrentSlot,
              shiftSlot,
              deleteParent,
              logOperation,
            ]);
          }
        }
      } else {
        // it means we are going to delete single slot
        const deleteSlot = db.slot.update({
          where: { id: +slotId },
          data: { deleted: true },
        });
        const performedOn: any = slot?.User?.map((user: any) => ({
          id: user?.id,
        }));

        const usersDetail = await db.user.findMany({
          where: { id: { in: performedOn?.map((id: any) => id?.id) } },
        });
        const description = `
 
<p>${slot?.slotType
          ?.toLowerCase()
          ?.split('_')
          ?.map((word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1))
          ?.join(' ')} - ${slot?.status
          ?.toLowerCase()
          ?.split('_')
          ?.map((word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1))
          ?.join(' ')} slot deleted successfully  by "${isUser?.username}"!</p>
        
          <p>This implies to:</p>
       
        <ol style="padding-left: 15px;">
    ${usersDetail
      ?.map(
        (user: any) =>
          `<li>${user?.username} (${
            user?.role?.charAt(0)?.toUpperCase() +
            user.role?.slice(1)?.toLowerCase()
          })</li>`
      )
      ?.join('')}
  </ol>
  
`;

        const logOperation = createlogOperation({
          action: LogAction.SLOT_DELETED,
          description,
          actionBy: +userId,
          performedOn,
        });

        // Execute transaction
        await db.$transaction([deleteSlot, logOperation]);
      }
    } else {
      if (deleteTill === 'This & followings') {
        const rruleSet = new RRuleSet();
        let freq;
        if (slot.repeat === 'Weekly') {
          freq = RRule.WEEKLY;
        } else if (slot.repeat === 'Yearly') {
          freq = RRule.YEARLY;
        } else if (slot.repeat === 'Monthly') {
          freq = RRule.MONTHLY;
        } else if (slot.repeat === 'Daily') {
          freq = RRule.DAILY;
        }

        const weekdays = [
          RRule.MO,
          RRule.TU,
          RRule.WE,
          RRule.TH,
          RRule.FR,
          RRule.SA,
        ];
        // Add a rule to repeat
        rruleSet.rrule(
          new RRule({
            freq,
            dtstart: new Date(slot.addTimeStart),
            byweekday: freq === RRule.DAILY ? weekdays : undefined,
            until: slot?.rRuleEnd ? new Date(slot?.rRuleEnd) : undefined,
          })
        );
        const nextOccurrence = findNextOccurrence(
          slotDate,
          freq
        )?.toISOString();
        // const prevOccurrence = findPreviousOccurrence(slotDate, freq);
        const prevOccurrence: any = findPreviousOccurrence(slotEndTime, freq);
        const firstSlotOfParent = moment(slotStartTime)
          .utc()
          .isSame(slot?.addTimeStart);

        if (firstSlotOfParent && !slot?.parentId) {
          let deleteQuery = `
            WITH RECURSIVE children AS (
                SELECT id FROM "Slot" WHERE "parentId" = ${slot.id} AND "addDate" >= '${slotDate}' AND "deleted" = false
                UNION ALL
                SELECT s.id FROM "Slot" s
                INNER JOIN children c ON s."parentId" = c.id
                WHERE s."addDate" >= '${slotDate}'
            )
            UPDATE "Slot"
            SET deleted = true
            WHERE id IN (SELECT id FROM children) OR id = ${slot.id}
        `;

          const deleteSlot = db.$queryRawUnsafe(deleteQuery);
          let deleteRecursiveQuery = `
                      WITH RECURSIVE children AS (
                          SELECT id FROM "Slot" WHERE "parentId" = ${slot?.id} AND "addDate" > '${slotDate}'
                          UNION ALL
                          SELECT s.id FROM "Slot" s
                          INNER JOIN children c ON s."parentId" = c.id
                          WHERE s."addDate" > '${slotDate}'
                      )
                      UPDATE "Slot"
                      SET deleted = true
                      WHERE id IN (SELECT id FROM children)
                  `;
          const deleteRecursive = db.$queryRawUnsafe(deleteRecursiveQuery);
          const performedOn: any = slot?.User?.map((user: any) => ({
            id: user?.id,
          }));

          const usersDetail = await db.user.findMany({
            where: { id: { in: performedOn?.map((id: any) => id?.id) } },
          });
          const description = `
 
<p>${slot?.slotType
            ?.toLowerCase()
            ?.split('_')
            ?.map(
              (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
            )
            ?.join(' ')} - ${slot?.status
            ?.toLowerCase()
            ?.split('_')
            ?.map(
              (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
            )
            ?.join(' ')} slot deleted successfully  by "${
            isUser?.username
          }"!</p>
        
          <p>This implies to:</p>
       
        <ol style="padding-left: 15px;">
    ${usersDetail
      ?.map(
        (user: any) =>
          `<li>${user?.username} (${
            user?.role?.charAt(0)?.toUpperCase() +
            user.role?.slice(1)?.toLowerCase()
          })</li>`
      )
      ?.join('')}
  </ol>
  
`;

          const logOperation = createlogOperation({
            action: LogAction.SLOT_DELETED,
            description,
            actionBy: +userId,
            performedOn,
          });

          // Execute transaction

          // checking otheres slots and creating quit details

          const student = slot?.User?.filter(
            (stu: any) => stu?.role === UserRole.STUDENT
          )[0]?.id;

          const teacher = slot?.User?.filter(
            (teach: any) => teach?.role === UserRole.TEACHER
          )[0]?.id;

          if (slot?.slotType === SlotType.REGULAR && slot?.QuitDetails?.id) {
            const existingSlots = await db.slot.findMany({
              where: {
                deleted: false,
                QuitDetails: { is: null },
                slotType: SlotType.REGULAR,
                addDate: { gte: slotDate },
                Course: { id: slot?.Course?.id },
                repeat: { not: 'no-repeat' },
                AND: [
                  { User: { some: { id: student } } },
                  { User: { some: { id: teacher } } },
                ],
              },
              orderBy: { addTimeStart: 'asc' },
            });

            if (existingSlots?.length > 0) {
              const filterSlotDate = existingSlots?.find(
                (exit) =>
                  moment(exit.addTimeEnd).isSameOrBefore(exit.rRuleEnd) ||
                  exit.rRuleEnd == null
              );
              if (slot?.QuitDetails?.id && filterSlotDate?.id) {
                await db.quitDetails.update({
                  where: { id: +slot?.QuitDetails?.id },
                  data: { Slot: { connect: { id: filterSlotDate?.id } } },
                });
              }
            } else {
              if (slot?.QuitDetails?.id) {
                await db.quitDetails.update({
                  where: { id: +slot?.QuitDetails?.id },
                  data: { deleted: true },
                });
              }
            }
          } else if (slot?.slotType === SlotType.REGULAR) {
            const existingSlots = await db.slot.findMany({
              where: {
                deleted: false,
                id: { not: slot?.id },
                slotType: SlotType.REGULAR,
                OR: [{ rRuleEnd: { gt: slotDate } }, { rRuleEnd: null }],
                Course: { id: slot?.Course?.id },
                repeat: { not: 'no-repeat' },
                AND: [
                  { User: { some: { id: student } } },
                  { User: { some: { id: teacher } } },
                ],
              },
              orderBy: { addTimeStart: 'asc' },
              include: { QuitDetails: true },
            });
            if (existingSlots?.length === 0) {
              const existQuitDetail = await db.quitDetails.findFirst({
                where: {
                  deleted: false,
                  OR: [{ quitDate: { gte: slotDate } }, { quitDate: null }],

                  Slot: {
                    Course: { id: slot?.Course?.id },
                    AND: [
                      { User: { some: { id: student } } },
                      { User: { some: { id: teacher } } },
                    ],
                  },
                },
              });
              if (existQuitDetail) {
                if (!reason) {
                  return res
                    .status(400)
                    .json({ message: 'Reason is required!' });
                }
                if (existQuitDetail) {
                  await db.quitDetails.update({
                    where: { id: existQuitDetail?.id },
                    data: { reason, quitDate: prevOccurrence },
                  });
                }
              }
            } else {
              const filterRRuleNull = existingSlots?.find(
                (slo) => slo?.rRuleEnd === null
              );

              if (!filterRRuleNull) {
                const existQuitDetail = await db.quitDetails.findFirst({
                  where: {
                    deleted: false,
                    OR: [{ quitDate: { gte: slotDate } }, { quitDate: null }],
                    Slot: {
                      AND: [
                        { User: { some: { id: student } } },
                        { User: { some: { id: teacher } } },
                      ],
                    },
                  },
                });
                if (!reason && existQuitDetail) {
                  return res
                    .status(400)
                    .json({ message: 'Reason is required!' });
                }
                const biggerRRule = GreatestRRuleEnd(existingSlots);
                let quitDate = biggerRRule?.rRuleEnd
                  ? moment(biggerRRule?.rRuleEnd).isAfter(
                      existQuitDetail?.quitDate
                    )
                    ? existQuitDetail?.quitDate
                    : biggerRRule?.rRuleEnd
                  : existQuitDetail?.quitDate;
                if (existQuitDetail) {
                  await db.quitDetails.update({
                    where: { id: existQuitDetail?.id },
                    data: { reason, quitDate },
                  });
                }
              }
            }
          }
          await db.$transaction([deleteSlot, deleteRecursive, logOperation]);
        } else if (firstSlotOfParent && slot?.parentId) {
          let updateQuery = `
                              UPDATE "Slot"
                              SET "rRuleEnd" = '${prevOccurrence}'
                              WHERE id = ${slot.id}  AND "deleted" = false
                          `;
          const updateQueryOperator = db.$queryRawUnsafe(updateQuery);
          // Second, delete all children slots after the target date
          let deleteQuery = `
                              WITH RECURSIVE children AS (
                                  SELECT id FROM "Slot" WHERE "parentId" = ${slot.id} AND "addDate" > '${nextOccurrence}'
                                  UNION ALL
                                  SELECT s.id FROM "Slot" s
                                  INNER JOIN children c ON s."parentId" = c.id
                                  WHERE s."addDate" > '${nextOccurrence}'
                              )
                              UPDATE "Slot"
                              SET deleted = true
                              WHERE id IN (SELECT id FROM children)
                          `;
          const deleteSlot = db.$queryRawUnsafe(deleteQuery);
          const performedOn: any = slot?.User?.map((user: any) => ({
            id: user?.id,
          }));

          const usersDetail = await db.user.findMany({
            where: { id: { in: performedOn?.map((id: any) => id?.id) } },
          });
          const description = `
 
<p>${slot?.slotType
            ?.toLowerCase()
            ?.split('_')
            ?.map(
              (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
            )
            ?.join(' ')} - ${slot?.status
            ?.toLowerCase()
            ?.split('_')
            ?.map(
              (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
            )
            ?.join(' ')} slot deleted successfully  by "${
            isUser?.username
          }"!</p>
        
          <p>This implies to:</p>
       
        <ol style="padding-left: 15px;">
    ${usersDetail
      ?.map(
        (user: any) =>
          `<li>${user?.username} (${
            user?.role?.charAt(0)?.toUpperCase() +
            user.role?.slice(1)?.toLowerCase()
          })</li>`
      )
      ?.join('')}
  </ol>
  
`;

          const logOperation = createlogOperation({
            action: LogAction.SLOT_DELETED,
            description,
            actionBy: +userId,
            performedOn,
          });

          if (slot?.slotType === SlotType.REGULAR) {
            const student = slot?.User?.filter(
              (user: any) => user?.role === UserRole.STUDENT
            );

            const teacher = slot?.User?.filter(
              (user: any) => user?.role === UserRole.TEACHER
            );

            let getRecursive = `
                          WITH RECURSIVE children AS (
                              SELECT s.*
                              FROM "Slot" s
                              WHERE s.id = ${slot?.id} 
                              UNION ALL
                              SELECT s.*
                              FROM "Slot" s
                              INNER JOIN children c ON s."parentId" = c.id
                          )
                          SELECT *
                          FROM "Slot"
                          WHERE id NOT IN (
                              SELECT id
                              FROM children
                          )
                          AND "courseId" = ${slot?.Course?.id} 
                          AND "repeat" != 'no-repeat'
                          AND "deleted" = false
                          AND (
                              "rRuleEnd" IS NULL
                              OR "rRuleEnd" >= '${slot?.addTimeEnd?.toISOString()}'
                          )
                          AND EXISTS (
                              SELECT 1
                              FROM "_SlotToUser" us1
                              WHERE us1."A" = "Slot".id
                              AND us1."B" = ${student[0]?.id}
                          )
                          AND EXISTS (
                              SELECT 1
                              FROM "_SlotToUser" us2
                              WHERE us2."A" = "Slot".id
                              AND us2."B" = ${teacher[0]?.id}
                                      )
          ORDER BY "addTimeStart" ASC;
 `;
            const otherSlots: any = await db.$queryRawUnsafe(getRecursive);

            const existQuitDetail = await db.quitDetails.findFirst({
              where: {
                deleted: false,
                OR: [{ quitDate: { gte: slotDate } }, { quitDate: null }],
                Slot: {
                  AND: [
                    {
                      User: { some: { id: student[0]?.id } },
                    },
                    { User: { some: { id: teacher[0]?.id } } },
                  ],
                },
              },
            });
            if (otherSlots?.length === 0) {
              if (!reason) {
                return res.status(400).json({ message: 'Reason is required!' });
              }
              if (existQuitDetail) {
                await db.quitDetails.update({
                  where: { id: existQuitDetail?.id },
                  data: { reason, quitDate: prevOccurrence },
                });
              }
            }
          }
          // Execute transaction
          await db.$transaction([
            deleteSlot,
            updateQueryOperator,
            logOperation,
          ]);
        } else {
          let updateQuery = `
                         UPDATE "Slot"
                         SET "rRuleEnd" = '${prevOccurrence}'
                         WHERE id = ${slot.id}  AND "deleted" = false
                                  `;
          const updateQueryOperator = db.$queryRawUnsafe(updateQuery);

          // Second, delete all children slots after the target date
          let deleteQuery = `
                                      WITH RECURSIVE children AS (
                                          SELECT id FROM "Slot" WHERE "parentId" = ${slot.id} AND "addDate" >= '${nextOccurrence}'
                                          UNION ALL
                                          SELECT s.id FROM "Slot" s
                                          INNER JOIN children c ON s."parentId" = c.id
                                          WHERE s."addDate" >= '${nextOccurrence}'
                                      )
                                      UPDATE "Slot"
                                      SET deleted = true
                                      WHERE id IN (SELECT id FROM children)
                                  `;
          const deleteSlot = db.$queryRawUnsafe(deleteQuery);

          const performedOn: any = slot?.User?.map((user: any) => ({
            id: user?.id,
          }));

          const usersDetail = await db.user.findMany({
            where: { id: { in: performedOn?.map((id: any) => id?.id) } },
          });
          const description = `
 
<p>${slot?.slotType
            ?.toLowerCase()
            ?.split('_')
            ?.map(
              (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
            )
            ?.join(' ')} - ${slot?.status
            ?.toLowerCase()
            ?.split('_')
            ?.map(
              (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
            )
            ?.join(' ')} slot deleted successfully  by "${
            isUser?.username
          }"!</p>
        
          <p>This implies to:</p>
       
        <ol style="padding-left: 15px;">
    ${usersDetail
      ?.map(
        (user: any) =>
          `<li>${user?.username} (${
            user?.role?.charAt(0)?.toUpperCase() +
            user.role?.slice(1)?.toLowerCase()
          })</li>`
      )
      ?.join('')}
  </ol>
  
`;

          const logOperation = createlogOperation({
            action: LogAction.SLOT_DELETED,
            description,
            actionBy: +userId,
            performedOn,
          });
          if (
            slot?.slotType === SlotType.REGULAR &&
            slot?.repeat !== 'no-repeat'
          ) {
            const student = slot?.User?.filter(
              (stu: any) => stu?.role === UserRole.STUDENT
            )[0]?.id;

            const teacher = slot?.User?.filter(
              (teach: any) => teach?.role === UserRole.TEACHER
            )[0]?.id;

            const existingSlots = await db.slot.findMany({
              where: {
                // id: { not: slot?.id },
                deleted: false,
                slotType: SlotType.REGULAR,
                QuitDetails: { deleted: false },
                repeat: { not: 'no-repeat' },
                Course: { id: slot?.Course?.id },
                AND: [
                  { User: { some: { id: student } } },
                  { User: { some: { id: teacher } } },
                ],
              },
              orderBy: { addTimeStart: 'asc' },
              include: {
                QuitDetails: {
                  where: {
                    deleted: false,
                    OR: [{ quitDate: { gte: slotDate } }, { quitDate: null }],
                  },
                },
                User: true,
              },
            });
            const isQuitDetailExist = existingSlots?.find(
              (quit) => quit?.QuitDetails?.id
            );

            if (isQuitDetailExist) {
              const otherSlotsExist = await db.slot.findMany({
                where: {
                  id: { not: slot?.id },
                  deleted: false,
                  OR: [
                    {
                      rRuleEnd: { gte: slotDate },
                    },
                    { rRuleEnd: null },
                  ],
                  repeat: { not: 'no-repeat' },
                  Course: { id: slot?.Course?.id },
                  AND: [
                    { User: { some: { id: student } } },
                    { User: { some: { id: teacher } } },
                  ],
                },
              });
              if (otherSlotsExist?.length === 0 && slot?.QuitDetails?.id) {
                if (!reason) {
                  return res
                    .status(400)
                    .json({ message: 'Reason is required!' });
                }

                const firstOccurrence = await db.slot.findFirst({
                  where: {
                    id: { not: slot?.id },
                    deleted: false,
                    rRuleEnd: { gte: prevOccurrence },
                    repeat: { not: 'no-repeat' },
                    Course: { id: slot?.Course?.id },
                    AND: [
                      { User: { some: { id: student } } },
                      { User: { some: { id: teacher } } },
                    ],
                  },
                });
                const quitDate = firstOccurrence?.rRuleEnd
                  ? firstOccurrence?.rRuleEnd
                  : prevOccurrence;

                await db.quitDetails.update({
                  where: { id: slot?.QuitDetails?.id },
                  data: { quitDate, reason },
                });
                await db.$transaction([
                  deleteSlot,
                  updateQueryOperator,
                  logOperation,
                ]);
              } else if (otherSlotsExist?.length === 0) {
                const existQuitDetail = await db.quitDetails.findFirst({
                  where: {
                    deleted: false,

                    Slot: {
                      AND: [
                        {
                          User: { some: { id: student } },
                        },
                        { User: { some: { id: teacher } } },
                      ],
                    },
                  },
                  include: { Slot: true },
                });
                if (!reason) {
                  return res
                    .status(400)
                    .json({ message: 'Reason is required!' });
                } else if (existQuitDetail) {
                  let quitDate = existQuitDetail?.Slot?.rRuleEnd
                    ? moment(existQuitDetail?.Slot?.rRuleEnd).isAfter(
                        prevOccurrence
                      )
                      ? existQuitDetail.Slot.rRuleEnd
                      : prevOccurrence
                    : existQuitDetail?.quitDate;
                  if (existQuitDetail?.quitDate) {
                    quitDate = moment(existQuitDetail?.quitDate).isAfter(
                      quitDate
                    )
                      ? quitDate
                      : existQuitDetail?.quitDate;
                  }

                  await db.quitDetails.update({
                    where: { id: existQuitDetail?.id },
                    data: { quitDate, reason },
                  });
                }

                await db.$transaction([
                  deleteSlot,
                  updateQueryOperator,
                  logOperation,
                ]);
              } else {
                const isRRuleNull = otherSlotsExist?.find(
                  (slot) => slot?.rRuleEnd === null
                );
                if (isRRuleNull) {
                  await db.$transaction([
                    deleteSlot,
                    updateQueryOperator,
                    logOperation,
                  ]);
                } else {
                  const biggerRRule = GreatestRRuleEnd(otherSlotsExist);
                  const existQuit = await db.quitDetails.findFirst({
                    where: {
                      OR: [{ quitDate: null }, { quitDate: { gte: slotDate } }],
                      Student: { User: { id: student } },
                      Teacher: { User: { id: teacher } },
                    },
                  });
                  if (existQuit) {
                    if (!reason) {
                      return res
                        .status(400)
                        .json({ message: 'Reason is required!' });
                    }
                    await db.quitDetails.update({
                      where: { id: existQuit?.id },
                      data: {
                        quitDate: biggerRRule?.rRuleEnd,
                        reason,
                      },
                    });
                    await db.$transaction([
                      deleteSlot,
                      updateQueryOperator,
                      logOperation,
                    ]);
                  } else {
                    await db.$transaction([
                      deleteSlot,
                      updateQueryOperator,
                      logOperation,
                    ]);
                  }
                }
              }
            } else {
              // Execute transaction

              if (
                existingSlots[0]?.slotType === SlotType.REGULAR &&
                existingSlots[0]?.repeat !== 'no-repeat'
              ) {
                const isBefore = moment(existingSlots[0]?.addTimeEnd).isBefore(
                  existingSlots[0]?.rRuleEnd
                );

                if (isBefore && slot?.QuitDetails?.id) {
                  await db.quitDetails.update({
                    where: { deleted: false, id: slot?.QuitDetails?.id },
                    data: { Slot: { connect: { id: existingSlots[0]?.id } } },
                  });
                } else {
                  const filterSlotDate = existingSlots?.find(
                    (exit) =>
                      moment(exit.addTimeEnd).isSameOrBefore(exit.rRuleEnd) ||
                      exit.rRuleEnd == null
                  );

                  if (slot?.QuitDetails?.id) {
                    await db.quitDetails.update({
                      where: { id: slot?.QuitDetails?.id },
                      data: { Slot: { connect: { id: filterSlotDate?.id } } },
                    });
                  }
                }
              }
              await db.$transaction([
                deleteSlot,
                updateQueryOperator,
                logOperation,
              ]);
            }
          } else {
            await db.$transaction([
              deleteSlot,
              updateQueryOperator,
              logOperation,
            ]);
          }
        }
      } else {
        if (slot.repeat === 'no-repeat') {
          const updateSlot = db.slot.update({
            where: { id: +slotId },
            data: {
              deleted: true,
            },
          });
          const performedOn: any = slot?.User?.map((user: any) => ({
            id: user?.id,
          }));

          const usersDetail = await db.user.findMany({
            where: { id: { in: performedOn?.map((id: any) => id?.id) } },
          });
          const description = `
 
<p>${slot?.slotType
            ?.toLowerCase()
            ?.split('_')
            ?.map(
              (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
            )
            ?.join(' ')} - ${slot?.status
            ?.toLowerCase()
            ?.split('_')
            ?.map(
              (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
            )
            ?.join(' ')} slot deleted successfully  by "${
            isUser?.username
          }"!</p>
        
          <p>This implies to:</p>
       
        <ol style="padding-left: 15px;">
    ${usersDetail
      ?.map(
        (user: any) =>
          `<li>${user?.username} (${
            user?.role?.charAt(0)?.toUpperCase() +
            user.role?.slice(1)?.toLowerCase()
          })</li>`
      )
      ?.join('')}
  </ol>
  
`;

          const logOperation = createlogOperation({
            action: LogAction.SLOT_DELETED,
            description,
            actionBy: +userId,
            performedOn,
          });
          // Execute transaction
          await db.$transaction([updateSlot, logOperation]);
          return res.status(200).json({ message: 'Successfully deleted!' });
        }

        const slotdata: any = { ...slot };
        delete slotdata?.id;
        delete slotdata?.createdAt;
        delete slotdata?.updatedAt;
        delete slotdata?.courseId;
        delete slotdata?.demoCourseId;
        delete slotdata?.assessmentAttemptId;
        delete slotdata?.parentId;
        delete slotdata?.DemoCourse;
        delete slotdata?.QuitDetails;
        delete slotdata?.Course;
        delete slotdata?.Parent;
        delete slotdata?.RootParent;
        delete slotdata?.rootParentId;
        // scalar ids cannot be mixed with the connects used when the copy is created;
        // the mushaf is connected again below (mushafLink)
        delete slotdata?.mushafId;

        let freq;
        if (slot.repeat === 'Weekly') {
          freq = RRule.WEEKLY;
        } else if (slot.repeat === 'Yearly') {
          freq = RRule.YEARLY;
        } else if (slot.repeat === 'Monthly') {
          freq = RRule.MONTHLY;
        } else if (slot.repeat === 'Daily') {
          freq = RRule.DAILY;
        }

        const nextOccurrence = findNextOccurrence(slotDate, freq);
        // const prevOccurrence = findPreviousOccurrence(slotDate, freq);
        const prevOccurrence = findPreviousOccurrence(slotEndTime, freq);

        const nextOccurrenceTimeStart = findNextOccurrence(slotStartTime, freq);
        const nextOccurrenceTimeEnd = findNextOccurrence(slotEndTime, freq);

        const childrenSlot =
          nextOccurrence &&
          (await db.slot.findMany({
            where: {
              deleted: false,
              addDate: {
                gte: nextOccurrence,
              },
              parentId: +slotId,
            },
            select: { id: true },
          }));

        const childrenIds: any = childrenSlot?.map((child) => ({
          id: child.id,
        }));
        // i am here working
        const firstSlotOfParent = moment(slot?.addTimeStart)
          .utc()
          .isSame(slotStartTime);

        // it means this is a not a first slot of Parent (doesn't matter it has grand percent)
        if (!firstSlotOfParent) {
          const updateSlot = db.slot.update({
            where: { id: +slotId },
            data: {
              // rRuleEnd: moment(prevOccurrence).utc().tz(slot.timezone).endOf("day").utc().format(),
              rRuleEnd: prevOccurrence,
              ...(childrenIds?.length !== 0
                ? {
                    Children: { disconnect: childrenIds },
                  }
                : {}),
            },
            include: {
              User: { select: { Student: true, Teacher: true } },
              Children: { where: { deleted: false } },
              QuitDetails: { where: { deleted: false } },
            },
          });

          const shiftSlot = db.slot.create({
            data: {
              ...slotdata,
              ...mushafLink(slot?.mushafId),
              RootParent: { connect: { id: rootParentId } },
              addDate: nextOccurrence,
              addTimeStart: nextOccurrenceTimeStart,
              addTimeEnd: nextOccurrenceTimeEnd,
              Parent: { connect: { id: +slotId } },
              ...(slot?.Course
                ? {
                    Course: {
                      connect: { id: slot?.Course?.id },
                    },
                  }
                : {}),
              Children: {
                connect: childrenIds,
              },
              User: {
                connect: slot?.User?.map((user: any) => ({
                  id: user?.id,
                })),
              },
              SlotTimeInfo: {
                create: slot?.SlotTimeInfo?.map((slot: any) => ({
                  startTime: slot.startTime,
                  endTime: slot.endTime,
                })),
              },
            },
            include: {
              User: { select: { Student: true, Teacher: true } },
              Children: { where: { deleted: false } },
              QuitDetails: { where: { deleted: false } },
            },
          });

          const performedOn: any = slot?.User?.map((user: any) => ({
            id: user?.id,
          }));

          const usersDetail = await db.user.findMany({
            where: { id: { in: performedOn?.map((id: any) => id?.id) } },
          });
          const description = `

        <p>${slot?.slotType
          ?.toLowerCase()
          ?.split('_')
          ?.map((word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1))
          ?.join(' ')} - ${slot?.status
            ?.toLowerCase()
            ?.split('_')
            ?.map(
              (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
            )
            ?.join(' ')} slot deleted successfully  by "${
            isUser?.username
          }"!</p>

                  <p>This implies to:</p>

                <ol style="padding-left: 15px;">
            ${usersDetail
              ?.map(
                (user: any) =>
                  `<li>${user?.username} (${
                    user?.role?.charAt(0)?.toUpperCase() +
                    user.role?.slice(1)?.toLowerCase()
                  })</li>`
              )
              ?.join('')}
          </ol>

        `;

          const logOperation = createlogOperation({
            action: LogAction.SLOT_DELETED,
            description,
            actionBy: +userId,
            performedOn,
          });

          // Execute transaction
          await db.$transaction([updateSlot, shiftSlot, logOperation]);
        }
        // this means this is the first slot but it's parent also has a parent
        else if (firstSlotOfParent && slot.parentId) {
          const updateSlot = db.slot.update({
            where: { id: +slotId },
            data: {
              deleted: true,
              Children: { disconnect: childrenIds },
            },
            include: {
              User: { select: { Student: true, Teacher: true } },
              Children: { where: { deleted: false } },
              QuitDetails: { where: { deleted: false } },
            },
          });
          const shiftSlot = db.slot.create({
            data: {
              ...slotdata,
              ...mushafLink(slot?.mushafId),
              RootParent: { connect: { id: rootParentId } },
              addDate: nextOccurrence,
              addTimeStart: nextOccurrenceTimeStart,
              addTimeEnd: nextOccurrenceTimeEnd,
              Parent: { connect: { id: +slotId } },
              ...(slot.Course
                ? {
                    Course: {
                      connect: { id: slot?.Course.id },
                    },
                  }
                : {}),
              Children: {
                connect: childrenIds,
              },
              User: {
                connect: slot.User?.map((user: any) => ({
                  id: user.id,
                })),
              },
              SlotTimeInfo: {
                create: slot?.SlotTimeInfo?.map((slot: any) => ({
                  startTime: slot.startTime,
                  endTime: slot.endTime,
                })),
              },
            },
            include: {
              User: { select: { Student: true, Teacher: true } },
              Children: { where: { deleted: false } },
              QuitDetails: { where: { deleted: false } },
            },
          });

          const performedOn: any = slot?.User?.map((user: any) => ({
            id: user?.id,
          }));

          const usersDetail = await db.user.findMany({
            where: { id: { in: performedOn?.map((id: any) => id?.id) } },
          });
          const description = `

        <p>${slot?.slotType
          ?.toLowerCase()
          ?.split('_')
          ?.map((word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1))
          ?.join(' ')} - ${slot?.status
            ?.toLowerCase()
            ?.split('_')
            ?.map(
              (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
            )
            ?.join(' ')} slot deleted successfully  by "${
            isUser?.username
          }"!</p>

                  <p>This implies to:</p>

                <ol style="padding-left: 15px;">
            ${usersDetail
              ?.map(
                (user: any) =>
                  `<li>${user?.username} (${
                    user?.role?.charAt(0)?.toUpperCase() +
                    user.role?.slice(1)?.toLowerCase()
                  })</li>`
              )
              ?.join('')}
          </ol>

        `;

          const logOperation = createlogOperation({
            action: LogAction.SLOT_DELETED,
            description,
            actionBy: +userId,
            performedOn,
          });

          // Execute transaction
          const [updatedSlot, shiftedSlot] = await db.$transaction([
            updateSlot,
            shiftSlot,
            logOperation,
          ]);

          if (
            updatedSlot.slotType === SlotType.REGULAR &&
            updatedSlot?.QuitDetails?.id
          ) {
            const isBefore = moment(shiftedSlot.addTimeEnd).isSameOrBefore(
              shiftedSlot.rRuleEnd
            );

            if (isBefore && updatedSlot?.QuitDetails?.id) {
              await db.quitDetails.update({
                where: { deleted: false, id: updatedSlot?.QuitDetails?.id },
                data: { Slot: { connect: { id: shiftedSlot?.id } } },
              });
            } else {
              const student = slot?.User?.filter(
                (user: any) => user?.role === UserRole.STUDENT
              );
              const teacher = slot?.User?.filter(
                (user: any) => user?.role === UserRole.TEACHER
              );
              const existingSlots = await db.slot.findMany({
                where: {
                  deleted: false,
                  slotType: SlotType.REGULAR,
                  QuitDetails: { is: null },
                  Course: { id: slot?.Course?.id },
                  repeat: { not: 'no-repeat' },
                  AND: [
                    { User: { some: { id: student[0]?.id } } },
                    { User: { some: { id: teacher[0]?.id } } },
                  ],
                },
                orderBy: { addTimeStart: 'asc' },
                include: {
                  User: { select: { Student: true, Teacher: true } },
                  Children: { where: { deleted: false } },
                  QuitDetails: { where: { deleted: false } },
                },
              });
              const filterSlotDate = existingSlots?.find(
                (exit) =>
                  moment(exit.addTimeEnd).isSameOrBefore(exit.rRuleEnd) ||
                  exit.rRuleEnd == null
              );
              if (updatedSlot?.QuitDetails?.id) {
                await db.quitDetails.update({
                  where: { deleted: false, id: updatedSlot?.QuitDetails?.id },
                  data: { Slot: { connect: { id: filterSlotDate?.id } } },
                });
              }
            }
          }
        }
        // this means it is a first slot of first parent (means it doesn't have any grand parent)
        else {
          const updateSlot = db.slot.update({
            where: { id: +slotId },
            data: {
              deleted: true,
            },
            include: { QuitDetails: true },
          });

          const shiftSlot = db.slot.create({
            data: {
              ...slotdata,
              ...mushafLink(slot?.mushafId),
              RootParent: { connect: { id: rootParentId } },
              addDate: nextOccurrence,
              addTimeStart: nextOccurrenceTimeStart,
              addTimeEnd: nextOccurrenceTimeEnd,
              ...(slot?.Course
                ? {
                    Course: {
                      connect: { id: slot?.Course.id },
                    },
                  }
                : {}),
              Children: {
                connect: childrenIds,
              },
              User: {
                connect: slotdata.User?.map((user: any) => ({
                  id: user.id,
                })),
              },
              SlotTimeInfo: {
                create: slot?.SlotTimeInfo?.map((slot: any) => ({
                  startTime: slot.startTime,
                  endTime: slot.endTime,
                })),
              },
            },
            include: { User: true },
          });

          const performedOn: any = slot?.User?.map((user: any) => ({
            id: user?.id,
          }));

          const usersDetail = await db.user.findMany({
            where: { id: { in: performedOn?.map((id: any) => id?.id) } },
          });

          const description = `

        <p>${slot?.slotType
          ?.toLowerCase()
          ?.split('_')
          ?.map((word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1))
          ?.join(' ')} - ${slot?.status
            ?.toLowerCase()
            ?.split('_')
            ?.map(
              (word: any) => word?.charAt(0)?.toUpperCase() + word?.slice(1)
            )
            ?.join(' ')} slot deleted successfully  by "${
            isUser?.username
          }"!</p>

                  <p>This implies to:</p>

                <ol style="padding-left: 15px;">
            ${usersDetail
              ?.map(
                (user: any) =>
                  `<li>${user?.username} (${
                    user?.role?.charAt(0)?.toUpperCase() +
                    user.role?.slice(1)?.toLowerCase()
                  })</li>`
              )
              ?.join('')}
          </ol>

        `;

          const logOperation = createlogOperation({
            action: LogAction.SLOT_DELETED,
            description,
            actionBy: +userId,
            performedOn,
          });
          // Execute transaction
          const [shiftedSlot, updatedSlot] = await db.$transaction([
            shiftSlot,
            updateSlot,
            logOperation,
          ]);
          if (
            updatedSlot.slotType === SlotType.REGULAR &&
            updatedSlot?.QuitDetails?.id
          ) {
            const isBefore = moment(shiftedSlot.addTimeEnd).isSameOrBefore(
              shiftedSlot.rRuleEnd
            );

            if (isBefore && updatedSlot?.QuitDetails?.id) {
              await db.quitDetails.update({
                where: { deleted: false, id: updatedSlot?.QuitDetails?.id },
                data: { Slot: { connect: { id: shiftedSlot?.id } } },
              });
            } else {
              const student = slot?.User?.filter(
                (user: any) => user?.role === UserRole.STUDENT
              );
              const teacher = slot?.User?.filter(
                (user: any) => user?.role === UserRole.TEACHER
              );
              const existingSlots = await db.slot.findMany({
                where: {
                  deleted: false,
                  QuitDetails: { is: null },
                  slotType: SlotType.REGULAR,
                  Course: { id: slot?.Course?.id },
                  repeat: { not: 'no-repeat' },
                  AND: [
                    { User: { some: { id: student[0]?.id } } },
                    { User: { some: { id: teacher[0]?.id } } },
                  ],
                },
                orderBy: { addTimeStart: 'asc' },
                include: {
                  User: { select: { Student: true, Teacher: true } },
                  Children: { where: { deleted: false } },
                  QuitDetails: { where: { deleted: false } },
                },
              });
              const filterSlotDate = existingSlots?.find(
                (exit) =>
                  moment(exit.addTimeEnd).isSameOrBefore(exit.rRuleEnd) ||
                  exit.rRuleEnd == null
              );
              if (updatedSlot?.QuitDetails?.id) {
                await db.quitDetails.update({
                  where: { deleted: false, id: updatedSlot?.QuitDetails?.id },
                  data: { Slot: { connect: { id: filterSlotDate?.id } } },
                });
              }
            }
          }
        }
      }
    }

    // Create slot history
    const description = `SlotType is ${slot?.slotType} and slotStatus is ${slot?.status}`;

    const newSlotHistoryObject = {
      action: SlotHistoryAction.SLOT_DELETED,
      description,
      slotId: slot?.id,
      userId,
    };

    await db.slotHistory.create({
      data: newSlotHistoryObject,
    });
    await createNotification({
      createdBy: userId,
      description: `A slot is Deleted by ${
        isUser?.role + ' ' + isUser?.username
      }!`,
      res,
      type: NotificationType.SLOT_DELETED,
      users: slot?.User?.map((u) => u?.id),
      slotId: slot?.id,
    });
    return res.status(200).json({ message: 'Successfully deleted!' });
  } catch (error) {
    console.log('error===>>>', error);
    if (!res.headersSent) {
      return res.status(500).json({ message: 'Could not delete the slot!' });
    }
  }
};

export { deleteSlot };
