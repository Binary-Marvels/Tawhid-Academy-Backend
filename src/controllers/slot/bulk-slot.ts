import { Request, Response } from 'express';
import { SlotStatus, SlotType } from '@prisma/client';
import db from '../../db';
import moment from 'moment-timezone';
import { RRule, RRuleSet } from 'rrule';
import {
  extractTimeAndConvertToMins,
  mergeDateWithTimezone,
} from '../../utils/slot/slot.utils';

const bulkSlots = async (req: Request, res: Response) => {
  try {
    const {
      endTime: eTime,
      startTime: sTime,
      userId,
      startDate: sDate,
      endDate: eDate,
      status,
    } = req?.body;
    // change time to utc string
    const startDate = moment(sDate).toDate();
    const endDate = moment(eDate).toDate();
    if (!userId) {
      return res.status(400).json({ message: 'User id is required!' });
    }
    const newAddTimeStart = extractTimeAndConvertToMins({
      utcString: sTime,
    });

    const newAddTimeEnd = extractTimeAndConvertToMins({
      utcString: eTime,
    });

    if (!status) {
      return res.status(400).json({ message: 'Invalid slot status!' });
    }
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
        User: { some: { id: +userId } },
        AND: [
          {
            OR: [
              {
                AND: [
                  {
                    repeat: { not: 'no-repeat' },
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
                    repeat: 'no-repeat',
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
          },
          {
            SlotTimeInfo: {
              some: queryCondition,
            },
          },
        ],
        deleted: false,
      },

      select: {
        id: true,
        backgroundColor: true,
        borderColor: true,
        addDate: true,
        addTimeStart: true,
        addTimeEnd: true,
        status: true,
        slotType: true,
        repeat: true,
        Course: true,
        timezone: true,
        rRuleEnd: true,
        Children: true,
        timeStartInMin: true,
        timeEndInMin: true,
        User: {
          select: {
            id: true,
            username: true,
            email: true,
            role: true,
            Student: {
              select: { id: true, firstName: true, lastName: true },
            },
            Teacher: {
              select: { id: true, firstName: true, lastName: true },
            },
          },
        },
        SlotTimeInfo: { select: { endTime: true, startTime: true } },
      },
      orderBy: { addTimeStart: 'asc' },
    });

    const weekdaysArray = [
      RRule.MO,
      RRule.TU,
      RRule.WE,
      RRule.TH,
      RRule.FR,
      RRule.SA,
      // RRule.SU,
    ];
    const bulkSlots = [];
    if (slots?.length > 0)
      for (const slot of slots) {
        let slotType;
        if (status === SlotStatus.STUDENT_NO_SHOW) {
          slotType = SlotType.STUDENT_ON_LEAVE;
        } else if (status === SlotStatus.TEACHER_NO_SHOW) {
          slotType = SlotType.TEACHER_ON_LEAVE;
        } else {
          slotType = slot.slotType;
        }

        if (slot.repeat !== 'no-repeat') {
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
          // Add a rule to repeat
          const rRule = slot?.rRuleEnd ? slot?.rRuleEnd : endDate;
          rruleSet.rrule(
            new RRule({
              freq,
              dtstart: new Date(slot?.addTimeStart.toISOString()),
              byweekday: freq === RRule.DAILY ? weekdaysArray : undefined,
              until: rRule ? rRule : undefined,
            })
          );

          // if there are then check for those to get the upcomming slot
          if (slot?.Children?.length > 0) {
            const excludeDates = slot?.Children?.map(
              (child: any) => child?.addTimeStart
            );
            excludeDates?.forEach((date: string) => {
              const dateExclude = moment(date).utc().toDate();
              rruleSet?.exdate(dateExclude);
            });
          }

          // create occurrences
          const occurrences = rruleSet
            .all()
            .map((date: any) => moment(date).format());

          // extract only those dates which are in the date range
          const startMoment = moment(startDate).startOf('day');
          const endMoment = moment(endDate).startOf('day');

          const filteredSlots = occurrences.filter((date) => {
            const currentDate = moment(date).startOf('day');
            // Use inclusive range '[]' to include both startDate and endDate
            return currentDate.isBetween(startMoment, endMoment, null, '[]');
          });
          // create new  slots with selected status
          for (const date of filteredSlots) {
            const addDate = moment(date)
              .tz(slot.timezone)
              .startOf('day')
              .format();
            const addTimeStart = mergeDateWithTimezone({
              addDate: date,
              time: slot?.addTimeStart.toISOString(),
              timezone: slot?.timezone,
            });

            const addTimeEnd = mergeDateWithTimezone({
              addDate: date,
              time: slot?.addTimeEnd.toISOString(),
              timezone: slot?.timezone,
            });
            const newSlot = db.slot.create({
              data: {
                backgroundColor: slot.backgroundColor,
                borderColor: slot.borderColor,
                addDate,
                addTimeEnd,
                addTimeStart,
                timeStartInMin: slot.timeStartInMin,
                timeEndInMin: slot.timeEndInMin,
                status: status,
                slotType,
                Parent: { connect: { id: slot?.id } },
                repeat: 'no-repeat',
                Course: { connect: { id: slot?.Course?.id } },
                timezone: slot.timezone,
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
            });
            bulkSlots.push(newSlot);
          }
        } else {
          const newSlot = db.slot.update({
            where: { id: slot?.id },
            data: {
              status,
              slotType,
            },
          });

          bulkSlots.push(newSlot);
        }
      }
    const trancsection = await db.$transaction(bulkSlots);
    if (trancsection?.length > 0) {
      return res.status(200).json({ message: 'Slots update sucessfully!' });
    } else {
      return res.status(201).json({ message: 'There is no slot to update!' });
    }
  } catch (error) {
    console.log('error<>>>>>>>>>>>>>>', error);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
};

export { bulkSlots };
