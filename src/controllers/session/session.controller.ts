import {
  LearningContentType,
  LmsLogAction,
  LmsLogEntityType,
  SlotStatus,
  SlotType,
  UserRole,
} from "@prisma/client";
import { Request, Response } from "express";
import { validateRequiredFields } from "../../utils/validateRequiredFields";
import db from "../../db";
import {
  convertMinutesToHours,
  convertTimeToMinsInPatches,
  extractTimeAndConvertToMins,
  findRootSlotFor,
  utcTimeToUtcMinutes,
} from "../../utils/slot/slot.utils";
import { getStudentId } from "../../utils/session.utils";
import { createLmsLog } from "../../services/lmsLog.service";
import { generateNotificationForUser } from "../../sockets/notification.socket";
import { acquireLockBestEffort, releaseLock } from "../../utils/redis/lock";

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

const startSessionUnlocked = async (req: Request, res: Response) => {
  try {
    // Start the session
    const userId = (req as any).userId;

    // As only teacher is able to access this api
    const teacher = await db.teacher.findFirst({
      where: { User: { id: +userId } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
      },
    });

    if (!teacher) {
      return res.status(400).json({
        message: "Only teacher can start session, Teacher not found!",
      });
    }

    // Extract and validate input parameters
    const {
      lessonId,
      slotId,
      addDate,
      addTimeStart,
      addTimeEnd,
      slotStatus,
      slotType,
      users,
      timezone,
      courseId,
      mushafId,
      demoCourseId,
    }: {
      lessonId: number;
      addDate: string;
      addTimeStart: string;
      addTimeEnd: string;
      slotId: number;
      slotStatus: SlotStatus;
      users: { id: number; role: string }[];
      slotType: SlotType;
      timezone: string;
      courseId?: number;
      mushafId?: number;
      demoCourseId?: number;
    } = req.body;

    const requiredFields = ["slotId", "slotType"];
    const missingFields = validateRequiredFields(req.body, requiredFields);

    if (missingFields.length > 0) {
      return res.status(400).json({
        message: "These fields are required!",
        missingFields,
      });
    }

    const isSlot = await db.slot.findFirst({
      where: { deleted: false, id: +slotId },
    });

    if (!isSlot) return res.status(400).json({ message: "Slot not found!" });

    const root = await findRootSlotFor(+slotId);
    let grandParentId: number = +slotId;
    if (root) {
      grandParentId = root.id;
    }
    // console.log({ grandParentId });

    // Only Regular, Coverup and Demo slots can have session start
    if (
      isSlot?.slotType !== SlotType.REGULAR &&
      isSlot?.slotType !== SlotType.COVER_UP &&
      isSlot?.slotType !== SlotType.DEMO
    ) {
      return res.status(400).json({
        message: "Only Regular, Coverup and Demo slots can have session start!",
      });
    }

    const studentId = getStudentId(users);

    // check enrollment of student in course
    if (!studentId) {
      return res.status(400).json({
        message: "StudentId not found!",
      });
    }

    const student = await db.student.findFirst({
      where: { userId: +studentId, deleted: false },
      select: {
        id: true,
        firstName: true,
        lastName: true,
      },
    });

    if (!student) {
      return res.status(400).json({
        message: "Student not found!",
      });
    }
    const studentName =
      `${student?.firstName || ""} ${student?.lastName || ""}`.trim();

    const teacherName =
      `${teacher?.firstName || ""} ${teacher?.lastName || ""}`.trim();
    // in future we will remove check for demo as well, right now only keeping for regular slots
    let isCourseEnrollment: any = false;
    let lesson: any = null;
    let assessment: any = null;
    let isCourse: any = null;
    let isMushafCourse: any = null;
    let currentSlotId = isSlot?.id;

    const isMushaf = mushafId ? true : false;

    if (isSlot?.slotType !== SlotType.DEMO) {
      if (!isMushaf) {
        if (!courseId) {
          return res.status(400).json({ message: "Course id is required!" });
        }
        // validate course existence and assignment to teacher
        isCourse = await db.course.findFirst({
          where: {
            id: +courseId,
            deleted: false,
            Teacher: { some: { id: teacher?.id } },
          },
          select: {
            id: true,
            title: true,
          },
        });

        if (!isCourse) {
          return res
            .status(400)
            .json({ message: "Course not found or not assigned to teacher!" });
        }

        isCourseEnrollment = await db.courseEnrollment.findFirst({
          where: {
            courseId: +courseId,
            ...(isSlot?.slotType !== SlotType.COVER_UP && {
              teacherId: teacher?.id,
            }),

            Student: { userId: +studentId },
            deleted: false,
            isSkipped: false,
          },
          select: {
            isCompleted: true,
            id: true,
            teacherId: true,
            LessonAttempt: {
              where: { lessonId, deleted: false },
              select: {
                lessonId: true,
                id: true,
                QuizAttempt: true,
                LearningAttempts: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
        });

        if (!isCourseEnrollment) {
          return res.status(400).json({
            message:
              "Student not enrolled in this course or student-teacher not matched!",
          });
        }

        if (isCourseEnrollment?.isCompleted) {
          return res.status(400).json({
            message: "Course is already completed!",
          });
        }

        lesson = await db.lesson.findFirst({
          where: { id: +lessonId, deleted: false },
          select: {
            id: true,
            title: true,
            Unit: {
              where: { Course: { some: { id: courseId } } },
              select: { id: true },
            },
            Quiz: { where: { deleted: false } },
            ActivitySequence: {
              where: {
                deleted: false,
              },
              select: {
                id: true,
                activityId: true,
                Activity: true,
              },
            },
            _count: { select: { Quiz: { where: { deleted: false } } } },
          },
        });

        if (!lesson) {
          return res.status(400).json({ message: "Lesson not found!" });
        }

        if (lesson?.Unit?.length === 0) {
          return res.status(400).json({
            message: "Lesson not part of course!",
          });
        }
      } else {
        if (!mushafId) {
          return res.status(400).json({ message: "Mushaf id is required!" });
        }
        // validate mushaf existence and assignment to teacher
        isMushafCourse = await db.mushaf.findFirst({
          where: {
            id: +mushafId,
            deleted: false,
            Teacher: { some: { id: teacher?.id } },
          },
          select: {
            id: true,
            title: true,
          },
        });

        if (!isMushafCourse) {
          return res
            .status(400)
            .json({ message: "Mushaf not found or not assigned to teacher!" });
        }

        isCourseEnrollment = await db.courseEnrollment.findFirst({
          where: {
            mushafId: +mushafId,
            ...(isSlot?.slotType !== SlotType.COVER_UP && {
              teacherId: teacher?.id,
            }),

            Student: { userId: +studentId },
            deleted: false,
            isSkipped: false,
          },
          select: {
            isCompleted: true,
            id: true,
            teacherId: true,
            LessonAttempt: {
              where: { lessonId, deleted: false },
              select: {
                lessonId: true,
                id: true,
                QuizAttempt: true,
                LearningAttempts: true,
              },
            },
            VerseAttempts: {
              where: { deleted: false },
              select: {
                id: true,
                VerseKey: true,
                createdAt: true,
                completedAt: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
        });

        if (!isCourseEnrollment) {
          return res.status(400).json({
            message:
              "Student is not enrolled in the Mushaf with this teacher! Add the Mushaf with this teacher in the student's profile.",
          });
        }

        if (isCourseEnrollment?.isCompleted) {
          return res.status(400).json({
            message: "Course is already completed!",
          });
        }
      }
    } else {
      if (!demoCourseId) {
        return res.status(400).json({ message: "Demo Course id is required!" });
      }
      // validate course existence and assignment to teacher
      const isCourse = await db.demoCourse.findFirst({
        where: {
          id: +demoCourseId,
          deleted: false,
          Teacher: { some: { id: teacher?.id } },
        },
        include: {
          Assessments: {
            where: {
              deleted: false,
              AssessmentAttempts: {
                none: {
                  Slot: {
                    id: +slotId,
                  },
                },
              },
            },
          },
        },
      });

      if (!isCourse) {
        return res
          .status(400)
          .json({ message: "Course not found or not assigned to teacher!" });
      }

      if (isCourse?.Assessments) {
        assessment = isCourse?.Assessments;
      }
      isCourseEnrollment = await db.courseEnrollment.findFirst({
        where: {
          demoCourseId: +demoCourseId,
          teacherId: teacher?.id,
          Student: { userId: +studentId },
          deleted: false,
        },
        select: {
          isCompleted: true,
          demoCourseId: true,
          id: true,
        },
      });

      if (!isCourseEnrollment) {
        return res.status(400).json({
          message:
            "Student not enrolled in this course or student-teacher not matched!",
        });
      }

      if (
        isCourseEnrollment?.isCompleted &&
        !isCourseEnrollment?.demoCourseId
      ) {
        return res.status(400).json({
          message: "Course is already completed!",
        });
      }
    }

    if (isCourseEnrollment?.isCompleted) {
      await db.courseEnrollment.update({
        where: { id: isCourseEnrollment?.id, deleted: false },
        data: { isCompleted: false },
      });
    }

    if (isSlot?.isParent === true) {
      // Validate required fields
      const requiredFields = isMushaf
        ? [
            "slotStatus",
            "slotType",
            "mushafId",
            "users",
            "addDate",
            "addTimeStart",
            "addTimeEnd",
            "timezone",
          ]
        : [
            "lessonId",
            "slotStatus",
            "slotType",
            "courseId",
            "users",
            "addDate",
            "addTimeStart",
            "addTimeEnd",
            "timezone",
          ];

      const missingFields = validateRequiredFields(req.body, requiredFields);

      if (missingFields?.length > 0) {
        return res.status(400).json({
          message: "These fields are required!",
          missingFields,
        });
      }

      const borderColor: string = statusColors[slotStatus]?.borderColor;
      const backgroundColor: string = statusColors[slotStatus]?.backgroundColor;

      const startTimeInUTCMins = extractTimeAndConvertToMins({
        utcString: addTimeStart,
      });

      const endTimeInUTCMins = extractTimeAndConvertToMins({
        utcString: addTimeEnd,
      });

      const slotInfoTime = convertTimeToMinsInPatches(
        convertMinutesToHours({
          minutes: startTimeInUTCMins,
        }),
        convertMinutesToHours({
          minutes: endTimeInUTCMins,
        }),
        "UTC",
      )?.filter((slot: any) => slot?.startTime !== slot?.endTime);

      const timeStartInMin = +utcTimeToUtcMinutes({
        date: addTimeStart,
      })?.toString();

      const timeEndInMin = +utcTimeToUtcMinutes({
        date: addTimeEnd,
      })?.toString();

      const updateSlot = db.slot.create({
        data: {
          RootParent: { connect: { id: grandParentId } },
          SlotTimeInfo: {
            createMany: {
              data: slotInfoTime?.map((slot: any) => ({
                startTime: slot?.startTime,
                endTime: slot?.endTime,
              })),
            },
          },
          addDate,
          addTimeEnd,
          addTimeStart,
          timeStartInMin,
          timeEndInMin: +timeEndInMin === 0 ? 1440 : +timeEndInMin,
          backgroundColor,
          borderColor,
          slotType,
          timezone,
          status: slotStatus,
          repeat: "no-repeat",
          ...(slotType !== SlotType.BREAK && slotType !== SlotType.LEAVE
            ? courseId
              ? { Course: { connect: { id: +courseId } } }
              : isSlot?.courseId
                ? { Course: { connect: { id: +isSlot?.courseId } } }
                : {}
            : {}),

          ...(slotType !== SlotType.BREAK && slotType !== SlotType.LEAVE
            ? mushafId
              ? { Mushaf: { connect: { id: +mushafId } } }
              : isSlot?.mushafId
                ? { Mushaf: { connect: { id: +isSlot?.mushafId } } }
                : {}
            : {}),
          User: {
            connect: users?.map((user: any) => ({
              id: user?.id,
            })),
          },
          Parent: {
            connect: {
              id: +isSlot?.id, // Connect to the parent slot
            },
          },
        },
        include: {
          Parent: true, // Include the parent slot in the response
          Children: {
            include: {
              User: true,
            },
          },
        },
      });

      // Execute transaction
      const [updatedSlot] = await db.$transaction([updateSlot]);

      // create slot history
      const oldSlotHistory = await db.slotHistory.findMany({
        where: { slotId: isSlot?.id },
        select: {
          action: true,
          description: true,
          slotId: true,
          userId: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      const updatedSlotWithNewIds = oldSlotHistory?.map((slot: any) => ({
        ...slot,
        slotId: updatedSlot?.id,
      }));
      const updatedSlotHistory = [...updatedSlotWithNewIds];

      await db.slotHistory.createMany({
        data: updatedSlotHistory,
      });

      currentSlotId = updatedSlot?.id;
    }

    // create or connect lesson attempt
    if (!mushafId) {
      if (isCourseEnrollment?.LessonAttempt?.length === 0) {
        //create
        const newLessonAttempt = await db.lessonAttempt.create({
          data: {
            CourseEnrollment: { connect: { id: isCourseEnrollment?.id } },
            ...(isSlot?.slotType === SlotType.COVER_UP && {
              CoverUpTeacher: { connect: { id: teacher?.id } },
            }),
            ...(teacher && { Teacher: { connect: { id: teacher?.id } } }),
            Lesson: { connect: { id: +lessonId } },
            Unit: { connect: { id: lesson?.Unit[0]?.id } },
            Slot: { connect: { id: currentSlotId } },
          },
        });

        await createLmsLog({
          entityType: LmsLogEntityType.LESSON_ATTEMPT,
          entityId: newLessonAttempt.id,
          action: LmsLogAction.LESSON_STARTED,
          actionBy: (req as any).userId,
          description: `Teacher ${teacherName} started lesson "${lesson.title}" in course "${isCourse.title}" (${isSlot.slotType} slot) for student ${studentName}.`,
        });
        //check if this lesson has quiz then create quiz attempt as well
        if (lesson?._count?.Quiz > 0) {
          await db.quizAttempt.createMany({
            data: lesson?.Quiz?.map((quiz: any) => ({
              lessonAttemptId: newLessonAttempt?.id,
              quizId: quiz?.id,
              studentId: student?.id,
              teacherId: teacher?.id,
            })),
          });
        }

        // if (lesson?.ActivitySequence?.length > 0 && student?.id && teacher?.id) {
        //   await db.learningAttempt.createMany({
        //     data: lesson?.ActivitySequence?.map((a: any) => ({
        //       activityId: a?.activityId,
        //       lessonAttemptId: newLessonAttempt?.id,
        //       contentType: "ACTIVITY",
        //       status: "ASSIGNED",
        //       studentId: student?.id,
        //       teacherId: teacher?.id,
        //     })),
        //   });
        // }

        // const kalmas = await db.kalma.findMany({
        //   where: {
        //     deleted: false,
        //     KalmaAttempts: {
        //       none: {
        //         Student: {
        //           id: student?.id,
        //         },
        //       },
        //     },
        //   },
        //   select: {
        //     id: true,
        //     title: true,
        //   },
        // });

        // if (kalmas && kalmas?.length > 0 && student?.id && teacher?.id) {
        //   await db.learningAttempt.createMany({
        //     data: kalmas?.map((a: any) => ({
        //       kalmaId: a?.id,
        //       status: "ASSIGNED",
        //       contentType: "KALMA",
        //       studentId: student?.id,
        //       teacherId: teacher?.id,
        //       lessonAttemptId: newLessonAttempt?.id,
        //     })),
        //   });
        // }

        // const duas = await db.dua.findMany({
        //   where: {
        //     deleted: false,
        //     DuaAttempts: {
        //       none: {
        //         Student: {
        //           id: student?.id,
        //         },
        //       },
        //     },
        //   },
        //   select: {
        //     id: true,
        //     title: true,
        //   },
        // });

        // if (duas && duas?.length > 0 && student?.id && teacher?.id) {
        //   await db.learningAttempt.createMany({
        //     data: duas?.map((a: any) => ({
        //       duaId: a?.id,
        //       status: "ASSIGNED",
        //       contentType: "DUA",
        //       studentId: student?.id,
        //       lessonAttemptId: newLessonAttempt?.id,
        //     })),
        //   });
        // }
      } else {
        if (slotType !== "DEMO") {
          if (lesson?._count?.Quiz > 0) {
            // ✅ Get all existing quizIds from attempts
            const existingQuizIds = new Set(
              isCourseEnrollment?.LessonAttempt[0]?.QuizAttempt?.map(
                (attempt: any) => attempt?.quizId,
              ) || [],
            );

            // ✅ Filter out only new quizzes that don't already have attempts
            const quizAttemptsToCreate = lesson?.Quiz?.filter(
              (quiz: any) => !existingQuizIds.has(quiz?.id),
            );

            // console.log({
            //   old: [...existingQuizIds],
            //   new: quizAttemptsToCreate?.map((q: any) => q.id),
            // });

            // ✅ Create quiz attempts only for missing ones
            if (quizAttemptsToCreate.length > 0) {
              const create = await db.quizAttempt.createMany({
                data: quizAttemptsToCreate?.map((quiz: any) => ({
                  lessonAttemptId: isCourseEnrollment?.LessonAttempt[0]?.id,
                  quizId: quiz?.id,
                  studentId: student?.id,
                  teacherId: teacher?.id,
                })),
                skipDuplicates: true, // Prisma safeguard in case of race condition
              });
            }
          }

          if (lesson?.ActivitySequence?.length > 0) {
            const existingAttempts = await db.learningAttempt.findMany({
              where: {
                lessonAttemptId: isCourseEnrollment?.LessonAttempt[0]?.id,
              },
              select: {
                activityId: true,
              },
            });

            const existingIds = new Set(
              existingAttempts.map((a) => a.activityId),
            );

            const missingActivities = lesson.ActivitySequence.filter(
              (seq: any) => !existingIds.has(seq.activityId),
            );

            // ✅ Create quiz attempts only for missing ones
            // if (missingActivities.length > 0) {
            //   const data = missingActivities.map((sequence: any) => ({
            //     lessonAttemptId: isCourseEnrollment.LessonAttempt[0].id,
            //     activityId: sequence.activityId,
            //     studentId: student.id,
            //     teacherId: teacher?.id,
            //     contentType: LearningContentType.ACTIVITY,
            //     status: "ASSIGNED",
            //   }));

            //   await db.learningAttempt.createMany({
            //     data,
            //     skipDuplicates: true,
            //   });
            // }
          }

          // connect
          await db.lessonAttempt.update({
            where: { id: isCourseEnrollment?.LessonAttempt[0]?.id },
            data: { Slot: { connect: { id: currentSlotId } } },
          });

          // const kalmas = await db.kalma.findMany({
          //   where: {
          //     deleted: false,
          //     KalmaAttempts: {
          //       none: {
          //         Student: {
          //           id: student?.id,
          //         },
          //       },
          //     },
          //   },
          //   select: {
          //     id: true,
          //     title: true,
          //   },
          // });

          // if (kalmas && kalmas?.length > 0 && student?.id && teacher?.id) {
          //   await db.learningAttempt.createMany({
          //     data: kalmas?.map((a: any) => ({
          //       kalmaId: a?.id,
          //       status: "ASSIGNED",
          //       contentType: "KALMA",
          //       studentId: student?.id,
          //       teacherId: teacher?.id,
          //       lessonAttemptId: isCourseEnrollment?.LessonAttempt[0]?.id,
          //     })),
          //   });
          // }

          // const duas = await db.dua.findMany({
          //   where: {
          //     deleted: false,
          //     DuaAttempts: {
          //       none: {
          //         Student: {
          //           id: student?.id,
          //         },
          //       },
          //     },
          //   },
          //   select: {
          //     id: true,
          //     title: true,
          //   },
          // });

          // if (duas && duas?.length > 0 && student?.id) {
          //   await db.learningAttempt.createMany({
          //     data: duas?.map((a: any) => ({
          //       duaId: a?.id,
          //       status: "ASSIGNED",
          //       contentType: "DUA",
          //       studentId: student?.id,
          //       lessonAttemptId: isCourseEnrollment?.LessonAttempt[0]?.id,
          //     })),
          //   });
          // }
        } else {
          if (assessment) {
            //  Check if already exists
            const existingAttempt = await db.assessmentAttempt.findFirst({
              where: {
                assessmentId: assessment?.id,
                studentId: student?.id,
                teacherId: teacher?.id,
                status: "IN_PROGRESS",
                Slot: { deleted: false, id: +slotId },
                deleted: false,
              },
            });
            if (!existingAttempt) {
              await db.assessmentAttempt.create({
                data: {
                  Assessment: { connect: { id: assessment?.id } },
                  Student: { connect: { id: student?.id } },
                  ReviewedBy: { connect: { id: teacher?.id } },
                  status: "IN_PROGRESS",
                  Slot: { connect: { id: +slotId } },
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
                where: { Teacher: { id: teacher?.id } },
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
    }
    // After currentSlotId is resolved and lesson/assessment attempt is created
    await createLmsLog({
      entityType: LmsLogEntityType.SLOT,
      entityId: currentSlotId,
      action: LmsLogAction.SESSION_STARTED,
      actionBy: +userId,
      description: `Teacher (${teacherName}) started a ${isSlot.slotType} session on slot ${currentSlotId} for student (${studentName}).`,
    });

    return res.status(200).json({ slotId: currentSlotId });
  } catch (error) {
    console.log("error in startSession", error);
    return res.status(500).json({ message: "Error starting session" });
  }
};

const demoSessionComplete = async (req: Request, res: Response) => {
  try {
    const {
      studentId,
      teacherId,
      demoCourseId,
    }: {
      studentId: number;
      teacherId: number;
      demoCourseId: number;
    } = req.body;

    if (!studentId || !teacherId || !demoCourseId) {
      return res.status(400).json({
        message: "Student, Teacher and Demo Course ID's are required!",
      });
    }

    const CourseEnrollment = await db.courseEnrollment.findFirst({
      where: {
        deleted: false,
        Student: {
          deleted: false,
          User: { deleted: false, archived: false, id: +studentId },
        },
        Teacher: {
          deleted: false,
          User: { deleted: false, archived: false, id: +teacherId },
        },
        DemoCourse: { deleted: false, id: +demoCourseId },
      },
    });

    if (!CourseEnrollment) {
      return res.status(400).json({ message: "Course Enrollment not Found!" });
    }

    await db.courseEnrollment.update({
      where: {
        deleted: false,
        id: CourseEnrollment?.id,
      },
      data: {
        isCompleted: true,
        completeAt: new Date(),
      },
    });
    const teacher = await db.teacher.findFirst({
      where: { User: { id: +teacherId } },
      select: { firstName: true, lastName: true },
    });
    const student = await db.student.findFirst({
      where: { userId: +studentId },
      select: { firstName: true, lastName: true },
    });
    const demoCourse = await db.demoCourse.findFirst({
      where: { id: +demoCourseId },
      select: { title: true },
    });
    await createLmsLog({
      entityType: LmsLogEntityType.COURSE_ENROLLMENT,
      entityId: CourseEnrollment.id,
      action: LmsLogAction.DEMO_SESSION_COMPLETED,
      actionBy: (req as any).userId,
      description: `Demo course "${demoCourse?.title}" marked complete for student ${student?.firstName} ${student?.lastName} by teacher ${teacher?.firstName} ${teacher?.lastName}.`,
    });
    return res.status(200).json({ message: "Demo Course Completed!" });
  } catch (error) {
    console.log("Error in Complete Demo Session", error);
    return res.status(500).json({ message: "Error Completing Demo Session" });
  }
};

/**
 * Starting a session creates the lesson attempt, its quiz attempts and (for a
 * parent slot) a child slot. Two start requests at the same moment (double click,
 * a retry, two tabs) each saw "no lesson attempt yet" and both created one, which
 * left the teacher with duplicate quizzes to take. The requests now take turns, so
 * the second one finds what the first created and only adds what is missing.
 * The lock is best effort: if the lock service is down the start carries on as
 * before, it never blocks a class.
 */
const startSession = async (req: Request, res: Response) => {
  const { slotId, lessonId, mushafId, users } = req.body || {};
  const studentUserId = Array.isArray(users) ? getStudentId(users) : null;
  const mushafString = mushafId ? "mushaf" : null;
  const lockKey = `session-start:${slotId}:${studentUserId}:${lessonId ?? mushafString ?? "demo"}`;

  const lock = await acquireLockBestEffort(lockKey);
  if (lock.state === "busy") {
    return res.status(409).json({
      message: "This session is already being started. Please wait a moment.",
    });
  }

  try {
    return await startSessionUnlocked(req, res);
  } finally {
    if (lock.state === "held") await releaseLock(lockKey, lock.value);
  }
};

export { startSession, demoSessionComplete };
