import { SlotType, UserRole } from '@prisma/client';
import moment from 'moment-timezone';
import db from '../../db';
import { RRule } from 'rrule';
import {
  formatSlotsDayAnTime,
  lessonsDateFormater,
  weekdaysArray,
} from './slot.utils';
// Ensure the RRule library is imported

function findOccurrence({
  occurrenceDate,
  frequency,
  nextOcc,
  timezone,
  userTimezone,
}: {
  occurrenceDate: any;
  frequency: any;
  nextOcc: any;
  timezone: any;
  userTimezone: any;
}) {
  // Determine the number of occurrences to return
  let count = frequency === RRule.DAILY ? 6 : 2;

  // Define the rule
  let rrule = new RRule({
    freq: frequency,
    dtstart: new Date(occurrenceDate),
    byweekday:
      frequency === RRule.DAILY
        ? weekdaysArray({
            slotFullTime: occurrenceDate,
            slotTimezone: timezone,
            userTimezone,
          })
        : undefined,
    interval: 1,

    count: count, // Adjust count based on the frequency
  });

  // Get the occurrences
  let occurrences = rrule.all();
  // If daily, return the next 6 occurrences
  if (frequency === RRule.DAILY) {
    return occurrences; // Returns the next 6 occurrences
  }
  if (nextOcc) {
    // If not daily, return the next occurrence only
    return occurrences.length > 1 ? occurrences[1] : null;
  } else {
    return occurrences.length > 0 ? occurrences[0] : null;
  }
}

function getFrequency(repeat: string) {
  switch (repeat) {
    case 'Weekly':
      return RRule.WEEKLY;
    case 'Yearly':
      return RRule.YEARLY;
    case 'Monthly':
      return RRule.MONTHLY;
    case 'Daily':
      return RRule.DAILY;
    default:
      throw new Error('Invalid repeat value');
  }
}

const gettingLesson = async (slots: any) => {
  // sorting new created slots by createdAt
  const firstSlotNew = slots?.sort((a: any, b: any) => a?.id - b?.id)[0];

  const courseType = firstSlotNew?.Course?.type;
  const courseTitle =
    firstSlotNew?.Course?.title ||
    firstSlotNew?.DemoCourse?.title ||
    firstSlotNew?.Mushaf?.title ||
    (firstSlotNew?.mushafId ? "Mushaf" : "Course");

  const today = moment().tz(firstSlotNew?.timezone).utc();

  const studentFilter = firstSlotNew?.User?.find(
    (user: any) => user?.role === UserRole.STUDENT
  );

  const student = studentFilter
    ? {
        ...studentFilter,
        ...studentFilter?.Student,
      }
    : null;
  const teacherFilter = firstSlotNew?.User?.find(
    (user: any) => user?.role === UserRole.TEACHER
  );
  const teacher = teacherFilter
    ? {
        ...teacherFilter,
        ...teacherFilter?.Teacher,
      }
    : null;

  // getting all slots for this slot's student and teacher
  const allSlots = await db.slot.findMany({
    where: {
      deleted: false,
      slotType: SlotType.REGULAR,
      ...(firstSlotNew?.Course?.id
        ? { courseId: firstSlotNew.Course.id }
        : firstSlotNew?.DemoCourse?.id
          ? { demoCourseId: firstSlotNew.DemoCourse.id }
          : { mushafId: firstSlotNew?.mushafId }),
      AND: [
        { User: { some: { role: UserRole.TEACHER, id: teacher?.id } } },
        { User: { some: { role: UserRole.STUDENT, id: student?.id } } },
      ],
    },
    select: { id: true },
    orderBy: { id: 'asc' },
  });

  const firstSlotId = allSlots[0]?.id;

  const slotTimeStart: any = [];
  const slotTimeEnd: any = [];
  const lessons: any = [];

  // if both ids are same then get more detail for sending emails
  if (firstSlotId === firstSlotNew?.id) {
    const filterDate = slots.map(async (slot: any) => {
      const isDateAfter = moment(slot?.addTimeStart).isSameOrAfter(today);
      if (isDateAfter) {
        if (slot.repeat !== 'no-repeat') {
          const freq = getFrequency(slot?.repeat);

          // getting occurrence of time start
          const startOccurrence = findOccurrence({
            occurrenceDate: slot?.addTimeStart,
            frequency: freq,
            nextOcc: false,
            timezone: firstSlotNew?.timezone,
            userTimezone: student?.timezone,
          });
          // getting occurrence of time end
          const endOccurrence = findOccurrence({
            occurrenceDate: slot?.addTimeEnd,
            frequency: freq,
            nextOcc: false,
            timezone: firstSlotNew?.timezone,
            userTimezone: student?.timezone,
          });
          lessons.push(startOccurrence);
          slotTimeStart.push(startOccurrence);
          slotTimeEnd.push(endOccurrence);
        } else {
          lessons.push(slot?.addTimeStart);
          slotTimeStart.push(slot?.addTimeStart);
          slotTimeEnd.push(slot?.addTimeEnd);
        }
      } else {
        if (slot.repeat !== 'no-repeat') {
          const freq = getFrequency(slot?.repeat);
          // getting occurrence of time start
          const startOccurrence = findOccurrence({
            occurrenceDate: slot?.addTimeStart,
            frequency: freq,
            nextOcc: true,
            timezone: firstSlotNew?.timezone,
            userTimezone: student?.timezone,
          });

          // getting occurrence of time end
          const endOccurrence = findOccurrence({
            occurrenceDate: slot?.addTimeEnd,
            frequency: freq,
            nextOcc: true,
            timezone: firstSlotNew?.timezone,
            userTimezone: student?.timezone,
          });
          lessons.push(startOccurrence);
          slotTimeStart.push(startOccurrence);
          slotTimeEnd.push(endOccurrence);
        } else {
          lessons.push(slot?.addTimeStart);
          slotTimeStart.push(slot?.addTimeStart);
          slotTimeEnd.push(slot?.addTimeEnd);
        }
      }
    });
  }
  const combinationDate = lessonsDateFormater(slotTimeStart, slotTimeEnd);
  const formatedTime = formatSlotsDayAnTime(
    combinationDate,
    firstSlotNew?.timezone
  );
  if (formatedTime.length > 0) {
    return {
      lessons,
      formatedTime,
      courseType,
      courseTitle,
      student,
      teacher,
      firstSlotNew,
    };
  } else {
    return false;
  }
};

export { gettingLesson };
