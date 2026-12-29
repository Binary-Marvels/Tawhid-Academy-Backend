import { SlotType, UserRole } from '@prisma/client';
import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { RRule, RRuleSet, rrulestr } from 'rrule';
import moment from 'moment-timezone';
import db from '../../db';

// Extend dayjs with the plugins
dayjs.extend(customParseFormat);
dayjs.extend(utc);
dayjs.extend(timezone);

const durationHandler = ({
  addTimeStart,
  addTimeEnd,
}: {
  addTimeStart: string;
  addTimeEnd: string;
}) => {
  // Convert to Date objects
  const startTime = dayjs(addTimeStart);
  const endTime = dayjs(addTimeEnd);

  // Calculate difference in milliseconds
  const diff = endTime.valueOf() - startTime.valueOf();

  // Convert milliseconds to hours and minutes
  const hours = Math.floor(diff / 3600000); // 3600000 milliseconds in an hour
  const minutes = Math.floor((diff % 3600000) / 60000); // 60000 milliseconds in a minute

  // Format the result as "HH:MM"
  return `${hours.toString().padStart(2, '0')}:${minutes
    .toString()
    .padStart(2, '0')}`;
};

const mergeDate = ({ addDate, time }: { addDate: string; time: string }) => {
  const addtimeDate = dayjs(addDate);
  const startdateDate = dayjs(time);
  const resultDate = addtimeDate
    .year(addtimeDate.year())
    .month(addtimeDate.month())
    .date(addtimeDate.date())
    .hour(startdateDate.hour())
    .minute(startdateDate.minute())
    .second(startdateDate.second())
    .millisecond(startdateDate.millisecond());

  return resultDate.toISOString();
};
// const mergeDateWithTimezone = ({
//   addDate,
//   time,
//   timezone,
// }: {
//   addDate: string;
//   time: string;
//   timezone: string;
// }) => {
//   const addtimeDate = moment(addDate).tz(timezone);
//   const startdateDate = moment(time).tz(timezone);
//   const resultDate = addtimeDate
//     .year(addtimeDate.year())
//     .month(addtimeDate.month())
//     .date(addtimeDate.date())
//     .hour(startdateDate.hour())
//     .minute(startdateDate.minute())
//     .second(startdateDate.second())
//     .millisecond(startdateDate.millisecond());

//   return resultDate.toISOString();
// };

const mergeDateWithTimezone = ({
  addDate,
  time,
  timezone,
}: {
  addDate: string;
  time: string;
  timezone: string;
}) => {
  const addtimeDate = moment(addDate).tz(timezone).utc();
  const startdateDate = moment(time).tz(timezone).utc();
  const resultDate = addtimeDate
    .year(addtimeDate.year())
    .month(addtimeDate.month())
    .date(addtimeDate.date())
    .hour(startdateDate.hour())
    .minute(startdateDate.minute())
    .second(startdateDate.second())
    .millisecond(startdateDate.millisecond());
  return resultDate.toISOString();
};
const mergeDate2 = ({ addDate, time }: { addDate: any; time: any }) => {
  const addtimeDate = dayjs(addDate);
  const startdateDate = dayjs(time);
  const resultDate: any = addtimeDate
    .year(addtimeDate.year())
    .month(addtimeDate.month())
    .date(addtimeDate.date() + 1)
    .hour(startdateDate.hour())
    .minute(startdateDate.minute())
    .second(startdateDate.second())
    .millisecond(startdateDate.millisecond());
  return resultDate?.$d;
};

const dataFromFormation = ({
  dataFrom,
  view,
}: {
  dataFrom: string;
  view: string;
}) => {
  if (view === 'DAILY') {
    return dayjs(dataFrom, 'MMMM D, YYYY').format('YYYY-MM-DD');
  } else if (view === 'MONTHLY') {
    return dayjs(dataFrom, 'MMMM YYYY').startOf('month').format('YYYY-MM-DD');
  } else if (view === 'YEARLY') {
    const firstPartOfYearly = dataFrom.split(' – ')[0];
    return dayjs(firstPartOfYearly, 'MMMM YYYY')
      .startOf('year')
      .format('YYYY-MM-DD');
  } else if (view === 'WEEKLY') {
    const firstPartOfWeekly = dataFrom.split(' – ')[0];
    const matchResult = dataFrom.match(/, (\d{4})$/);

    if (matchResult && matchResult[1]) {
      const yearOfWeekly = matchResult[1];
      return dayjs(
        `${firstPartOfWeekly}, ${yearOfWeekly}`,
        'MMM D, YYYY'
      ).format('YYYY-MM-DD');
    } else {
      throw new Error('Year not found in dataFrom string');
    }
  }
};

const slotsFromTo = ({
  dataFrom,
  view,
}: {
  dataFrom: string;
  view: string;
}) => {
  const dataFromValue = dataFrom || dayjs().format('YYYY-MM-DD');
  const date = dataFromFormation({ dataFrom: dataFromValue, view });
  const currentYear = dayjs(date).year();

  let startDate: string = '';
  let endDate: string = '';
  if (view === 'MONTHLY') {
    const currentMonth = dayjs(date).month();
    startDate = dayjs(new Date(currentYear, currentMonth, 1)).format(
      'YYYY-MM-DD'
    ); // start date of the month
    endDate = dayjs(new Date(currentYear, currentMonth + 1, 1))
      .subtract(1, 'day')
      .format('YYYY-MM-DD'); // end date of the month
  } else if (view === 'YEARLY') {
    // Start date of the year (January 1st of the current year)
    startDate = dayjs(new Date(currentYear, 0, 1)).format('YYYY-MM-DD');

    // End date of the year (December 31st of the current year)
    endDate = dayjs(new Date(currentYear, 11, 31)).format('YYYY-MM-DD');
  } else if (view === 'WEEKLY') {
    startDate = dayjs(date).startOf('week').add(1, 'day').format('YYYY-MM-DD'); // Add 1 day to move from Sunday to Monday
    endDate = dayjs(date).endOf('week').add(1, 'day').format('YYYY-MM-DD'); // Adjust the end of the week accordingly
  } else if (view === 'DAILY') {
    startDate = dayjs(date).startOf('day').format('YYYY-MM-DD');
    endDate = dayjs(date).endOf('day').format('YYYY-MM-DD');
  }

  return { startDate, endDate };
};

const shiftTime = ({ user }: { user: any }) => {
  let timeStart: number | null = null;
  let timeEnd: number | null = null;
  let timeZone: string | null = null;
  let UserTimeInfo: string | null = null;
  if (user.role === UserRole.TEACHER) {
    timeStart = user.Teacher?.availableTimeStart;
    timeEnd = user.Teacher?.availableTimeEnd;
    timeZone = user.Teacher?.timezone;
    UserTimeInfo = user.Teacher?.UserTimeInfo;
  } else if (user.role === UserRole.MAIN_SCHEDULER) {
    timeStart = user.MainScheduler?.shiftTimeStart;
    timeEnd = user.MainScheduler?.shiftTimeEnd;
    timeZone = user.MainScheduler?.timezone;
    UserTimeInfo = user.MainScheduler?.UserTimeInfo;
  } else if (user.role === UserRole.LMS_MANAGER) {
    timeStart = user.LmsManager?.shiftTimeStart;
    timeEnd = user.LmsManager?.shiftTimeEnd;
    timeZone = user.LmsManager?.timezone;
    UserTimeInfo = user.LmsManager?.UserTimeInfo;
  } else if (user.role === UserRole.SCHEDULER) {
    timeStart = user.Scheduler?.shiftTimeStart;
    timeEnd = user.Scheduler?.shiftTimeEnd;
    timeZone = user.Scheduler?.timezone;
    UserTimeInfo = user.Scheduler?.UserTimeInfo;
  } else if (user.role === UserRole.HR) {
    timeStart = user.Hr?.shiftTimeStart;
    timeEnd = user.Hr?.shiftTimeEnd;
    timeZone = user.Hr?.timezone;
    UserTimeInfo = user.Hr?.UserTimeInfo;
  } else if (user.role === UserRole.AGENT) {
    timeStart = user.Agent?.shiftTimeStart;
    timeEnd = user.Agent?.shiftTimeEnd;
    timeZone = user.Agent?.timezone;
    UserTimeInfo = user.Agent?.UserTimeInfo;
  } else if (user.role === UserRole.ADMIN) {
    timeStart = user.Admin?.shiftTimeStart;
    timeEnd = user.Admin?.shiftTimeEnd;
    timeZone = user.Admin?.timezone;
    UserTimeInfo = user.Admin?.UserTimeInfo;
  }

  return {
    timeStart: convertMinutesToHours({ minutes: timeStart }),
    timeEnd: convertMinutesToHours({ minutes: timeEnd }),
    timeZone,
    UserTimeInfo,
  };
};

const firstNameLastName = {
  select: {
    firstName: true,
    lastName: true,
    phone: true,
  },
};
const firstNameLastNameConvert = {
  select: {
    firstName: true,
    lastName: true,
    phone: true,
    converted: true,
  },
};

const sendingFirstLastName = ({ user }: { user: any }) => {
  if (user.role === 'TEACHER') {
    return {
      firstName: user?.Teacher?.firstName,
      lastName: user?.Teacher?.lastName,
    };
  } else if (user?.role === 'STUDENT') {
    return {
      firstName: user?.Student.firstName,
      lastName: user?.Student?.lastName,
      guardian: user?.Student?.guardianName,
      phone: user?.Student?.phone,
      converted: user?.Student?.converted,
    };
  } else if (user?.role === 'ADMIN') {
    return {
      firstName: user?.Admin?.firstName,
      lastName: user?.Admin?.lastName,
    };
  } else if (user?.role === 'SCHEDULER') {
    return {
      firstName: user?.Scheduler?.firstName,
      lastName: user?.Scheduler?.lastName,
    };
  } else if (user?.role === 'MAIN_SCHEDULER') {
    return {
      firstName: user?.MainScheduler?.firstName,
      lastName: user?.MainScheduler?.lastName,
    };
  } else if (user?.role === 'HR') {
    return {
      firstName: user?.Hr?.firstName,
      lastName: user?.Hr?.lastName,
    };
  } else if (user?.role === 'AGENT') {
    return {
      firstName: user?.Agent?.firstName,
      lastName: user?.Agent?.lastName,
    };
  } else if (user?.role === 'LMS_MANAGER') {
    return {
      firstName: user?.LmsManager?.firstName,
      lastName: user?.LmsManager?.lastName,
    };
  }
};

const extractTimeAndConvertToMins = ({ utcString }: { utcString: string }) => {
  const parts = utcString.split('T');

  const timeWithZ = parts[1];
  const time = timeWithZ.split('Z')[0];

  const [hours, minutes] = time.split(':');
  return Number(hours) * 60 + Number(minutes);
};

const convertMinutesToHours = ({ minutes }: { minutes: any }) => {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  // Pad the minutes with a leading zero if it's less than 10
  const formattedMinutes = String(remainingMinutes).padStart(2, '0');
  return `${hours}:${formattedMinutes}`;
};

const convertTimeToMinutes = (time: string) => {
  const [hours, minutes] = time.split(':');
  return Number(hours) * 60 + Number(minutes);
};

function isDateInOccurrences(occurrences: any, inputFlow: any) {
  const inputDate = moment(inputFlow).utc();

  return occurrences.some((occurrence: any) => {
    const startDate = moment(occurrence.startTime).utc();
    const endDate = moment(occurrence.endTime).utc();

    return (
      inputDate.isSameOrAfter(startDate.format()) &&
      inputDate.isSameOrBefore(endDate.format())
    );
  });
}

function isSlotLieInSETime({
  occurrences,
  sDate,
  eDate,
}: {
  occurrences: any;
  sDate: any;
  eDate: any;
}) {
  return occurrences.some((occurrence: any) => {
    const slotDate = moment(occurrence).utc();
    const startDate = moment(sDate).utc();
    const endDate = moment(eDate).utc();

    return (
      slotDate.isSameOrAfter(startDate.format()) &&
      slotDate.isSameOrBefore(endDate.format())
    );
  });
}

const isDateInFlow = ({
  date, //slot date
  chosenDate, // input date
  flow, // slot flow
  repetitionValue, // input flow
  timezone, // input timezone
  dbSlot, // slot rRuleEnd
}: {
  date: any;
  chosenDate: string;
  flow: string;
  repetitionValue: string;
  timezone: string;
  dbSlot?: any;
}) => {
  const startDate = moment(date, 'YYYY-MM-DD').utc();
  //ghalt logic hona
  const targetDate = moment(chosenDate).utc().tz(timezone).utc();

  if (['Daily', 'Weekly', 'Monthly', 'Yearly'].includes(repetitionValue)) {
    if (repetitionValue === 'Daily' && flow === 'no-repeat') {
      //check date is before from chosenDate
      if (startDate.isBefore(targetDate)) {
        return false;
      } else {
        return true;
      }
      //---------------------------------------------------------------
    } else if (repetitionValue === 'Daily' || flow === 'Daily') {
      if (
        ['Weekly', 'Monthly', 'Yearly'].includes(repetitionValue) &&
        dbSlot?.rRuleEnd
      ) {
        // Create an RRuleSet
        const rruleSet = new RRuleSet();
        let freq;
        if (flow === 'Weekly') {
          freq = RRule.WEEKLY;
        } else if (flow === 'Yearly') {
          freq = RRule.YEARLY;
        } else if (flow === 'Monthly') {
          freq = RRule.MONTHLY;
        } else if (flow === 'Daily') {
          freq = RRule.DAILY;
        }

        // Add a rule to repeat
        rruleSet.rrule(
          new RRule({
            freq,
            dtstart: new Date(date),
            until: new Date(dbSlot?.rRuleEnd),
          })
        );

        if (dbSlot?.Children?.length !== 0) {
          const excludeDates = dbSlot?.Children?.map(
            (child: any) => child?.addTimeStart
          );

          excludeDates?.forEach((date: string) => {
            rruleSet?.exdate(new Date(date));
          });
        }

        // Calculate occurrences
        const occurrences = rruleSet.all().map((date: any) => ({
          startTime: moment(date).utc().format(),
          endTime: moment(dbSlot.addTimeEnd).utc().format(),
        }));

        return isDateInOccurrences(occurrences, chosenDate);
      }
      return true;
    } else if (repetitionValue === 'Weekly') {
      return startDate.day() === targetDate.day();
    } else if (repetitionValue === 'Monthly') {
      return startDate.date() === targetDate.date();
    } else if (repetitionValue === 'Yearly') {
      return (
        startDate.date() === targetDate.date() &&
        startDate.month() === targetDate.month()
      );
    }
  } else if (repetitionValue === 'no-repeat') {
    //check date is before from chosenDate
    if (targetDate.isBefore(startDate)) {
      return false;
    } else if (flow === 'Daily') {
      return true;
    } else if (flow === 'Weekly') {
      return startDate.day() === targetDate.day();
      // const daysDiff = targetDate.diff(startDate, 'day');
      // return daysDiff === 0 ? false : daysDiff % 7 === 0;
    } else if (flow === 'Monthly') {
      return startDate.date() === targetDate.date();
    } else if (flow === 'Yearly') {
      return (
        startDate.date() === targetDate.date() &&
        startDate.month() === targetDate.month()
      );
    }
    // case if both class are in no repete
    // if i create no-repete on past and next time create no-repete in future then it should be show
    // if you will change this logic then please confirm that with MUSA
    else if (flow === 'no-repeat' && startDate.format() < targetDate.format()) {
      return false;
    } else if (flow === 'no-repeat') {
      return true;
    }
  } else {
    return false;
  }
};

const getAlteredDate = ({
  targetDate,
  slotTimezone,
  slotStartDate,
  childSlotDate,
  rRuleEndGreater,
}: any) => {
  // console.log({ targetDate, slotTimezone, slotStartDate, childSlotDate });
  const isSlotCreatedOnDST = moment.tz(slotStartDate, slotTimezone).isDST();

  const isDST = moment.tz(targetDate.format(), slotTimezone).isDST();
  // console.log({ isSlotCreatedOnDST, isDST });
  let addHour = false;
  let subtractHour = false;
  if (!isSlotCreatedOnDST) {
    if (isDST) {
      addHour = false;
      subtractHour = true;
    } else {
      addHour = false;
      subtractHour = false;
    }
  } else {
    addHour = !isDST;
  }
  // console.log({ addHour, subtractHour });
  let alteredDate;

  if (addHour) {
    alteredDate = moment(slotStartDate).utc().add(1, 'hour');
  } else if (subtractHour) {
    alteredDate = moment(slotStartDate).utc().subtract(1, 'hour');
  } else {
    alteredDate = moment(slotStartDate).utc();
  }

  // console.log({ alteredDate });

  alteredDate.set({
    month: +moment(childSlotDate).utc().get('month'),
    year: +moment(childSlotDate).utc().get('year'),
    ...(rRuleEndGreater
      ? { date: +moment(childSlotDate).utc().get('date') }
      : {}),
  });
  // console.log({ alteredDate, addHour, subtractHour });
  return alteredDate;
};

const calculateDurationInMinutes = (
  {
    targetStartTime,
    targetEndTime,
  }: { targetStartTime: string; targetEndTime: string } // slot date
): number => {
  const start = moment(targetStartTime).utc();
  const end = moment(targetEndTime).utc();

  // Calculate the difference in milliseconds and convert to minutes
  const durationInMs = end.valueOf() - start.valueOf();
  const durationInMinutes = durationInMs / (1000 * 60);

  return durationInMinutes;
};

const isDateInFlowWithDST = ({
  date, //slot date
  chosenDate, // input date
  flow, // slot flow
  repetitionValue, // input flow
  timezone, // input timezone
  dbSlot, // slot rRuleEnd and duration
  grandParentFound,
  originalSlotInfo,
  targetDuration,
  slotDuration,
}: {
  date: any;
  chosenDate: string;
  flow: string;
  repetitionValue: string;
  timezone: string;
  dbSlot?: any;
  grandParentFound: any | undefined;
  originalSlotInfo?: any;
  targetDuration: number;
  slotDuration: number;
}) => {
  const slotDate = moment(date).utc();
  const targetDate = moment(chosenDate).utc();

  const endDate = dbSlot?.rRuleEnd
    ? moment(dbSlot?.rRuleEnd).utc().add(1, 'hour')
    : undefined;

  // console.log({ flow, repetitionValue, targetDuration });

  // Updated function to check if time ranges overlap
  // Now it checks if there's a true overlap (not just touching endpoints)
  const doTimeRangesOverlap = (
    start1: number,
    end1: number,
    start2: number,
    end2: number
  ) => {
    // For a true overlap, one range must start before the other ends
    // AND the other must start before the first ends
    // We use strict inequalities to avoid considering adjacent slots as overlapping
    return start1 < end2 && start2 < end1;
  };

  // Helper function to check if target time is within a slot's time range
  const isTimeWithinSlot = (slotStartTime: any, targetTime: any) => {
    // console.log({ slotStartTime, targetTime, slotDuration });
    const slotStart = moment(slotStartTime).utc();
    const slotEnd = moment(slotStartTime).utc().add(slotDuration, 'minutes');
    const target = moment(targetTime).utc();
    const targetEnd = moment(targetTime).utc().add(targetDuration, 'minutes');

    // console.log({
    //   result: doTimeRangesOverlap(
    //     slotStart.valueOf(),
    //     slotEnd.valueOf(),
    //     target.valueOf(),
    //     targetEnd.valueOf()
    //   ),
    // });

    return doTimeRangesOverlap(
      slotStart.valueOf(),
      slotEnd.valueOf(),
      target.valueOf(),
      targetEnd.valueOf()
    );
  };

  if (flow === 'no-repeat') {
    if (repetitionValue === 'no-repeat') {
      const isDateMatched =
        slotDate.date() === targetDate.date() &&
        slotDate.month() === targetDate.month() &&
        slotDate.year() === targetDate.year();

      if (isDateMatched) {
        // Check if original time arrays overlap
        const arrayMatched = isTimeRangeWithin({
          timeArray1: originalSlotInfo,
          timeArray2: dbSlot.SlotTimeInfo,
        });

        if (arrayMatched) {
          return true;
        }

        // Also check time overlap between the slot times
        if (isTimeWithinSlot(slotDate, targetDate)) {
          return true;
        }

        return false;
      } else {
        return false;
      }
    } else {
      // Handle the repetition case for no-repeat flow
      let freq;
      if (repetitionValue === 'Weekly') {
        freq = RRule.WEEKLY;
      } else if (repetitionValue === 'Yearly') {
        freq = RRule.YEARLY;
      } else if (repetitionValue === 'Monthly') {
        freq = RRule.MONTHLY;
      } else if (repetitionValue === 'Daily') {
        freq = RRule.DAILY;
      }

      const rruleSet = new RRuleSet();
      rruleSet.rrule(
        new RRule({
          freq,
          dtstart: new Date(targetDate.format()),
          byweekday:
            freq === RRule.DAILY
              ? weekdaysArrayForSummAndCal({
                  slotFullTime: dbSlot?.grandParentAddTimeStart
                    ? dbSlot.grandParentAddTimeStart
                    : dbSlot.addTimeStart,
                  currentSlotTimeStart: dbSlot.addTimeStart,
                  slotTimezone: dbSlot.timezone,
                  userTimezone: timezone,
                  eventStartDate: moment(dbSlot.addTimeStart).format(
                    'YYYY-MM-DD'
                  ),
                })
              : undefined,
          until: new Date(moment(slotDate).utc().add(1, 'day').format()),
        })
      );

      const newSlotOccurences = rruleSet
        .all()
        .map((item: any) => moment(item).utc());

      // Check each occurrence for time range overlap, not just exact match
      for (const occurrence of newSlotOccurences) {
        if (isTimeWithinSlot(slotDate, occurrence)) {
          return true;
        }
      }

      return false;
    }
  }

  // validate for rruleEnd
  const rRuleEndGreater = grandParentFound?.rRuleEnd
    ? moment(grandParentFound?.rRuleEnd).isAfter(
        moment(dbSlot?.addTimeStart).utc()
      )
    : true;

  // Handle repeated flows
  const startDate = grandParentFound
    ? getAlteredDate({
        targetDate,
        slotTimezone: dbSlot.timezone,
        slotStartDate: grandParentFound.grandParentAddTimeStart,
        childSlotDate: dbSlot.addTimeStart,
        rRuleEndGreater,
      })
    : slotDate;

  // console.log({
  //   grandParentFound,
  //   startDate,
  //   slotDate,
  //   endDate,
  //   targetDate,
  //   slotDuration,
  // });

  if (repetitionValue === 'no-repeat') {
    let freq;
    if (dbSlot.repeat === 'Weekly') {
      freq = RRule.WEEKLY;
    } else if (dbSlot.repeat === 'Yearly') {
      freq = RRule.YEARLY;
    } else if (dbSlot.repeat === 'Monthly') {
      freq = RRule.MONTHLY;
    } else if (dbSlot.repeat === 'Daily') {
      freq = RRule.DAILY;
    }

    const expectedEndDate = targetDate.clone();
    const rruleSet = new RRuleSet();
    rruleSet.rrule(
      new RRule({
        freq,
        dtstart: new Date(startDate.format()),
        byweekday:
          freq === RRule.DAILY
            ? weekdaysArrayForSummAndCal({
                slotFullTime: dbSlot?.grandParentAddTimeStart
                  ? dbSlot.grandParentAddTimeStart
                  : dbSlot.addTimeStart,
                currentSlotTimeStart: dbSlot.addTimeStart,
                slotTimezone: dbSlot.timezone,
                userTimezone: timezone,
                eventStartDate: moment(dbSlot.addTimeStart).format(
                  'YYYY-MM-DD'
                ),
              })
            : undefined,
        until: new Date(expectedEndDate.add(1, 'month').format()),
      })
    );

    const occurrences = rruleSet.all().map((item: any) => moment(item).utc());

    // console.log({ dbSlot, startDate, targetDate, occurrences });

    // Check each occurrence for time range overlap
    for (const occurrence of occurrences) {
      if (isTimeWithinSlot(occurrence, targetDate)) {
        return true;
      }
    }

    return false;
  } else {
    // Handle case where both slot and target have repetition patterns
    let freq;
    if (repetitionValue === 'Weekly') {
      freq = RRule.WEEKLY;
    } else if (repetitionValue === 'Yearly') {
      freq = RRule.YEARLY;
    } else if (repetitionValue === 'Monthly') {
      freq = RRule.MONTHLY;
    } else if (repetitionValue === 'Daily') {
      freq = RRule.DAILY;
    }

    const expectedEndDate = targetDate.clone();

    const rruleSet = new RRuleSet();
    rruleSet.rrule(
      new RRule({
        freq,
        dtstart: new Date(targetDate.format()),
        byweekday:
          freq === RRule.DAILY
            ? weekdaysArrayForSummAndCal({
                slotFullTime: dbSlot?.grandParentAddTimeStart
                  ? dbSlot.grandParentAddTimeStart
                  : dbSlot.addTimeStart,
                currentSlotTimeStart: dbSlot.addTimeStart,
                slotTimezone: dbSlot.timezone,
                userTimezone: timezone,
                eventStartDate: moment(dbSlot.addTimeStart).format(
                  'YYYY-MM-DD'
                ),
              })
            : undefined,
        until: endDate
          ? new Date(endDate.format())
          : new Date(moment(expectedEndDate).utc().add(2, 'months').format()),
      })
    );

    const newSlotOccurences = rruleSet
      .all()
      .map((item: any) => moment(item).utc());

    // console.log('newSlotOccurences', { newSlotOccurences });

    // Get occurrences of existing slot
    let existingFreq;
    if (flow === 'Weekly') {
      existingFreq = RRule.WEEKLY;
    } else if (flow === 'Yearly') {
      existingFreq = RRule.YEARLY;
    } else if (flow === 'Monthly') {
      existingFreq = RRule.MONTHLY;
    } else if (flow === 'Daily') {
      existingFreq = RRule.DAILY;
    }

    const existingRRuleSet = new RRuleSet();
    existingRRuleSet.rrule(
      new RRule({
        freq: existingFreq,
        dtstart: new Date(startDate.format()),
        byweekday:
          existingFreq === RRule.DAILY
            ? weekdaysArrayForSummAndCal({
                slotFullTime: dbSlot?.grandParentAddTimeStart
                  ? dbSlot.grandParentAddTimeStart
                  : dbSlot.addTimeStart,
                currentSlotTimeStart: dbSlot.addTimeStart,
                slotTimezone: dbSlot.timezone,
                userTimezone: timezone,
                eventStartDate: moment(dbSlot.addTimeStart).format(
                  'YYYY-MM-DD'
                ),
              })
            : undefined,
        until: endDate
          ? new Date(endDate.format())
          : new Date(moment(expectedEndDate).utc().add(2, 'months').format()),
      })
    );

    const existingSlotOccurrences = existingRRuleSet
      .all()
      .map((item: any) => moment(item).utc());

    // console.log({ existingSlotOccurrences });

    // Check for overlap between any pair of occurrences
    for (const existingOcc of existingSlotOccurrences) {
      for (const newOcc of newSlotOccurences) {
        if (isTimeWithinSlot(existingOcc, newOcc)) {
          return true;
        }
      }
    }

    return false;
  }
};

function convertTimezoneNew(
  startTime: string,
  endTime: string,
  fromTimezone: string,
  toTimezone: string,
  startDate: string,
  endDate: string
) {
  const startDateMoment = moment.tz(startDate, fromTimezone);
  const endDateMoment = moment.tz(endDate, fromTimezone);

  var diff = endDateMoment.diff(startDateMoment);

  // Calculate the middle date by adding half of the difference to the start date
  var middleDate = startDateMoment.add(diff / 2, 'milliseconds');

  const defaultDate = middleDate.format('YYYY-MM-DD');
  if (!startTime.includes('-')) startTime = `${defaultDate} ${startTime}`;
  if (!endTime.includes('-')) endTime = `${defaultDate} ${endTime}`;

  const start = moment.tz(startTime, fromTimezone).tz(toTimezone);
  const end = moment.tz(endTime, fromTimezone).tz(toTimezone);

  const result = [];

  // Check if the end time is on the next day
  if (start.format('HH:mm') > end.format('HH:mm')) {
    result.push({
      startTime: start.format('HH:mm'),
      endTime: '24:00',
      daysOfWeek: [1, 2, 3, 4, 5, 6],
    });
    result.push({
      startTime: '00:00',
      endTime: end.clone().add(1, 'day').tz(toTimezone).format('HH:mm'),
      daysOfWeek: [1, 2, 3, 4, 5, 6],
    });
  } else {
    result.push({
      startTime: start.format('HH:mm'),
      endTime: end.format('HH:mm'),
      daysOfWeek: [1, 2, 3, 4, 5, 6],
    });
  }

  return result.filter(
    (r) =>
      r.startTime !== r.endTime &&
      !(r.startTime === '00:00' && r.endTime === '24:00')
  );
}

function convertTimeToMinsInPatches(
  startTime: string,
  endTime: string,
  fromTimezone: string
) {
  const defaultDate = '2024-01-01'; // Default date
  if (!startTime.includes('-')) startTime = `${defaultDate} ${startTime}`;
  if (!endTime.includes('-')) endTime = `${defaultDate} ${endTime}`;

  const start = dayjs.tz(startTime, fromTimezone);
  const end = dayjs.tz(endTime, fromTimezone);

  const result = [];

  // Check if the end time is on the next day
  if (
    end.isBefore(start) ||
    end.format('YYYY-MM-DD') !== start.format('YYYY-MM-DD')
  ) {
    result.push({
      startTime: convertTimeToMinutes(start.format('HH:mm')),
      endTime: convertTimeToMinutes('24:00'),
    });
    result.push({
      startTime: convertTimeToMinutes('00:00'),
      endTime: convertTimeToMinutes(end.add(1, 'day').format('HH:mm')),
    });
  } else {
    result.push({
      startTime: convertTimeToMinutes(start.format('HH:mm')),
      endTime: convertTimeToMinutes(end.format('HH:mm')),
    });
  }

  return result;
}

const utcTimeToUtcMinutes = ({ date }: { date: string }) => {
  const minutes = moment(date).utc().get('minutes');
  const hours = moment(date).utc().get('hours');
  const hoursInMins = hours * 60;
  return hoursInMins + minutes;
};

const createUtcStringFromDateAndTime = ({
  timeStr,
  timezone: tz,
}: {
  timeStr: string;
  timezone: string;
}) => {
  const date1 = dayjs(timeStr);
  const splitValues = tz.split('-');
  const alteredTz: any = splitValues.length > 0 ? splitValues[0] : null;
  const date = date1.format('YYYY-MM-DD');
  const time = date1.format('HH:mm:ss');
  const dateTime = `${date} ${time}`;
  const dateTimeInTimeZone = dayjs.tz(dateTime, alteredTz);
  return dateTimeInTimeZone.format();
};

// function isTimeRangeWithin({
//   timeArray1,
//   timeArray2,
// }: {
//   timeArray1: any;
//   timeArray2: any;
// }) {
//   for (let time1 of timeArray1) {
//     for (let time2 of timeArray2) {
//       const timeOneStartTime = time1.startTime;
//       const timeOneEndTime = time1.endTime;
//       const timeTwoStartTime = time2.startTime;
//       const timeTwoEndTime = time2.endTime;
//       // const timeOneStartTime = time1.startTime;
//       // const timeOneEndTime = time1.endTime;
//       // const timeTwoStartTime = time2.startTime;
//       // const timeTwoEndTime = time2.endTime;
//       if (
//         timeOneStartTime < timeTwoEndTime &&
//         timeTwoStartTime < timeOneEndTime
//       ) {
//         return true; // Overlap detected
//       }
//     }
//   }
//   return false;
// }

function isTimeRangeWithin({
  timeArray1,
  timeArray2,
}: {
  timeArray1: any;
  timeArray2: any;
}) {
  const normalizeTimeRange = (start: number, end: number) => {
    return end >= start
      ? [[start, end]]
      : [
          [start, 1440],
          [0, end],
        ]; // Split into two ranges for cross-midnight
  };

  for (let time1 of timeArray1) {
    for (let time2 of timeArray2) {
      const timeOneRanges = normalizeTimeRange(time1.startTime, time1.endTime);
      const timeTwoRanges = normalizeTimeRange(time2.startTime, time2.endTime);

      for (let [start1, end1] of timeOneRanges) {
        for (let [start2, end2] of timeTwoRanges) {
          if (start1 < end2 && start2 < end1) {
            return true; // Overlap detected
          }
        }
      }
    }
  }
  return false;
}

function findNextSameDayOfWeekWithRRule(
  addDate: any,
  endDate: any,
  repeat: any
) {
  let modifiedEndDate = new Date(endDate);
  // Add 2 days to the endDate

  let rule;
  if (repeat === 'Monthly') {
    modifiedEndDate.setDate(modifiedEndDate.getMonth() + 1);
    rule = new RRule({
      freq: RRule.MONTHLY,
      dtstart: new Date(addDate),
      interval: 1,
      until: new Date(modifiedEndDate),
    });
  } else if (repeat === 'Weekly') {
    modifiedEndDate.setDate(modifiedEndDate.getDate() + 8);
    rule = new RRule({
      freq: RRule.WEEKLY,
      dtstart: new Date(addDate),
      interval: 1,
      until: new Date(modifiedEndDate),
    });
  } else if (repeat === 'Daily') {
    modifiedEndDate.setDate(modifiedEndDate.getDate() + 2);
    rule = new RRule({
      freq: RRule.DAILY,
      dtstart: new Date(addDate),
      interval: 1,
      until: new Date(modifiedEndDate),
    });
  } else if (repeat === 'Yearly') {
    modifiedEndDate.setDate(modifiedEndDate.getFullYear() + 2);
    rule = new RRule({
      freq: RRule.YEARLY,
      dtstart: new Date(addDate),
      interval: 1,
      until: new Date(modifiedEndDate),
    });
  }

  const allOccurrences = rule && rule.all();
  const endDateObj = new Date(endDate);

  const nextOccurrence =
    allOccurrences && allOccurrences.find((date) => date > endDateObj);

  return nextOccurrence ? nextOccurrence?.toISOString() : null;
}

function findNextSameRRule(addDate: any, endDate: any, repeat: any) {
  let modifiedEndDate = dayjs(endDate);
  let until;
  const rruleSet = new RRuleSet();
  let freq;
  if (repeat === 'Daily') {
    until = new Date(modifiedEndDate.add(2, 'day').toISOString());
    freq = RRule.DAILY;
  } else if (repeat === 'Weekly') {
    freq = RRule.WEEKLY;
    until = new Date(modifiedEndDate.add(2, 'week').toISOString());
  } else if (repeat === 'Monthly') {
    until = new Date(modifiedEndDate.add(2, 'month').toISOString());
    freq = RRule.MONTHLY;
  } else if (repeat === 'Yearly') {
    until = new Date(modifiedEndDate.add(2, 'year').toISOString());
    freq = RRule.YEARLY;
  }

  const weekdays = [RRule.MO, RRule.TU, RRule.WE, RRule.TH, RRule.FR, RRule.SA];
  // Add a rule to repeat
  rruleSet.rrule(
    new RRule({
      freq,
      dtstart: new Date(addDate),
      byweekday: freq === RRule.DAILY ? weekdays : undefined,
      until,
    })
  );

  const allOccurrences = rruleSet.between(
    new Date(moment(addDate).utc().startOf('day').toISOString()),
    new Date(moment(until).utc().endOf('day').toISOString())
  );

  const endDateObj = new Date(endDate);
  // const newDateO: any =
  //   allOccurrences &&
  //   allOccurrences?.length > 0 &&
  //   moment(allOccurrences[allOccurrences.length - 2]).utc();
  const nextOccurrence =
    allOccurrences && allOccurrences.find((date) => date >= endDateObj);
  // let newDate;
  // if (nextOccurrence && repeat === 'Daily') {
  //   newDate = new Date(nextOccurrence);
  // } else if (
  //   (nextOccurrence && repeat === 'Monthly') ||
  //   (nextOccurrence && repeat === 'Yearly') ||
  //   (nextOccurrence && repeat === 'Weekly')
  // ) {
  //   newDate = new Date(newDateO);
  // }
  return nextOccurrence ? nextOccurrence?.toISOString() : null;
  // return addDate;
}

function findNextOccurrence(startDate: any, frequency: any) {
  // Define the rule
  let rrule = new RRule({
    freq: frequency,
    dtstart: new Date(startDate),
    interval: 1,
    count: 2, // Get two instances to find the next occurrence
  });

  // Get occurrences and return the second one (which is the next occurrence)
  let occurrences = rrule.all();
  return occurrences.length > 1 ? occurrences[1] : null;
}

function filterOccurrences(
  occurrenceDate: any,
  frequency: any,
  occurrenceArray: any
) {
  // Define the rule
  let rrule = new RRule({
    freq: frequency,
    dtstart: new Date(occurrenceDate),
    until: new Date(occurrenceArray[occurrenceArray.length - 1]), // Set the end date as the last date in the array
  });

  // Generate occurrences based on the rule
  let generatedOccurrences = rrule.all();

  // Filter the occurrence array to keep only those dates that are in the generated occurrences
  return occurrenceArray.filter((date: any) =>
    generatedOccurrences.some(
      (generatedDate) => generatedDate.getTime() === new Date(date).getTime()
    )
  );
}

function setMidnight(date: any) {
  // Ensure the date is a JavaScript Date object
  if (!(date instanceof Date)) {
    throw new Error('Input is not a valid Date object');
  }

  // Set the time component to midnight (00:00:00.000)
  date.setHours(0, 0, 0, 0);

  return date;
}

function setTimeToDate(previousDate: any, currentDate: any) {
  // Get the time (hours, minutes, seconds, milliseconds) from previousDate\
  const prevDate = new Date(previousDate);
  const currDate = new Date(currentDate);
  const hours = prevDate.getUTCHours();
  const minutes = prevDate.getUTCMinutes();
  const seconds = prevDate.getUTCSeconds();
  const milliseconds = prevDate.getUTCMilliseconds();

  // Set the time component to currentDate using UTC methods
  currDate.setUTCHours(hours, minutes, seconds, milliseconds);

  return currDate;
}

export function weekdaysArrayForSummAndCal({
  slotFullTime,
  slotTimezone,
  userTimezone,
  eventStartDate,
  currentSlotTimeStart,
}: {
  slotFullTime: any;
  slotTimezone: any;
  userTimezone: any;
  eventStartDate: any;
  currentSlotTimeStart: any;
}) {
  const isSlotCreatedOnDST = moment.tz(slotFullTime, slotTimezone).isDST();
  const isEventStartedOnDST = moment.tz(eventStartDate, slotTimezone).isDST();
  const utcDate = moment(slotFullTime)
    .utc()
    .add(isSlotCreatedOnDST && !isEventStartedOnDST ? 1 : 0, 'hour')
    // .subtract(!isSlotCreatedOnDST && isEventStartedOnDST ? 1 : 0, 'hour')
    .format('YYYY-MM-DD');

  const demandedDate = moment(slotFullTime)
    .utc()
    .tz(userTimezone)
    .add(isSlotCreatedOnDST && !isEventStartedOnDST ? 1 : 0, 'hour')
    // .subtract(!isSlotCreatedOnDST && isEventStartedOnDST ? 1 : 0, 'hour')
    .format('YYYY-MM-DD');

  const slotTimezoneDate = moment(slotFullTime)
    .utc()
    .tz(slotTimezone)
    .add(isSlotCreatedOnDST && !isEventStartedOnDST ? 1 : 0, 'hour')
    // .subtract(!isSlotCreatedOnDST && isEventStartedOnDST ? 1 : 0, 'hour')
    .format('YYYY-MM-DD');

  // for one case (when slot is on !dst but getting on dst and slot utc date and tz converted date is not same)
  const slotCreatedDateInTz = moment(currentSlotTimeStart)
    .utc()
    .tz(slotTimezone)
    .get('date');
  const slotCreatedDateInUtc = moment(currentSlotTimeStart).utc().get('date');

  // console.log({
  //   slotCreatedDateInUtc,
  //   currentSlotTimeStart,
  //   slotCreatedDateInTz,
  // });
  if (
    (demandedDate === utcDate && demandedDate < slotTimezoneDate) ||
    (demandedDate === slotTimezoneDate && demandedDate > utcDate) ||
    (!isSlotCreatedOnDST &&
      isEventStartedOnDST &&
      slotCreatedDateInTz !== slotCreatedDateInUtc)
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
  } else if (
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
function weekdaysArray({
  slotFullTime,
  slotTimezone,
  userTimezone,
}: {
  slotFullTime: any;
  slotTimezone: any;
  userTimezone: any;
}) {
  const utcDate = moment(slotFullTime).utc().format('YYYY-MM-DD');

  const demandedDate = moment(slotFullTime)
    .utc()
    .tz(userTimezone)
    .format('YYYY-MM-DD');

  const slotTimezoneDate = moment(slotFullTime)
    .utc()
    .tz(slotTimezone)
    .format('YYYY-MM-DD');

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
  } else if (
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

function findPreviousOccurrence(endDate: any, frequency: any) {
  // Convert endDate to a moment object in UTC
  let endMoment = moment.utc(endDate);

  // Calculate an assumedStartDate far enough back to include at least one previous occurrence
  let assumedStartMoment = endMoment.clone(); // Clone to not mutate the original endMoment
  switch (frequency) {
    case RRule.DAILY:
      assumedStartMoment.subtract(2, 'days');
      break;
    case RRule.WEEKLY:
      assumedStartMoment.subtract(2, 'weeks');
      break;
    case RRule.MONTHLY:
      assumedStartMoment.subtract(2, 'months');
      break;
    case RRule.YEARLY:
      assumedStartMoment.subtract(2, 'years');
      break;
    // Add cases for other frequencies if needed
  }

  // Define the RRule
  let rrule = new RRule({
    freq: frequency,
    dtstart: assumedStartMoment.toDate(),
    until: endMoment.toDate(),
    interval: 1,
  });

  // Get occurrences
  let occurrences = rrule.all();

  // Return the occurrence just before the endDate, if exists, converting it back to a moment object in UTC
  return occurrences.length > 0
    ? moment.utc(occurrences[occurrences.length - 2]).format()
    : null;
}

const findGreatestDate = (dateArray: any[]) => {
  // Filter to include objects based on your criteria
  const filterRepeatedSlot = dateArray?.filter(
    (repeatSlot: any) => repeatSlot.repeat !== 'no-repeat'
  );

  if (filterRepeatedSlot.length === 0) {
    return null; // or a default value or throw an error depending on your needs
  }

  // Initialize maxDateObj with the first object
  let maxDateObj = filterRepeatedSlot[0];
  filterRepeatedSlot.forEach((obj: any) => {
    if (moment(obj.addDate).utc().isAfter(maxDateObj.addDate)) {
      maxDateObj = obj;
    }
  });

  return maxDateObj;
};

function paginate(array: any, skip: number, take: number) {
  const startIndex = skip;
  const endIndex = skip + take;
  return array?.slice(startIndex, endIndex);
}

function findOccurrences(slot: any, endDate: any, repeat: any, timezone: any) {
  // Create an RRuleSet
  const rruleSet = new RRuleSet();
  let freq;
  if (repeat === 'Weekly') {
    freq = RRule.WEEKLY;
  } else if (slot?.repeat === 'Yearly') {
    freq = RRule.YEARLY;
  } else if (slot?.repeat === 'Monthly') {
    freq = RRule.MONTHLY;
  } else if (slot?.repeat === 'Daily') {
    freq = RRule.DAILY;
  }

  // Add a rule to repeat
  rruleSet.rrule(
    new RRule({
      freq,
      dtstart: new Date(slot?.addTimeStart),
      byweekday:
        freq === RRule.DAILY
          ? weekdaysArray({
              slotFullTime: slot.addTimeStart,
              slotTimezone: slot.timezone,
              userTimezone: timezone,
            })
          : undefined,
      until: new Date(slot?.rRuleEnd || endDate),
    })
  );

  if (slot?.Children?.length !== 0) {
    const excludeDates = slot?.Children?.map(
      (child: any) => child?.addTimeStart
    );

    excludeDates?.forEach((date: string) => {
      rruleSet?.exdate(new Date(date));
    });
  }

  // Calculate occurrences
  const occurrences = rruleSet
    .all()
    .map((date) => {
      if (moment(date).tz(timezone).utc().format() >= endDate) {
        return moment(date).tz(timezone).format();
      }

      return null;
    })
    .filter((o: string | null) => o !== null);

  const nextOccurrence =
    occurrences && occurrences.find((date: any) => date >= endDate);

  return nextOccurrence ? nextOccurrence : null;
}

const addSlotIfEntryUniqueForTransfer = ({
  slot,
  uniqueCombinationsSet,
  result,
  slotToShow,
}: {
  slot: any;
  uniqueCombinationsSet: any;
  result: any;
  slotToShow: any;
}) => {
  const teacher = slot?.User?.find(
    (u: any) => u.role === UserRole.TEACHER
  )?.Teacher;
  const student = slot?.User?.find(
    (u: any) => u.role === UserRole.STUDENT
  )?.Student;
  const courseId = slot?.Course?.id;
  const slotType = slot?.slotType;
  // check whether this slot is already added or not
  if (teacher && student && courseId) {
    const uniqueKey = `${courseId}-${teacher.id}-${student.id}-${slotType}`;
    if (!uniqueCombinationsSet.has(uniqueKey)) {
      // console.log(slot);
      uniqueCombinationsSet.add(uniqueKey);
      result.push({ ...slotToShow, setKey: uniqueKey, linkedSlots: [] });
    } else {
      // find its element in result array to include this new slot under that
      const slotExistedIndex = result.findIndex(
        (slot: any) => slot.setKey === uniqueKey
      );

      if (slotExistedIndex !== -1) {
        const existing = result[slotExistedIndex];
        // the row runs until the last of its classes ends (no end = still
        // running). This used to copy the end of the class just added onto
        // the first row, so a class that was ended by an edit (and continues
        // in its child class) gave the row a past end date and the modal
        // hid the student.
        const ends = [existing.rRuleEnd, slotToShow.rRuleEnd];
        const rRuleEnd = ends.some((end) => !end)
          ? null
          : moment(ends[0]).isAfter(ends[1])
          ? ends[0]
          : ends[1];
        // a class is linked once, and not to its own row
        const alreadyLinked =
          existing.id === slotToShow.id ||
          existing.linkedSlots.some((l: any) => l.id === slotToShow.id);
        result[slotExistedIndex] = {
          ...existing,
          rRuleEnd,
          linkedSlots: alreadyLinked
            ? existing.linkedSlots
            : [...existing.linkedSlots, { id: slotToShow.id }],
        };
      }
    }
  }
};

function formatSlotTime(slot: any) {
  const formattedStart = moment(slot?.addTimeStart)
    .tz(slot.timezone)
    .format('ddd DD MMM h:mm A');
  const formattedEnd = moment(slot?.addTimeEnd)
    .tz(slot?.timezone)
    .format('h:mm A');
  return `${formattedStart} - ${formattedEnd}`;
}
// ***************
function formatLessonTimeFormate(slot: any, timezone: any) {
  const formattedStart = moment(slot?.startDate).tz(timezone).format('ddd'); // Day part (e.g., Tue, Wed)

  const formattedTime = `${moment(slot?.startDate)
    .tz(timezone)
    .format('h:mm A')} - ${moment(slot?.endDate)
    .tz(timezone)
    .format('h:mm A')}`; // Time range part

  return { day: formattedStart, time: formattedTime };
}

// Assuming you have multiple slots
function formatSlotsDayAnTime(slots: any[], timezone: any) {
  return slots?.map((slot) => formatLessonTimeFormate(slot, timezone));
}

// Example usage:

const lessonsDateFormater = (startDateArray: any, endDateArray: any) => {
  const flattenedLessonsNumber = startDateArray.flat();
  const flattenedLessonsEndDate = endDateArray.flat();

  // Sort both arrays in ascending order
  flattenedLessonsNumber.sort();
  flattenedLessonsEndDate.sort();

  // Create an array of pairs (start date, end date)
  const lessonPairs = flattenedLessonsNumber.map(
    (startDate: any, index: any) => {
      return {
        startDate,
        endDate: flattenedLessonsEndDate[index],
      };
    }
  );
  return lessonPairs;
};

const getNextClosestDay = (slots: { day: string; time: string }[]) => {
  // Map days to index (e.g., Sun = 0, Mon = 1, ..., Sat = 6)
  const dayMap: any = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  // Get the current day index (0-6)
  const todayIndex = new Date().getDay();

  // Function to find the index for each day in slots
  const findNextDayIndex = (slotDay: string) => {
    const dayIndex = dayMap[slotDay];
    if (dayIndex >= todayIndex) {
      return dayIndex - todayIndex; // Days ahead or today
    } else {
      return dayIndex + (7 - todayIndex); // Days behind, wrapping around the week
    }
  };

  // Sort slots based on the closest day
  const sortedSlots = slots.sort(
    (a, b) => findNextDayIndex(a.day) - findNextDayIndex(b.day)
  );

  // Return the next closest day
  return sortedSlots[0];
};

const CalculateMilliseconds = (date: any) => {
  const targetDate = moment.utc(date);
  const now = moment();
  const remainingMilliseconds = targetDate.diff(now);
  return remainingMilliseconds;
};

const getUsersData = async ({ users }: { users: any }) => {
  const userIds = users.map((u: any) => u.id);
  const usersData = await db.user.findMany({
    where: {
      id: {
        in: userIds,
      },
    },
    select: {
      role: true,
      Teacher: {
        select: { id: true },
      },
      Student: {
        select: { id: true },
      },
    },
  });

  const teacher: any = usersData.find((u: any) => u.role === UserRole.TEACHER);
  const student: any = usersData.find((u: any) => u.role === UserRole.STUDENT);

  return { teacher, student };
};

const generateRRuleForSlot = ({
  slot,
  startTime,
  endTime,
  userTimezone,
  eventStartDate,
}: any) => {
  // Determine the frequency of the rule (daily, weekly, etc.)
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

  const rruleSet = new RRuleSet();
  rruleSet.rrule(
    new RRule({
      freq,
      dtstart: new Date(startTime), // Set the start time for the rule
      byweekday:
        freq === RRule.DAILY
          ? weekdaysArrayForSummAndCal({
              // slotFullTime: slot.addTimeStart,
              slotFullTime: slot?.grandParentAddTimeStart
                ? slot.grandParentAddTimeStart
                : slot.addTimeStart,
              currentSlotTimeStart: startTime,
              slotTimezone: slot.timezone,
              userTimezone,
              eventStartDate,
            })
          : undefined,
      until: endTime ? new Date(endTime) : undefined, // Set the end time
    })
  );

  // Handle excluding child dates, if any
  if (slot?.Children?.length !== 0) {
    const excludeDates = slot?.Children?.map(
      (child: any) => child.addTimeStart
    );
    excludeDates?.forEach((date: any) => {
      rruleSet.exdate(new Date(date));
    });
  }

  // console.log({ rrule: rruleSet.toString() });

  return { rruleSetString: rruleSet.toString(), rruleSet };
};

const dateArray = ({ startDate, endDate }: any) => {
  const dates = [];

  // Set both dates to the start of the day to ensure we capture all dates
  let date = startDate.clone().startOf('day');
  const endDay = endDate.clone().startOf('day');

  // Loop through dates from startDate to endDate, inclusive
  while (date.isSameOrBefore(endDay)) {
    dates.push(date.format('YYYY-MM-DD'));
    date.add(1, 'days');
  }

  return dates;
};

// show whether dst applied on each date
const getHourAdjustments = ({
  dateArray,
  slotTimezone,
  slotStartDate,
}: any) => {
  const adjustments = [];
  const isSlotCreatedOnDST = moment.tz(slotStartDate, slotTimezone).isDST();
  // Loop through the date array and check DST
  for (const date of dateArray) {
    const isDST = moment.tz(date, slotTimezone).isDST();
    let addHour = false;
    let subtractHour = false;
    if (!isSlotCreatedOnDST) {
      if (isDST) {
        addHour = false;
        subtractHour = true;
      } else {
        addHour = false;
        subtractHour = false;
      }
    } else {
      addHour = !isDST;
    }

    // Add adjustment with addHour flag (invert DST)
    adjustments.push({ date, addHour, subtractHour });
  }

  return adjustments;
};

const adjustedOccurrences = ({
  dateArray,
  slotTimezone,
  slotStartDate,
  lastDateInArray,
  grandParentAddTimeStart,
  until,
}: any) => {
  // console.log({ grandParentAddTimeStart });
  const adjustedOccurrences = [];
  const isSlotCreatedOnDST = moment
    .tz(grandParentAddTimeStart || slotStartDate, slotTimezone)
    // .tz(slotStartDate, slotTimezone)
    .isDST();
  // Loop through the date array and check DST
  for (const date of dateArray) {
    const isBeforeOrSame = moment(date)
      .utc()
      .isSameOrBefore(moment(until).utc());
    // .isSameOrBefore(moment(lastDateInArray).utc().endOf('day'));
    if (isBeforeOrSame) {
      const isDST = moment.tz(date, slotTimezone).isDST();
      let addHour = false;
      let subtractHour = false;
      if (!isSlotCreatedOnDST) {
        if (isDST) {
          addHour = false;
          subtractHour = true;
        } else {
          addHour = false;
          subtractHour = false;
        }
      } else {
        addHour = !isDST;
      }
      let newDate = date;
      // Adjust start and end times based on the adjustment type
      if (addHour) {
        newDate = moment(date).utc().add(1, 'hour');
      } else if (subtractHour) {
        newDate = moment(date).utc().subtract(1, 'hour');
      } else {
        newDate = moment(date).utc();
      }

      // Add adjustment with addHour flag (invert DST)
      adjustedOccurrences.push(newDate);
    }
  }

  return adjustedOccurrences;
};

const timeWrtParentSlot = ({
  addTimeStart,
  eventDate,
  slotTimezone,
}: {
  addTimeStart: any;
  eventDate: any;
  slotTimezone: string;
}) => {
  const orgDate = moment(addTimeStart).utc();
  const eventOrgDate = moment(eventDate).tz(slotTimezone);

  // convert addTimeStart to slot's timezone
  return moment(addTimeStart)
    .tz(slotTimezone)
    .set({
      date: eventOrgDate.date(),
      month: eventOrgDate.month(),
      year: eventOrgDate.year(),
    })
    .utc()
    .set({
      hours: orgDate.hours(),
      minutes: orgDate.minutes(),
      seconds: orgDate.seconds(),
    })
    .format();
};

// Function to find a matching occurrence in the dates array
function findMatchingDate({
  datesArray,
  slotStartDate,
  frequency,
  slotTimezone,
  userTimezone,
  eventStartDate,
  adjustmentType,
  addTimeEnd,
  grandParentAddTimeStart,
}: any) {
  // Convert datesArray to Date objects for comparison
  const dateObjects = datesArray.map((date: any) => {
    return moment(date)
      .utc()
      .startOf('day')
      .set({
        date: Number(date.split('-')[2]),
        month: Number(date.split('-')[1] - 1),
        year: Number(date.split('-')[0]),
      })
      .format();
  });

  let freq;
  if (frequency === 'Weekly') {
    freq = RRule.WEEKLY;
  } else if (frequency === 'Yearly') {
    freq = RRule.YEARLY;
  } else if (frequency === 'Monthly') {
    freq = RRule.MONTHLY;
  } else if (frequency === 'Daily') {
    freq = RRule.DAILY;
  }

  const lastDateInArray = moment(dateObjects[dateObjects.length - 1]).utc();
  const nextDay = moment(dateObjects[dateObjects.length - 1])
    .utc()
    .add(1, 'day');
  // check next day is DST
  const isNextDayDST = moment.tz(nextDay, slotTimezone).isDST();
  const isLastDateDST = moment.tz(lastDateInArray, slotTimezone).isDST();

  // // we don't need to subtract day from africa/cairo (egypt) because DST changes on mid-week instead of week ends
  // if (slotTimezone !== 'Africa/Cairo') {
  //   if ((isLastDateDST && !isNextDayDST) || (!isLastDateDST && isNextDayDST)) {
  //     lastDateInArray.subtract(1, 'day');
  //   }
  // }

  const timezonesToSkip = ['Africa/Cairo', 'Australia/Sydney'];

if (!timezonesToSkip.includes(slotTimezone)) {
  if ((isLastDateDST && !isNextDayDST) || (!isLastDateDST && isNextDayDST)) {
    lastDateInArray.subtract(1, 'day');
  }
}
  const start = moment.utc(slotStartDate);
  const end = moment.utc(addTimeEnd);
  const differenceInMinutes = end.diff(start, 'minutes');

  // until use case scenario
  // convert until to user tz then find whether still it lies on this last date or not
  const until = moment(slotStartDate)
    .utc()
    .set({
      date: lastDateInArray.date(),
      month: lastDateInArray.month(),
      year: lastDateInArray.year(),
    })
    .add(differenceInMinutes, 'minutes');

  const convertedUntilToUserTz = moment(until.format()).tz(userTimezone);
  if (convertedUntilToUserTz.date() < until.date()) {
    until.add(1, 'day'); // we have to add day because in calendar it is 27 but after converting we are getting 26, but we have to show slot on 27 so we need its next day date
  }

  // console.log({
  //   convertedUntilToUserTz,
  //   until,
  //   differenceInMinutes,
  //   slotStartDate,
  // });

  // Create the rule with the given start date, frequency, and end date
  const rule = new RRule({
    freq, // Use RRule.DAILY, RRule.WEEKLY, etc. based on the slot frequency
    dtstart: new Date(slotStartDate),
    until: until.toDate(),
    // until: moment(addTimeEnd)
    //   .utc()
    //   .set({
    //     date: lastDateInArray.date(),
    //     month: lastDateInArray.month(),
    //     year: lastDateInArray.year(),
    //   })
    //   .toDate(),
  });

  // Generate occurrences and check if any match the datesArray
  const occurrences = rule.all();
  // console.log({ occurrences });

  // get occurrences according to dst shift and shift back
  const adjOccurrences = adjustedOccurrences({
    dateArray: occurrences,
    slotTimezone,
    grandParentAddTimeStart,
    slotStartDate,
    lastDateInArray,
    until,
  });
  // console.log({ adjOccurrences });

  for (const adjOccurrence of adjOccurrences) {
    const matchingDate = dateObjects.find(
      (dateObj: any) =>
        moment(dateObj).format('YYYY-MM-DD') ===
        moment(adjOccurrence).tz(userTimezone).format('YYYY-MM-DD')
    );

    // console.log({ matchingDate });
    if (matchingDate) {
      let lastOcc = moment(until).utc();
      // let lastOcc = moment(slotStartDate)
      //   .utc()
      //   .set({
      //     date: lastDateInArray.date(),
      //     month: lastDateInArray.month(),
      //     year: lastDateInArray.year(),
      //   })
      //   .add(differenceInMinutes, 'minutes');

      if (adjustmentType === 'addHour') {
        lastOcc.add(1, 'hour');
      } else if (adjustmentType === 'subtractHour') {
        lastOcc.subtract(1, 'hour');
      }

      return {
        firstOcc: moment(adjOccurrence).utc(),
        lastOcc,
      }; // Return the matching date if found
    }
  }

  return { firstOcc: null, lastOcc: null }; // No match found
}

const generateRule = ({
  adjustmentGroup,
  adjustmentType,
  rules,
  addTimeStart,
  addTimeEnd,
  slot,
  endDate,
  userTimezone,
  timezone,
  slotFreq,
}: any) => {
  const groupDates = adjustmentGroup?.map((item: any) => item?.date);
  const { firstOcc, lastOcc }: any =
    groupDates?.length > 0
      ? findMatchingDate({
          datesArray: groupDates,
          grandParentAddTimeStart: slot?.grandParentAddTimeStart || undefined,
          slotStartDate: addTimeStart,
          frequency: slotFreq,
          slotTimezone: slot.timezone,
          userTimezone,
          eventStartDate: groupDates[0],
          adjustmentType,
          addTimeEnd,
        })
      : { firstOcc: null, lastOcc: null };

  // console.log({ firstOcc, lastOcc });

  if (adjustmentGroup?.length > 0 && firstOcc && lastOcc) {
    let endTime = lastOcc;

    if (slot?.rRuleEnd && moment(slot?.rRuleEnd).utc().isBefore(lastOcc)) {
      if (adjustmentType === 'addHour') {
        endTime = moment(slot.rRuleEnd).utc().add(1, 'hour');
      } else if (adjustmentType === 'subtractHour') {
        endTime = moment(slot.rRuleEnd).utc().subtract(1, 'hour');
      } else {
        endTime = moment(slot.rRuleEnd).utc();
      }
    }

    // console.log({ startTime: firstOcc, endTime });

    const { rruleSetString, rruleSet } = generateRRuleForSlot({
      slot,
      startTime: firstOcc,
      endTime,
      userTimezone,
      eventStartDate: adjustmentGroup[0].date,
      // eventStartDate: newStartTime,
    });

    rules.push({ rrule: rruleSetString, rruleSet });
  }
};

const convertSlotTimes = ({ slot, userTimezone, startDate, endDate }: any) => {
  const { addTimeStart, addTimeEnd, timezone, repeat: slotFreq } = slot;

  const datesInList = dateArray({
    startDate: moment(startDate).utc().tz(userTimezone),
    endDate: moment(endDate).utc().tz(userTimezone),
  });

  const hourAdjustments = getHourAdjustments({
    dateArray: datesInList,
    slotTimezone: timezone,
    slotStartDate: slot?.grandParentSlot
      ? slot?.grandParentAddTimeStart
      : addTimeStart,
  });

  // console.log('hourAdjustments ===>>>', { hourAdjustments });

  // Sort the hourAdjustments by date in ascending order
  hourAdjustments.sort((a, b) => {
    return moment(a.date).diff(moment(b.date));
  });

  // Divide into three possible scenarios
  const noAdjustment = hourAdjustments.filter(
    (item) => !item.addHour && !item.subtractHour
  );
  const addHourGroup = hourAdjustments.filter(
    (item) => item.addHour && !item.subtractHour
  );
  const subtractHourGroup = hourAdjustments.filter(
    (item) => !item.addHour && item.subtractHour
  );

  const rules: any = [];

  // console.log({ noAdjustment, addHourGroup, subtractHourGroup });

  // Generate RRules for each group
  generateRule({
    adjustmentGroup: noAdjustment,
    adjustmentType: 'noAdjustment',
    rules,
    addTimeStart,
    addTimeEnd,
    slot,
    endDate,
    userTimezone,
    timezone,
    slotFreq,
  });
  generateRule({
    adjustmentGroup: addHourGroup,
    adjustmentType: 'addHour',
    rules,
    addTimeStart,
    addTimeEnd,
    userTimezone,
    slot,
    endDate,
    timezone,
    slotFreq,
  });
  generateRule({
    adjustmentGroup: subtractHourGroup,
    adjustmentType: 'subtractHour',
    rules,
    addTimeStart,
    addTimeEnd,
    slot,
    userTimezone,
    endDate,
    timezone,
    slotFreq,
  });

  return rules;
};

async function findRootSlotFor(slotId: any) {
  // Uses the same recursive query pattern you’re using now.
  // We keep it as close as possible so behavior matches your current code.
  const result: any = await db.$queryRawUnsafe(`
    WITH RECURSIVE parent AS (
        SELECT s.*
        FROM "Slot" s
        WHERE s.id = ${slotId}
        UNION ALL
        SELECT p.*
        FROM "Slot" p
        INNER JOIN parent c ON p.id = c."parentId"
        WHERE c."parentId" IS NOT NULL
    )
    SELECT *
    FROM parent
    ORDER BY id ASC
    LIMIT 1;
  `);

  if (!result || result?.length === 0) {
    return null;
  }

  // This is your "grandParent"/root slot according to the existing logic
  return result[0];
}

export {
  convertSlotTimes,
  getUsersData,
  getNextClosestDay,
  CalculateMilliseconds,
  formatLessonTimeFormate,
  formatSlotsDayAnTime,
  lessonsDateFormater,
  paginate,
  mergeDate,
  durationHandler,
  addSlotIfEntryUniqueForTransfer,
  slotsFromTo,
  shiftTime,
  firstNameLastName,
  sendingFirstLastName,
  extractTimeAndConvertToMins,
  convertMinutesToHours,
  isDateInFlow,
  createUtcStringFromDateAndTime,
  convertTimezoneNew,
  convertTimeToMinsInPatches,
  isTimeRangeWithin,
  findNextSameDayOfWeekWithRRule,
  findNextOccurrence,
  filterOccurrences,
  setMidnight,
  setTimeToDate,
  mergeDate2,
  findNextSameRRule,
  weekdaysArray,
  mergeDateWithTimezone,
  findPreviousOccurrence,
  findGreatestDate,
  findOccurrences,
  firstNameLastNameConvert,
  isSlotLieInSETime,
  formatSlotTime,
  isDateInFlowWithDST,
  utcTimeToUtcMinutes,
  findRootSlotFor,
  calculateDurationInMinutes,
};
