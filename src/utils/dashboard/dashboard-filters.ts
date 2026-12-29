import dayjs from 'dayjs';
import { RRule, RRuleSet } from 'rrule';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import moment from 'moment-timezone';
import { FilterTotalStats } from './dashboard.interface';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(customParseFormat);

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
    const format = 'h:mm A'; // Format of the input time strings

    const parseTime = (time: any) => dayjs(time, format);
    // eslint-disable-next-line prefer-const
    let [start1, end1] = time1.split(' - ').map(parseTime);
    // eslint-disable-next-line prefer-const
    let [start2, end2] = time2.split(' - ').map(parseTime);

    // Adjust if end time is on the next day
    if (end1.isBefore(start1)) {
      end1 = end1.add(1, 'day');
    }
    if (end2.isBefore(start2)) {
      end2 = end2.add(1, 'day');
    }

    // Check for overlap
    return start2.isBefore(end1) && start1.isBefore(end2);
  }
  return false;
}

function convertTo24HourFormat(time: any) {
  // Split the time by space to separate the time and the period (AM/PM)
  const [timePart, period] = time.split(' ');
  // eslint-disable-next-line prefer-const
  let [hours, minutes] = timePart.split(':');

  // Convert hours to number to perform calculations
  hours = parseInt(hours, 10);

  // Adjust hours based on AM/PM
  if (period === 'PM' && hours < 12) {
    hours += 12;
  } else if (period === 'AM' && hours === 12) {
    hours = 0;
  }

  // Return the time in 24-hour format
  return `${hours.toString().padStart(2, '0')}:${minutes}`;
}

function compareStartTimes(time1: any, time2: any) {
  // Convert both times to 'Date' objects for today
  const date1 = new Date(`1970-01-01T${convertTo24HourFormat(time1)}Z`);
  const date2 = new Date(`1970-01-01T${convertTo24HourFormat(time2)}Z`);

  // Compare the 'Date' objects
  if (date1 >= date2) {
    return true;
  }
  return false;
}

function compareEndTimes(time1: any, time2: any) {
  // Convert both times to 'Date' objects for today
  const date1 = new Date(`1970-01-01T${convertTo24HourFormat(time1)}Z`);
  const date2 = new Date(`1970-01-01T${convertTo24HourFormat(time2)}Z`);

  // Compare the 'Date' objects
  if (date1 <= date2) {
    return true;
  }
  return false;
}

const isSlotWithinTimeRanges = ({
  slotStart,
  slotEnd,
  multipleTimeRows,
  selectedTimezone,
  day,
}: any) =>
  multipleTimeRows.some((timeRow: any) => {
    // Extract time in 'HH:mm' format
    let isStartSameOrAfter = true;
    let isEndSameOrBefore = true;
    let dayWise = true;
    if (Array.isArray(timeRow?.time) && timeRow?.time[0] !== null) {
      for (let i = 0; i < timeRow.time.length; i++) {
        const time = timeRow.time[i];
        const format = 'hh:mm A';
        const rangeStartTime =
          time && moment(time[0]).tz(selectedTimezone).format(format);
        const rangeEndTime =
          time && moment(time[1]).tz(selectedTimezone).format(format);

        const slotStartTime = moment(slotStart)
          .tz(selectedTimezone)
          .format(format);
        let slotEndTime = moment(slotEnd).tz(selectedTimezone).format(format);

        if (slotEndTime === '12:00 AM') {
          slotEndTime = '11:59 PM';
        }

        // Compare times
        isStartSameOrAfter = compareStartTimes(slotStartTime, rangeStartTime);
        isEndSameOrBefore = compareEndTimes(slotEndTime, rangeEndTime);

        // Break out of loop if both conditions are true
        if (isStartSameOrAfter && isEndSameOrBefore) {
          break;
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
      slotTypes?.includes(item?.slot)
    );
  }

  if (statuses && statuses.length !== 0) {
    filteredSlots = filteredSlots?.filter((item: any) =>
      statuses?.includes(item?.status)
    );
  }

  return filteredSlots;
};

const populateStats = ({
  stats,
  combinedSlots,
  filterTotalStats,
}: {
  stats: any;
  combinedSlots: any;
  filterTotalStats: FilterTotalStats[];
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
    const statusKey = status.toLowerCase();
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
      if (status === 'scheduled') schedulingTotal += count;
      else if (status === 'complete') completeTotal += count;
      else if (status === 'teacher_no_show') teacherNSTotal += count;
      else if (status === 'student_no_show') studentNSTotal += count;
      else if (status === 'incomplete') incompleteTotal += count;
      else if (status === 'unavailable') unavailableTotal += count;
      else if (status === 'free') freeTotal += count;
      else if (status === 'ramadan_break') ramadan_breakTotal += count;
      else if (status === 'ramadan_off') ramadan_offTotal += count;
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
      0
    );

    return {
      key: currentId++,
      sessionType: stat.sessionType,
      ...sessionCounts,
      total,
      ...(stat.sessionType === 'TOTAL'
        ? {
            scheduled: schedulingTotal,
            complete: completeTotal,
            teacher_no_show: teacherNSTotal,
            student_no_show: studentNSTotal,
            incomplete: incompleteTotal,
            unavailable: unavailableTotal,
            ramadan_breakTotal: ramadan_breakTotal,
            ramadan_offTotal: ramadan_offTotal,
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
  let resultFilterStats = filterTotalStats?.map(
    (filterStat: FilterTotalStats) => {
      const statData = resultStats.find(
        (stat: any) => stat.sessionType === filterStat.machingTag
      );

      if (statData && statData.sessionType !== 'TOTAL') {
        return {
          ...filterStat,
          number: statData.total,
        };
      }

      return filterStat;
    }
  );

  resultFilterStats = resultFilterStats?.map((rfs: any) => {
    const matchedObject = resultStats.find(
      (rs: any) => rs?.sessionType === 'TOTAL'
    );

    if (matchedObject && rfs?.mainTitle && rfs?.mainTitle === 'TOTAL') {
      return {
        ...rfs,
        number: matchedObject[rfs?.machingTag],
      };
    }
    return rfs;
  });
  return { resultFilterStats };
};

function isUniqueSlot(slot: any, index: any, self: any) {
  const uniqueKey = `${slot.addDate}-${slot.time}-${slot.teacherId}-${slot.slot}-${slot.status}`;
  return (
    self.findIndex(
      (s: any) =>
        `${s.addDate}-${s.time}-${s.teacherId}-${s.slot}-${s.status}` ===
        uniqueKey
    ) === index
  );
}

function checkTimeArray(mtrArray: any) {
  return mtrArray.map((obj: any) => {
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
  const utcDate = dayjs(slotFullTime).utc().format('YYYY-MM-DD');

  const demandedDate = dayjs(slotFullTime)
    .utc()
    .tz(userTimezone)
    .format('YYYY-MM-DD');

  const slotTimezoneDate = dayjs(slotFullTime)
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

const slotsFormation = ({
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
}: {
  parentSlots: any;
  startDate: any;
  endDate: any;
  slotTypes: string[] | null;
  statuses: string[] | null;
  teachers: any;
  stats: any;
  filterTotalStats: FilterTotalStats[];
  multipleTimeRows: any;
  selectedTimezone: string;
  students: any;
}) => {
  const slots = parentSlots
    ?.map((slot: any) => {
      let slotsArray: any = [];
      if (slot?.repeat !== 'no-repeat') {
        // Create an RRuleSet
        const rruleSet = new RRuleSet();
        let freq;
        if (slot?.repeat === 'Weekly') {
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
                    userTimezone: selectedTimezone,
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
            if (moment(date).tz(selectedTimezone).utc().format() >= startDate) {
              return moment(date).tz(selectedTimezone).format();
            }

            return null;
          })
          .filter((o: string | null) => o !== null);

        const commonTeachers = slot?.User?.filter(
          (user: any) => user.role === 'TEACHER'
        );

        slotsArray = commonTeachers
          ?.flatMap((teacher: any) => {
            const isTeacherPresent = isTeacherIdInArray(teacher.id, teachers);
            if (isTeacherPresent) {
              return occurrences
                .map((occurrence: any) => {
                  const student = slot?.User?.find(
                    (user: any) => user.role === 'STUDENT'
                  );
                  let shouldAddSlot = true;
                  const slotStartTimeInSelectedTz = occurrence;

                  // find difference between addTimeStart and addTimeEnd of utc
                  const diffInMinutes = moment(slot?.addTimeEnd)
                    .utc()
                    .diff(slot?.addTimeStart, 'minutes');

                  const slotEndTimeInSelectedTz = moment(occurrence)
                    .tz(selectedTimezone)
                    .add(diffInMinutes, 'minutes')
                    .format();

                  const timeInTimeFormat = `${moment(slotStartTimeInSelectedTz)
                    .tz(selectedTimezone)
                    .format('h:mm A')} - ${moment(slotEndTimeInSelectedTz)
                    .tz(selectedTimezone)
                    .format('h:mm A')}`;

                  // UTC CONVERSION START
                  const slotStartTimeInUtc = moment(slotStartTimeInSelectedTz)
                    .tz(selectedTimezone)
                    .utc()
                    .format();
                  const slotEndTimeInUtc = moment(slotEndTimeInSelectedTz)
                    .tz(selectedTimezone)
                    .utc()
                    .format();
                  // UTC CONVERSION END

                  if (
                    multipleTimeRows.length !== 0 &&
                    checkTimeArray(multipleTimeRows)
                  ) {
                    shouldAddSlot = isSlotWithinTimeRanges({
                      slotStart: slotStartTimeInSelectedTz,
                      slotEnd: slotEndTimeInSelectedTz,
                      multipleTimeRows,
                      day: moment(occurrence)
                        .tz(selectedTimezone)
                        .format('dddd'),
                      selectedTimezone,
                    });
                  }

                  return shouldAddSlot &&
                    occurrence >=
                      moment(startDate).tz(selectedTimezone).format() &&
                    occurrence <= moment(endDate).tz(selectedTimezone).format()
                    ? {
                        addDate: moment(occurrence)
                          .tz(selectedTimezone)
                          .format('DD-MMM-YYYY'),
                        teacherId: teacher?.id,
                        users: slot?.User,
                        parentSlotId: slot.id,
                        day: moment(`${occurrence}`)
                          .tz(selectedTimezone)
                          .format('dddd'),
                        time: timeInTimeFormat,
                        slot: slot?.slotType,
                        status: slot?.status,
                        avatar:
                          slot?.User?.find(
                            (user: any) => user?.role === 'TEACHER'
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
                        notes: slot?.notes,
                      }
                    : null;
                })
                .filter((s: any) => s !== null);
            }
            return null;
          })
          .filter((s: any) => s !== null);
      } else {
        const commonTeachers = slot?.User?.filter(
          (user: any) => user.role === 'TEACHER'
        );
        const student = slot?.User?.find(
          (user: any) => user?.role === 'STUDENT'
        );

        let shouldAddSlot = true;

        if (multipleTimeRows.length !== 0) {
          shouldAddSlot = isSlotWithinTimeRanges({
            slotStart: moment(slot?.addTimeStart).tz(selectedTimezone).format(),
            slotEnd: moment(slot?.addTimeEnd).tz(selectedTimezone).format(),
            multipleTimeRows,
            day: moment(slot?.addTimeStart).tz(selectedTimezone).format('dddd'),
            selectedTimezone,
          });
        }

        if (
          (shouldAddSlot &&
            moment(slot?.addTimeStart).tz(selectedTimezone).isAfter(startDate),
          moment(slot?.addTimeStart).tz(selectedTimezone).isBefore(endDate))
        ) {
          slotsArray = commonTeachers
            ?.map((teacher: any) => {
              const isTeacherPresent = isTeacherIdInArray(teacher.id, teachers);
              if (isTeacherPresent) {
                return {
                  addDate: moment(slot?.addTimeStart)
                    .tz(selectedTimezone)
                    .format('DD-MMM-YYYY'),
                  orgDate: slot?.addDate,
                  teacherId: teacher?.id,
                  parentSlotId: slot.id,
                  users: slot?.User,
                  day: moment(`${slot?.addTimeStart}`)
                    .tz(selectedTimezone)
                    .format('dddd'),
                  time: `${moment(slot?.addTimeStart)
                    .tz(selectedTimezone)
                    .format('h:mm A')} - ${moment(slot?.addTimeEnd)
                    .tz(selectedTimezone)
                    .format('h:mm A')}`,
                  slot: slot?.slotType,
                  status: slot?.status,
                  avatar:
                    slot?.User?.find((user: any) => user?.role === 'TEACHER')
                      ?.File?.url || null,
                  teacher: `${teacher?.firstName} ${teacher?.lastName}`,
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

  // stat handling if there are no free slots
  const statsResult = populateStats({
    stats,
    combinedSlots: slots,
    filterTotalStats,
  });

  // eslint-disable-next-line no-confusing-arrow
  let result = slots.sort((a: any, b: any) =>
    dayjs(a.addDate).isAfter(dayjs(b.addDate)) ? 1 : -1
  );

  result = filterSlots({
    slots: result,
    ...slotTypes,
    ...statuses,
  });

  // return result;
  return { statsResult };
};

export default slotsFormation;
