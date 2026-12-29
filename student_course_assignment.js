const {
  PrismaClient,
  SlotStatus,
  SlotType,
  UserRole,
} = require("@prisma/client");
const { RRuleSet, RRule } = require("rrule");
const moment = require("moment-timezone");
const fs = require("fs");
const path = require("path");

const db = new PrismaClient();

function findNextOccurrence(startDate, frequency) {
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

const getName = ({ parentSlot, userRole }) => {
  const user = parentSlot.User.find((user) => user.role === userRole);
  return {
    id: user.id,
    name:
      user[userRole === "STUDENT" ? "Student" : "Teacher"].firstName +
      " " +
      user[userRole === "STUDENT" ? "Student" : "Teacher"].lastName,
  };
};

const nextOccExists = ({ slot, lastChild }) => {
  let freq;
  if (slot.repeat === "Weekly") {
    freq = RRule.WEEKLY;
  } else if (slot.repeat === "Yearly") {
    freq = RRule.YEARLY;
  } else if (slot.repeat === "Monthly") {
    freq = RRule.MONTHLY;
  } else if (slot.repeat === "Daily") {
    freq = RRule.DAILY;
  }

  const nextOccurrenceStartDate = lastChild
    ? findNextOccurrence(lastChild.addTimeStart, freq)
    : findNextOccurrence(moment().format(), freq);

  // console.log({
  //   parentSlotStartTime: slot.addTimeStart,
  //   nextOccurrenceStartDate,
  //   teacherName: getName({ parentSlot: slot, userRole: UserRole.TEACHER }),
  //   parentSlotFreq: slot.repeat,
  //   isParent: slot.isParent,
  //   Parent: slot.Parent,
  //   rRuleEnd: slot.rRuleEnd,
  // });

  const rruleSet = new RRuleSet();
  rruleSet.rrule(
    new RRule({
      freq,
      dtstart: new Date(slot.addTimeStart), // Set the start time for the rule
      byweekday:
        freq === RRule.DAILY
          ? weekdaysArrayForSummAndCal({
              slotFullTime: slot.addTimeStart,
              currentSlotTimeStart: slot.addTimeStart,
              slotTimezone: slot.timezone,
              userTimezone,
              eventStartDate,
            })
          : undefined,
      until: slot.rRuleEnd
        ? new Date(slot.rRuleEnd)
        : new Date(nextOccurrenceStartDate), // Set the end time
    }),
  );

  // Handle excluding child dates, if any
  if (slot.Children.length !== 0) {
    const excludeDates = slot?.Children?.map((child) => child.addTimeStart);
    excludeDates?.forEach((date) => {
      rruleSet.exdate(new Date(date));
    });
  }

  const occurrences = rruleSet.all();
  if (occurrences.length === 0) return false;
  const lastOccurrence = occurrences[occurrences.length - 1];
  return {
    status: moment(lastOccurrence).isAfter(
      lastChild ? lastChild.addTimeStart : moment().format(),
    ),
    lastOccurrence,
  };
};

const specificTeacher = (teacherId) => ({
  Slot: { some: { User: { some: { id: teacherId, role: UserRole.TEACHER } } } },
});

const teachers = [
  { id: 11, Teacher: { firstName: "Sana", lastName: "Naseem" } },
  { id: 52, Teacher: { firstName: "Urwa", lastName: "Tul Wosqa" } },
  { id: 19, Teacher: { firstName: "Asma", lastName: "Aslam" } },
  { id: 17, Teacher: { firstName: "Aqsa", lastName: "Noor" } },
  { id: 48, Teacher: { firstName: "Summiya", lastName: "Jabeen" } },
  {
    id: 74,
    Teacher: { firstName: "Huda", lastName: "Hossam Eldin Mahmoud" },
  },
  { id: 36, Teacher: { firstName: "Rahima", lastName: "Ahmed" } },
  { id: 39, Teacher: { firstName: "Saira", lastName: "Noor Khan" } },
  { id: 35, Teacher: { firstName: "Noor Ul Ain ", lastName: "Riaz" } },
  { id: 32, Teacher: { firstName: "Maria", lastName: "Butt" } },
  { id: 16, Teacher: { firstName: "Anum", lastName: "Hamza" } },
  { id: 200, Teacher: { firstName: "Tayyaba", lastName: "Noor" } },
  { id: 15, Teacher: { firstName: "Anita", lastName: "Hasrat" } },
  { id: 588, Teacher: { firstName: "Rafia", lastName: "Waqar" } },
  { id: 867, Teacher: { firstName: "Ayesha", lastName: "Nawaz" } },
  {
    id: 909,
    Teacher: { firstName: "Interview", lastName: "/Training" },
  },
  { id: 935, Teacher: { firstName: "Rimsha", lastName: "Sajjad" } },
  { id: 1013, Teacher: { firstName: "Hadia", lastName: "Asif" } },
  { id: 1157, Teacher: { firstName: "Mona", lastName: "Hamdy" } },
  { id: 1523, Teacher: { firstName: "Laiba", lastName: "Rukhsar" } },
  { id: 1764, Teacher: { firstName: "Iqra", lastName: "Aitzaz" } },
  { id: 2348, Teacher: { firstName: "Bibi", lastName: "Jawaria" } },
  { id: 2330, Teacher: { firstName: "Noor", lastName: "Fatima" } },
  { id: 2357, Teacher: { firstName: "Kanwal", lastName: "Hamza" } },
  { id: 2425, Teacher: { firstName: "Muqadas", lastName: "Zahid" } },
  { id: 2547, Teacher: { firstName: "Ayesha", lastName: "Ameen" } },
  { id: 2608, Teacher: { firstName: "Marwa", lastName: "Taha" } },
  { id: 2626, Teacher: { firstName: "Marwa", lastName: "Mahmoud" } },
  { id: 2595, Teacher: { firstName: "Menna", lastName: "Mohamed" } },
  { id: 2641, Teacher: { firstName: "Hend", lastName: "Muhammed" } },
  { id: 3104, Teacher: { firstName: "Fatima", lastName: "Omer" } },
  { id: 3040, Teacher: { firstName: "Maryam", lastName: "Aftab" } },
  { id: 3134, Teacher: { firstName: "Amna", lastName: "Rashid" } },
  {
    id: 3112,
    Teacher: { firstName: "Hamna", lastName: "Bint E Zahir" },
  },
  {
    id: 3110,
    Teacher: { firstName: "Hafiza Asma", lastName: "Farooq" },
  },
  { id: 3171, Teacher: { firstName: "Kinza", lastName: "Asif" } },
  { id: 3197, Teacher: { firstName: "Shymaa", lastName: "Salama" } },
  { id: 3212, Teacher: { firstName: "Hanna", lastName: "Tamer" } },
  { id: 3207, Teacher: { firstName: "Khadija", lastName: "Dildar" } },
  { id: 3281, Teacher: { firstName: "Noor", lastName: "ul Huda" } },
  { id: 3267, Teacher: { firstName: "Muskan", lastName: "Ahmad" } },
  { id: 3291, Teacher: { firstName: "Shanzay", lastName: "Rehman" } },
  { id: 3330, Teacher: { firstName: "Sharmeen", lastName: "Suleman" } },
  { id: 3445, Teacher: { firstName: "Esha", lastName: "Shahid" } },
  { id: 3430, Teacher: { firstName: "Amna", lastName: "Adnan" } },
  { id: 3549, Teacher: { firstName: "Faiza", lastName: "Shafaqat" } },
  {
    id: 3555,
    Teacher: { firstName: "Amal", lastName: "Bille Hassan" },
  },
  { id: 3590, Teacher: { firstName: "Fatima", lastName: "Ali" } },
  { id: 3606, Teacher: { firstName: "Iqra", lastName: "Batool" } },
  { id: 3667, Teacher: { firstName: "Samiya", lastName: "Aslam" } },
  { id: 2566, Teacher: { firstName: "Hafsa", lastName: "Iqbal" } },
  { id: 3838, Teacher: { firstName: "Minahil", lastName: "Waseem" } },
  { id: 3853, Teacher: { firstName: "Laiba", lastName: "Nawaz" } },
  {
    id: 3854,
    Teacher: { firstName: "Zainab", lastName: "Binte Sultan" },
  },
  { id: 3876, Teacher: { firstName: "Javeria", lastName: "Islam" } },
  { id: 3900, Teacher: { firstName: "Nazish", lastName: "Ibrar" } },
  { id: 3912, Teacher: { firstName: "Khadija", lastName: "Kiran" } },
  { id: 3951, Teacher: { firstName: "Zahrah", lastName: "Batool" } },
  { id: 3950, Teacher: { firstName: "Sidra", lastName: "Hameed" } },
  { id: 3966, Teacher: { firstName: "Memoona", lastName: "Iqbal" } },
  { id: 3975, Teacher: { firstName: "Mariam", lastName: "Nour" } },
  { id: 4118, Teacher: { firstName: "Hajar", lastName: "Nourelddin" } },
  { id: 4117, Teacher: { firstName: "Saba", lastName: "Khan" } },
  { id: 4182, Teacher: { firstName: "Ayesha", lastName: "Tasadduq" } },
  { id: 4224, Teacher: { firstName: "Nimra", lastName: "Saleem" } },
  { id: 4239, Teacher: { firstName: "Sawsan", lastName: "Gomaa" } },
];

const studentEnrollment = async (teacher) => {
  try {
    // Step 1: Get all students
    const users = await db.user.findMany({
      where: {
        role: UserRole.STUDENT,
        archived: false,
        deleted: false,
        ...specificTeacher(teacher.id),
      },
      select: { id: true },
    });

    const userCount = await db.user.count({
      where: {
        role: UserRole.STUDENT,
        archived: false,
        deleted: false,
        ...specificTeacher(teacher.id),
      },
    });

    // console.log("Total users:", userCount);

    if (!users.length) {
      console.log("No students found!");
      return;
    }

    const csvData = [];

    for (const [index, user] of users.entries()) {
      // Step 2: Group by courseId to get count of slots per course
      const slotsGrouped = await db.slot.groupBy({
        by: ["courseId"],
        where: {
          User: { some: { id: user.id } },
          deleted: false,
          slotType: SlotType.REGULAR,
          status: SlotStatus.COMPLETE,
        },
        _count: { id: true },
      });

      // Step 3: Get latest completed slot per courseId
      for (const group of slotsGrouped) {
        // get parent slots
        const parentSlots = await db.slot.findMany({
          where: {
            courseId: group.courseId,
            AND: [
              { User: { some: { id: user.id } } },
              { User: { every: { archived: false, deleted: false } } },
            ],
            deleted: false,
            isParent: true,
            OR: [{ rRuleEnd: null }, { rRuleEnd: { gte: new Date() } }],
          },
          select: {
            id: true,
            addTimeStart: true,
            repeat: true,
            rRuleEnd: true,
            isParent: true,
            Course: { select: { title: true, id: true } },
            Parent: { select: { id: true, deleted: true } },
            User: {
              select: {
                id: true,
                role: true,
                Student: { select: { firstName: true, lastName: true } },
                Teacher: { select: { firstName: true, lastName: true } },
              },
            },
            Children: {
              where: {
                deleted: false,
                repeat: "no-repeat",
              },
              select: {
                id: true,
                addTimeStart: true,
              },
              orderBy: { id: "desc" },
            },
          },
        });

        const newArrayForLogs = parentSlots.map(
          ({ Children, ...rest }) => rest,
        );

        // console.dir(newArrayForLogs, { depth: null });

        const isAssigneeTeacher = parentSlots.some((parentSlot) => {
          const lastChild = parentSlot.Children[0];
          // generate occurrences of parent upto one more than this latestCompleteSlot
          const isNextOcc = nextOccExists({
            slot: parentSlot,
            lastChild,
          });

          if (isNextOcc?.status) {
            // assign this teacher to this student in the course (if not already assigned)
            // failed workflow because of custom weekly repeated classes which are shown as regular
            return true;
          } else {
            return false;
          }
        });

        if (isAssigneeTeacher) {
          const { id: studentId, name: studentName } = getName({
            parentSlot: parentSlots[0],
            userRole: UserRole.STUDENT,
          });
          const { id: teacherId, name: teacherName } = getName({
            parentSlot: parentSlots[0],
            userRole: UserRole.TEACHER,
          });

          // Collect rows for CSV
          if (
            teacherName ===
            `${teacher.Teacher.firstName} ${teacher.Teacher.lastName}`
          ) {
            console.log({
              index,
              studentName,
              teacherName,
              courseTitle: parentSlots[0].Course.title,
            });
            csvData.push({
              index,
              studentId,
              studentName,
              teacherName,
              teacherId,
              courseTitle: parentSlots[0].Course.title,
              courseId: parentSlots[0].Course.id,
            });
          }
        }
      }
    }
    console.log({ csvData: csvData.length });
    const alreadyEnrolmentOfStudent = [];
    const newEnroll = [];
    if (csvData.length > 0) {
      for (const obj of csvData) {
        console.log({ obj });
        const student = await db.student.findFirst({
          where: { userId: obj.studentId, deleted: false },
        });
        const course = await db.course.findFirst({
          where: { id: obj.courseId, deleted: false },
        });
        const teacher = await db.teacher.findFirst({
          where: { userId: obj.teacherId, deleted: false },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            Course: { where: { id: course.id } },
          },
        });

        const enrolmeExist = await db.courseEnrollment.findFirst({
          where: { deleted: false, studentId: student.id, courseId: course.id },
          include: {
            Teacher: { select: { id: true, firstName: true, lastName: true } },
          },
        });
        if (enrolmeExist) {
          alreadyEnrolmentOfStudent.push({
            studentName: `${student.firstName} ${student.lastName}`,
            teacherName: `${enrolmeExist.Teacher.firstName} ${enrolmeExist.Teacher.lastName}`,
            course: course.title,
          });
        } else {
          // assigned course to teacher if not assigned
          if (teacher?.Course && !teacher?.Course?.includes(course.id)) {
            await db.teacher.update({
              where: { id: teacher.id },
              data: { Course: { connect: { id: course.id } } },
            });
          }

          await db.courseEnrollment.create({
            data: {
              teacherId: teacher.id,
              courseId: course.id,
              studentId: student.id,
            },
          });
          newEnroll.push({
            studentName: `${student.firstName} ${student.lastName}`,
            teacherName: `${teacher.firstName} ${teacher.lastName}`,
            course: course.title,
          });
        }
      }
      // Convert array to CSV format manually:
      // const headers = 'Index,Student Name,Teacher Name,Course Title\n';
    }
    console.dir({ alreadyEnrolmentOfStudent }, { depth: null });
    if (alreadyEnrolmentOfStudent.length > 0) {
      const headers = "Index,Student Name,Teacher Name,Course Title\n";

      const rows = alreadyEnrolmentOfStudent
        .map(
          (row) =>
            `${row.index},"${row.studentName}","${row.teacherName}","${row.courseTitle}"`,
        )
        .join("\n");

      const csvContent = headers + rows;

      const filePath = path.join(__dirname, "student_enrollment_report.csv");

      fs.writeFileSync(filePath, csvContent, "utf8");
      console.log(`CSV file created: ${filePath}`);
    }
    console.log({ newEnroll: newEnroll.length });
  } catch (error) {
    console.error("Error:", error);
  } finally {
    await db.$disconnect();
  }
};

const StudentEnrollment = async () => {
  for (const teacher of teachers) {
    await studentEnrollment(teacher);
  }
};
StudentEnrollment();

// studentEnrollment();
