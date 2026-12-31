import { Request, Response } from "express";
import db from "../../db";
import {
  durationHandler,
  extractTimeAndConvertToMins,
  convertTimeToMinsInPatches,
  convertMinutesToHours,
  formatSlotTime,
  getNextClosestDay,
  CalculateMilliseconds,
} from "../../utils/slot/slot.utils";
import {
  AssessmentAttemptStatus,
  CourseType,
  LogAction,
  NotificationType,
  SlotHistoryAction,
  SlotStatus,
  SlotType,
  UserRole,
} from "@prisma/client";
import { createlogOperation } from "../../services/logOperation/logOperation";
import moment from "moment";
import { createNotification } from "../../services/notification/notification.services";
import { notificationTimeCheck } from "../../utils/notification/notification.utils";
import { addNotificationJob } from "../../BullMQ/processor/notification.processor";
// import { availableUsersTransformed } from '../../utils/slot/available.user';
import { sendTemplateEmail } from "../mail/mail.controller";
import { addEmailJob } from "../../BullMQ/processor/email.processor";
import { gettingLesson } from "../../utils/slot/slot-email.utils";
import { availableUsersTransformed } from "../../utils/slot/available.user";
import { generateNotificationForUser } from "../../sockets/notification.socket";

const statusColors: any = {
  SCHEDULED: {
    borderColor: "rgb(136,51,255)",
    backgroundColor: "rgba(136,51,255,0.05)",
  },
  COMPLETE: {
    borderColor: "rgb(51,97,255)",
    backgroundColor: "rgba(51,97,255,0.05)",
  },
  STUDENT_NO_SHOW: {
    borderColor: "rgb(230,46,46)",
    backgroundColor: "rgba(230,46,46, 0.05)",
  },
  TEACHER_NO_SHOW: {
    borderColor: "rgb(26,34,51)",
    backgroundColor: "rgba(26,34,51,0.05)",
  },
  INCOMPLETE: {
    borderColor: "rgb(107, 36, 12)",
    backgroundColor: "rgba(107, 36, 12,0.05)",
  },
  UNAVAILABLE: {
    borderColor: "rgb(20,204,176)",
    backgroundColor: "rgba(20,204,176,0.05)",
  },
  FREE: {
    borderColor: "rgb(250, 250, 250)",
    backgroundColor: "rgba(250, 250, 250,0.05)",
  },
  RAMADAN_BREAK: {
    borderColor: "rgb(209, 130, 130)",
    backgroundColor: "rgba(250, 250, 250,0.05)",
  },
  RAMADAN_OFF: {
    borderColor: "#F22E52",
    backgroundColor: "rgb(209, 130, 130)",
  },
};

const createSlot = async (req: Request, res: Response) => {
  try {
    const { parentSlots } = req.body;
    const userId = (req as any).userId;
    const isUser = await db.user.findFirst({
      where: { id: userId, deleted: false },
      select: {
        id: true,
        username: true,
        role: true,
      },
    });
    if (!isUser) {
      return res.status(400).json({ message: "User not found!" });
    }

    if (parentSlots.length === 0)
      return res
        .status(400)
        .json({ message: "Slot array must have one object!" });

    const sloTCreations: any = [];
    const logOperations: any = [];

    for (const slot of parentSlots) {
      const {
        courseId,
        mushafId,
        demoCourseId,
        slotType,
        status,
      }: {
        courseId?: number;
        mushafId?: number;
        demoCourseId?: number;
        slotType: string;
        status: SlotStatus;
      } = slot;

      const isRegularOrCoverUp =
        slotType === "REGULAR" || slotType === "COVER_UP";

      const invalidRegularOrCoverUp =
        isRegularOrCoverUp &&
        (demoCourseId || // demo id not allowed here
          (!courseId && !mushafId) || // need at least one
          (courseId && mushafId)); // but not both

      const invalidDemo =
        slotType === "DEMO" && (!demoCourseId || courseId || mushafId);

      if (invalidRegularOrCoverUp || invalidDemo) {
        return res.status(400).json({
          message:
            slotType === "DEMO"
              ? "For DEMO slot, provide only demoCourseId"
              : "For REGULAR or COVER_UP slot, provide only courseId",
        });
      }

      if (
        slotType === SlotType.NOT_AVAILABLE &&
        status !== SlotStatus.UNAVAILABLE
      ) {
        return res.status(400).json({
          message:
            "Slot Status should be UNAVAILABLE and Slot type should be NOT AVAILABLE!",
        });
      }

      if (
        slot.slotType === SlotType.REGULAR ||
        slot.slotType === SlotType.DEMO ||
        (slot.slotType === SlotType.COVER_UP && slot?.forceCreate !== true)
      ) {
        const studentValidation: any = await availableUsersTransformed(
          slot,
          "STUDENT",
        );

        // console.log({ studentValidation });
        if (studentValidation && !studentValidation?.users) {
          return res.status(400).json({
            message: studentValidation,
          });
        } else if (
          studentValidation &&
          studentValidation?.users[0]?.data?.length === 0
        ) {
          return res.status(400).json({
            message: `Slot already exists for the ${
              studentValidation?.userByRole[0]?.role
            }  ${
              studentValidation?.userByRole[0]?.username
            } this timeframe (${moment(slot.addTimeStart)
              .tz(slot.timezone)
              .format("hh:mm a")} - ${moment(slot.addTimeEnd)
              .tz(slot.timezone)
              .format("hh:mm a")}) ${
              slot?.repeat == "Daily"
                ? " Today or next day"
                : slot?.repeat === "Weekly"
                  ? " This or next Week"
                  : slot?.repeat === "no-repeat"
                    ? ""
                    : "Month"
            } `,
          });
        }

        if (
          slot.slotType === SlotType.DEMO ||
          slot.slotType === SlotType.REGULAR
        ) {
          const student = await db.user.findFirst({
            where: {
              id: {
                in: slot?.users?.map((user: any) => user?.id),
              },
              role: UserRole.STUDENT,
            },
            select: { Student: { select: { alternateEmail: true } } },
          });
          if (!student?.Student?.alternateEmail) {
            return res.status(400).json({
              message: "Please enter Student's personal email address!",
            });
          }
        }
      }

      const isSunday = moment(slot?.addTimeStart)
        .utc()
        .tz(slot?.timezone)
        .get("day");
      if (isSunday === 0) {
        return res
          .status(400)
          .json({ message: "You can't create a class on sunday" });
      }
      const borderColor: string = statusColors[status].borderColor;
      const backgroundColor: string = statusColors[status].backgroundColor;
      let teacherId: number | undefined;
      // validating users
      if (
        slotType !== SlotType.RAMADAN_BREAK &&
        slotType !== SlotType.BREAK &&
        slotType !== SlotType.LEAVE &&
        slotType !== SlotType.NOT_AVAILABLE
      ) {
        if (slot.users.length < 2)
          return res.status(400).json({ message: "User must be at least 2!" });
      }

      if (
        slot.slotType !== SlotType.REGULAR &&
        slot.slotType !== SlotType.DEMO &&
        slot.slotType !== SlotType.COVER_UP
      ) {
        let userQueryCondition = {
          ...(+slot.slotTimeStart < +slot.slotTimeEnd && {
            UserTimeInfo: {
              some: {
                startTime: { lte: +slot.slotTimeStart },
                endTime: { gte: +slot.slotTimeEnd },
              },
            },
          }),
          ...(+slot.slotTimeStart > +slot.slotTimeEnd && {
            AND: [
              {
                UserTimeInfo: {
                  some: {
                    startTime: {
                      lte: +slot.slotTimeStart,
                    },
                    endTime: {
                      equals: 1440,
                    },
                  },
                },
              },
              {
                UserTimeInfo: {
                  some: {
                    endTime: {
                      gte: +slot.slotTimeEnd,
                    },
                    startTime: {
                      equals: 0,
                    },
                  },
                },
              },
            ],
          }),
        };
        //validating users availablity

        for (const user of slot.users) {
          const dbUser = await db.user.findFirst({
            where: {
              id: user.id,
              OR: [
                { Student: { deleted: false } },
                {
                  Admin: userQueryCondition,
                },
                {
                  LmsManager: userQueryCondition,
                },
                {
                  Teacher: userQueryCondition,
                },
                {
                  Scheduler: userQueryCondition,
                },
                {
                  MainScheduler: userQueryCondition,
                },
                {
                  Agent: userQueryCondition,
                },
                {
                  Hr: userQueryCondition,
                },
              ],
            },
          });
          // console.log(
          //   '================================================user available!=================================================',
          //   dbUser
          // );
          if (!dbUser) {
            return res.status(400).json({
              message: "User not available!",
            });
          }
          if (dbUser.role === "TEACHER") {
            teacherId = dbUser?.id;
          }
        }
      }
      if (slot.slotType === SlotType.DEMO) {
        let userQueryCondition = {
          ...(+slot.slotTimeStart < +slot.slotTimeEnd && {
            UserTimeInfo: {
              some: {
                startTime: { lte: +slot.slotTimeStart },
                endTime: { gte: +slot.slotTimeEnd },
              },
            },
          }),
          ...(+slot.slotTimeStart > +slot.slotTimeEnd && {
            AND: [
              {
                UserTimeInfo: {
                  some: {
                    startTime: {
                      lte: +slot.slotTimeStart,
                    },
                    endTime: {
                      equals: 1440,
                    },
                  },
                },
              },
              {
                UserTimeInfo: {
                  some: {
                    endTime: {
                      gte: +slot.slotTimeEnd,
                    },
                    startTime: {
                      equals: 0,
                    },
                  },
                },
              },
            ],
          }),
        };
        //validating users availablity

        for (const user of slot.users) {
          const dbUser = await db.user.findFirst({
            where: {
              id: user.id,
              OR: [
                { Student: { deleted: false } },
                {
                  Admin: userQueryCondition,
                },
                {
                  LmsManager: userQueryCondition,
                },
                {
                  Teacher: userQueryCondition,
                },
                {
                  Scheduler: userQueryCondition,
                },
                {
                  MainScheduler: userQueryCondition,
                },
                {
                  Agent: userQueryCondition,
                },
                {
                  Hr: userQueryCondition,
                },
              ],
            },
          });
          // console.log(
          //   '================================================user available!=================================================',
          //   dbUser
          // );
          if (!dbUser) {
            return res.status(400).json({
              message: "User not available!",
            });
          }
          if (dbUser.role === "TEACHER") {
            teacherId = dbUser?.id;
          }
        }
      }
      console.log({ teacherId });
      let lessonId: number | undefined;
      let unitId: number | undefined;

      let demoCourse = null;
      let mushafCourse = null;
      if (
        slotType !== SlotType.BREAK &&
        slotType !== SlotType.LEAVE &&
        slotType !== SlotType.MEETING &&
        slotType !== SlotType.INTERVIEW &&
        slotType !== SlotType.NOT_AVAILABLE &&
        slotType !== SlotType.RAMADAN_BREAK &&
        slotType !== SlotType.TRAINING
      ) {
        if (courseId) {
          const course = await db.course.findFirst({
            where: { deleted: false, id: +courseId },
            select: {
              id: true,
              title: true,
              UnitSequence: {
                where: { deleted: false },
                orderBy: { sequence: "asc" },
                take: 1,
                select: {
                  sequence: true,
                  Unit: {
                    select: {
                      id: true,
                      title: true,
                      LessonSequence: {
                        where: { deleted: false },
                        orderBy: { sequence: "asc" },
                        take: 1,
                        select: {
                          sequence: true,
                          Lesson: {
                            select: {
                              id: true,
                              title: true,
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          });

          if (!course) {
            return res.status(400).json({ message: "Course not found!" });
          } else {
            if (slotType === SlotType.REGULAR) {
              const firstUnit = course?.UnitSequence.map((c) => {
                return c;
              })[0];
              const firstLesson = firstUnit?.Unit.LessonSequence.map(
                (lesson) => {
                  return lesson;
                },
              )[0];

              unitId = firstUnit?.Unit?.id;
              lessonId = firstLesson?.Lesson?.id;
              if (!unitId) {
                return res.status(400).json({
                  message:
                    "A Slot must only be created if the Course already has at least one Unit!",
                });
              }
              if (!lessonId) {
                return res.status(400).json({
                  message:
                    "A Slot must only be created if the Course already has at least one Lesson!",
                });
              }
            }
          }
        } else if (demoCourseId) {
          demoCourse = await db.demoCourse.findFirst({
            where: { id: +demoCourseId, deleted: false },
            select: {
              id: true,
              title: true,
              Assessments: { select: { id: true } },
            },
          });
          if (!demoCourse) {
            return res.status(400).json({ message: "DemoCourse not found!" });
          }
          if (!demoCourse?.Assessments) {
            return res.status(400).json({
              message:
                "This demo course has no assessments. Please create an assessment first!",
            });
          }
        } else if (mushafId) {
          mushafCourse = await db.mushaf.findFirst({
            where: { id: +mushafId, deleted: false },
            select: {
              id: true,
              title: true,
            },
          });
          if (!mushafCourse) {
            return res.status(400).json({ message: "Mushaf not found!" });
          }
        }
      }

      const startTimeInUTCMins = extractTimeAndConvertToMins({
        utcString: slot.addTimeStart,
      });

      const endTimeInUTCMins = extractTimeAndConvertToMins({
        utcString: slot.addTimeEnd,
      });

      const slotInfo = convertTimeToMinsInPatches(
        convertMinutesToHours({
          minutes: startTimeInUTCMins,
        }),
        convertMinutesToHours({
          minutes: endTimeInUTCMins,
        }),
        "UTC",
      )?.filter((slot: any) => slot.startTime !== slot.endTime);

      // check whether users are archived or not
      if (slot?.users?.length !== 0) {
        const archivedUsersStatus = await db.user.findMany({
          where: {
            id: {
              in: slot.users.map((user: any) => user.id),
            },
            archived: true,
          },
        });

        if (archivedUsersStatus.length !== 0) {
          return res.status(400).json({
            message: `"${archivedUsersStatus?.map(
              (user: any) =>
                user.username +
                `${archivedUsersStatus?.length > 1 ? ", " : ""}`,
            )}" archvied!`,
          });
        }
      }

      if (slotType === SlotType.REGULAR) {
        const user: any = await db.user.findFirst({
          where: {
            id: { in: slot?.users?.map((user: any) => user?.id) },
            role: UserRole.STUDENT,
            deleted: false,
          },
          select: {
            email: true,
            Student: {
              select: {
                id: true,
                zoomPassword: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    ...(demoCourseId && { demoCourseId: +demoCourseId }),
                    ...(courseId && { courseId: +courseId }),
                    // a Mushaf class needs the student's Mushaf enrollment with this
                    // teacher; without this any of their course enrollments passed, and
                    // the session then could not be started
                    ...(mushafId && { mushafId: +mushafId }),
                    Teacher: { User: { id: teacherId } },
                  },
                  select: { id: true, isCompleted: true },
                },
              },
            },
          },
        });

        if (courseId) {
          const course = await db.course.findUnique({
            where: { deleted: false, id: courseId },
            select: {
              id: true,
              Subject: {
                where: { deleted: false },
                select: { id: true, type: true },
              },
            },
          });
          if (!course) {
            return res.status(400).json({
              message: "Course not found!",
            });
          }

          console.dir(user, { depth: null });
        } else if (mushafId) {
          const mushaf = await db.mushaf.findUnique({
            where: { deleted: false, id: mushafId },
            select: {
              id: true,
              title: true,
            },
          });
          if (!mushaf) {
            return res.status(400).json({
              message: "Mushaf not found!",
            });
          }
        } else {
          return res.status(400).json({
            message: "Course id is required for regular slot!",
          });
        }

        if (!user?.email || !user?.Student?.zoomPassword) {
          return res.status(400).json({
            message: "Please add zoom-password and zoom-email first!",
          });
        }
        if (
          user?.Student?.CourseEnrollment[0]?.id &&
          user?.Student?.CourseEnrollment[0]?.isCompleted === true
        ) {
          return res.status(400).json({
            message: "The student has already completed this course!",
          });
        } else if (!user?.Student?.CourseEnrollment[0]?.id) {
          return res.status(400).json({
            message: mushafId
              ? "A Mushaf Slot can only be created if the student is enrolled in the Mushaf with this teacher! Add the Mushaf with this teacher in the student's profile first."
              : "A Regular Slot can only be created if the student is enrolled in the given course and assigned to that teacher!",
          });
        }
      } else if (slotType === SlotType.DEMO) {
        const user: any = await db.user.findFirst({
          where: {
            id: { in: slot?.users?.map((user: any) => user?.id) },
            role: UserRole.STUDENT,
            deleted: false,
          },
          select: {
            email: true,
            Student: {
              select: {
                id: true,
                zoomPassword: true,
                CourseEnrollment: {
                  where: {
                    deleted: false,
                    ...(demoCourseId && { demoCourseId: +demoCourseId }),
                    ...(courseId && { courseId: +courseId }),
                    Teacher: { User: { id: teacherId } },
                  },
                  select: { id: true, isCompleted: true },
                },
              },
            },
          },
        });

        if (demoCourseId) {
          const demoCourse = await db.demoCourse.findUnique({
            where: { deleted: false, id: demoCourseId },
            select: {
              id: true,
            },
          });
          if (!demoCourse) {
            return res.status(400).json({
              message: "Demo course not found!",
            });
          }
        } else {
          return res.status(400).json({
            message: "Demo Course id is required for demo slot!",
          });
        }

        if (!user?.Student?.CourseEnrollment[0]?.id) {
          return res.status(400).json({
            message:
              "A Demo Slot can only be created if the student is enrolled in the given course and assigned to that teacher!",
          });
        }
      }

      const sloTCreate = db.slot.create({
        data: {
          zoomlink: slot?.zoomlink,
          SlotTimeInfo: {
            createMany: {
              data: slotInfo?.map((slot: any) => ({
                startTime: slot?.startTime,
                endTime: slot?.endTime,
              })),
            },
          },

          addDate: slot.addDate,
          timeStartInMin: +slot.slotTimeStart,
          timeEndInMin: +slot?.slotTimeEnd === 0 ? 1440 : +slot.slotTimeEnd,
          addTimeEnd: slot?.addTimeEnd,
          addTimeStart: slot?.addTimeStart,
          ...(slot.slotType === "BREAK" || slot.slotType === "LEAVE"
            ? { backgroundColor: "#EDEFF2", borderColor: "#334466" }
            : {
                backgroundColor,
                borderColor,
              }),
          ...(slot.repeat !== "no-repeat"
            ? {
                duration: durationHandler({
                  addTimeEnd: slot.addTimeEnd,
                  addTimeStart: slot.addTimeStart,
                }),
              }
            : {}),
          slotType: slot.slotType,
          timezone: slot.timezone,
          status: slot.status,
          isParent: slot.repeat === "no-repeat" ? false : true,
          ...(slot.slotType !== SlotType.BREAK &&
          slot.slotType !== SlotType.LEAVE &&
          slot.slotType !== SlotType.MEETING &&
          slot.slotType !== SlotType.INTERVIEW &&
          slot.slotType !== SlotType.TRAINING &&
          slot.slotType !== SlotType.RAMADAN_BREAK &&
          slot.slotType !== SlotType.NOT_AVAILABLE
            ? {
                ...(slot.courseId
                  ? { Course: { connect: { id: +slot?.courseId } } }
                  : slot?.demoCourseId
                    ? { DemoCourse: { connect: { id: +slot?.demoCourseId } } }
                    : slot?.mushafId
                      ? { Mushaf: { connect: { id: +slot?.mushafId } } }
                      : {}),
              }
            : {}),
          notes: slot?.notes,
          repeat: slot.repeat,
          User: {
            connect: slot.users.map(({ id }: { id: number }) => ({
              id,
            })),
          },
        },
        include: {
          User: {
            select: {
              id: true,
              role: true,
              username: true,
              email: true,
              unsubscribe: true,
              Student: {
                select: {
                  firstName: true,
                  lastName: true,
                  alternateEmail: true,
                  zoomPassword: true,
                  timezone: true,
                },
              },
              Teacher: {
                select: {
                  firstName: true,
                  lastName: true,
                  alternateEmail: true,
                  timezone: true,
                },
              },
            },
          }, // done by shahmir
          Course: true,
          Mushaf: true,
          DemoCourse: {
            select: {
              id: true,
              title: true,
              Assessments: { select: { id: true } },
            },
          },
        },
      });

      sloTCreations.push(sloTCreate);

      const performedOn = slot?.users?.map(({ id }: { id: number }) => ({
        id,
      }));

      const usersDetail = await db.user.findMany({
        where: { id: { in: performedOn?.map((id: any) => id?.id) } },
      });

      //       const description = `

      // <p>
      //         ${
      //           slot?.slotType?.charAt(0)?.toUpperCase() +
      //           slot?.slotType?.slice(1)?.toLowerCase()
      //         } -
      //       ${
      //         slot?.status?.charAt(0)?.toUpperCase() +
      //         slot?.status?.slice(1)?.toLowerCase()
      //       }
      //  slot is created successfully by "${isUser?.username}!"</p>

      //           <p>This implies to:</p>

      //   <ol style="margin-left: 15px;">
      //     ${usersDetail
      //       ?.map((user: any) => `<li>${user?.username} (${user?.role})</li>`)
      //       ?.join("")}
      //   </ol>

      // `;

      const description = `
<p>
  ${
    slot?.slotType?.charAt(0)?.toUpperCase() +
    slot?.slotType?.slice(1)?.toLowerCase()
  } -
  ${
    slot?.status?.charAt(0)?.toUpperCase() +
    slot?.status?.slice(1)?.toLowerCase()
  } slot was ${
    slot?.forceCreate ? "forcefully created" : "created"
  } successfully by <strong>${isUser?.username}</strong>.
</p>

${
  slot?.forceCreate
    ? `<p><strong>Note:</strong> This slot was forcefully created, overriding any existing conflicts or restrictions.</p>`
    : ""
}

<p>This applies to:</p>

<ol style="margin-left: 15px;">
  ${usersDetail
    ?.map((user: any) => `<li>${user?.username} (${user?.role})</li>`)
    .join("")}
</ol>
`;

      const logOperation = createlogOperation({
        action: LogAction.SLOT_CREATED,
        description: description,
        actionBy: +userId,
        performedOn,
      });
      logOperations.push(logOperation);

      // const createQuitDetail= await
    }

    // Execute transaction operation results
    const results = await db.$transaction([...sloTCreations, ...logOperations]);
    const allCreatedSlots = results.slice(0, sloTCreations.length);

    if (allCreatedSlots?.length > 0) {
      const getLessons = await gettingLesson(allCreatedSlots);

      if (getLessons && getLessons?.student?.unsubscribe === false) {
        if (getLessons?.firstSlotNew?.slotType === SlotType.REGULAR) {
          // sending email notification for regular class
          const templateType =
            getLessons?.courseType === CourseType.ENGLISH
              ? "regular-session-eng"
              : "regular-session";
          if (getLessons) {
            // get next closest date
            const closeDay = getNextClosestDay(getLessons.formatedTime);
            sendTemplateEmail({
              userId: getLessons?.student?.id,
              userEmail: `${getLessons?.student?.alternateEmail}`,
              username: `${getLessons?.student?.firstName} ${getLessons?.student?.lastName}`,
              teacherName: `${getLessons?.teacher?.firstName} ${getLessons?.teacher?.lastName}`,
              course: getLessons?.courseTitle || getLessons?.firstSlotNew?.Mushaf?.title || 'Mushaf',
              lesson: getLessons?.lessons?.flat()?.length,
              closeDay: closeDay,
              time: getLessons?.formatedTime,
              templateType,
              mailSubject:
                "Congratulations, your regular session details are enclosed",
              zoomlink: getLessons?.firstSlotNew?.zoomlink,
            });

            addEmailJob({
              jobName: "processEmail",
              slot: { ...getLessons?.firstSlotNew, login: true },
              delay: 900000, // 15 min
            });

            addEmailJob({
              jobName: "processEmail",
              slot: { ...getLessons?.firstSlotNew, checklist: true },
              delay: 1.8e6, // 30 min
            });

            addEmailJob({
              jobName: "processEmail",
              slot: { ...getLessons?.firstSlotNew, terms: true },
              delay: 8.64e7, // 24 hours
            });
          }
        }
      }

      for (const slot of allCreatedSlots) {
        // creating Quit detail for new slots
        if (
          slot?.slotType === SlotType.REGULAR &&
          slot?.repeat !== "no-repeat"
        ) {
          const student = slot?.User?.filter(
            (user: any) => user?.role === UserRole.STUDENT,
          );
          const teacher = slot?.User?.filter(
            (user: any) => user?.role === UserRole.TEACHER,
          );
          const existingSlots = await db.slot.findMany({
            where: {
              deleted: false,
              QuitDetails: { isNot: null },
              Course: { id: slot?.Course?.id },
              repeat: { not: "no-repeat" },
              AND: [
                { User: { some: { id: student[0]?.id } } },
                { User: { some: { id: teacher[0]?.id } } },
              ],
            },
            orderBy: { createdAt: "asc" },
            include: {
              User: { select: { Student: true, Teacher: true } },
              Children: { where: { deleted: false } },
              QuitDetails: {
                where: { deleted: false, quitDate: null },
              },
            },
          });
          if (existingSlots?.length === 0) {
            await db.quitDetails.create({
              data: {
                Slot: { connect: { id: slot?.id } },
                ...(student[0]?.id && {
                  Student: { connect: { userId: student[0]?.id } },
                }),
                ...(teacher[0]?.id && {
                  Teacher: { connect: { userId: teacher[0]?.id } },
                }),
              },
            });
          } else {
            const slotWithQuit = existingSlots.find(
              (exist) => exist?.QuitDetails !== null,
            );
            const existAfter = slotWithQuit
              ? moment(slotWithQuit?.addTimeStart).isAfter(slot?.addTimeStart)
              : null;
            if (existAfter) {
              await db.quitDetails.update({
                where: { id: slotWithQuit?.QuitDetails?.id },
                data: {
                  Slot: { connect: { id: slot?.id } },
                },
              });
            } else {
              if (slotWithQuit?.rRuleEnd) {
                const rRuleEndBefore = slotWithQuit
                  ? moment(slotWithQuit?.rRuleEnd).isBefore(slot?.addDate)
                  : null;
                if (rRuleEndBefore) {
                  const otherSlots = await db.slot.findMany({
                    where: {
                      id: { notIn: [slotWithQuit?.id, slot?.id] },
                      OR: [
                        { rRuleEnd: { gte: slot?.addTimeEnd } },
                        { rRuleEnd: null },
                      ],
                      deleted: false,
                      Course: { id: slot?.Course?.id },
                      repeat: { not: "no-repeat" },
                      AND: [
                        { User: { some: { id: student[0]?.id } } },
                        { User: { some: { id: teacher[0]?.id } } },
                      ],
                    },
                  });

                  if (otherSlots?.length === 0) {
                    await db.quitDetails.create({
                      data: {
                        Slot: { connect: { id: slot?.id } },
                        ...(student[0]?.id && {
                          Student: { connect: { userId: student[0]?.id } },
                        }),
                        ...(teacher[0]?.id && {
                          Teacher: { connect: { userId: teacher[0]?.id } },
                        }),
                      },
                    });
                  }
                }
              }
            }
          }
        }
        const courseType = slot?.Course?.type;
        const todayDate = moment().utc().format();
        const isAfter = moment(slot?.addTimeStart).isSameOrAfter(todayDate);

        // sending email notification for demo class
        if (slot?.slotType === SlotType.DEMO) {
          if (slot?.DemoCourse?.Assessments) {
            const assessment = slot?.DemoCourse?.Assessments;

            const studentUser = slot?.User?.find(
              (user: any) => user?.role === UserRole.STUDENT,
            );

            const teacherUser = slot?.User?.find(
              (user: any) => user?.role === UserRole.TEACHER,
            );

            const student = await db.student.findFirst({
              where: { userId: studentUser?.id, deleted: false },
              select: { id: true },
            });

            const existing = await db.assessmentAttempt.findFirst({
              where: {
                assessmentId: assessment?.id,
                studentId: student?.id,
                status: AssessmentAttemptStatus?.IN_PROGRESS,
                deleted: false,
                Slot: { deleted: false, id: slot?.id },
              },
            });

            const teacher = await db.teacher.findFirst({
              where: { userId: teacherUser?.id, deleted: false },
            });

            if (!student) {
              console.log("Student not found, skipping assessment attempt");
            } else {
              if (!existing) {
                await db.assessmentAttempt.create({
                  data: {
                    assessmentId: assessment?.id,
                    studentId: student?.id,
                    teacherId: teacher?.id,
                    Slot: {
                      connect: { id: slot?.id },
                    },
                    status: AssessmentAttemptStatus.IN_PROGRESS,
                  },
                });

                // 🔔 Get ADMIN + HR
                const adminsHr = await db.user.findMany({
                  where: {
                    deleted: false,
                    role: {
                      in: [UserRole.ADMIN, UserRole.HR, UserRole.LMS_MANAGER],
                    },
                  },
                  select: { id: true },
                });

                // 🔔 Get Teacher User ID
                const notificationteacherUser = await db.user.findFirst({
                  where: { Teacher: { id: teacherUser?.id } },
                  select: { id: true },
                });

                const notifyUserIds = [
                  ...adminsHr?.map((u) => u?.id),
                  notificationteacherUser?.id,
                ].filter(Boolean) as number[];

                if (notifyUserIds?.length > 0) {
                  generateNotificationForUser({ userIds: notifyUserIds });
                }
              }
            }
          }
        }

        if (
          slot?.slotType === SlotType.DEMO &&
          //courseType  !== 'English' &&
          isAfter
        ) {
          const student = slot?.User?.find(
            (user: any) => user?.role === UserRole.STUDENT,
          );
          const teacher = slot?.User?.find(
            (user: any) => user?.role === UserRole.TEACHER,
          );

          if (slot?.DemoCourse?.Assessments) {
            const assessment = slot?.DemoCourse?.Assessments;

            const studentUser = slot?.User?.find(
              (user: any) => user?.role === UserRole.STUDENT,
            );

            const teacherUser = slot?.User?.find(
              (user: any) => user?.role === UserRole.TEACHER,
            );

            const student = await db.student.findFirst({
              where: { userId: studentUser?.id, deleted: false },
              select: { id: true },
            });

            const existing = await db.assessmentAttempt.findFirst({
              where: {
                assessmentId: assessment?.id,
                studentId: student?.id,
                status: AssessmentAttemptStatus?.IN_PROGRESS,
                deleted: false,
                Slot: { deleted: false, id: slot?.id },
              },
            });

            const teacher = await db.teacher.findFirst({
              where: { userId: teacherUser?.id, deleted: false },
            });

            if (!student) {
              console.log("Student not found, skipping assessment attempt");
            } else {
              if (!existing) {
                await db.assessmentAttempt.create({
                  data: {
                    assessmentId: assessment?.id,
                    studentId: student?.id,
                    teacherId: teacher?.id,
                    Slot: {
                      connect: { id: slot?.id },
                    },
                    status: AssessmentAttemptStatus.IN_PROGRESS,
                  },
                });

                // 🔔 Get ADMIN + HR
                const adminsHr = await db.user.findMany({
                  where: {
                    deleted: false,
                    role: {
                      in: [UserRole.ADMIN, UserRole.HR, UserRole.LMS_MANAGER],
                    },
                  },
                  select: { id: true },
                });

                // 🔔 Get Teacher User ID
                const notificationteacherUser = await db.user.findFirst({
                  where: { Teacher: { id: teacherUser?.id } },
                  select: { id: true },
                });

                const notifyUserIds = [
                  ...adminsHr?.map((u) => u?.id),
                  notificationteacherUser?.id,
                ].filter(Boolean) as number[];

                if (notifyUserIds?.length > 0) {
                  generateNotificationForUser({ userIds: notifyUserIds });
                }
              }
            }
          }

          const templateType =
            courseType === CourseType.ENGLISH
              ? "demo-assessment-session-booked-eng"
              : "demo-assessment-session-booked";
          const formattedTime = formatSlotTime(slot);
          sendTemplateEmail({
            userId: student?.id,
            userEmail: `${student?.Student?.alternateEmail}`,
            username: `${student?.Student?.firstName} ${student?.Student?.lastName}`,
            teacherName: `${teacher?.Teacher?.firstName} ${teacher?.Teacher?.lastName}`,
            templateType,
            mailSubject: "Your Assessment Session is Confirmed at Tawhid Academy",
            time: formattedTime,
            zoomlink: slot?.zoomlink,
          });
          addEmailJob({
            jobName: "processEmail",
            slot,
            delay: 900000, // 15 min
          });
          const remainingMilliseconds = CalculateMilliseconds(
            slot?.addTimeStart.toISOString(),
          );
          const halfHourInMiliSec = 1.8e6;
          // if the remaining milliseconds are grater then half hour (30 minutes)then add
          if (remainingMilliseconds > halfHourInMiliSec) {
            addEmailJob({
              jobName: "processEmail",
              slot: { ...slot, reminder: true },
              delay: remainingMilliseconds - halfHourInMiliSec,
            });
          }
        }

        // creating Slot history
        const newUserIds = slot.User.map((user: any) => user.id);
        const description = `SlotType is ${slot?.slotType} and slotStatus is ${slot?.status}`;
        await db.slotHistory.create({
          data: {
            action: SlotHistoryAction.SLOT_CREATED,
            description,
            slotId: slot?.id,
            userId,
          },
        });
        // check if the time of slot is remain 15 minutes then it add the slot in queue for notification
        const isSlotOverLaped = notificationTimeCheck({
          addDateTime: slot?.addTimeStart,
          remainMinut: 15,
        });
        if (isSlotOverLaped?.milliSecond !== null) {
          const upcommingSlot = {
            slot: slot,
            slotDate: slot?.addTimeStart,
          };
          addNotificationJob({
            slot: upcommingSlot,
            delay: isSlotOverLaped?.milliSecond,
          });
        }
        await createNotification({
          createdBy: userId,
          description: `New slot is created by ${
            isUser.role + " " + isUser.username
          }!`,
          res,
          type: NotificationType.SLOT_CREATED,
          users: newUserIds,
          slotId: slot.id,
        });
      }
    }

    return res.status(200).json({ message: "Slot created successfully!" });
  } catch (error) {
    console.log("error in creating slot===>>>", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

export { createSlot };
