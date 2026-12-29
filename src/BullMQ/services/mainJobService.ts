import moment from 'moment-timezone';
import db from '../../db';
import { RRule, RRuleSet } from 'rrule';
import {
  jobsInQueue,
  notificationTimeCheck,
  removeOldCompletedOrFailedJobs,
} from '../../utils/notification/notification.utils';
import { SlotType } from '@prisma/client';
import { addNotificationJob } from '../processor/notification.processor';

const MainJobService = async () => {
  try {
    const startDate = moment().utc().startOf('day').toDate();
    const endDate = moment().utc().endOf('day').toDate();
    console.log(
      '******************** main job service is called *****************'
    );
    const weekdaysArray = [
      RRule.MO,
      RRule.TU,
      RRule.WE,
      RRule.TH,
      RRule.FR,
      RRule.SA,
      // RRule.SU,
    ];

    const slots = await db.slot.findMany({
      where: {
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
        slotType: true,
        status: true,
        addDate: true,
        addTimeEnd: true,
        addTimeStart: true,
        repeat: true,
        timezone: true,
        zoomlink: true,
        Course: { select: { id: true, title: true } },
        Children: true,
        User: {
          select: {
            id: true,
            role: true,
            username: true,
            email: true,
            Student: {
              select: {
                firstName: true,
                lastName: true,
                alternateEmail: true,
              },
            },
            Teacher: {
              select: {
                firstName: true,
                lastName: true,
                alternateEmail: true,
              },
            },
          },
        },
      },
    });

    for (const slot of slots) {
      let slotDate;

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
        rruleSet.rrule(
          new RRule({
            freq,
            dtstart: new Date(slot.addTimeStart),
            byweekday: freq === RRule.DAILY ? weekdaysArray : undefined,
            until: endDate ? endDate : undefined,
          })
        );
        if (slot?.Children?.length > 0) {
          const excludeDates = slot?.Children?.map(
            (child: any) => child.addTimeStart
          );
          excludeDates?.forEach((date: string) => {
            const dateExclude = moment(date).utc().toDate();
            rruleSet?.exdate(dateExclude);
          });
        }
        const occurrences = rruleSet.all().map((date) => moment(date).format());
        const lastOccurrence = occurrences[occurrences?.length - 1];

        const isTodaySlotStart = lastOccurrence
          ? moment(lastOccurrence).utc().isSameOrAfter(startDate)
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
      if (slotDate) {
        // check the remaining time
        const isSlotOverLaped = notificationTimeCheck({
          addDateTime: slotDate,
          remainMinut: 31,
        });

        const jobInQueue = await jobsInQueue({
          queueName: 'NotificationQueue',
          jobName: 'processNotification',
        });

        const jobQueueIds = jobInQueue?.map((id: any) => id?.data?.slot?.id);

        const hasQueue = jobQueueIds.includes(slot.id);

        if (!hasQueue && isSlotOverLaped?.milliSecond !== null) {
          const upcommingSlot = { slot, slotDate };
          addNotificationJob({
            slot: upcommingSlot,
            delay: isSlotOverLaped?.milliSecond,
          });
        }
      }
    }

    // remove notification jobs and email queue that are completed or failed before 32 minutes
    await removeOldCompletedOrFailedJobs({ queueName: 'EmailQueue' });
    await removeOldCompletedOrFailedJobs({ queueName: 'NotificationQueue' });

    return 'completely added to queue';
  } catch (err: any) {
    return err.message;
  }
};

export { MainJobService };
