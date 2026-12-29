import moment from 'moment-timezone';
import { RRule, RRuleSet } from 'rrule';

const weekdaysArray = [
  RRule.MO,
  RRule.TU,
  RRule.WE,
  RRule.TH,
  RRule.FR,
  RRule.SA,
  // RRule.SU,
];

function getMatchingChildrenIDs({
  slot,
  variable,
  slotDate,
}: {
  slot: any;
  variable: any;
  slotDate: any;
}) {
  if (slot?.Children?.length > 0) {
    return slot?.Children?.reduce((acc: any, child: any) => {
      // console.log(
      //   'this is slot>>>>>>>>>>>>>>',
      //   moment(child?.addTimeStart).isSame(slotDate)
      // );
      // console.log(
      //   'this is slot child date>>>>>>>>>>>>>>',
      //   child?.addTimeStart,
      //   child?.status,
      //   child?.slotType
      // );
      // console.log(
      //   'this is slotDate>>>>>>>>>>>>>>',
      //   slotDate,
      //   slot?.status,
      //   slot?.slotType
      // );
      if (moment(child?.addTimeStart).isSame(slotDate)) {
        // console.log('slot>>>>>>>>>>>>>>', slot);
        // console.log('child>>>>>>>>>>>>>>', child);
        if (child?.[variable] === slot?.[variable]) {
          acc.push(slot?.id);
        }
      } else {
        acc.push(slot?.id);
      }

      return acc;
    }, []);
  } else {
    return [slot?.id];
  }
}

const findRRuleForDashboard = ({
  regularSlots,
  endDate,
  startDate,
}: {
  regularSlots: any;
  endDate: any;
  startDate: any;
}) => {
  // console.log(regularSlots);
  const schedualSlotCount: any = [];
  const regularSlotCount: any = [];
  if (endDate && startDate) {
    regularSlots?.forEach((slot: any) => {
      if (slot?.repeat !== 'no-repeat') {
        const rruleSet = new RRuleSet();
        let freq;
        if (slot.repeat === 'Weekly') {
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
            byweekday: freq === RRule.DAILY ? weekdaysArray : undefined,
            until: new Date(endDate),
          })
        );
        if (slot?.Children?.length > 0) {
          const excludeDates = slot?.Children?.map(
            (child: any) => child?.addTimeStart
          );
          excludeDates?.forEach((date: string) => {
            const dateExclude = moment(date)?.utc()?.toDate();
            rruleSet?.exdate(dateExclude);
          });
        }
        const occurrences = rruleSet
          .all()
          .map((date) => moment(date).utc().format());
        const slotDate = occurrences[occurrences?.length - 1]
          ? occurrences[occurrences?.length - 1]
          : slot?.addTimeStart;
        const isTodaySlotStart = moment(slotDate)
          .utc()
          .isSameOrAfter(startDate);

        const isTodaySlotEnd = moment(slotDate).utc().isSameOrBefore(endDate);

        const schedule = getMatchingChildrenIDs({
          slot,
          variable: 'status',
          slotDate,
        });
        const regular = getMatchingChildrenIDs({
          slot,
          variable: 'slotType',
          slotDate,
        });

        if (slotDate && isTodaySlotStart && isTodaySlotEnd) {
          if (slot?.status === 'SCHEDULED' && schedule?.includes(slot?.id)) {
            schedualSlotCount.push(slot?.id);
          }
          if (slot?.slotType === 'REGULAR' && regular?.includes(slot?.id)) {
            regularSlotCount.push(slot?.id);
          }
        }
      } else {
        if (slot?.status === 'SCHEDULED') {
          schedualSlotCount.push(slot?.id);
        }
        if (slot?.slotType === 'REGULAR') {
          regularSlotCount.push(slot?.id);
        }
      }
    });
  }

  return { regularSlotCount, schedualSlotCount };
};

const updateSlotCount = ({
  slotsArray,
  variable,
  count,
  status,
}: {
  slotsArray: any[];
  variable: string;
  count: number;
  status: string;
}) => {
  let schedualSlot = {
    _count: { _all: count },
    [variable]: status,
  };
  let schedualIndex = slotsArray?.findIndex(
    (slot: any) => slot?.[variable] === status
  );
  if (schedualIndex !== -1) {
    slotsArray[schedualIndex]._count._all += count;
  } else {
    slotsArray?.push(schedualSlot);
  }
};

// ************************************** testing **************************************

const stats: any[] = [
  {
    key: 1,
    sessionType: 'REGULAR',
  },
  {
    key: 2,
    sessionType: 'DEMO',
  },
  {
    key: 3,
    sessionType: 'COVER_UP',
  },
  {
    key: 4,
    sessionType: 'TRAINING',
  },
  {
    key: 5,
    sessionType: 'INTERVIEW',
  },
  {
    key: 6,
    sessionType: 'MEETING',
  },
  {
    key: 7,
    sessionType: 'BREAK',
  },
  {
    key: 8,
    sessionType: 'LEAVE',
  },
  {
    key: 9,
    sessionType: 'FREE',
  },
  {
    key: 11,
    sessionType: 'TEACHER_ON_LEAVE',
  },
  {
    key: 12,
    sessionType: 'STUDENT_ON_LEAVE',
  },
  {
    key: 10,
    sessionType: 'TOTAL',
  },
];

const convertTimeToMinutes = (time: string) => {
  const [hours, minutes] = time.split(':');
  return Number(hours) * 60 + Number(minutes);
};
function convertTimeToMinsInPatches(
  st: number,
  et: number,
  toTimezone: string
) {
  const defaultDate = '2024-01-01T00:00:00Z'; // Default date

  // const startUTC = dayjs.utc(defaultDate).add(st, 'minute');
  // const endUTC = dayjs.utc(defaultDate).add(et, 'minute');
  // const start = dayjs.tz(startUTC, 'UTC').tz(toTimezone);
  // const end = dayjs.tz(endUTC, 'UTC').tz(toTimezone);
  const startUTC = moment(defaultDate).utc().add(st, 'minutes');
  const endUTC = moment(defaultDate).utc().add(et, 'minutes');
  const start = moment(startUTC).utc().tz(toTimezone);
  const end = moment(endUTC).utc().tz(toTimezone);

  const result = [];

  // Check if the end time is on the next day
  if (
    // eslint-disable-next-line operator-linebreak
    start.format('HH:mm') > end.format('HH:mm')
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

const normalStartDateToUtc = ({
  date,
  selectedTimezone,
}: {
  date: string;
  selectedTimezone: string;
}) => {
  const startOfDay = moment.tz(date, selectedTimezone).startOf('day');
  return startOfDay.utc().format();
};

const normalEndDateToUtc = ({
  date,
  selectedTimezone,
}: {
  date: string;
  selectedTimezone: string;
}) => {
  const endOfDay = moment.tz(date, selectedTimezone).endOf('day');
  return endOfDay.utc().format();
};
export {
  findRRuleForDashboard,
  stats,
  convertTimeToMinsInPatches,
  updateSlotCount,
  normalStartDateToUtc,
  normalEndDateToUtc,
};
