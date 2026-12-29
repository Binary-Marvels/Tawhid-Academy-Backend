import moment from 'moment-timezone';

async function calculateGraphSalary({
  users,
  startDate,
  endDate,
}: {
  users: any;
  startDate: Date | string;
  endDate: Date | string;
}) {
  const monthlySalaries: { [key: string]: number } = {};

  // Generate an array of months in the specified range
  const monthsInRange = [];
  let currentMonth = moment(startDate).startOf('month');
  const endMonth = moment(endDate).endOf('month');

  while (currentMonth.isBefore(endMonth)) {
    const monthYear = currentMonth.format('YYYY-MM');
    monthsInRange.push(monthYear);
    currentMonth.add(1, 'month');
  }

  // Initialize monthly salaries for each month in range
  monthsInRange.forEach((month) => {
    monthlySalaries[month] = 0;
  });

  // Process each user and their slots
  const userCalculations = users.map(async (user: any) => {
    if (user.Teacher) {
      const wageRate = parseFloat(user?.Teacher?.wageRate || '0');
      const slots = user?.Slot || [];

      if (user?.Teacher?.PayType === 'SALARY') {
        // For "SALARY" type, assign the wageRate as the monthly salary
        const slotMonths = new Set<string>(); // Track unique months for salary assignment

        slots.forEach((slot: any) => {
          const slotDate = moment(slot.addTimeStart);
          const monthYear = slotDate.format('YYYY-MM');
          if (slotDate.isBetween(startDate, endDate, null, '[]')) {
            slotMonths.add(monthYear); // Add unique month for this user
          }
        });

        slotMonths.forEach((monthYear) => {
          if (monthlySalaries[monthYear] !== undefined) {
            monthlySalaries[monthYear] += wageRate; // Add fixed wageRate for each month
          }
        });
      } else {
        // Calculate total minutes worked per month
        const slotsByMonth: { [key: string]: number } = {};

        slots.forEach((slot: any) => {
          const startTime = moment(slot?.addTimeStart);
          const endTime = moment(slot?.addTimeEnd);
          const monthYear = startTime.format('YYYY-MM');
          if (
            startTime.isValid() &&
            endTime.isValid() &&
            startTime.isBetween(startDate, endDate, null, '[]')
          ) {
            const minutes = endTime.diff(startTime, 'minutes');
            if (!slotsByMonth[monthYear]) {
              slotsByMonth[monthYear] = 0;
            }
            slotsByMonth[monthYear] += minutes;
          }
        });

        Object.keys(slotsByMonth).forEach((monthYear) => {
          const totalMinutesWorked = slotsByMonth[monthYear];
          const slotStdTime = 30; // Standard time for calculation
          const salary = (wageRate / slotStdTime) * totalMinutesWorked;
          if (monthlySalaries[monthYear] !== undefined) {
            monthlySalaries[monthYear] += salary; // Add calculated salary
          }
        });
      }
    }
  });

  // Wait for all user calculations to complete
  await Promise.all(userCalculations);

  // Generate an array of months in the specified range with total salary
  return monthsInRange.map((monthYear) => ({
    month: monthYear,
    totalSalary: monthlySalaries[monthYear] || 0,
  }));
}
export { calculateGraphSalary };
