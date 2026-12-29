import { UserRole } from "@prisma/client";
import moment from "moment-timezone";
import db from "../../db";

const userProfiles = ({ userRole }: { userRole: string[] }) => {
  return {
    ...(userRole.includes("AGENT")
      ? {
          Agent: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              shiftTimeStart: true,
              shiftTimeEnd: true,
            },
          },
        }
      : {}),
    ...(userRole.includes("STUDENT")
      ? {
          Student: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
            },
          },
        }
      : {}),
    ...(userRole.includes("TEACHER")
      ? {
          Teacher: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              availableTimeStart: true,
              availableTimeEnd: true,
            },
          },
        }
      : {}),
    ...(userRole.includes("SCHEDULER")
      ? {
          Scheduler: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              shiftTimeStart: true,
              shiftTimeEnd: true,
            },
          },
        }
      : {}),
    ...(userRole.includes("MAIN_SCHEDULER")
      ? {
          MainScheduler: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              shiftTimeStart: true,
              shiftTimeEnd: true,
            },
          },
        }
      : {}),
    ...(userRole.includes("LMS_MANAGER")
      ? {
          LmsManager: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              shiftTimeStart: true,
              shiftTimeEnd: true,
            },
          },
        }
      : {}),
    ...(userRole.includes("HR")
      ? {
          Hr: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              shiftTimeStart: true,
              shiftTimeEnd: true,
            },
          },
        }
      : {}),
    ...(userRole.includes("ADMIN")
      ? {
          Admin: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              shiftTimeStart: true,
              shiftTimeEnd: true,
            },
          },
        }
      : {}),
    ...(userRole.includes("LMS_MANAGER")
      ? {
          LmsManager: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              shiftTimeStart: true,
              shiftTimeEnd: true,
            },
          },
        }
      : {}),
  };
};

// function generateRoleBasedConditions({
//   userRoles,
//   search,
// }: {
//   userRoles: string[];
//   search: string;
// }) {
//   const roleConditions = [];

//   if (search) {
//     roleConditions.push({
//       username: {
//         contains: search,
//         mode: 'insensitive',
//       },
//     });
//   }

//   if (userRoles.includes('MAIN_SCHEDULER')) {
//     roleConditions.push({
//       MainScheduler: {
//         OR: [
//           { firstName: { contains: search, mode: 'insensitive' } },
//           { lastName: { contains: search, mode: 'insensitive' } },
//         ],
//       },
//     });
//   }

//   if (userRoles.includes('TEACHER')) {
//     roleConditions.push({
//       Teacher: {
//         OR: [
//           { firstName: { contains: search, mode: 'insensitive' } },
//           { lastName: { contains: search, mode: 'insensitive' } },
//         ],
//       },
//     });
//   }

//   if (userRoles.includes('STUDENT')) {
//     roleConditions.push({
//       Student: {
//         OR: [
//           { firstName: { contains: search, mode: 'insensitive' } },
//           { lastName: { contains: search, mode: 'insensitive' } },
//         ],
//       },
//     });
//   }

//   if (userRoles.includes('SCHEDULER')) {
//     roleConditions.push({
//       Scheduler: {
//         OR: [
//           { firstName: { contains: search, mode: 'insensitive' } },
//           { lastName: { contains: search, mode: 'insensitive' } },
//         ],
//       },
//     });
//   }

//   if (userRoles.includes('HR')) {
//     roleConditions.push({
//       Hr: {
//         OR: [
//           { firstName: { contains: search, mode: 'insensitive' } },
//           { lastName: { contains: search, mode: 'insensitive' } },
//         ],
//       },
//     });
//   }

//   if (userRoles.includes('AGENT')) {
//     roleConditions.push({
//       Agent: {
//         OR: [
//           { firstName: { contains: search, mode: 'insensitive' } },
//           { lastName: { contains: search, mode: 'insensitive' } },
//         ],
//       },
//     });
//   }

//   return roleConditions;
// }
function createSearchConditions(searchWords: any) {
  const searchConditions =
    searchWords &&
    searchWords?.map((word: String) => ({
      OR: [
        { firstName: { contains: word, mode: "insensitive" } },
        { lastName: { contains: word, mode: "insensitive" } },
      ],
    }));
  return searchConditions?.length > 0 ? { AND: searchConditions } : {};
}

function generateRoleBasedConditions({
  userRoles,
  search,
}: {
  userRoles: string[];
  search: string;
}) {
  const roleConditions = [];

  if (search) {
    roleConditions.push({
      username: { contains: search, mode: "insensitive" },
    });
  }

  const roleMapping: any = {
    MAIN_SCHEDULER: "MainScheduler",
    LMS_MANAGER: "LmsManager",
    TEACHER: "Teacher",
    STUDENT: "Student",
    SCHEDULER: "Scheduler",
    HR: "Hr",
    AGENT: "Agent",
    ADMIN: "Admin",
  };
  const searchWords = search?.split(" ");
  const searchCondition = createSearchConditions(searchWords);
  userRoles.forEach((role: any) => {
    if (roleMapping[role]) {
      roleConditions.push({
        // [roleMapping[role]]: {
        //   OR: [
        //     { firstName: { contains: search, mode: 'insensitive' } },
        //     { lastName: { contains: search, mode: 'insensitive' } },
        //   ],
        // },
        [roleMapping[role]]: searchCondition,
      });
    }
  });
  // console.log('userRoles>>>>>>>>>>>', userRoles);
  return roleConditions;
}

function convertToUtc({
  timeStr,
  timezoneCity,
}: {
  timeStr: string;
  timezoneCity: string;
}) {
  const time = moment.tz(timeStr, timezoneCity);
  return time.utc().format();
}

const userLengthByRole = ({
  users,
  userRole,
}: {
  users: any;
  userRole: string;
}) => {
  return users.filter(({ role }: { role: string }) => role === userRole).length;
};

// const findSlotsNotInRange = ({
//   inRangeSlots,
//   allSlots,
// }: {
//   inRangeSlots: any;
//   allSlots: any;
// }) => {
//   // const notInRangeSlots: any = [];

//   // for (const inRangeSlot of inRangeSlots.Slot) {
//   //   const inrangeStart = new Date(inRangeSlot.addTimeStart).getTime();
//   //   const inrangeEnd = new Date(inRangeSlot.addTimeEnd).getTime();

//   //   for (const slot of allSlots.Slot) {
//   //     const slotStart = new Date(slot.addTimeStart).getTime();
//   //     const slotEnd = new Date(slot.addTimeEnd).getTime();

//   //     if (slotStart > inrangeEnd || slotEnd < inrangeStart) {
//   //       // Slot is not in the in-range time period
//   //       notInRangeSlots.push(slot);
//   //     }
//   //   }
//   // }

//   // console.log('notInRangeSlots>>>>>>>>>>>>>>', notInRangeSlots);
//   // return notInRangeSlots;
//   const notInRangeSlots: any = [];

//   for (const slot of allSlots.Slot) {
//     const slotStart = new Date(slot.addTimeStart).getTime();
//     const slotEnd = new Date(slot.addTimeEnd).getTime();
//     let isInRange = false;

//     for (const inRangeSlot of inRangeSlots.Slot) {
//       const inrangeStart = new Date(inRangeSlot.addTimeStart).getTime();
//       const inrangeEnd = new Date(inRangeSlot.addTimeEnd).getTime();

//       if (slotStart <= inrangeEnd && slotEnd >= inrangeStart) {
//         // Slot is in the in-range time period
//         isInRange = true;
//         break;
//       }
//     }

//     if (!isInRange) {
//       // Slot is not in the in-range time period
//       notInRangeSlots.push(slot);
//     }
//   }

//   console.log('notInRangeSlots>>>>>>>>>>>>>>', notInRangeSlots);
//   return notInRangeSlots;
// };

// ********************************* testing new finction for slot outside of new time👇*******

/**
 * Check if any slots fall outside the new time range.
 */
/**
 * Check if any slots fall outside the new time range (split into multiple intervals).
 */
async function hasSlotsOutsideTimeRange(
  teacherId: number,
  timeInfo: { startTime: number; endTime: number }[],
) {
  const now = new Date();
  // Find slots that do NOT fall within ANY interval in the timeInfo array
  const slotsOutsideRange = await db.slot.findMany({
    where: {
      deleted: false,
      User: {
        some: {
          id: teacherId,
        },
      },
      // Only upcoming classes matter: lessons that already happened, and
      // recurring series that have ended, must not block a shift change.
      OR: [
        { addTimeStart: { gte: now } },
        {
          isParent: true,
          OR: [{ rRuleEnd: null }, { rRuleEnd: { gte: now } }],
        },
      ],
      SlotTimeInfo: {
        some: {
          NOT: {
            OR: timeInfo?.map((interval) => ({
              AND: [
                {
                  startTime: {
                    gte:
                      interval.startTime === 0
                        ? interval.startTime
                        : interval.startTime - 1,
                  }, // Starts inside the range
                },
                {
                  endTime: { lte: interval.endTime + 1 }, // Ends inside the range
                },
              ],
            })),
          },
        },
      },
    },
    select: {
      id: true,
      addTimeEnd: true,
      addTimeStart: true,
      rRuleEnd: true,
      SlotTimeInfo: true,
      slotType: true,
      status: true,
      User: {
        where: { id: { not: teacherId } },
        select: {
          id: true,
          role: true,
          username: true,
        },
      },
    },
  });

  return slotsOutsideRange;
}

// ********************************* testing new finction for slot outside of new time 👆*******

const dateFormated = ({ dateTimeString }: { dateTimeString: any }) => {
  const dateObj = new Date(dateTimeString);

  // Extract the hours, minutes, and seconds components
  const hours = dateObj.getUTCHours();
  const minutes = dateObj.getUTCMinutes();

  // Determine if it's AM or PM
  const period = hours < 12 ? "AM" : "PM";

  // Convert to 12-hour format
  const formattedHours = hours % 12 || 12; // Ensure 12:00 PM instead of 12:00 AM
  const formattedMinutes = minutes.toString().padStart(2, "0");

  // Format the time as a string (e.g., "07:00:00 PM")
  const formattedTime = `${formattedHours}:${formattedMinutes} ${period}`;
  return formattedTime;
};

const validateUserCreationByRole = ({
  reqUser,
  newUserRole,
}: {
  reqUser: any;
  newUserRole: any;
}) => {
  if (
    (reqUser?.role === UserRole.AGENT ||
      reqUser?.role === UserRole.SCHEDULER) &&
    newUserRole !== UserRole.STUDENT
  ) {
    return true;
  } else if (
    reqUser?.role === UserRole.MAIN_SCHEDULER &&
    newUserRole !== UserRole.TEACHER &&
    newUserRole !== UserRole.STUDENT &&
    newUserRole !== UserRole.SCHEDULER
  ) {
    return true;
  } else if (
    reqUser?.role === UserRole.HR &&
    (newUserRole === UserRole.ADMIN || newUserRole === UserRole.STUDENT)
  ) {
    return true;
  }
  return false;
};

const validateUserDeletion = ({ res, user }: { user: any; res: any }) => {
  let message = null;
  if (user.role === "ADMIN") {
    return (message = `You can't delete Admin!`);
  } else if (
    user.role === "MAIN_SCHEDULER" &&
    user?.MainScheduler?.Scheduler?.length > 0
  ) {
    return (message = `You can't delete this because  user have some Scheduler connected!`);
  } else if (
    user.role === "SCHEDULER" &&
    user?.Scheduler?.Teacher?.length > 0
  ) {
    return (message = `You can't delete this because  user have some Teachers connected!`);
  } else if (
    (user.role === "TEACHER" || user.role === "AGENT") &&
    user?.Teacher?.Student?.length > 0
  ) {
    return (message = `You can't delete this because  user have some Students connected!`);
  } else if (user.role === "AGENT" && user?.Agent?.Student?.length > 0) {
    return (message = `You can't delete this because  user have some Students connected!`);
  }
  if (
    user.role !== "TEACHER" &&
    user.role !== "STUDENT" &&
    user?.Slot?.length > 0
  ) {
    console.log("user.role>>>>>>>", user.role);
    return (message = "You can't delete user who have exiting slots");
  }
  return message;
};

function isValidPhoneNumber(phoneNumber: any) {
  // This regex matches a string that optionally starts with a + followed by digits
  const regex = /^\+?\d+$/;
  return regex.test(phoneNumber);
}

function searchUsers({
  searchTerm,
  users,
}: {
  searchTerm: string;
  users: any;
}) {
  const lowerCaseSearchTerm = searchTerm.toLowerCase();
  return users?.filter((user: any) => {
    const { username, email, Scheduler, Teacher, Student, role } = user;

    const phoneNumber = Scheduler?.phone || Teacher?.phone || Student?.phone;
    const firstName =
      Scheduler?.firstName?.toLowerCase() ||
      Teacher?.firstName?.toLowerCase() ||
      Student?.firstName?.toLowerCase();

    const lastName =
      Scheduler?.lastName?.toLowerCase() ||
      Teacher?.lastName?.toLowerCase() ||
      Student?.lastName?.toLowerCase();
    let guardianNames;
    if (role === UserRole.STUDENT) {
      const { guardianName } = Student;
      guardianNames = guardianName?.toLowerCase();
    }
    if (role === UserRole.TEACHER || role === UserRole.SCHEDULER) {
      const { fatherName } = role === UserRole.TEACHER ? Teacher : Scheduler;
      guardianNames = fatherName?.toLowerCase();
    }
    const combinedFields = `${username} ${email} ${phoneNumber} ${guardianNames} ${firstName} ${lastName}`;

    return combinedFields.includes(lowerCaseSearchTerm);
  });
}

function searchConditions(searchWords: any) {
  const searchConditions =
    searchWords &&
    searchWords?.map((word: String) => ({
      OR: [
        { firstName: { contains: word, mode: "insensitive" } },
        { lastName: { contains: word, mode: "insensitive" } },
      ],
    }));
  return searchConditions.length > 0 ? { AND: searchConditions } : {};
}

function allowedUserRoles({ userRole }: { userRole: string }) {
  let allowedUserRoles: any = [];
  if (userRole === UserRole.ADMIN) {
    allowedUserRoles = [
      UserRole.ADMIN,
      UserRole.HR,
      UserRole.MAIN_SCHEDULER,
      UserRole.SCHEDULER,
      UserRole.STUDENT,
      UserRole.TEACHER,
      UserRole.AGENT,
      UserRole.LMS_MANAGER,
    ];
  } else if (userRole === UserRole.HR) {
    allowedUserRoles = [
      UserRole.HR,
      UserRole.MAIN_SCHEDULER,
      UserRole.SCHEDULER,
      UserRole.STUDENT,
      UserRole.TEACHER,
      UserRole.AGENT,
    ];
  } else if (userRole === UserRole.MAIN_SCHEDULER) {
    allowedUserRoles = [
      UserRole.MAIN_SCHEDULER,
      UserRole.SCHEDULER,
      UserRole.STUDENT,
      UserRole.TEACHER,
      UserRole.AGENT,
    ];
  } else if (userRole === UserRole.AGENT) {
    allowedUserRoles = [UserRole.AGENT, UserRole.STUDENT];
  } else if (userRole === UserRole.LMS_MANAGER) {
    allowedUserRoles = [
      UserRole.LMS_MANAGER,
      UserRole.STUDENT,
      UserRole.TEACHER,
    ];
  } else if (userRole === UserRole.SCHEDULER) {
    allowedUserRoles = [
      UserRole.SCHEDULER,
      UserRole.STUDENT,
      UserRole.TEACHER,
      UserRole.AGENT,
    ];
  } else if (userRole === UserRole.STUDENT) {
    allowedUserRoles = [UserRole.TEACHER, UserRole.STUDENT];
  } else if (userRole === UserRole.TEACHER) {
    allowedUserRoles = [UserRole.TEACHER, UserRole.STUDENT];
  }

  return allowedUserRoles;
}

export {
  hasSlotsOutsideTimeRange,
  searchConditions,
  userProfiles,
  generateRoleBasedConditions,
  convertToUtc,
  userLengthByRole,
  dateFormated,
  validateUserCreationByRole,
  validateUserDeletion,
  isValidPhoneNumber,
  searchUsers,
  allowedUserRoles,
};
