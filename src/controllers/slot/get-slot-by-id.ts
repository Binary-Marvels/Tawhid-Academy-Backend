import { Request, Response } from "express";
import db from "../../db";
import {
  firstNameLastName,
  sendingFirstLastName,
  shiftTime,
  convertTimezoneNew,
  firstNameLastNameConvert,
  convertSlotTimes,
} from "../../utils/slot/slot.utils";
import { SlotType, UserRole } from "@prisma/client";
import moment from "moment";
import { calculateCourseProgress } from "../../utils/course/Progress";
import {
  getUnitLessonForSession,
  getUnitLessonForSlot,
} from "../../utils/slot/upcomming.slot.utils";
import { upcommingSessionDetails } from "../../utils/session/upcomming.utils";

export const getSlotForCalendar = async (req: Request, res: Response) => {
  try {
    if (!req?.query?.userTimezone)
      return res.status(400).json({ message: "userTimezone is required!" });
    const userTimezone = req?.query?.userTimezone?.toString();

    const {
      slotId,
      startDate,
      userId,
      endDate,
    }: {
      slotId: number;
      userId: string;
      startDate: string;
      endDate: string;
    } = req.query as any;

    if (!userId)
      return res.status(400).json({ message: "UserId is required!" });
    if (!slotId) {
      return res.status(400).json({ message: "slotId is required!" });
    }

    const user = await db.user.findFirst({
      where: { id: +userId, deleted: false },
      include: {
        Teacher: {
          include: {
            UserTimeInfo: true,
          },
        },
        MainScheduler: {
          include: {
            UserTimeInfo: true,
          },
        },
        Scheduler: {
          include: {
            UserTimeInfo: true,
          },
        },
        Agent: {
          include: {
            UserTimeInfo: true,
          },
        },
        Hr: {
          include: {
            UserTimeInfo: true,
          },
        },
        Admin: {
          include: {
            UserTimeInfo: true,
          },
        },
        LmsManager: {
          include: {
            UserTimeInfo: true,
          },
        },
      },
    });

    const parentSlot = await db.slot.findFirst({
      where: {
        deleted: false,
        id: +slotId,
        User: { some: { id: +userId } },
      },
      include: {
        QuitDetails: { where: { deleted: false } },
        LessonAttempt: {
          distinct: ["lessonId", "unitId"],
          where: { deleted: false },
          select: {
            id: true,
            Lesson: { select: { id: true, title: true } },
            Unit: { select: { id: true, title: true } },
            CourseEnrollment: {
              select: {
                id: true,
                isCompleted: true,
                Course: {
                  select: {
                    id: true,
                    title: true,
                    Subject: { where: { deleted: false } },
                  },
                },
              },
            },
          },
        },
        Course: true,
        DemoCourse: true,
        Mushaf: true,
        User: {
          select: {
            id: true,
            username: true,
            role: true,
            email: true,
            Student: firstNameLastNameConvert,
            Admin: firstNameLastName,
            Agent: firstNameLastName,
            LmsManager: firstNameLastName,
            Hr: firstNameLastName,
            MainScheduler: firstNameLastName,
            Scheduler: firstNameLastName,
            Teacher: firstNameLastName,

            File: {
              select: {
                url: true,
                id: true,
              },
            },
          },
        },
        Parent: {
          select: {
            id: true,
          },
        },
        RootParent: {
          select: {
            id: true,
          },
        },
      },
    });

    // console.log({ parentSlots });

    let slot: any;
    // find the grand parent of slot

    const grandParent: any = slot?.RootParent;
    if (grandParent) {
      slot = {
        ...parentSlot,
        grandParentSlot: grandParent.id,
        grandParentAddTimeStart: grandParent.addTimeStart,
        grandParentAddTimeEnd: grandParent.addTimeEnd,
      };
    } else {
      slot = {
        ...parentSlot,
        grandParentSlot: undefined,
        grandParentAddTimeStart: undefined,
        grandParentAddTimeEnd: undefined,
      };
    }
    const { unitLessonObj } = await getUnitLessonForSlot(slot);

    let lesson = unitLessonObj?.Lesson || null;
    let unit = unitLessonObj?.Unit || null;

    const existsLesson = slot?.LessonAttempt?.some(
      (attempt: any) => attempt?.Lesson?.id === lesson?.id,
    );
    const existsUnit = slot?.LessonAttempt?.some(
      (attempt: any) => attempt?.Unit?.id === unit?.id,
    );

    const isSessionStart = await upcommingSessionDetails({
      slot,
      courseId: slot?.Course?.id,
    });

    if (slot?.repeat !== "no-repeat") {
      const rRuleArray = convertSlotTimes({
        slot,
        userTimezone,
        startDate,
        endDate,
      });

      slot = {
        lesson: existsLesson ? null : lesson,
        startSession: isSessionStart?.startSession,
        unit: existsUnit ? null : unit,
        parentSlotId: slot?.id,
        reason: slot.reason,
        duration: slot.duration,
        courses: slot.Course,
        demoCourse: slot.DemoCourse,
        mushafCourse: slot.Mushaf,
        slotType: slot.slotType,
        status: slot.status,
        notes: slot?.notes,
        QuitDetails: slot?.QuitDetails,
        LessonAttempt: slot?.LessonAttempt,
      };
    } else {
      if (slot.Parent?.id) {
        lesson = null;
        unit = null;
      } else {
        lesson = existsLesson ? null : lesson;
        unit = existsUnit ? null : unit;
      }
      slot = {
        id: slot.id,
        parentSlotId: slot?.id,
        startSession: isSessionStart?.startSession,
        courses: slot.Course,
        demoCourse: slot.DemoCourse,
        slotType: slot.slotType,
        status: slot.status,
        lesson,
        unit,
        reason: slot.reason,
        QuitDetails: slot.QuitDetails,
        notes: slot?.notes,
        LessonAttempt: slot?.LessonAttempt,
        // Provide default values for rrule and duration
        rrule: null, // Default value for non-repeated slots
        duration: null,
      };
    }
    return res.status(200).json({
      slot,
    });
  } catch (error) {
    console.log("error in getting slots ===>>>", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};
