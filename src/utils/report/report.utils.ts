// function calculateSalary(users: any) {
//   const salaries: any = [];

import { RRule, RRuleSet } from 'rrule';
import db from '../../db';
import { isSlotLieInSETime, weekdaysArray } from '../slot/slot.utils';
import moment from 'moment-timezone';

//   users.forEach((user: any) => {
//     if (user.Teacher) {
//       const wageRate = user?.Teacher?.wageRate
//         ? parseFloat(user?.Teacher?.wageRate)
//         : 0;
//       const slotsCompleted = user?.Slot ? user.Slot?.length : 0;

//       // Calculate total duration of completed slots in minutes
//       const totalMinutesWorked = user.Slot
//         ? user.Slot.reduce((total: any, slot: any) => {
//             const startTime: any = new Date(slot?.addTimeStart);
//             const endTime: any = new Date(slot?.addTimeEnd);
//             return total + (endTime - startTime) / (1000 * 60); // Convert milliseconds to minutes
//           }, 0)
//         : 0;

//       // Calculate salary based on wage rate per half-hour class
//       const slotStdTime = 30;
//       const salary: any = (wageRate / slotStdTime) * totalMinutesWorked;

//       salaries.push({
//         userId: user?.id,
//         firstNameLastName: `${user?.Teacher?.firstName}-${user?.Teacher?.lastName} (${user?.username})`,
//         wageRate: user?.Teacher?.wageRate ? user?.Teacher?.wageRate : '-',
//         salary: salary ? parseInt(salary) : '-',
//         slotsCompleted: slotsCompleted ? slotsCompleted : '-',
//         totalMinutesWorked: totalMinutesWorked
//           ? parseInt(totalMinutesWorked)
//           : '-',
//       });
//     }
//   });

//   return salaries;
// }

function calculateSalary({ users }: { users: any }) {
  const salaries: any = [];

  users.forEach(async (user: any) => {
    if (user.Teacher) {
      const wageRate = parseFloat(user?.Teacher?.wageRate || '0');
      const slots = user?.Slot || [];

      // Initialize counters for slot types
      let demoCount = 0;
      let coverUpCount = 0;
      let regularCount = 0;

      const totalMinutesWorked = slots?.reduce((total: any, slot: any) => {
        const startTime = new Date(slot?.addTimeStart);
        const endTime = new Date(slot?.addTimeEnd);

        // Count specific slot types
        if (slot?.slotType === 'DEMO') {
          demoCount++;
        }
        if (slot?.slotType === 'COVER_UP') {
          coverUpCount++;
        }
        if (slot?.slotType === 'REGULAR') {
          regularCount++;
        }

        return (
          total + (endTime?.getTime() - startTime?.getTime()) / (1000 * 60)
        );
      }, 0);
      let slotStdTime;
      let salary;
      if (user?.role === 'TEACHER' && user?.Teacher?.PayType === 'SALARY') {
        salary = wageRate;
      } else {
        slotStdTime = 30;
        salary = (wageRate / slotStdTime) * totalMinutesWorked;
      }

      salaries.push({
        userId: user?.id,
        firstNameLastName: `${user?.Teacher?.firstName}-${user?.Teacher?.lastName}`,
        wageRate: wageRate ? wageRate : '-',
        salary: salary ? salary.toFixed(2) : '-',
        slotsCompleted: slots?.length ? slots?.length : '-',
        totalMinutesWorked: totalMinutesWorked ? totalMinutesWorked / 60 : '-',
        demoCount: demoCount ? demoCount : '-',
        coverUpCount: coverUpCount ? coverUpCount : '-',
        regularCount: regularCount ? regularCount : '-',
        students: user?.Teacher?.CourseEnrollment ? user?.Teacher?.CourseEnrollment?.length : '-',
      });
    }
  });

  return salaries;
}

function sortData(data: any, attribute: any, order: any) {
  const orderBy = attribute === 'username' ? 'firstNameLastName' : attribute;
  const orderd = order === 'descend' ? 'desc' : 'asc';
  return data.sort((a: any, b: any) => {
    // Check for null or '-' values and push them to the end
    const isANullish = a[orderBy] === null || a[orderBy] === '-';
    const isBNullish = b[orderBy] === null || b[orderBy] === '-';

    if (isANullish && isBNullish) return 0;
    if (isANullish) return 1;
    if (isBNullish) return -1;

    // Comparing numeric values if both are numbers
    if (!isNaN(Number(a[orderBy])) && !isNaN(Number(b[orderBy]))) {
      return orderd === 'asc'
        ? Number(a[orderBy]) - Number(b[orderBy])
        : Number(b[orderBy]) - Number(a[orderBy]);
    }

    // Comparing string values
    if (orderd === 'asc') {
      return a[orderBy].localeCompare(b[orderBy]);
    } else {
      return b[orderBy].localeCompare(a[orderBy]);
    }
  });
}

const isOccLieInGivenDate = ({
  slot,
  selectedTimezone,
  endDate,
  startDate,
}: {
  slot: any;
  selectedTimezone: string;
  endDate: any;
  startDate: any;
}) => {
  // Create an RRuleSet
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
      byweekday:
        freq === RRule.DAILY
          ? weekdaysArray({
              slotFullTime: slot.addTimeStart,
              slotTimezone: slot.timezone,
              userTimezone: selectedTimezone,
            })
          : undefined,
      until: slot?.rRuleEnd ? new Date(slot?.rRuleEnd) : new Date(endDate),
    })
  );

  // exclude the childs (updates slot under this main slot)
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
    .map((date: any) => moment(date).utc().format());

  const shouldSlotAdd = isSlotLieInSETime({
    occurrences,
    sDate: startDate,
    eDate: endDate,
  });

  return { shouldSlotAdd };
};

// Function to increment the value by the key
function incrementTeacherCount({ array, firstName, lastName }: any) {
  const key = `${firstName} ${lastName}`;

  // Find the index of the object containing the key
  const index = array.findIndex((obj: any) => obj.hasOwnProperty(key));
  console.log('index---->>>>', index);

  if (index !== -1) {
    // Increment the value
    array[index][key] += 1;
  } else {
    // If the key doesn't exist, push a new object with value 1
    array.push({ [key]: 1 });
  }
}

const addSlotIfEntryUnique = ({
  courseId,
  detail,
  uniqueCombinationsSet,
  result,
  teacherReported,
}: {
  courseId: any;
  detail: any;
  uniqueCombinationsSet: any;
  result: any;
  teacherReported: any;
}) => {
  const teacher = detail?.Teacher;
  const student = detail?.Student;
  // check whether this slot is already added or not
  if (teacher && student && courseId) {
    const uniqueKey = `${courseId}-${teacher.id}-${student.id}`;
    if (!uniqueCombinationsSet.has(uniqueKey)) {
      const tempDetail: any = detail;
      delete tempDetail?.Slot?.Children;
      uniqueCombinationsSet.add(uniqueKey);
      result.push({ detail: tempDetail });
      // for teacher count (not needed for performance but for confirming the total no of slots under each teacher)
      const teacherT = detail.Teacher;
      if (teacherT) {
        incrementTeacherCount({
          array: teacherReported,
          firstName: teacherT.firstName,
          lastName: teacherT.lastName,
        });
      }
    }
  }
};

function calculateSalaryOneTeach({ user }: { user: any }) {
  if (user?.Teacher) {
    const wageRate = parseFloat(user?.Teacher?.wageRate || '0');
    const slots = user?.Slot || [];

    const totalMinutesWorked = slots?.reduce((total: any, slot: any) => {
      const startTime = new Date(slot?.addTimeStart);
      const endTime = new Date(slot?.addTimeEnd);

      return total + (endTime?.getTime() - startTime?.getTime()) / (1000 * 60);
    }, 0);
    let slotStdTime;
    let salary;
    if (user?.role === 'TEACHER' && user?.Teacher?.PayType === 'SALARY') {
      salary = wageRate;
    } else {
      slotStdTime = 30;
      salary = (wageRate / slotStdTime) * totalMinutesWorked;
    }

    return {
      salary: salary ? salary.toFixed(2) : '-',
      slotsCompleted: slots?.length ? slots?.length : '-',
      totalMinutesWorked: totalMinutesWorked ? totalMinutesWorked / 60 : '-',
    };
  }
}
export {
  calculateSalary,
  sortData,
  isOccLieInGivenDate,
  addSlotIfEntryUnique,
  calculateSalaryOneTeach,
};
