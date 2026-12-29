import moment from "moment-timezone";
import db from "../../db";
import { findNextOccurrence } from "./slot.utils";
import { RRule } from "rrule";

export const slotsInSequence = async ({
  courseId,
  users,
}: {
  courseId: number;
  users: any[];
}) => {
  try {
    const studentId = users?.find((u: any) => u?.role === "STUDENT")?.id;
    const teacherId = users?.find((u: any) => u?.role === "TEACHER")?.id;
    const courseEnrollment = await db.courseEnrollment.findFirst({
      where: {
        deleted: false,
        courseId,
        Teacher: {
          deleted: false,
          User: { deleted: false, archived: false, id: teacherId },
        },
        Student: {
          deleted: false,
          User: { deleted: false, archived: false, id: studentId },
        },
      },
      include: {
        Course: {
          select: {
            id: true,
            CourseSequence: { select: { id: true, sequence: true } },
            Subject: {
              where: { deleted: false },
              select: { id: true, type: true },
            },
          },
        },
      },
    });

    if (!courseEnrollment) {
      return { status: 403, message: "course enrollment not found!" };
    } else if (
      courseEnrollment?.Course &&
      courseEnrollment?.isCompleted === true &&
      courseEnrollment?.Course.Subject?.type === "FLOWISE"
    ) {
      const nextCourse = await db.course.findFirst({
        where: {
          deleted: false,
          subjectId: courseEnrollment?.Course.Subject?.id,
          CourseSequence: {
            sequence: { gt: courseEnrollment?.Course.CourseSequence?.sequence },
          },
        },
        orderBy: { CourseSequence: { sequence: "asc" } },
      });
      if (!nextCourse) {
        return {
          status: 400,
          message: "There is no course left for this subject!",
        };
      }
      const isCourseAssigned = await db.course.findFirst({
        where: {
          deleted: false,
          id: nextCourse?.id,
          Teacher: {
            some: {
              deleted: false,
              User: { deleted: false, archived: false, id: teacherId },
            },
          },
        },
      });
      const allWeekSlots = await db.slot.findMany({
        where: {
          deleted: false,
          courseId,
          parentId: null,
          repeat: { not: "no-repeat" },

          AND: [
            { User: { some: { id: teacherId, role: "TEACHER" } } },
            { User: { some: { id: studentId, role: "STUDENT" } } },
          ],
        },
        orderBy: { addTimeStart: "asc" },
      });
      const newSlots = [];

      if (!isCourseAssigned) {
        if (allWeekSlots?.length > 0) {
          for (const newSlot of allWeekSlots) {
            let freq;
            if (newSlot.repeat === "Weekly") {
              freq = RRule.WEEKLY;
            } else if (newSlot.repeat === "Yearly") {
              freq = RRule.YEARLY;
            } else if (newSlot.repeat === "Monthly") {
              freq = RRule.MONTHLY;
            } else if (newSlot.repeat === "Daily") {
              freq = RRule.DAILY;
            }
            const nextOccurrenceStartDate = findNextOccurrence(
              newSlot.addTimeStart,
              freq,
            );
            const nextOccurrenceAddDate = findNextOccurrence(
              newSlot?.addDate,
              freq,
            );
            const nextOccurrenceEndDate = findNextOccurrence(
              newSlot?.addTimeEnd,
              freq,
            );

            if (
              nextOccurrenceStartDate &&
              nextOccurrenceEndDate &&
              nextOccurrenceAddDate &&
              nextCourse
            ) {
              const slot = {
                slotType: newSlot.slotType,
                status: newSlot.status,
                repeat: newSlot?.repeat,
                timezone: newSlot?.timezone,
                addDate: nextOccurrenceAddDate,
                addTimeStart: nextOccurrenceStartDate,
                AddTimeEnd: nextOccurrenceEndDate,
                course: nextCourse,
                users: [users?.find((u: any) => u?.role === "STUDENT")],
              };
              newSlots.push(slot);
            }
          }
        }
      } else {
        if (allWeekSlots?.length > 0) {
          // console.log({ allWeekSlots });
          for (const newSlot of allWeekSlots) {
            let freq;
            if (newSlot.repeat === "Weekly") {
              freq = RRule.WEEKLY;
            } else if (newSlot.repeat === "Yearly") {
              freq = RRule.YEARLY;
            } else if (newSlot.repeat === "Monthly") {
              freq = RRule.MONTHLY;
            } else if (newSlot.repeat === "Daily") {
              freq = RRule.DAILY;
            }
            const nextOccurrenceStartDate = findNextOccurrence(
              newSlot.addTimeStart,
              freq,
            );
            const nextOccurrenceAddDate = findNextOccurrence(
              newSlot?.addDate,
              freq,
            );
            const nextOccurrenceEndDate = findNextOccurrence(
              newSlot?.addTimeEnd,
              freq,
            );

            if (
              nextOccurrenceStartDate &&
              nextOccurrenceEndDate &&
              nextOccurrenceAddDate &&
              nextCourse
            ) {
              const slot = {
                slotType: newSlot.slotType,
                status: newSlot.status,
                timezone: newSlot.timezone,
                repeat: newSlot?.repeat,
                addDate: nextOccurrenceAddDate,
                addTimeStart: nextOccurrenceStartDate,
                AddTimeEnd: nextOccurrenceEndDate,
                course: nextCourse,
                users,
              };
              newSlots.push(slot);
            }
          }
        }
      }
      return { newSlots };
    }
  } catch (error) {
    console.log({ error });
    return { status: 500, message: "Internal server error" };
  }
};
