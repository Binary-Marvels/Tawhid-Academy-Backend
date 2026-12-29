import { RRule, RRuleSet } from 'rrule';
import db from '../../db';
import {
  findNextSameRRule,
  findPreviousOccurrence,
  mergeDate,
  mergeDateWithTimezone,
} from '../../utils/slot/slot.utils';
import moment from 'moment-timezone';
import { SlotType, UserRole } from '@prisma/client';
import { slotDateDstReverseResult } from '../../utils/slot/delete.slot.utils';
import { findLastOccurrence } from '../../utils/transfer/transfer.utils';

export const transfer = async ({
  reason,
  totalSlotsFormation,
}: {
  reason: string;
  totalSlotsFormation: any;
}) => {
  let totalOperations: any[] = [];
  for (const ts of totalSlotsFormation) {
    const { slotId, toTeacher: newTeacher, rRuleEnd } = ts;
    if (!rRuleEnd) {
      return { message: 'Please  add date from where you want to transfer!' };
    }
    if (!newTeacher) {
      return { message: 'toTeacher is required in params!' };
    }
    if (!slotId) {
      return { message: 'SlotId is required in params!' };
    }

    const toTeacher = +newTeacher;
    const fromTeacherSlot = await db.slot.findFirst({
      where: {
        id: +slotId,
        deleted: false,
      },
      include: {
        SlotTimeInfo: true,
        User: { select: { id: true, username: true, role: true } },
        Course: true,
        Children: true,
        QuitDetails: true,
      },
    });
    if (!fromTeacherSlot) {
      return { message: 'There is no Slot for fromTeacher!' };
    }
    const shiftedSlot: any = ts;
    shiftedSlot.users = [{ id: toTeacher }];

    if (fromTeacherSlot.repeat !== 'no-repeat') {
      const newSlotUsers: any = [];
      const oldSlotTeacher: any = [];
      const slotdata: any = { ...fromTeacherSlot };
      fromTeacherSlot?.User?.map((user: any) => {
        oldSlotTeacher.push(user);
        if (user?.role === 'STUDENT') {
          newSlotUsers.push(user);
        }
      });
      const toTeacherExist = await db.user.findFirst({
        where: {
          id: toTeacher,
          deleted: false,
          role: UserRole.TEACHER,
        },
        select: {
          id: true,
          username: true,
          role: true,
          Teacher: { select: { id: true } },
        },
      });

      if (!toTeacherExist) {
        return { message: 'To teacher not exists!' };
      }

      newSlotUsers.push(toTeacherExist);

      // validate slot if the cover_up slot has same course and both users are same then throw the error
      if (fromTeacherSlot) {
        const isCoverUpHeld = await db.slot.findMany({
          where: {
            deleted: false,
            AND: [
              { slotType: SlotType.COVER_UP },
              { addTimeStart: { gte: rRuleEnd } },
              { Course: { id: fromTeacherSlot?.Course?.id } },

              {
                AND: [
                  { User: { some: { id: oldSlotTeacher[0]?.id } } },
                  { User: { some: { id: oldSlotTeacher[1]?.id } } },
                ],
              },
            ],
          },
        });

        if (isCoverUpHeld?.length > 0) {
          const errorMessages: any = [];
          isCoverUpHeld.forEach((message: any) => {
            errorMessages.push(
              `This user have  COVER_UP slot in at ${message?.addTimeStart}`
            );
          });
          if (errorMessages.length > 0) {
            const errorMessage = errorMessages.join('<br>');
            return errorMessage;
          }
        }
      }

      delete slotdata?.id;
      delete slotdata?.createdAt;
      delete slotdata?.updatedAt;
      delete slotdata?.courseId;
      delete slotdata?.parentId;

      let addTimeStart;
      let addTimeEnd;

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

      const newSlotData = { ...slotdata };
      delete newSlotData?.Children;
      delete newSlotData?.QuitDetails;

      const student: any = fromTeacherSlot?.User?.filter(
        (user: any) => user?.role === UserRole.STUDENT
      );
      const teacher = fromTeacherSlot?.User?.filter(
        (user: any) => user?.role === 'TEACHER'
      );
      if (student && student?.length > 0) {
        const studentId = student[0]?.id;

        await db.user.update({
          where: { id: studentId, deleted: false },
          data: {
            Student: {
              update: {
                Teacher: {
                  connect: { id: toTeacherExist?.Teacher?.id },
                },
              },
            },
          },
        });
      }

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

      // Add a rule to repeat
      const prevOccurrence = findPreviousOccurrence(addTimeEnd, freq);

      const operation = [];

      const isDateAfter = moment(rRuleEnd).isSameOrAfter(
        fromTeacherSlot?.addDate
      );
      // delete the slot if slot  date same to date of transfer from date slot
      const isDateSame = moment(rRuleEnd).isSame(fromTeacherSlot?.addDate);

      if (isDateAfter) {
        if (isDateSame) {
          const updateSlot = db.slot.update({
            where: { id: slotId },
            data: { deleted: true },
          });

          if (fromTeacherSlot?.QuitDetails?.id) {
            const quitUpdate = db.quitDetails.update({
              where: { id: fromTeacherSlot?.QuitDetails?.id },
              data: { deleted: true },
            });
            operation.push(quitUpdate);
          }
          delete newSlotData.id;
          delete newSlotData.courseId;
          delete newSlotData.parentId;
          delete newSlotData.Children;
          delete newSlotData.QuitDetails;
          delete newSlotData.Course;
          const newUsers = [student[0]?.id, toTeacher];

          let newData: any = {
            ...newSlotData,
            User: {
              connect: newUsers?.map((id: any) => ({
                id,
              })),
            },
            SlotTimeInfo: {
              create: newSlotData?.SlotTimeInfo?.map((slot: any) => ({
                startTime: slot.startTime,
                endTime: slot.endTime,
              })),
            },
          };

          // this is because course can be null
          if (fromTeacherSlot.Course && fromTeacherSlot?.Course?.id) {
            newData.Course = {
              connect: { id: fromTeacherSlot.Course.id },
            };
          }
          const create = db.slot.create({
            data: {
              ...newData,
            },
          });
          operation.push(create);
          operation.push(updateSlot);
        } else {
          const isSlotRRureBefore = fromTeacherSlot?.rRuleEnd
            ? moment(fromTeacherSlot?.rRuleEnd).isBefore(rRuleEnd)
            : null;
          if (isSlotRRureBefore) {
            // here i need to get first child and upate it and create a new child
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
                          s."rRuleEnd" > '${rRuleEnd} '
                          OR s."rRuleEnd" IS NULL   )                          
                          ORDER BY s."addTimeStart" ASC
                          LIMIT 1;
`;
            const query: any = await db.$queryRawUnsafe(recursive);
            const firstChild = query[0];

            const newSlot = { ...firstChild };
            delete newSlot?.id;
            delete newSlot.parentId;
            delete newSlot.courseId;
            if (firstChild) {
              if (fromTeacherSlot?.QuitDetails?.id) {
                await db.quitDetails.update({
                  where: { id: fromTeacherSlot?.QuitDetails?.id },
                  data: {
                    reason: reason,
                    quitDate: prevOccurrence,
                    TransferTo: { connect: { userId: toTeacher } },
                  },
                });
              } else {
                const existQuitDetail = await db.quitDetails.findFirst({
                  where: {
                    deleted: false,
                    Slot: { id: fromTeacherSlot?.id },
                    quitDate: { gte: rRuleEnd },
                    Student: { id: student[0]?.id },
                    Teacher: { id: teacher[0]?.id },
                  },
                });
                if (existQuitDetail) {
                  await db.quitDetails.update({
                    where: { id: fromTeacherSlot?.QuitDetails?.id },
                    data: {
                      reason: reason,
                      quitDate: rRuleEnd,
                      TransferTo: { connect: { userId: toTeacher } },
                    },
                  });
                }
              }
              const isAddTimeStartBefore = moment(
                firstChild?.addTimeStart
              ).isBefore(rRuleEnd);
              let update = null;
              if (isAddTimeStartBefore) {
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

                const Slot = { ...firstChild };
                delete Slot?.id;
                delete Slot?.courseId;
                delete Slot?.parentId;

                const newAddDate = moment(addTimeStart)
                  .tz(newSlotData?.timezone)
                  .startOf('day')
                  .utc()
                  .format();

                const newAddTimeStart = slotDateDstReverseResult({
                  parentSlotDate: slotdata?.addTimeStart,
                  slotDate: addTimeStart,
                  timezone: slotdata.timezone,
                });
                const newAddTimeEnd = slotDateDstReverseResult({
                  parentSlotDate: slotdata?.addTimeEnd,
                  slotDate: addTimeEnd,
                  timezone: slotdata.timezone,
                });
                const createNewSlot = db.slot.create({
                  data: {
                    ...Slot,
                    addDate: newAddDate,
                    addTimeStart: newAddTimeStart,
                    addTimeEnd: newAddTimeEnd,
                    Course: {
                      connect: { id: firstChild?.courseId },
                    },
                    User: {
                      connect: newSlotUsers?.map((user: any) => ({
                        id: user?.id,
                      })),
                    },
                    SlotTimeInfo: {
                      create: fromTeacherSlot?.SlotTimeInfo?.map(
                        (slot: any) => ({
                          startTime: slot?.startTime,
                          endTime: slot?.endTime,
                        })
                      ),
                    },
                  },
                });
                operation.push(createNewSlot);
              } else {
                update = db.slot.update({
                  where: { id: firstChild.id },
                  data: {
                    User: {
                      set: [],
                      connect: [{ id: student[0].id }, { id: toTeacher }],
                    },
                  },
                });
                operation.push(update);
              }
            }
          } else {
            const updateSlot = db.slot.update({
              where: { id: slotId },
              data: {
                rRuleEnd: prevOccurrence,
              },
            });
            if (fromTeacherSlot?.QuitDetails?.id) {
              await db.quitDetails.update({
                where: { id: fromTeacherSlot?.QuitDetails?.id },
                data: {
                  reason: reason,
                  quitDate: prevOccurrence,
                  TransferTo: { connect: { userId: toTeacher } },
                },
              });
            } else {
              const existQuitDetail = await db.quitDetails.findFirst({
                where: {
                  deleted: false,
                  Slot: { id: fromTeacherSlot?.id },
                  quitDate: { gte: rRuleEnd },
                  Student: { id: student[0]?.id },
                  Teacher: { id: teacher[0]?.id },
                },
              });
              if (existQuitDetail) {
                await db.quitDetails.update({
                  where: { id: fromTeacherSlot?.QuitDetails?.id },
                  data: {
                    reason: reason,
                    quitDate: rRuleEnd,
                    TransferTo: { connect: { userId: toTeacher } },
                  },
                });
              }
            }
            operation.push(updateSlot);

            const newAddDate = moment(addTimeStart)
              .tz(newSlotData?.timezone)
              .startOf('day')
              .utc()
              .format();

            const newAddTimeStart = slotDateDstReverseResult({
              parentSlotDate: slotdata?.addTimeStart,
              slotDate: addTimeStart,
              timezone: slotdata.timezone,
            });
            const newAddTimeEnd = slotDateDstReverseResult({
              parentSlotDate: slotdata?.addTimeEnd,
              slotDate: addTimeEnd,
              timezone: slotdata.timezone,
            });

            const shiftSlot = db.slot.create({
              data: {
                ...newSlotData,
                addDate: newAddDate,
                addTimeStart: newAddTimeStart,
                addTimeEnd: newAddTimeEnd,
                Course: {
                  connect: { id: newSlotData.Course.id },
                },
                User: {
                  connect: newSlotUsers?.map((user: any) => ({
                    id: user.id,
                  })),
                },
                SlotTimeInfo: {
                  create: newSlotData?.SlotTimeInfo?.map((slot: any) => ({
                    startTime: slot.startTime,
                    endTime: slot.endTime,
                  })),
                },
              },
            });
            operation.push(shiftSlot);
          }
        }
      } else {
        const isAddDateAfter = moment(fromTeacherSlot?.addDate).isAfter(
          rRuleEnd
        );
        if (isAddDateAfter) {
          const updateSlot = db.slot.update({
            where: { id: slotId },
            data: { deleted: true },
          });

          if (fromTeacherSlot?.QuitDetails?.id) {
            const quitUpdate = db.quitDetails.update({
              where: { id: fromTeacherSlot?.QuitDetails?.id },
              data: { deleted: true },
            });
            operation.push(quitUpdate);
          }

          operation.push(updateSlot);
        }

        const shiftSlot = db.slot.create({
          data: {
            ...newSlotData,
            Course: {
              connect: { id: newSlotData.Course.id },
            },
            User: {
              connect: newSlotUsers?.map((user: any) => ({
                id: user.id,
              })),
            },
            SlotTimeInfo: {
              create: newSlotData?.SlotTimeInfo?.map((slot: any) => ({
                startTime: slot.startTime,
                endTime: slot.endTime,
              })),
            },
          },
        });
        operation.push(shiftSlot);
      }

      totalOperations = [...totalOperations, ...operation];
    } else {
      if (fromTeacherSlot.slotType === SlotType.COVER_UP) {
        const updateSlot = db.slot.update({
          where: {
            id: fromTeacherSlot.id,
          },
          data: {
            deleted: true,
          },
        });

        const slotaddTimeEnd = fromTeacherSlot.addTimeEnd
          .toISOString()
          ?.split('T')[0];
        const slotaddTimeStart = fromTeacherSlot.addTimeStart
          .toISOString()
          ?.split('T')[0];
        const slotAddDateStart = fromTeacherSlot.addTimeStart.toISOString();
        const slotAddDateEnd = fromTeacherSlot.addTimeEnd.toISOString();
        const isSameTime = moment(slotaddTimeStart).isSame(slotaddTimeEnd);

        const addTimeStart =
          rRuleEnd &&
          mergeDateWithTimezone({
            addDate: rRuleEnd,
            time: slotAddDateStart,
            timezone: fromTeacherSlot.timezone,
          });

        const addTimeEnd =
          rRuleEnd && isSameTime
            ? mergeDateWithTimezone({
                addDate: rRuleEnd,
                time: slotAddDateEnd,
                timezone: fromTeacherSlot.timezone,
              })
            : rRuleEnd &&
              moment(
                mergeDate({
                  addDate: rRuleEnd,
                  time: slotAddDateEnd,
                })
              )
                .add(1, 'day')
                .tz(fromTeacherSlot.timezone)
                .utc()
                .format();
        const newSlotData: any = { ...fromTeacherSlot };
        delete newSlotData.id;
        delete newSlotData.courseId;
        delete newSlotData.parentId;
        delete newSlotData.Children;
        delete newSlotData.QuitDetails;

        const student = newSlotData?.User?.filter(
          (stu: any) => stu.role === 'STUDENT'
        );

        const newUser = student[0].id &&
          toTeacher && [student[0]?.id, toTeacher];
        const newAddDate = moment(addTimeStart)
          .tz(newSlotData?.timezone)
          .startOf('day')
          .utc()
          .format();

        const isSunday = moment(addTimeEnd)
          .utc()
          .tz(newSlotData?.timezone)
          .get('day');
        if (isSunday === 0) {
          return "You can't transfer a class on sunday";
        }

        let newData: any = {
          ...newSlotData,
          addDate: newAddDate,
          addTimeEnd,
          addTimeStart,
          User: {
            connect: newUser?.map((id: any) => ({
              id,
            })),
          },
          SlotTimeInfo: {
            create: newSlotData?.SlotTimeInfo?.map((slot: any) => ({
              startTime: slot.startTime,
              endTime: slot.endTime,
            })),
          },
        };

        // this is because course can be null
        if (newSlotData.Course && newSlotData?.Course?.id) {
          newData.Course = {
            connect: { id: newSlotData.Course.id },
          };
        }

        const newSlot: any = db.slot.create({
          data: newData,
        });

        totalOperations = [...totalOperations, ...[newSlot, updateSlot]];
      } else {
        const updateSlot = db.slot.update({
          where: {
            id: fromTeacherSlot.id,
          },
          data: {
            deleted: true,
          },
        });

        const newSlotData: any = { ...fromTeacherSlot };
        delete newSlotData.id;
        delete newSlotData.courseId;
        delete newSlotData.parentId;
        delete newSlotData.Children;
        delete newSlotData.QuitDetails;

        const student = newSlotData?.User?.filter(
          (stu: any) => stu.role === 'STUDENT'
        );

        const newUser = student[0].id &&
          toTeacher && [student[0]?.id, toTeacher];

        let newData: any = {
          ...newSlotData,
          User: {
            connect: newUser?.map((id: any) => ({
              id,
            })),
          },
          SlotTimeInfo: {
            create: newSlotData?.SlotTimeInfo?.map((slot: any) => ({
              startTime: slot.startTime,
              endTime: slot.endTime,
            })),
          },
        };

        // this is because course can be null
        if (newSlotData.Course && newSlotData?.Course?.id) {
          newData.Course = {
            connect: { id: newSlotData.Course.id },
          };
        }

        const newSlot: any = db.slot.create({
          data: newData,
        });

        totalOperations = [...totalOperations, ...[newSlot, updateSlot]];
      }
    }
  }
  return totalOperations;
};
