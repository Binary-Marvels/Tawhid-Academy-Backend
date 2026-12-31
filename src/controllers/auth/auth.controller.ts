import { Request, Response } from "express";
import db from "../../db";

import {
  assignToken,
  hashingPassword,
  verifyPassword,
} from "../../services/auth/auth.services";
import {
  LogAction,
  NotificationType,
  PayType,
  SubjectType,
  UserRole,
} from "@prisma/client";
import { createlogOperation } from "../../services/logOperation/logOperation";
import { File } from "../../common-interface-types/file.interface";
import {
  checkMissingAttributesAndRespond,
  errorThrower,
} from "../../utils/error-func";
import {
  agentRequiredAttributes,
  hrRequiredAttributes,
  mainSchedulerRequiredAttributes,
  schedulerRequiredAttributes,
  studentRequiredAttributes,
  studentRequiredAttributesForAgent,
  teacherRequiredAttributes,
} from "../../utils/required-attribute";
import { generateUniqueUsernameSuggestions } from "../../utils/user/usernameSuggestion";
import {
  convertMinutesToHours,
  convertTimeToMinsInPatches,
} from "../../utils/slot/slot.utils";
import {
  dateFormated,
  hasSlotsOutsideTimeRange,
  isValidPhoneNumber,
  validateUserCreationByRole,
} from "../../utils/user/user.utils";
import decryptPassword from "../../utils/password/password.utils";
import { createNotification } from "../../services/notification/notification.services";
import { calculateAge } from "../../utils/teacher/teacher.utils";
import moment from "moment-timezone";
import { RRule, RRuleSet } from "rrule";
import { loginUser } from "../../utils/loginUserHelper/loginUserHelper";
import { emailVerificationTemplate } from "../../templates/email-verification-template";
import { sendEmail } from "../mail/mail.controller";
import {
  carryOverFromRemovedEnrollment,
  carryOverToActiveEnrollment,
} from "../../utils/course/carryOverProgress";

const usernameSuggestion = async (req: Request, res: Response) => {
  const { username }: { username: string } = req.body;

  const usernameExist = await db.user.findFirst({
    where: {
      username,
      deleted: false,
    },
  });

  if (usernameExist) {
    // Check and suggest usernames if the entered username already exists
    const suggestions = await generateUniqueUsernameSuggestions({ username });

    return res.status(200).json({
      message: `Username '${username}' already exists.`,
      suggestions,
    });
  }

  return res.status(200).json({ username });
};

const profileDp = async (req: Request, res: Response) => {
  try {
    const { file }: { file?: File } = req;
    const { id } = req?.params;
    const userId = (req as any).userId;

    if (!file) {
      return res.status(400).json({ message: "Profile picture is required!" });
    }

    const userInfo = await db.user.findFirst({
      where: {
        id: +id,
        deleted: false,
      },
    });

    if (!userInfo) {
      return res.status(400).json({ message: "User not exists!" });
    }

    const userUpdateOperation = db.user.update({
      where: {
        id: +id,
      },
      data: {
        File: {
          create: {
            mimeType: file?.mimetype,
            url: file?.path,
          },
        },
      },
    });

    const logOperation = createlogOperation({
      action: LogAction.DP_UPDATED,
      description: `${userInfo.username}'s dp updated successfully!`,
      actionBy: +userId,
    });

    // Execute transaction
    await db.$transaction([userUpdateOperation, logOperation]);

    return res.status(200).json({ message: "Picture updated successfully!" });
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

const login = async (req: Request, res: Response) => {
  try {
    const { username, password: encryptedPassword } = req.body;

    const password = decryptPassword({ encryptedPassword });

    if (!password) {
      return res.status(400).json({
        message: "Secret Key not found at backend!",
      });
    }

    const user = await db.user.findFirst({
      where: {
        username,
        deleted: false,
      },
      include: {
        Admin: true,
        Agent: true,
        Hr: true,
        MainScheduler: true,
        Scheduler: true,
        Teacher: true,
        Student: true,
        LmsManager: true,
      },
    });

    if (!user) {
      return res.status(400).json({
        message: "Invalid username or password.",
      });
    }

    const validPassword = await verifyPassword({
      commingPassword: password,
      usersPassword: user.password,
    });

    if (!validPassword) {
      return res.status(400).json({
        message: "Invalid username or password.",
      });
    }

    if (user.archived) {
      return res.status(400).json({
        message: "Your account has been archived.",
      });
    }

    // if (
    //   user.role === UserRole.STUDENT ||
    //   user.role === UserRole.TEACHER ||
    //   (user.role === UserRole.ADMIN &&
    //     user.username === "demo-admin" &&
    //     process.env.ENV === "Development")
    // ) {
    return await loginUser(user, res);
    // }

    // if (!user?.email || user?.email?.trim() === "") {
    //   return res.status(400).json({
    //     message:
    //       "No email address is associated with your account. Please contact your administrator to add an email address before signing in.",
    //   });
    // }

    // const verificationToken = assignToken({
    //   id: user.id,
    //   tokenVersion: user.tokenVersion,
    // });

    // const verificationLink = `${process.env.FRONTEND_BASEURL}/email-verification?token=${verificationToken}`;
    // console.log(verificationLink);
    // const mailOptions = {
    //   from: `"Tawhid Academy" <${process.env.EMAIL_USER}>`,
    //   to: user.email,
    //   subject: "Verify Your Login - Tawhid Academy",
    //   html: emailVerificationTemplate({
    //     username: user.username,
    //     verificationLink,
    //     userEmail: user?.email && user.email,
    //   }),
    // };
    // await sendEmail({
    //   mailOptions,
    // });

    // return res.status(200).json({
    //   message:
    //     "Verification email sent. Please verify your email before logging in.",
    // });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Internal server error.",
    });
  }
};

const changePassword = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const { id } = req.params;
    const {
      oldPassword,
      password: newPassword,
    }: { oldPassword: string; password: string } = req.body;
    const reqUser = await db.user.findFirst({
      where: { id: userId, deleted: false },
    });
    if (newPassword?.length < 8) {
      return res.status(400).json({
        message: "Password should consist minimum of 8 characters!",
      });
    }
    if (!id) {
      return res.status(400).json({ message: "Invalid user!" });
    }
    if (!newPassword) {
      return res.status(400).json({ message: "Please enter a passowrd!" });
    }

    const user = await db.user.findFirst({
      where: {
        id: +id,
        deleted: false,
      },
      select: {
        password: true,
        username: true,
      },
    });

    if (!user) {
      return res.status(400).json({ message: "User not exists!" });
    }
    if (!["ADMIN", "HR"].includes(String(reqUser?.role))) {
      // Only non-admin & non-hr need to provide old password
      const validPassword = await verifyPassword({
        commingPassword: oldPassword,
        usersPassword: user?.password,
      });

      if (!validPassword) {
        return res.status(400).json({
          message: "Old password is invalid!",
        });
      }
    }
    // hashing password
    const hashedPassword = await hashingPassword({ password: newPassword });
    const userOperation = db.user.update({
      where: { id: +id },
      data: {
        password: hashedPassword,
        tokenVersion: {
          increment: 1,
        },
      },
    });

    const logOperation = createlogOperation({
      action: LogAction.PASSWORD_UPDATED,
      description: `${user?.username}'s password updated successfully!`,
      actionBy: +userId,
    });

    // Execute transaction
    await db.$transaction([userOperation, logOperation]);

    return res.status(200).json({ message: "Passwords updated successfully!" });
  } catch (error) {
    console.error("error in change password", error);
    return res.status(500).json({ message: "Internal server error!", error });
  }
};

// Selects can send "", null, "undefined" or {value, label}; only a positive
// integer id is usable for a Prisma lookup, anything else means "not set".
const parseReferedStudentId = (raw: any): number | undefined => {
  const value = raw && typeof raw === "object" ? raw.value : raw;
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : undefined;
};

const updateProfile = async (req: Request, res: Response) => {
  try {
    const {
      firstName,
      lastName,
      guardianName,
      age,
      gender,
      country,
      phone,
      alternatePhone,
      additionalNotes,
      fatherName,
      availableTimeEnd,
      availableTimeStart,
      shiftTimeEnd,
      shiftTimeStart,
      wageRate,
      hiringDate,
      qualification,
      salary,
      skills,
      zoomId,
      teacherId,
      schedulerId,
      mainSchedulerId,
      courseIds,
      demoCourseIds,
      mushafId,
      timezone,
      email,
      currency,
      price,
      alternateEmail,
      payType,
      bankName,
      accountTitle,
      iban,
      zoomPassword,
      username,
      isFeatured,
      assignedCourses,
      skippedCourses,
      dateOfBirth,
      bio,
      aboutMe,
      languages,
      experience,
      subjects,
      referedStudentId: rawReferedStudentId,
    } = req.body;
    const referedStudentId = parseReferedStudentId(rawReferedStudentId);

    const userId = (req as any).userId;
    // if (!additionalNotes || additionalNotes?.length === 0) {
    //   return res.status(400).json({ message: 'additionalNotes is required!' });
    // }
    // validate phone number

    if (skills) {
      if (Array.isArray(skills) === false) {
        return res.status(400).json({ message: "skills must be an array!" });
      }
    }
    const reqUser = await db.user.findFirst({
      where: {
        id: userId,
        deleted: false,
      },
      select: {
        id: true,
        username: true,
        role: true,
      },
    });

    const isUser: any = await db.user.findFirst({
      where: {
        username,
        deleted: false,
      },
      select: {
        id: true,
        username: true,
        role: true,
        Slot: {
          where: { deleted: false },
          include: {
            User: {
              select: {
                username: true,
              },
            },
          },
        },
        Admin: {
          select: {
            id: true,
          },
        },
        LmsManager: {
          select: {
            id: true,
          },
        },
        Hr: {
          select: {
            id: true,
            BankDetail: true,
          },
        },
        Agent: {
          select: {
            id: true,
            BankDetail: true,
          },
        },
        MainScheduler: {
          select: {
            id: true,
            BankDetail: true,
          },
        },
        Scheduler: {
          select: {
            id: true,
            BankDetail: true,
          },
        },
        Teacher: {
          select: {
            DemoCourse: { select: { id: true, title: true } },
            Course: {
              select: {
                id: true,
                title: true,
              },
            },
            mushafId: true,
            availableTimeStart: true,
            availableTimeEnd: true,
            id: true,
            BankDetail: true,
          },
        },
        Student: {
          select: {
            id: true,
            CourseEnrollment: {
              where: { deleted: false },
              select: {
                id: true,
                Course: { select: { id: true, title: true } },
                Teacher: { select: { id: true, firstName: true } },
              },
            },
            Teacher: {
              select: {
                id: true,
                userId: true,
                firstName: true,
                lastName: true,
                User: {
                  select: {
                    username: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    const validPhoneNumber = isValidPhoneNumber(phone);
    if (
      !validPhoneNumber &&
      isUser?.role !== UserRole.STUDENT &&
      reqUser?.role === UserRole.ADMIN
    ) {
      return res
        .status(400)
        .json({ message: `Invalid Phone Number  ${phone}!` });
    }

    if (isUser?.role === UserRole.STUDENT && reqUser?.role === UserRole.AGENT) {
      for (const attribute of studentRequiredAttributesForAgent) {
        if (req.body[attribute] !== undefined) {
          return res.status(400).json({
            message: `Agent can't ${attribute} update for student!`,
          });
        }
      }
    }

    if (alternatePhone) {
      const validAlternatePhone = isValidPhoneNumber(alternatePhone);

      if (!validAlternatePhone) {
        return res.status(400).json({
          message: `Invalid Alternate Phone Number  ${alternatePhone}!`,
        });
      }
    }

    if (!isUser) {
      return errorThrower({
        message: "User does not exist!",
        res,
        status: 400,
        condition: !isUser,
      });
    }

    if (reqUser?.role === UserRole.AGENT && isUser?.role !== UserRole.STUDENT) {
      return res
        .status(400)
        .json({ message: `You can't update ${isUser?.role}!` });
    }

    let newEnrollments: any[] = [];
    let enrollmentData: any = [];
    if (isUser.role === "STUDENT") {
      const existingEnrollments = await db.courseEnrollment.findMany({
        where: { studentId: isUser.Student?.id, deleted: false },
      });

      console.log({ assignedCourses });

      const incoming =
        assignedCourses?.length > 0
          ? assignedCourses?.map((c: any) => ({
              courseId: c?.courseId ? +c?.courseId : undefined,
              demoCourseId: c?.demoCourseId ? +c?.demoCourseId : undefined,
              mushafId: c?.mushafId ? +c.mushafId : undefined,
              teacherId: +c?.teacherId,
            }))
          : [];

      if (
        incoming.some(
          (inc: any) =>
            [inc.courseId, inc.demoCourseId, inc.mushafId].filter(Boolean)
              .length !== 1,
        )
      ) {
        return res.status(400).json({
          message:
            "Each assignment must have exactly one of courseId, demoCourseId or mushafId",
        });
      }

      newEnrollments = incoming?.filter((inc: any) => {
        return !existingEnrollments?.some((ex) => {
          const matchCourse =
            (inc?.courseId && ex?.courseId === inc?.courseId) ||
            (inc?.demoCourseId && ex?.demoCourseId === inc?.demoCourseId) ||
            (inc?.mushafId && ex?.mushafId === inc?.mushafId);

          return matchCourse && ex.teacherId === inc.teacherId;
        });
      });

      // duplicates inside the request (prefixed keys so course 5 ≠ demo 5 ≠ mushaf 5)
      const seen = new Set<string>();
      for (const inc of newEnrollments) {
        const key = inc?.courseId
          ? `course-${inc?.courseId}`
          : inc?.demoCourseId
            ? `demo-${inc?.demoCourseId}`
            : `mushaf-${inc?.mushafId}`;

        if (seen.has(key)) {
          return res.status(400).json({
            message:
              "Only one teacher can be assigned per course, demo course or mushaf",
          });
        }
        seen.add(key);
      }

      // mushaf must exist, and the student must not already be enrolled in it
      const mushafIds = newEnrollments
        .filter((e: any) => e?.mushafId)
        .map((e: any) => e?.mushafId);

      console.log({ mushafIds });

      if (mushafIds.length > 0) {
        const mushafs = await db.mushaf.findMany({
          where: { id: { in: mushafIds }, deleted: false },
          select: { id: true },
        });

        if (mushafs.length !== mushafIds.length) {
          const found = mushafs.map((m) => m.id);
          const missing = mushafIds.filter((id: number) => !found.includes(id));
          return res.status(400).json({
            message: `Mushaf not found or deleted for ids: ${missing.join(", ")}`,
          });
        }

        const alreadyEnrolled = existingEnrollments.find(
          (ex) => ex.mushafId && mushafIds.includes(ex.mushafId),
        );
        if (alreadyEnrolled) {
          return res.status(400).json({
            message: `Student is already enrolled in Mushaf ${alreadyEnrolled.mushafId}`,
          });
        }
      }

      // teacher must be assigned to the course / demo course / mushaf
      const teachers = await db.teacher.findMany({
        where: {
          id: { in: newEnrollments.map((e: any) => e.teacherId) },
          deleted: false,
        },
        select: {
          id: true,
          mushafId: true,
          Mushaf: {
            where: { deleted: false },
            select: { id: true, title: true },
          },
          Course: { where: { deleted: false }, select: { id: true } },
          DemoCourse: { where: { deleted: false }, select: { id: true } },
        },
      });

      const notAssigned = newEnrollments.filter((inc: any) => {
        const t = teachers.find((t) => t.id === inc.teacherId);
        if (!t) return true;
        if (inc.courseId) return !t.Course.some((c) => c.id === inc.courseId);
        if (inc.demoCourseId)
          return !t.DemoCourse.some((c) => c.id === inc.demoCourseId);
        return t.mushafId !== inc.mushafId;
      });

      if (notAssigned.length > 0) {
        const msg = notAssigned
          .map((inc: any) => {
            const target = inc.courseId
              ? `Course ${inc.courseId}`
              : inc.demoCourseId
                ? `Demo Course ${inc.demoCourseId}`
                : `Mushaf ${inc.mushafId}`;
            return `Teacher ${inc.teacherId} is NOT assigned to ${target}`;
          })
          .join(", ");

        return res
          .status(400)
          .json({ message: `Invalid teacher assignment! ${msg}` });
      }

      if (newEnrollments?.length > 0) {
        const courseIds = newEnrollments
          .filter((e: any) => e?.courseId)
          .map((e: any) => e?.courseId);

        const courses = await db.course.findMany({
          where: { id: { in: courseIds }, deleted: false },
          include: {
            Subject: true,
          },
        });

        const grouped: Record<number, any[]> = {};

        for (const c of courses) {
          const sid = c?.Subject?.id;
          if (!sid) continue;

          if (!grouped[sid]) grouped[sid] = [];
          grouped[sid].push(c);
        }

        // const studentEnrollments = await db.courseEnrollment.findMany({
        //   where: {
        //     studentId: isUser?.Student?.id,
        //     deleted: false,
        //   },
        //   select: {
        //     courseId: true,
        //     isCompleted: true,
        //     isSkipped: true,
        //   },
        // });

        for (const subjectId in grouped) {
          const subjectCourses = grouped[subjectId];

          if (subjectCourses[0]?.Subject?.type === "FLOWISE") {
            for (const selected of subjectCourses) {
              const level = selected.level;

              if (!level || level <= 1) continue;

              const allCourses = await db.course.findMany({
                where: {
                  subjectId: selected.Subject?.id,
                  deleted: false,
                },
                select: { id: true, level: true, title: true },
                orderBy: { level: "asc" },
              });

              const previous = allCourses?.filter((c: any) => c?.level < level);

              for (const prev of previous) {
                const prevId = Number(prev.id);

                const isAssigned = assignedCourses?.some(
                  (a: any) => Number(a?.courseId) === prevId,
                );

                const isSkippedRequest = skippedCourses?.some(
                  (s: any) => Number(s?.courseId) === prevId,
                );

                const enrollment = await db.courseEnrollment.findFirst({
                  where: {
                    studentId: isUser?.Student?.id,
                    courseId: prevId,
                    deleted: false,
                  },
                });

                const isDoneInDB =
                  enrollment?.isCompleted === true ||
                  enrollment?.isSkipped === true;

                if (!(isAssigned || isSkippedRequest || isDoneInDB)) {
                  return res.status(400).json({
                    message: `You must complete or skip the previous level course "${prev.title}" before selecting "${selected.title}".`,
                  });
                }
              }
            }
          }
        }
      }

      for (const c of newEnrollments) {
        // these checks are about an earlier enrollment in the same course. A Mushaf or
        // demo row has no courseId: `courseId: NaN` matched no filter at all, so it
        // picked up the student's other course enrollment and wrongly blocked adding
        // the Mushaf ("teacher already has future slots", "already completed")
        if (!c?.courseId) continue;
        const existingEnrollments: any = await db.courseEnrollment.findFirst({
          where: {
            courseId: +c.courseId,
            studentId: isUser?.Student?.id,
            deleted: false,
          },
          select: {
            id: true,
            isCompleted: true,
            isSkipped: true,
            Course: { select: { id: true, title: true } },
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                timezone: true,
                userId: true,
              },
            },
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                userId: true,
              },
            },
          },
        });

        if (existingEnrollments?.isSkipped) {
          return res.status(400).json({
            message: `this course ${existingEnrollments?.Course?.title} is already skipped`,
          });
        }

        if (existingEnrollments?.Course && existingEnrollments?.isCompleted) {
          return res.status(400).json({
            message: `this course ${existingEnrollments?.Course?.title} is already completed`,
          });
        }

        if (existingEnrollments?.Teacher) {
          const tomorrow = moment()
            .tz(existingEnrollments?.Student.timezone)
            .startOf("day")
            .utc()
            .add(1, "day")
            .format();

          const twoMonthLater = moment()
            .tz(existingEnrollments?.Student.timezone)
            .startOf("day")
            .utc()
            .add(2, "months")
            .format();

          // ✅ 1. Check NON-REPEATED slots
          const nonRepeatedSlot = await db.slot.findFirst({
            where: {
              User: {
                some: {
                  AND: [
                    { id: existingEnrollments?.Teacher?.userId },
                    { id: existingEnrollments?.Student?.userId },
                  ],
                },
              },
              Course: { id: existingEnrollments?.Course?.id, deleted: false },
              deleted: false,
              repeat: "no-repeat",
              addTimeStart: {
                gte: tomorrow,
              },
            },
          });

          if (nonRepeatedSlot) {
            return res.status(400).json({
              message: `This teacher already has future slots. Please remove them first.`,
            });
          }

          // ✅ 2. Fetch ALL repeated slots
          const repeatedSlots = await db.slot.findMany({
            where: {
              User: {
                some: {
                  AND: [
                    { id: existingEnrollments?.Teacher?.userId },
                    { id: existingEnrollments?.Student?.userId },
                  ],
                },
              },
              Course: { id: existingEnrollments?.Course?.id, deleted: false },
              deleted: false,
              NOT: {
                repeat: "no-repeat",
              },
            },
            include: {
              Children: true,
            },
          });

          for (const slot of repeatedSlots) {
            let freq;

            if (slot.repeat === "Weekly") freq = RRule.WEEKLY;
            else if (slot.repeat === "Monthly") freq = RRule.MONTHLY;
            else if (slot.repeat === "Yearly") freq = RRule.YEARLY;
            else if (slot.repeat === "Daily") freq = RRule.DAILY;

            const rruleSet = new RRuleSet();

            rruleSet.rrule(
              new RRule({
                freq,
                dtstart: new Date(slot.addTimeStart),
                until: new Date(slot.rRuleEnd || twoMonthLater),
              }),
            );

            // ✅ exclude child dates
            if (slot.Children?.length) {
              slot.Children.forEach((child: any) => {
                rruleSet.exdate(new Date(child.addTimeStart));
              });
            }

            // ✅ check future occurrences
            const occurrences = rruleSet
              .all()
              .filter((date: any) =>
                moment(date)
                  .tz(existingEnrollments?.Student.timezone)
                  .utc()
                  .isSameOrAfter(tomorrow),
              );

            if (occurrences.length > 0) {
              return res.status(400).json({
                message: `This teacher already has future recurring slots. Please remove them first.`,
              });
            }
          }
        }
      }

      for (const c of newEnrollments) {
        enrollmentData.push({
          ...(c?.courseId && { courseId: +c.courseId }),
          ...(c?.demoCourseId && { demoCourseId: +c?.demoCourseId }),
          ...(c?.mushafId && { mushafId: +c.mushafId }),
          teacherId: +c?.teacherId,
          isSkipped: false,
        });
      }

      for (const s of skippedCourses) {
        if (s?.skipped === "full") {
          enrollmentData.push({
            courseId: +s?.courseId,
            isSkipped: s?.skipped === "full",
            reason: s?.reason,
          });
        }
      }
    }

    if (schedulerId) {
      const scheduler = await db.scheduler.findFirst({
        where: { id: +schedulerId, deleted: false },
      });
      errorThrower({
        message: "New scheduler not found!",
        res,
        status: 400,
        condition: !scheduler,
      });
    } else if (mainSchedulerId) {
      const mainScheduer = await db.mainScheduler.findFirst({
        where: { id: +mainSchedulerId, deleted: false },
      });
      errorThrower({
        message: "New main scheduler not found!",
        res,
        status: 400,
        condition: !mainScheduer,
      });
    }

    errorThrower({
      message: "userId is required!",
      res,
      status: 400,
      condition: !username,
    });

    let timeInfo: any = null;
    if (isUser?.role !== UserRole.STUDENT) {
      timeInfo = convertTimeToMinsInPatches(
        convertMinutesToHours({
          minutes:
            availableTimeStart >= 0 ? +availableTimeStart : +shiftTimeStart,
        }),
        convertMinutesToHours({
          minutes: availableTimeEnd >= 0 ? +availableTimeEnd : +shiftTimeEnd,
        }),
        "UTC",
      )?.filter((time: any) => time.startTime !== time.endTime);
    }

    // The edit form always sends the shift time, so only check the teacher's
    // slots when it actually changed; otherwise unrelated edits (Mushaf,
    // courses, etc.) get blocked by slots that were already outside the shift.
    const toShiftMinutes = (value: any, isEnd = false) => {
      if (value === undefined || value === null || value === "") return null;
      const minutes = +value;
      return isEnd && minutes === 0 ? 1440 : minutes;
    };
    const shiftTimeChanged =
      (availableTimeStart !== undefined &&
        toShiftMinutes(availableTimeStart) !==
          toShiftMinutes(isUser?.Teacher?.availableTimeStart)) ||
      (availableTimeEnd !== undefined &&
        toShiftMinutes(availableTimeEnd, true) !==
          toShiftMinutes(isUser?.Teacher?.availableTimeEnd, true));

    // checking whether the user already have slots so we won't allow them to change the shift time
    if (
      isUser.role === UserRole.TEACHER &&
      (availableTimeEnd || availableTimeStart) &&
      shiftTimeChanged &&
      isUser?.Slot?.length !== 0
    ) {
      let queryCondition;
      if (availableTimeStart < availableTimeEnd) {
        queryCondition = {
          startTime: { lte: availableTimeEnd - 1 },
          endTime: { gte: availableTimeStart + 1 },
        };
      } else {
        queryCondition = {
          OR: [
            { startTime: { lte: availableTimeEnd - 1 } },
            { endTime: { gte: availableTimeStart + 1 } },
          ],
        };
      }

      const hasSlotsOutside = await hasSlotsOutsideTimeRange(
        isUser.id,
        timeInfo,
      );
      if (hasSlotsOutside?.length > 0) {
        const errorMessages: any = [];
        hasSlotsOutside.forEach((message: any) => {
          const startTime =
            message?.addTimeStart &&
            dateFormated({
              dateTimeString: message?.addTimeStart,
            });
          const endTime =
            message?.addTimeEnd &&
            dateFormated({
              dateTimeString: message?.addTimeEnd,
            });

          const errorText = `This user has a slot with ${message?.User[0]?.username} in range ${startTime} - ${endTime} in his/her timezone`;
          // A recurring slot has one row per lesson; show each conflict once.
          if (!errorMessages.includes(errorText)) {
            errorMessages.push(errorText);
          }
        });
        if (errorMessages.length > 0) {
          const errorMessage = errorMessages.join("<br>");
          return res.status(400).json({ message: errorMessage });
        }
      }
    }

    if (isUser?.role === UserRole.TEACHER) {
      const getCourseIds = courseIds?.map((id: any) => parseInt(id));

      // Find requested courses from DB
      const courses = await db.course.findMany({
        where: { id: { in: getCourseIds }, deleted: false },
      });

      if (courses?.length !== courseIds?.length) {
        return res.status(400).json({ message: "Course(s) not exist!" });
      }

      // Get existing attached courses of student
      const existingCourseIds =
        isUser?.Teacher?.Course?.map((course: any) => course?.id) || [];

      if (existingCourseIds?.length !== 0) {
        // Find which courses are to be removed (present before, not in new list)
        const removeAbleCourseIds = existingCourseIds?.filter(
          (courseId: number) => !courseIds?.includes(courseId),
        );

        if (removeAbleCourseIds?.length !== 0) {
          for (const id of removeAbleCourseIds) {
            // Check if any dependency exists (slot, progress, etc.)
            const dependencyExists = await db.slot.findFirst({
              where: {
                deleted: false,
                AND: [
                  { courseId: id }, // course
                  { User: { some: { id: isUser.id } } }, // student
                ],
              },
            });

            if (dependencyExists) {
              const course = isUser?.Teacher?.Course?.find(
                (course: any) => course.id === id,
              );
              return res.status(400).json({
                message: `You can't remove course "${course?.title}" because student already has slots in it.`,
              });
            } else {
              await db.user.update({
                where: { id: +isUser.id, deleted: false },
                data: {
                  Teacher: {
                    update: {
                      Course: {
                        disconnect: { id: id },
                      },
                    },
                  },
                },
              });
            }
          }
        }
      }

      const getDemoCourseIds = demoCourseIds?.map((id: any) => parseInt(id));

      // Find requested demo courses from DB
      const demoCourses = await db.demoCourse.findMany({
        where: { id: { in: getDemoCourseIds }, deleted: false },
      });

      if (demoCourses.length !== demoCourseIds?.length) {
        return res.status(400).json({ message: "Demo course(s) not exist!" });
      }

      let mushaf = null;
      if (mushafId) {
        mushaf = await db.mushaf.findFirst({
          where: {
            deleted: false,
            id: +mushafId,
          },
        });
        if (!mushaf) {
          return res.status(400).json({ message: "Mushaf not found!" });
        }
      }

      if (isUser?.Teacher?.Mushaf) {
        if (!mushafId) {
          return res.status(400).json({
            message:
              "You can't remove Mushaf because student already has slots in it.",
          });
        }
      } else {
        if (mushaf) {
          await db.teacher.update({
            where: { id: isUser?.Teacher?.id, deleted: false },
            data: {
              mushafId: +mushafId,
            },
          });
        }
      }

      // Get existing attached demo courses of teacher
      const existingDemoCourseIds =
        isUser?.Teacher?.DemoCourse?.map((course: any) => course.id) || [];

      if (existingDemoCourseIds.length !== 0) {
        // Find demo courses to remove
        const removeAbleDemoCourseIds = existingDemoCourseIds.filter(
          (courseId: number) => !demoCourseIds.includes(courseId),
        );

        if (removeAbleDemoCourseIds.length !== 0) {
          for (const id of removeAbleDemoCourseIds) {
            // Check dependency (slots)
            const dependencyExistsDemo = await db.slot.findFirst({
              where: {
                deleted: false,
                AND: [
                  { demoCourseId: id },
                  { User: { some: { id: isUser.id } } },
                ],
              },
            });

            if (dependencyExistsDemo) {
              const demoCourse = isUser?.Teacher?.DemoCourse?.find(
                (course: any) => course.id === id,
              );

              return res.status(400).json({
                message: `You can't remove demo course "${demoCourse?.title}" because student already has slots in it.`,
              });
            } else {
              await db.user.update({
                where: { id: +isUser.id, deleted: false },
                data: {
                  Teacher: {
                    update: {
                      DemoCourse: {
                        disconnect: { id },
                      },
                    },
                  },
                },
              });
            }
          }
        }
      }
    }

    if (isUser.role !== UserRole.STUDENT) {
      await db.userTimeInfo.deleteMany({
        where: {
          ...(isUser.role === UserRole.TEACHER && {
            teacherId: isUser?.Teacher?.id,
          }),
          ...(isUser.role === UserRole.ADMIN && {
            adminId: isUser?.Admin?.id,
          }),
          ...(isUser.role === UserRole.LMS_MANAGER && {
            lmsManagerId: isUser?.LmsManager?.id,
          }),
          ...(isUser.role === UserRole.HR && {
            hrId: isUser?.Hr?.id,
          }),
          ...(isUser.role === UserRole.AGENT && {
            agentId: isUser?.Agent?.id,
          }),
          ...(isUser.role === UserRole.MAIN_SCHEDULER && {
            mainSchedulerId: isUser?.MainScheduler?.id,
          }),
          ...(isUser.role === UserRole.SCHEDULER && {
            schedulerId: isUser?.Scheduler?.id,
          }),
          deleted: false,
        },
      });
    }

    timeInfo &&
      (await db.userTimeInfo.createMany({
        data:
          timeInfo &&
          timeInfo?.map((time: any) => ({
            endTime: time.endTime,
            startTime: time.startTime,
            ...(isUser.role === UserRole.TEACHER && {
              teacherId: isUser?.Teacher?.id,
            }),
            ...(isUser.role === UserRole.ADMIN && {
              adminId: isUser?.Admin?.id,
            }),
            ...(isUser.role === UserRole.LMS_MANAGER && {
              lmsManagerId: isUser?.LmsManager?.id,
            }),
            ...(isUser.role === UserRole.HR && {
              hrId: isUser?.Hr?.id,
            }),
            ...(isUser.role === UserRole.AGENT && {
              agentId: isUser?.Agent?.id,
            }),
            ...(isUser.role === UserRole.MAIN_SCHEDULER && {
              mainSchedulerId: isUser?.MainScheduler?.id,
            }),
            ...(isUser.role === UserRole.SCHEDULER && {
              schedulerId: isUser?.Scheduler?.id,
            }),
          })),
      }));

    if (isUser?.role === UserRole.STUDENT && referedStudentId) {
      const referedStudent = await db.referredStudent.findUnique({
        where: {
          deleted: false,
          id: +referedStudentId,
        },
        select: {
          studentId: true,
        },
      });

      if (!referedStudent) {
        return res.status(404).json({
          message: "Refered Student not found!",
        });
      }

      if (referedStudent?.studentId) {
        return res.status(400).json({
          message: "Refered Student is already Enrolled!",
        });
      }

      await db.referredStudent.update({
        where: {
          deleted: false,
          id: +referedStudentId,
        },
        data: {
          status: "CONTACTED",
        },
      });
    }

    const userUpdateoperation = db.user.update({
      where: {
        id: isUser?.id,
        deleted: false,
      },
      data: {
        email,
        Admin:
          isUser?.role === UserRole.ADMIN
            ? {
                update: {
                  alternatePhone,
                  ...(age ? { age: +age } : age === "" ? { age: null } : {}),
                  firstName,
                  shiftTimeEnd: +shiftTimeEnd === 0 ? 1440 : +shiftTimeEnd,
                  shiftTimeStart,
                  lastName,
                  phone,
                  timezone,
                  zoomId,
                  alternateEmail,
                },
              }
            : {},
        LmsManager:
          isUser?.role === UserRole.LMS_MANAGER
            ? {
                update: {
                  alternatePhone,
                  ...(age ? { age: +age } : age === "" ? { age: null } : {}),
                  firstName,
                  shiftTimeEnd: +shiftTimeEnd === 0 ? 1440 : +shiftTimeEnd,
                  shiftTimeStart,
                  lastName,
                  phone,
                  timezone,
                  zoomId,
                  alternateEmail,
                },
              }
            : {},
        Hr:
          isUser?.role === UserRole.HR
            ? {
                update: {
                  additionalNotes,
                  alternatePhone,
                  ...(age ? { age: +age } : age === "" ? { age: null } : {}),
                  firstName,
                  shiftTimeEnd: +shiftTimeEnd === 0 ? 1440 : +shiftTimeEnd,
                  shiftTimeStart,
                  ...(salary ? { salary: +salary } : {}),
                  lastName,
                  phone,
                  timezone,
                  fatherName,
                  hiringDate,
                  alternateEmail,
                  ...(qualification
                    ? { qualification }
                    : qualification === ""
                      ? { qualification: null }
                      : {}),
                  skills,
                  zoomId,
                },
              }
            : {},
        Agent:
          isUser?.role === UserRole.AGENT
            ? {
                update: {
                  additionalNotes,
                  alternatePhone,
                  ...(age ? { age: +age } : age === "" ? { age: null } : {}),
                  firstName,
                  shiftTimeEnd: +shiftTimeEnd === 0 ? 1440 : +shiftTimeEnd,
                  shiftTimeStart,
                  ...(salary ? { salary: +salary } : {}),
                  lastName,
                  phone,
                  alternateEmail,
                  timezone,
                  fatherName,
                  hiringDate,
                  ...(qualification
                    ? { qualification }
                    : qualification === ""
                      ? { qualification: null }
                      : {}),
                  skills,
                  zoomId,
                },
              }
            : {},
        Teacher:
          isUser?.role === UserRole.TEACHER
            ? {
                update: {
                  additionalNotes,
                  alternatePhone,
                  ...(age ? { age: +age } : age === "" ? { age: null } : {}),
                  firstName,
                  lastName,
                  phone,
                  fatherName,
                  hiringDate,
                  timezone,
                  subjects,
                  bio,
                  aboutMe,
                  experience,
                  ...(country && { country }),
                  languages,
                  ...(dateOfBirth ? { age: calculateAge(dateOfBirth) } : {}),
                  ...(dateOfBirth
                    ? { dateOfBirth: moment(dateOfBirth).toDate() }
                    : {}),
                  isFeatured: isFeatured === "true" ? true : false,
                  alternateEmail,
                  PayType: payType,
                  availableTimeEnd:
                    +availableTimeEnd === 0 ? 1440 : +availableTimeEnd,
                  availableTimeStart,
                  wageRate: `${wageRate}`,
                  ...(qualification
                    ? { qualification }
                    : qualification === ""
                      ? { qualification: null }
                      : {}),
                  ...(courseIds?.length !== 0
                    ? {
                        Course: {
                          connect: courseIds?.map((course: number) => ({
                            id: +course,
                          })),
                        },
                      }
                    : {}),
                  ...(demoCourseIds?.length !== 0
                    ? {
                        DemoCourse: {
                          connect: demoCourseIds?.map((dc: number) => ({
                            id: +dc,
                          })),
                        },
                      }
                    : {}),
                  skills,
                  zoomId,
                  ...(schedulerId
                    ? { Scheduler: { connect: { id: +schedulerId } } }
                    : {}),
                },
              }
            : {},
        Student:
          isUser?.role === UserRole.STUDENT
            ? {
                update: {
                  firstName,
                  lastName,
                  guardianName,
                  zoomPassword,
                  ...(dateOfBirth ? { age: calculateAge(dateOfBirth) } : {}),
                  ...(dateOfBirth
                    ? { dateOfBirth: moment(dateOfBirth).toDate() }
                    : {}),
                  timezone,
                  country,
                  gender,
                  ...(enrollmentData.length > 0 && {
                    CourseEnrollment: {
                      create: enrollmentData,
                    },
                  }),
                  ...(referedStudentId && {
                    ReferredStudent: {
                      connect: { id: +referedStudentId },
                    },
                  }),
                  // ...(newEnrollments?.length !== 0 &&
                  //   typeof newEnrollments !== "string" && {
                  //     CourseEnrollment: {
                  //       create: newEnrollments?.map((course: any) => ({
                  //         ...(course?.courseId && {
                  //           Course: { connect: { id: +course?.courseId } },
                  //         }),
                  //         ...(course?.demoCourseId && {
                  //           DemoCourse: {
                  //             connect: { id: +course?.demoCourseId },
                  //           },
                  //         }),
                  //         Teacher: { connect: { id: +course?.teacherId } },
                  //       })),
                  //     },
                  //   }),
                  ...(phone ? { phone } : {}), //phone is optional
                  ...(alternatePhone
                    ? { alternatePhone }
                    : alternatePhone === ""
                      ? { alternatePhone: null }
                      : {}),
                  ...(alternateEmail
                    ? { alternateEmail }
                    : alternateEmail === ""
                      ? { alternateEmail: null }
                      : {}),
                  additionalNotes,
                  Teacher: {
                    set: [],
                    connect: teacherId?.map((id: any) => ({ id: +id })),
                  },
                  ...(currency
                    ? { currency }
                    : currency === ""
                      ? { currency: null }
                      : {}),
                  ...(price
                    ? { price: +price }
                    : price === ""
                      ? { price: null }
                      : {}),
                },
              }
            : {},
        Scheduler:
          isUser?.role === UserRole.SCHEDULER
            ? {
                update: {
                  additionalNotes,
                  alternatePhone,
                  alternateEmail,
                  ...(age ? { age: +age } : age === "" ? { age: null } : {}),
                  firstName,
                  lastName,
                  phone,
                  fatherName,
                  hiringDate,
                  ...(qualification
                    ? { qualification }
                    : qualification === ""
                      ? { qualification: null }
                      : {}),
                  ...(salary ? { salary: +salary } : {}),
                  timezone,
                  shiftTimeEnd: +shiftTimeEnd === 0 ? 1440 : +shiftTimeEnd,
                  shiftTimeStart,
                  skills,
                  zoomId,
                  ...(mainSchedulerId
                    ? { MainScheduler: { connect: { id: +mainSchedulerId } } }
                    : {}),
                },
              }
            : {},
        MainScheduler:
          isUser?.role === UserRole.MAIN_SCHEDULER
            ? {
                update: {
                  additionalNotes,
                  alternatePhone,
                  alternateEmail,
                  ...(age ? { age: +age } : age === "" ? { age: null } : {}),
                  firstName,
                  lastName,
                  phone,
                  timezone,
                  fatherName,
                  hiringDate,
                  ...(qualification
                    ? { qualification }
                    : qualification === ""
                      ? { qualification: null }
                      : {}),
                  ...(salary ? { salary: +salary } : {}),
                  shiftTimeEnd: +shiftTimeEnd === 0 ? 1440 : +shiftTimeEnd,
                  shiftTimeStart,
                  skills,
                  zoomId,
                },
              }
            : {},
      },
    });

    const logOperation = createlogOperation({
      action: LogAction.USER_UPDATED,
      description: `User "${isUser?.username}" updated successfully!`,
      actionBy: +userId,
    });

    // Execute transaction
    const [firstOpe] = await db.$transaction([
      userUpdateoperation,
      logOperation,
    ]);

    if (isUser?.role === UserRole.STUDENT) {
      await db.$transaction(async (tx) => {
        const enrollments = await tx.courseEnrollment.findMany({
          where: {
            studentId: isUser.Student?.id,
            isSkipped: false,
            deleted: false,
          },
          orderBy: {
            createdAt: "desc",
          },
        });

        // a course moved to a new teacher keeps the student's earlier progress
        for (const assigned of newEnrollments ?? []) {
          if (!assigned?.courseId) continue;
          const enrollment = enrollments.find(
            (e) =>
              e?.courseId === +assigned.courseId &&
              e?.teacherId === +assigned.teacherId,
          );
          if (!enrollment) continue;

          await carryOverFromRemovedEnrollment({
            tx,
            studentId: +isUser.Student!.id,
            courseId: +assigned.courseId,
            toEnrollmentId: enrollment.id,
          });
        }

        for (const skipped of skippedCourses) {
          const enrollment = enrollments.find(
            (e) => e?.courseId === +skipped?.courseId,
          );

          if (!enrollment) continue;

          await handleSkippedCourse({
            tx,
            enrollment,
            skipped,
            studentId: isUser?.id,
          });
        }
      });
    }

    if (firstOpe) {
      if (bankName || accountTitle || iban) {
        if (isUser?.role === UserRole.AGENT && isUser?.Agent) {
          if (isUser?.Agent?.BankDetail) {
            if (!bankName || !accountTitle || !iban) {
              return res.status(400).json({
                message: "bankName, accountTitle, iban are required!",
              });
            }
            await db.bankDetail.update({
              where: { id: +isUser?.Agent?.BankDetail?.id, deleted: false },
              data: {
                accountTitle,
                bankName,
                iban,
              },
            });
          } else {
            if (!bankName || !accountTitle || !iban) {
              return res.status(400).json({
                message: "bankName, accountTitle, iban are required!",
              });
            }
            await db.bankDetail.create({
              data: {
                accountTitle,
                bankName,
                iban,
                Agent: {
                  connect: {
                    id: +isUser?.Agent?.id,
                  },
                },
              },
            });
          }
        } else if (isUser?.role === UserRole.HR && isUser?.Hr) {
          if (isUser?.Hr?.BankDetail) {
            await db.bankDetail.update({
              where: { id: +isUser?.Hr?.BankDetail?.id, deleted: false },
              data: {
                accountTitle,
                bankName,
                iban,
              },
            });
          } else {
            if (!bankName || !accountTitle || !iban) {
              return res.status(400).json({
                message: "bankName, accountTitle, iban are required!",
              });
            }
            await db.bankDetail.create({
              data: {
                accountTitle,
                bankName,
                iban,
                Hr: {
                  connect: {
                    id: +isUser?.Hr?.id,
                  },
                },
              },
            });
          }
        } else if (
          isUser?.role === UserRole.MAIN_SCHEDULER &&
          isUser?.MainScheduler
        ) {
          if (isUser?.MainScheduler?.BankDetail) {
            await db.bankDetail.update({
              where: {
                id: +isUser?.MainScheduler?.BankDetail?.id,
                deleted: false,
              },
              data: {
                accountTitle,
                bankName,
                iban,
              },
            });
          } else {
            if (!bankName || !accountTitle || !iban) {
              return res.status(400).json({
                message: "bankName, accountTitle, iban are required!",
              });
            }
            await db.bankDetail.create({
              data: {
                accountTitle,
                bankName,
                iban,
                MainScheduler: {
                  connect: {
                    id: +isUser?.MainScheduler?.id,
                  },
                },
              },
            });
          }
        } else if (isUser?.role === UserRole.SCHEDULER && isUser?.Scheduler) {
          if (isUser?.Scheduler?.BankDetail) {
            await db.bankDetail.update({
              where: {
                id: +isUser?.Scheduler?.BankDetail?.id,
                deleted: false,
              },
              data: {
                accountTitle,
                bankName,
                iban,
              },
            });
          } else {
            if (!bankName || !accountTitle || !iban) {
              return res.status(400).json({
                message: "bankName, accountTitle, iban are required!",
              });
            }
            await db.bankDetail.create({
              data: {
                accountTitle,
                bankName,
                iban,
                Scheduler: {
                  connect: {
                    id: +isUser?.Scheduler?.id,
                  },
                },
              },
            });
          }
        } else if (isUser?.role === UserRole.TEACHER && isUser?.Teacher) {
          if (isUser?.Teacher?.BankDetail) {
            await db.bankDetail.update({
              where: {
                id: +isUser?.Teacher?.BankDetail?.id,
                deleted: false,
              },
              data: {
                accountTitle,
                bankName,
                iban,
              },
            });
          } else {
            if (!bankName || !accountTitle || !iban) {
              return res.status(400).json({
                message: "bankName, accountTitle, iban are required!",
              });
            }
            await db.bankDetail.create({
              data: {
                accountTitle,
                bankName,
                iban,
                Teacher: {
                  connect: {
                    id: +isUser?.Teacher?.id,
                  },
                },
              },
            });
          }
        }
      } else if (!bankName && !accountTitle && !iban) {
        if (
          ["AGENT", "SCHEDULER", "MAIN_SCHEDULER", "TEACHER", "HR"]?.includes(
            isUser?.role,
          )
        ) {
          // Convert role (e.g., "AGENT") to "Agent"
          const roleKey: string =
            isUser?.role?.charAt(0) + isUser?.role?.slice(1)?.toLowerCase();

          // Safely access bankDetailId
          const bankDetailId =
            isUser.role === "MAIN_SCHEDULER"
              ? isUser?.MainScheduler?.BankDetail?.id
              : (isUser as any)?.[roleKey]?.BankDetail?.id;

          // if bank detail is already existed
          if (bankDetailId) {
            const isBankDetail = await db.bankDetail.findFirst({
              where: { id: bankDetailId, deleted: false },
            });

            if (isBankDetail) {
              await db.bankDetail.delete({
                where: { id: bankDetailId },
              });
            }
          }
        }
      }
    }
    return res.status(200).json({ message: "User updated successfully!" });
  } catch (error) {
    console.error("error=======>", error);
    return res.status(500).json({ error });
  }
};

const createUser = async (req: Request, res: Response) => {
  try {
    const {
      username: userName,
      email,
      role,
      gender,
      password: encryptedPassword,
      firstName,
      lastName,
      guardianName,
      age,
      country,
      phone,
      alternatePhone,
      additionalNotes,
      timezone,
      fatherName,
      availableTimeEnd,
      availableTimeStart,
      shiftTimeEnd,
      shiftTimeStart,
      wageRate,
      hiringDate,
      qualification,
      salary,
      skills,
      zoomId,
      dateOfBirth,
      // teacherId,
      schedulerId,
      mainSchedulerId,
      courseIds,
      demoCourseIds,
      mushafId,
      currency,
      price,
      alternateEmail,
      payType,
      accountTitle,
      bankName,
      iban,
      zoomPassword,
      isFeatured,
      assignedCourses,
      skippedCourses,
      bio,
      aboutMe,
      languages,
      experience,
      subjects,
      referedStudentId: rawReferedStudentId,
    } = req.body;
    const referedStudentId = parseReferedStudentId(rawReferedStudentId);

    const parseAssignedCourses = assignedCourses
      ? JSON.parse(assignedCourses)
      : [];

    const parseSkippedCourses = skippedCourses
      ? JSON.parse(skippedCourses)
      : [];

    const parsedSubjects = subjects ? JSON.parse(subjects) : [];
    const parsedlanguages = languages ? JSON.parse(languages) : [];

    const parseCourseIds = courseIds ? JSON.parse(courseIds) : [];
    const parseDemoCourseIds = demoCourseIds ? JSON.parse(demoCourseIds) : [];

    const username = userName.replace("", "").toLowerCase();

    if (!req.files || Array.isArray(req.files)) {
      // Handle error: files are not in the expected format
      return res.status(400).send("Invalid file format");
    }
    const file: any = req?.files["file"] as File[];
    const files: any = req?.files["files"] as File[];

    const userId = (req as any).userId;
    if (role === UserRole.TEACHER && !payType) {
      return res.status(400).json({ message: `payType is required!` });
    }
    // checking whether user exists already
    const reqUser = await db.user.findFirst({
      where: {
        id: userId,
        deleted: false,
      },
      include: { Agent: true },
    });

    // validate phone number
    const validPhoneNumber = isValidPhoneNumber(phone);
    if (!validPhoneNumber) {
      return res
        .status(400)
        .json({ message: `Invalid Phone Number  ${phone}!` });
    }

    if (alternatePhone) {
      const validAlternatePhone = isValidPhoneNumber(alternatePhone);

      if (!validAlternatePhone) {
        return res.status(400).json({
          message: `Invalid Alternate Phone Number  ${alternatePhone}!`,
        });
      }
    }

    const isNotValid = validateUserCreationByRole({
      reqUser: reqUser,
      newUserRole: role,
    });

    if (isNotValid) {
      return res.status(400).json({ message: `You can't  create ${role}!` });
    }

    const user = await db.user.findFirst({
      where: {
        username,
        deleted: false,
      },
    });

    if (user) {
      return res
        .status(400)
        .json({ message: `User already exists with ${username}` });
    }

    const password = decryptPassword({ encryptedPassword });

    if (!password) {
      return res
        .status(400)
        .json({ message: "Secret Key not found at backend!" });
    }

    // hashing password
    const hashedPassword = await hashingPassword({ password });

    const newUserOperation = db.user.create({
      data: {
        email,
        password: hashedPassword,
        role,
        username,
        createdBy: {
          connect: {
            id: userId,
          },
        },
        ...(file?.length > 0 && file[0]
          ? {
              File: {
                create: {
                  mimeType: file[0]?.mimetype,
                  url: file[0]?.path,
                },
              },
            }
          : {}),
      },
      select: {
        id: true,
        username: true,
        role: true,
      },
    });

    // Execute transaction

    if (!username)
      return res.status(400).json({ message: "username is required!" });

    const enrollmentData: any[] = [];

    if (role === UserRole.STUDENT) {
      if (parseAssignedCourses?.length === 0) {
        return res.status(400).json({
          message: "Course Demo Course or Mushaf is required",
        });
      }

      // ----------------------------
      // 1. Extract Teacher IDs
      // ----------------------------
      const teacherIds = parseAssignedCourses.map((row: any) =>
        parseInt(row?.teacherId),
      );

      const teachers = await db.teacher.findMany({
        where: { id: { in: teacherIds }, deleted: false },
        include: {
          Course: {
            where: { deleted: false },
            select: { id: true, title: true },
          },
          DemoCourse: {
            where: { deleted: false },
            select: { id: true, title: true },
          },
          Mushaf: {
            where: { deleted: false },
            select: { id: true, title: true },
          },
        },
      });

      if (teachers.length === 0) {
        return res.status(400).json({ message: "Teacher does not exist!" });
      }

      // ----------------------------
      // 2. Validate teacher assigned to course or demo course
      // ----------------------------
      const notAssigned = parseAssignedCourses?.filter((item: any) => {
        const teacher = teachers.find(
          (t) => t?.id === parseInt(item?.teacherId),
        );
        if (!teacher) return true;

        if (item?.courseId) {
          return !teacher.Course.some((c) => c.id === parseInt(item.courseId));
        }

        if (item?.demoCourseId) {
          return !teacher.DemoCourse.some(
            (c) => c.id === parseInt(item.demoCourseId),
          );
        }

        if (item?.mushafId) {
          return teacher.mushafId !== parseInt(item.mushafId);
        }

        return true;
      });

      if (notAssigned?.length > 0) {
        const msg = notAssigned
          ?.map((item: any) => {
            if (item.courseId) {
              return `Teacher ${item.teacherId} is NOT assigned to Course ${item.courseId}`;
            }
            if (item.demoCourseId) {
              return `Teacher ${item.teacherId} is NOT assigned to Demo Course ${item.demoCourseId}`;
            }
            if (item.mushafId)
              return `Teacher ${item.teacherId} is NOT assigned to Mushaf ${item.mushafId}`;
            return "Invalid assignment";
          })
          .join(", ");

        return res.status(400).json({
          message: `Invalid teacher assignment! ${msg}`,
        });
      }

      // 3. Prevent duplicate (only one teacher assigned per course)
      const seen = new Set();

      for (const item of parseAssignedCourses) {
        const key = item?.courseId
          ? `course-${+item.courseId}`
          : item?.demoCourseId
            ? `demo-${+item.demoCourseId}`
            : `mushaf-${+item.mushafId}`;

        if (seen.has(key)) {
          let title: string | null | undefined;

          if (item.courseId) {
            title = (
              await db.course.findUnique({ where: { id: +item.courseId } })
            )?.title;
          } else if (item.demoCourseId) {
            title = (
              await db.demoCourse.findUnique({
                where: { id: +item.demoCourseId },
              })
            )?.title;
          } else {
            title = (
              await db.mushaf.findUnique({ where: { id: +item.mushafId } })
            )?.title;
          }

          return res.status(400).json({
            message: `Only one teacher can be assigned for: ${title}`,
          });
        }
        seen.add(key);
      }

      const assignedMushafIds = parseAssignedCourses
        .filter((x: any) => x?.mushafId)
        .map((x: any) => +x.mushafId);

      if (assignedMushafIds.length > 0) {
        const mushafs = await db.mushaf.findMany({
          where: { id: { in: assignedMushafIds }, deleted: false },
          select: { id: true },
        });

        if (mushafs.length !== assignedMushafIds.length) {
          const found = mushafs.map((m) => m.id);
          const missing = assignedMushafIds.filter(
            (id: number) => !found.includes(id),
          );
          return res.status(400).json({
            message: `Mushaf not found or deleted for ids: ${missing.join(", ")}`,
          });
        }
      }

      const courseIds = parseAssignedCourses
        .filter((x: any) => x?.courseId)
        .map((x: any) => parseInt(x?.courseId));

      const courses = await db.course.findMany({
        where: { id: { in: courseIds }, deleted: false },
        select: {
          id: true,
          title: true,
          level: true,
          CourseSequence: { select: { sequence: true, subjectId: true } },
          Subject: { select: { id: true, type: true, title: true } },
        },
      });

      const groupedBySubject: Record<number, any[]> = {};

      for (const course of courses) {
        const sid = course.Subject?.id;
        if (!sid) continue;

        if (!groupedBySubject[sid]) groupedBySubject[sid] = [];
        groupedBySubject[sid].push(course);
      }

      for (const subjectId in groupedBySubject) {
        const subjectCourses = groupedBySubject[subjectId];

        if (subjectCourses[0]?.Subject?.type === SubjectType.FLOWISE) {
          const subjectAllCourses = courses?.filter(
            (c: any) => c.subjectId === +subjectId,
          );

          for (const selectedCourse of subjectCourses) {
            const currentLevel = selectedCourse?.level;

            if (!currentLevel || currentLevel <= 1) continue;

            const previousCourses = subjectAllCourses.filter(
              (c: any) => c.level < currentLevel,
            );

            for (const prevCourse of previousCourses) {
              const isAssigned = parseAssignedCourses.some(
                (c: any) => +c.courseId === prevCourse.id,
              );

              const isSkipped = parseSkippedCourses?.some(
                (s: any) => +s?.courseId === prevCourse?.id,
              );

              if (!isAssigned && !isSkipped) {
                return res.status(400).json({
                  message: `Previous level (${prevCourse.level}) course "${prevCourse.title}" must be selected or skipped before selecting level (${currentLevel}) course "${selectedCourse.title}"`,
                });
              }
            }
          }
        }
      }

      for (const course of parseAssignedCourses) {
        enrollmentData.push({
          ...(course?.courseId && { courseId: +course.courseId }),
          ...(course?.demoCourseId && { demoCourseId: +course?.demoCourseId }),
          ...(course?.mushafId && { mushafId: +course.mushafId }),
          teacherId: +course?.teacherId,
          isSkipped: false,
        });
      }

      for (const skipped of parseSkippedCourses) {
        if (skipped?.skipped === "full") {
          enrollmentData.push({
            courseId: +skipped?.courseId,
            isSkipped: skipped.skipped === "full",
            ...(skipped?.reason && { reason: skipped?.reason }),
          });
        }
      }

      // for (const subjectId in groupedBySubject) {
      //   const subjectCourses = groupedBySubject[subjectId];

      //   if (subjectCourses[0]?.Subject?.type === SubjectType.FLOWISE) {
      //     if (subjectCourses.length > 1) {
      //       return res.status(400).json({
      //         message: `Only one Flowise course allowed for subject "${subjectCourses[0]?.Subject?.title}".`,
      //       });
      //     }
      //   }
      // }
    } else if (role === UserRole.TEACHER) {
      errorThrower({
        message: "schedulerId is required!",
        condition: !schedulerId,
        res,
        status: 400,
      });

      const scheduler = await db.scheduler.findFirst({
        where: { id: +schedulerId, deleted: false },
      });

      errorThrower({
        message: "Scheduler not exists with this id!",
        condition: !scheduler,
        res,
        status: 400,
      });

      const getCourseIds = parseCourseIds?.map((id: any) => parseInt(id));

      const Courses = await db.course.findMany({
        where: { id: { in: getCourseIds }, deleted: false },
        select: {
          id: true,
          title: true,
        },
      });

      if (Courses?.length !== parseCourseIds?.length) {
        const foundIds = Courses.map((c) => c.id);
        const missingIds = demoCourseIds?.filter(
          (id: any) => !foundIds.includes(id),
        );

        return res.status(400).json({
          message: `Course not found or deleted for ids: ${missingIds?.join(
            ", ",
          )}`,
        });
      }

      const getDemoCourseIds = parseDemoCourseIds?.map((id: any) =>
        parseInt(id),
      );

      const demoCourses = await db.demoCourse.findMany({
        where: { id: { in: getDemoCourseIds }, deleted: false },
        select: {
          id: true,
          title: true,
        },
      });

      if (demoCourses?.length !== parseDemoCourseIds?.length) {
        const foundIds = demoCourses.map((c) => c.id);
        const missingIds = demoCourseIds?.filter(
          (id: any) => !foundIds.includes(id),
        );

        return res.status(400).json({
          message: `Demo course not found or deleted for ids: ${missingIds?.join(
            ", ",
          )}`,
        });
      }
    } else if (role === UserRole.SCHEDULER) {
      errorThrower({
        message: "mainSchedulerId is required!",
        condition: !mainSchedulerId,
        res,
        status: 400,
      });

      const mainScheduler = await db.mainScheduler.findFirst({
        where: { id: +mainSchedulerId, deleted: false },
      });

      errorThrower({
        message: "mainScheduler not exists with this id!",
        condition: !mainScheduler,
        res,
        status: 400,
      });
    }

    // required attributes handling
    const roleAttributesMap: { [key: string]: string[] } = {
      [UserRole.TEACHER]: teacherRequiredAttributes,
      [UserRole.HR]: hrRequiredAttributes,
      [UserRole.AGENT]: agentRequiredAttributes,
      [UserRole.MAIN_SCHEDULER]: mainSchedulerRequiredAttributes,
      [UserRole.SCHEDULER]: schedulerRequiredAttributes,
      [UserRole.STUDENT]: studentRequiredAttributes,
    };

    // Collect the responses
    const responses = Object.keys(roleAttributesMap)
      .filter((filterUserRole) => filterUserRole === role)
      .map((filterUserRole) =>
        checkMissingAttributesAndRespond({
          req: req,
          res: res,
          role: filterUserRole,
          requiredAttributes: roleAttributesMap[filterUserRole],
          userRole: role,
        }),
      )
      .filter((response) => response);

    if (responses?.length > 0) {
      // Send responses if there are any
      return res.status(400).json(responses);
    }

    let timeInfo = null;
    if (role !== UserRole.STUDENT) {
      timeInfo = convertTimeToMinsInPatches(
        convertMinutesToHours({
          minutes: availableTimeStart ? +availableTimeStart : +shiftTimeStart,
        }),
        convertMinutesToHours({
          minutes: availableTimeEnd ? +availableTimeEnd : +shiftTimeEnd,
        }),
        "UTC",
      )?.filter((time: any) => time.startTime !== time.endTime);
    }

    const [newUser] = await db.$transaction([newUserOperation]);

    if (!newUser) {
      return res.status(500).json({ error: "Internal server error" });
    }
    // *************** required attributes handling ************
    try {
      if (bankName || accountTitle || iban) {
        if (!bankName || !accountTitle || !iban) {
          return res
            .status(400)
            .json({ message: "bankName, accountTitle, iban are required" });
        }
      }

      if (newUser?.role === UserRole.STUDENT && referedStudentId) {
        const referedStudent = await db.referredStudent.findUnique({
          where: {
            deleted: false,
            id: +referedStudentId,
          },
          select: {
            studentId: true,
          },
        });

        if (!referedStudent) {
          return res.status(404).json({
            message: "Refered Student not found!",
          });
        }

        if (referedStudent?.studentId) {
          return res.status(400).json({
            message: "Refered Student is already Enrolled!",
          });
        }

        await db.referredStudent.update({
          where: {
            deleted: false,
            id: +referedStudentId,
          },
          data: {
            status: "CONTACTED",
          },
        });
      }

      let mushaf = null;
      if (mushafId) {
        mushaf = await db.mushaf.findFirst({
          where: {
            deleted: false,
            id: +mushafId,
          },
        });
        if (!mushaf) {
          return res.status(400).json({ message: "Mushaf not found!" });
        }
      }

      console.log({ mushafId, mushaf });

      const updateUserOperation = db.user.update({
        where: {
          id: newUser?.id,
        },
        data: {
          Admin:
            newUser?.role === UserRole.ADMIN
              ? {
                  create: {
                    UserTimeInfo: {
                      create: timeInfo?.map((time: any) => ({
                        endTime: time.endTime,
                        startTime: time.startTime,
                      })),
                    },
                    alternatePhone,
                    alternateEmail,
                    ...(age ? { age: +age } : {}),
                    firstName,
                    shiftTimeEnd: +shiftTimeEnd === 0 ? 1440 : +shiftTimeEnd,
                    shiftTimeStart: +shiftTimeStart,
                    timezone,
                    lastName,
                    phone,
                    zoomId,
                  },
                }
              : {},
          LmsManager:
            newUser?.role === UserRole.LMS_MANAGER
              ? {
                  create: {
                    UserTimeInfo: {
                      create: timeInfo?.map((time: any) => ({
                        endTime: time.endTime,
                        startTime: time.startTime,
                      })),
                    },
                    alternatePhone,
                    alternateEmail,
                    ...(age ? { age: +age } : {}),
                    firstName,
                    shiftTimeEnd: +shiftTimeEnd === 0 ? 1440 : +shiftTimeEnd,
                    shiftTimeStart: +shiftTimeStart,
                    timezone,
                    lastName,
                    phone,
                    zoomId,
                  },
                }
              : {},
          Hr:
            newUser?.role === UserRole.HR
              ? {
                  create: {
                    UserTimeInfo: {
                      create: timeInfo?.map((time: any) => ({
                        endTime: time.endTime,
                        startTime: time.startTime,
                      })),
                    },
                    ...(accountTitle && bankName && iban
                      ? {
                          BankDetail: {
                            create: {
                              bankName,
                              accountTitle,
                              iban,
                            },
                          },
                        }
                      : {}),
                    additionalNotes,
                    alternatePhone,
                    alternateEmail,
                    ...(age ? { age: +age } : {}),
                    firstName,
                    shiftTimeEnd: +shiftTimeEnd === 0 ? 1440 : +shiftTimeEnd,
                    shiftTimeStart: +shiftTimeStart,
                    lastName,
                    timezone,
                    phone,
                    fatherName,
                    hiringDate,
                    ...(qualification ? { qualification: qualification } : {}),
                    ...(salary ? { salary: +salary } : {}),
                    skills,
                    zoomId,
                    ...(files?.length > 0 && files
                      ? {
                          File: {
                            createMany: {
                              data: files?.map((file: File) => ({
                                mimeType: file?.mimetype,
                                url: file?.path,
                              })),
                            },
                          },
                        }
                      : {}),
                  },
                }
              : {},
          Agent:
            newUser?.role === UserRole.AGENT
              ? {
                  create: {
                    UserTimeInfo: {
                      create: timeInfo?.map((time: any) => ({
                        endTime: time.endTime,
                        startTime: time.startTime,
                      })),
                    },
                    ...(accountTitle && bankName && iban
                      ? {
                          BankDetail: {
                            create: {
                              bankName,
                              accountTitle,
                              iban,
                            },
                          },
                        }
                      : {}),
                    alternateEmail,
                    additionalNotes,
                    alternatePhone,
                    ...(age ? { age: +age } : {}),
                    timezone,
                    firstName,
                    shiftTimeEnd: +shiftTimeEnd === 0 ? 1440 : +shiftTimeEnd,
                    shiftTimeStart: +shiftTimeStart,
                    lastName,
                    phone,
                    fatherName,
                    ...(salary ? { salary: +salary } : {}),
                    hiringDate,
                    ...(qualification ? { qualification: qualification } : {}),
                    skills,
                    zoomId,
                    ...(files?.length > 0 && files
                      ? {
                          File: {
                            createMany: {
                              data: files?.map((file: File) => ({
                                mimeType: file?.mimetype,
                                url: file?.path,
                              })),
                            },
                          },
                        }
                      : {}),
                  },
                }
              : {},
          Teacher:
            newUser?.role === UserRole.TEACHER
              ? {
                  create: {
                    UserTimeInfo: {
                      create: timeInfo?.map((time: any) => ({
                        endTime: time.endTime,
                        startTime: time.startTime,
                      })),
                    },
                    ...(accountTitle && bankName && iban
                      ? {
                          BankDetail: {
                            create: {
                              bankName,
                              accountTitle,
                              iban,
                            },
                          },
                        }
                      : {}),
                    alternateEmail,
                    additionalNotes,
                    ...(country && { country }),
                    alternatePhone,
                    PayType:
                      payType === "salary" ? PayType.SALARY : PayType.WAGE,
                    ...(age ? { age: +age } : {}),
                    firstName,
                    lastName,
                    phone,
                    timezone,
                    fatherName,
                    hiringDate,
                    bio,
                    aboutMe,
                    ...(dateOfBirth ? { age: calculateAge(dateOfBirth) } : {}),
                    ...(dateOfBirth
                      ? { dateOfBirth: moment(dateOfBirth)?.toDate() }
                      : {}),
                    languages: parsedlanguages,
                    experience,
                    subjects: parsedSubjects,
                    ...(mushaf && { Mushaf: { connect: { id: mushaf.id } } }),
                    availableTimeEnd:
                      +availableTimeEnd === 0 ? 1440 : +availableTimeEnd,
                    availableTimeStart: +availableTimeStart,
                    wageRate,
                    ...(qualification ? { qualification: qualification } : {}),
                    skills,
                    zoomId,
                    isFeatured: isFeatured === "true" ? true : false,

                    ...(parseCourseIds?.length !== 0 &&
                    typeof parseCourseIds !== "string"
                      ? {
                          Course: {
                            connect: parseCourseIds?.map((course: number) => ({
                              id: +course,
                            })),
                          },
                        }
                      : {}),
                    ...(parseDemoCourseIds?.length !== 0 &&
                    typeof parseDemoCourseIds !== "string"
                      ? {
                          DemoCourse: {
                            connect: parseDemoCourseIds?.map((dc: number) => ({
                              id: +dc,
                            })),
                          },
                        }
                      : {}),
                    Scheduler: { connect: { id: +schedulerId } },
                    ...(files?.length > 0 && files
                      ? {
                          File: {
                            createMany: {
                              data: files?.map((file: File) => ({
                                mimeType: file?.mimetype,
                                url: file?.path,
                              })),
                            },
                          },
                        }
                      : {}),
                  },
                }
              : {},
          Student:
            newUser?.role === UserRole.STUDENT
              ? {
                  create: {
                    firstName,
                    lastName,
                    timezone,
                    guardianName,
                    alternateEmail,
                    zoomPassword,
                    ...(dateOfBirth ? { age: calculateAge(dateOfBirth) } : {}),
                    ...(dateOfBirth
                      ? { dateOfBirth: moment(dateOfBirth)?.toDate() }
                      : {}),
                    country,
                    phone,
                    gender,
                    alternatePhone,
                    additionalNotes,
                    ...(enrollmentData.length > 0 && {
                      CourseEnrollment: {
                        create: enrollmentData,
                      },
                    }),
                    ...(referedStudentId && {
                      ReferredStudent: {
                        connect: { id: +referedStudentId },
                      },
                    }),
                    // ...(parseAssignedCourses?.length !== 0 &&
                    //   typeof parseAssignedCourses !== "string" && {
                    //     CourseEnrollment: {
                    //       create: parseAssignedCourses?.map((course: any) => ({
                    //         ...(course?.courseId && {
                    //           Course: { connect: { id: +course?.courseId } },
                    //         }),
                    //         ...(course?.demoCourseId && {
                    //           DemoCourse: {
                    //             connect: { id: +course?.demoCourseId },
                    //           },
                    //         }),
                    //         Teacher: { connect: { id: +course?.teacherId } },
                    //       })),
                    //     },
                    //   }),
                    // Teacher: {
                    //   connect: teacherId?.map((id: any) => ({ id: +id })),
                    // },
                    ...(reqUser?.role === "AGENT" && {
                      Agent: {
                        connect: { id: reqUser?.Agent?.id },
                      },
                    }),
                    currency,
                    ...(price ? { price: +price } : {}),
                  },
                }
              : {},
          Scheduler:
            newUser?.role === UserRole.SCHEDULER
              ? {
                  create: {
                    UserTimeInfo: {
                      create: timeInfo?.map((time: any) => ({
                        endTime: time.endTime,
                        startTime: time.startTime,
                      })),
                    },
                    ...(accountTitle && bankName && iban
                      ? {
                          BankDetail: {
                            create: {
                              bankName,
                              accountTitle,
                              iban,
                            },
                          },
                        }
                      : {}),
                    alternateEmail,
                    additionalNotes,
                    alternatePhone,
                    ...(age ? { age: +age } : {}),
                    firstName,
                    lastName,
                    phone,
                    timezone,
                    fatherName,
                    hiringDate,
                    ...(qualification ? { qualification: qualification } : {}),
                    ...(salary ? { salary: +salary } : {}),
                    shiftTimeEnd: +shiftTimeEnd === 0 ? 1440 : +shiftTimeEnd,
                    shiftTimeStart: +shiftTimeStart,
                    skills,
                    zoomId,
                    MainScheduler: { connect: { id: +mainSchedulerId } },
                    ...(files?.length > 0 && files
                      ? {
                          File: {
                            createMany: {
                              data: files?.map((file: File) => ({
                                mimeType: file?.mimetype,
                                url: file?.path,
                              })),
                            },
                          },
                        }
                      : {}),
                  },
                }
              : {},
          MainScheduler:
            newUser?.role === UserRole.MAIN_SCHEDULER
              ? {
                  create: {
                    UserTimeInfo: {
                      create: timeInfo?.map((time: any) => ({
                        endTime: time.endTime,
                        startTime: time.startTime,
                      })),
                    },
                    ...(accountTitle && bankName && iban
                      ? {
                          BankDetail: {
                            create: {
                              bankName,
                              accountTitle,
                              iban,
                            },
                          },
                        }
                      : {}),
                    alternateEmail,
                    additionalNotes,
                    alternatePhone,
                    ...(age ? { age: +age } : {}),
                    firstName,
                    lastName,
                    timezone,
                    phone,
                    fatherName,
                    hiringDate,
                    ...(qualification ? { qualification: qualification } : {}),
                    ...(salary ? { salary: +salary } : {}),
                    shiftTimeEnd: +shiftTimeEnd === 0 ? 1440 : +shiftTimeEnd,
                    shiftTimeStart: +shiftTimeStart,
                    skills,
                    zoomId,
                    ...(files?.length > 0 && files
                      ? {
                          File: {
                            createMany: {
                              data: files?.map((file: File) => ({
                                mimeType: file?.mimetype,
                                url: file?.path,
                              })),
                            },
                          },
                        }
                      : {}),
                  },
                }
              : {},
        },
        select: {
          id: true,
          username: true,
          role: true,
          Student: { select: { id: true } },
        },
      });

      const logProfileOperation = createlogOperation({
        action: LogAction.USER_CREATED,
        description: `User "${newUser.username}" created successfully!`,
        actionBy: +userId,
      });

      // Execute transaction
      const [userUpdate, _] = await db.$transaction([
        updateUserOperation,
        logProfileOperation,
      ]);

      if (role === UserRole.STUDENT && parseSkippedCourses?.length > 0) {
        await db.$transaction(async (tx) => {
          const enrollments = await tx.courseEnrollment.findMany({
            where: {
              studentId: userUpdate.Student?.id,
              isSkipped: false,
              deleted: false,
            },
            orderBy: {
              createdAt: "desc",
            },
          });

          for (const skipped of parseSkippedCourses) {
            const enrollment = enrollments.find(
              (e) => e.courseId === +skipped?.courseId,
            );

            if (!enrollment) continue;

            await handleSkippedCourse({
              tx,
              enrollment,
              skipped,
              studentId: newUser?.id,
            });
          }
        });
      }

      // get all admins for notifications
      const admins = await db.user.findMany({
        where: { deleted: false, role: UserRole.ADMIN },
      });
      const adminIds = admins
        .filter((admin) => admin.id !== reqUser?.id)
        .map((admin) => admin.id);

      if (adminIds?.length > 0) {
        await createNotification({
          createdBy: userId,
          description: `${newUser?.username} (${newUser?.role}) is created by ${reqUser?.username} (${reqUser?.role})!`,
          res,
          type: NotificationType.USER_CREATED,
          users: adminIds,
          createdUserId: newUser?.id,
        });
      }

      return res
        .status(200)
        .json({ newUser, message: "User created sucessfully!" });
    } catch (error) {
      console.log("error while create user", error);
      if (newUser?.id) {
        await db.user.delete({
          where: {
            id: newUser?.id,
          },
        });
      }

      return res.status(500).json({ message: "Something went wrong!", error });
    }
  } catch (error) {
    console.error("error", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

// a lesson the student already completed (carried over from the previous
// teacher) is not marked as skipped again; an unfinished one still is
const hasCompletedLessonAttempt = async (
  tx: any,
  courseEnrollmentId: number,
  lessonId: number,
) =>
  !!(await tx.lessonAttempt.findFirst({
    where: {
      courseEnrollmentId: +courseEnrollmentId,
      lessonId: +lessonId,
      deleted: false,
      isCompleted: true,
    },
    select: { id: true },
  }));

const handleSkippedCourse = async ({
  tx,
  enrollment,
  skipped,
  studentId,
}: any) => {
  const student = await tx.student.findFirst({
    where: { userId: studentId, deleted: false },
  });

  if (Array.isArray(skipped?.unit)) {
    for (const unit of skipped?.unit) {
      if (unit?.skipped === "full") {
        const lessons = await tx.lesson.findMany({
          where: { Unit: { some: { id: +unit?.id } } },
          include: {
            Quiz: true,
          },
        });

        for (const lesson of lessons) {
          if (await hasCompletedLessonAttempt(tx, enrollment?.id, lesson?.id))
            continue;

          const lessonAttempt = await tx.lessonAttempt.create({
            data: {
              Lesson: { connect: { id: +lesson?.id } },
              Unit: { connect: { id: +unit?.id } },
              CourseEnrollment: { connect: { id: +enrollment?.id } },
              isSkipped: true,
              isCompleted: true,
              reason: unit?.reason,
            },
          });

          if (lesson.Quiz?.length > 0) {
            await tx.quizAttempt?.createMany({
              data: lesson.Quiz.map((q: any) => ({
                quizId: +q?.id,
                studentId: +student?.id,
                lessonAttemptId: +lessonAttempt?.id,
                isSkipped: true,
              })),
            });
          }

          if (lesson?.ActivitySequence?.length > 0) {
            await tx.learningAttempt.createMany({
              data: lesson?.ActivitySequence?.map((a: any) => ({
                studentId: +student?.id,
                isSkipped: true,
                status: "COMPLETED",
                contentType: "ACTIVITY",
                activityId: a?.activityId,
                lessonAttemptId: +lessonAttempt?.id,
              })),
            });
          }

          // const kalmas = await db.kalma.findMany({
          //   where: { deleted: false },
          //   select: {
          //     id: true,
          //     title: true,
          //   },
          // });

          // if (kalmas && kalmas?.length > 0 && student?.id) {
          //   await db.learningAttempt.createMany({
          //     data: kalmas?.map((a: any) => ({
          //       studentId: +student?.id,
          //       kalmaId: a?.id,
          //       isSkipped: true,
          //       status: "COMPLETED",
          //       contentType: "KALMA",
          //       lessonAttemptId: +lessonAttempt?.id,
          //     })),
          //   });
          // }

          // const duas = await db.dua.findMany({
          //   where: { deleted: false },
          //   select: {
          //     id: true,
          //     title: true,
          //   },
          // });

          // if (duas && duas?.length > 0 && student?.id) {
          //   await db.learningAttempt.createMany({
          //     data: duas?.map((a: any) => ({
          //       studentId: +student?.id,
          //       duaId: a?.id,
          //       isSkipped: true,
          //       contentType: "DUA",
          //       status: "COMPLETED",
          //       lessonAttemptId: +lessonAttempt?.id,
          //     })),
          //   });
          // }
        }
      }

      // LESSON LEVEL
      if (unit.lesson?.length > 0) {
        for (const l of unit?.lesson) {
          const lesson = await tx.lesson.findUnique({
            where: { id: +l?.id },
            select: {
              id: true,
              Quiz: { select: { id: true } },
              ActivitySequence: { where: { deleted: false } },
            },
          });

          if (!lesson) continue;
          if (await hasCompletedLessonAttempt(tx, enrollment?.id, lesson?.id))
            continue;

          const lessonAttempt = await tx.lessonAttempt.create({
            data: {
              Lesson: { connect: { id: +lesson?.id } },
              Unit: { connect: { id: +unit?.id } },
              CourseEnrollment: { connect: { id: +enrollment?.id } },
              isSkipped: l?.isSkipped,
              isCompleted: l?.isCompleted,
              ...(l?.reason && { reason: l?.reason }),
              ...(l?.teacherId && {
                Teacher: { connect: { id: +l?.teacherId } },
              }),
            },
          });

          if (lesson.Quiz?.length > 0 && l?.isSkipped) {
            for (const q of lesson.Quiz) {
              const existingAttempt = await tx.quizAttempt.findFirst({
                where: {
                  quizId: +q.id,
                  studentId: +student?.id,
                  lessonAttemptId: +lessonAttempt?.id,
                },
              });

              if (existingAttempt) continue;

              await tx.quizAttempt.create({
                data: {
                  quizId: +q.id,
                  studentId: +student?.id,
                  lessonAttemptId: +lessonAttempt?.id,
                  isSkipped: true,
                },
              });
            }
          }

          if (lesson?.ActivitySequence?.length > 0) {
            await tx.learningAttempt.createMany({
              data: lesson?.ActivitySequence?.map((a: any) => ({
                activityId: a?.activityId,
                lessonAttemptId: +lessonAttempt?.id,
                contentType: "ACTIVITY",
                status: "COMPLETED",
                studentId: +student?.id,
                isSkipped: true,
              })),
            });
          }
        }
      }
    }
  }
};

const createProfile = async (req: Request, res: Response) => {
  try {
    const {
      firstName,
      lastName,
      age,
      phone,
      alternatePhone,
      timezone,
      availableTimeEnd,
      availableTimeStart,
      shiftTimeEnd,
      shiftTimeStart,
      zoomId,
      teacherId,
      schedulerId,
      mainSchedulerId,
    } = req.body;
    const { username } = req.params;

    // const username = req.params.username;

    if (typeof username !== "string" || username.trim() === "") {
      return res.status(400).json({ message: "username is required!" });
    }

    const userId = (req as any).userId;

    const isUser = await db.user.findFirst({
      where: {
        username,
        deleted: false,
      },
      include: {
        Admin: true,
      },
    });

    if (!isUser) {
      return res.status(400).json({ message: "User not exists!" });
    }

    // if (!additionalNotes && isUser.role !== UserRole.ADMIN)
    //   return res.status(400).json({ message: 'additionalNotes is required!' });

    // validate phone number
    const validPhoneNumber = isValidPhoneNumber(phone);
    if (!validPhoneNumber) {
      return res
        .status(400)
        .json({ message: `Invalid Phone Number  ${phone}!` });
    }

    if (alternatePhone) {
      const validAlternatePhone = isValidPhoneNumber(alternatePhone);

      if (!validAlternatePhone) {
        return res.status(400).json({
          message: `Invalid Alternate Phone Number  ${alternatePhone}!`,
        });
      }
    }

    if (isUser?.Admin?.id) {
      return res
        .status(400)
        .json({ message: "User already have his/her profile!" });
    }

    let timeInfo = null;
    if (isUser.role !== UserRole.STUDENT) {
      timeInfo = convertTimeToMinsInPatches(
        convertMinutesToHours({
          minutes: availableTimeStart ? +availableTimeStart : +shiftTimeStart,
        }),
        convertMinutesToHours({
          minutes: availableTimeEnd ? +availableTimeEnd : +shiftTimeEnd,
        }),
        "UTC",
      )?.filter((time: any) => time.startTime !== time.endTime);
    }

    // *************** required attributes handling ************
    const updateUserOperation = db.user.update({
      where: {
        id: isUser?.id,
      },
      data: {
        Admin:
          isUser?.role === UserRole.ADMIN
            ? {
                create: {
                  UserTimeInfo: {
                    create: timeInfo?.map((time: any) => ({
                      endTime: time.endTime,
                      startTime: time.startTime,
                    })),
                  },
                  alternatePhone,
                  ...(age ? { age: +age } : {}),
                  firstName,
                  shiftTimeEnd: +shiftTimeEnd === 0 ? 1440 : +shiftTimeEnd,
                  shiftTimeStart: +shiftTimeStart,
                  timezone,
                  lastName,
                  phone,
                  zoomId,
                },
              }
            : {},
      },
      select: {
        id: true,
        username: true,
        role: true,
      },
    });

    const logOperation = createlogOperation({
      action: LogAction.USER_UPDATED,
      description: `User "${isUser.username}" updated successfully!`,
      actionBy: +userId,
    });

    // Execute transaction
    const createdUser = await db.$transaction([
      updateUserOperation,
      logOperation,
    ]);
    const newUser = createdUser?.length > 0 ? createdUser[0] : {};
    return res.status(200).json({
      newUser,
      message: "Profile created successfully!",
    });
  } catch (error) {
    console.error("error", error);
    return res.status(500).json({ message: "Internal server error!", error });
  }
};

const deleteAssignedCourses = async (req: Request, res: Response) => {
  try {
    const { courseEnrollmentId } = req.body;

    // 🔹 Validate input
    if (!courseEnrollmentId) {
      return res
        .status(400)
        .json({ message: "courseEnrollmentId is required!" });
    }

    // 🔹 Fetch enrollment with related student, teacher, course
    const enrollment = await db.courseEnrollment.findFirst({
      where: { id: Number(courseEnrollmentId), deleted: false },
      select: {
        id: true,
        deleted: true,
        Course: { select: { id: true, title: true, deleted: true } },
        DemoCourse: { select: { id: true, title: true, deleted: true } },
        Mushaf: { select: { id: true, title: true, deleted: true } },
        Student: { select: { id: true, userId: true, deleted: true } },
        Teacher: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            userId: true,
            deleted: true,
          },
        },
      },
    });

    if (!enrollment) {
      return res.status(404).json({ message: "Enrollment not found!" });
    }

    // 🔹 Validate student exists and is active
    if (!enrollment?.Student || enrollment?.Student?.deleted) {
      return res
        .status(400)
        .json({ message: "Assigned student does not exist or is inactive!" });
    }

    // 🔹 Validate teacher exists and is active
    if (!enrollment?.Teacher || enrollment?.Teacher?.deleted) {
      return res
        .status(400)
        .json({ message: "Assigned teacher does not exist or is inactive!" });
    }

    let course: any = null;
    let courseType = ""; // To use in messages

    if (enrollment.Course && !enrollment.Course.deleted) {
      course = enrollment.Course;
      courseType = "Course";
    } else if (enrollment.DemoCourse && !enrollment.DemoCourse.deleted) {
      course = enrollment.DemoCourse;
      courseType = "DemoCourse";
    } else if (enrollment.Mushaf && !enrollment.Mushaf.deleted) {
      course = enrollment.Mushaf;
      courseType = "Mushaf";
    }

    if (!course) {
      return res.status(400).json({
        message: `Assigned ${courseType} does not exist or is inactive!`,
      });
    }

    // 🔹 Prevent deletion if any active scheduled slots exist
    const todayDate = moment().utc().endOf("day").format();
    const activeSlot = await db.slot.findFirst({
      where: {
        deleted: false,
        ...(enrollment?.Course && !enrollment?.Course?.deleted
          ? { courseId: enrollment?.Course?.id, slotType: "REGULAR" }
          : enrollment?.DemoCourse && !enrollment?.DemoCourse?.deleted
            ? { demoCourseId: enrollment?.DemoCourse?.id, slotType: "DEMO" }
            : enrollment?.Mushaf && !enrollment?.Mushaf?.deleted
              ? { slotType: "REGULAR" }
              : {}),
        status: "SCHEDULED",
        repeat: { not: "no-repeat" },
        AND: [
          { User: { some: { id: enrollment?.Student?.userId } } },
          { User: { some: { id: enrollment?.Teacher?.userId } } },
        ],
        OR: [{ rRuleEnd: null }, { rRuleEnd: { gte: todayDate } }],
      },
    });

    if (activeSlot) {
      return res.status(400).json({
        message: `Cannot remove course "${enrollment?.Course?.title}" with teacher "${enrollment?.Teacher?.firstName} ${enrollment?.Teacher?.lastName}" because active scheduled slots exist.`,
      });
    }

    // 🔹 Soft delete the enrollment. If the student already has this course
    // with another (new) teacher, that enrollment takes over the progress.
    await db.$transaction(async (tx) => {
      await tx.courseEnrollment.update({
        where: { id: enrollment?.id },
        data: { deleted: true },
      });

      if (enrollment?.Course?.id) {
        await carryOverToActiveEnrollment({
          tx,
          studentId: enrollment.Student.id,
          courseId: enrollment.Course.id,
          fromEnrollmentId: enrollment.id,
        });
      }
    });

    return res.status(200).json({ message: "Course removed successfully." });
  } catch (error: any) {
    console.error("DELETE ASSIGNED COURSES ERROR:", error);
    return res
      .status(500)
      .json({ message: error.message ?? "Something went wrong!" });
  }
};

const verifyLoginEmail = async (req: any, res: Response) => {
  try {
    const userId = req.userId;

    const user = await db.user.findUnique({
      where: {
        id: +userId,
        deleted: false,
      },
      include: {
        Admin: true,
        Agent: true,
        Hr: true,
        MainScheduler: true,
        Scheduler: true,
        Teacher: true,
        Student: true,
        LmsManager: true,
      },
    });

    if (!user) {
      return res.status(400).json({
        message: "Invalid token.",
      });
    }

    // Increment tokenVersion and return the updated user
    const updatedUser = await db.user.update({
      where: {
        id: user.id,
      },
      data: {
        tokenVersion: {
          increment: 1,
        },
      },
      include: {
        Admin: true,
        Agent: true,
        Hr: true,
        MainScheduler: true,
        Scheduler: true,
        Teacher: true,
        Student: true,
        LmsManager: true,
      },
    });

    return await loginUser(updatedUser, res);
  } catch (error) {
    return res.status(500).json({
      message: "Verification failed.",
    });
  }
};

export {
  login,
  profileDp,
  changePassword,
  updateProfile,
  createUser,
  usernameSuggestion,
  createProfile,
  deleteAssignedCourses,
  verifyLoginEmail,
};
