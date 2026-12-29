import { RRule, RRuleSet } from "rrule";
import db from "../../db";
import { slotDateDstReverseResult } from "./delete.slot.utils";
import { weekdaysArrayForSummAndCal } from "./slot.utils";
import moment from "moment-timezone";

const removeSLots = async ({
  startDate,
  endDate,
  slots,
}: {
  startDate: any;
  endDate: any;
  slots: any;
}) => {
  for (const slot of slots) {
    if (slot.repeat !== "no-repeat") {
      const rruleSet = new RRuleSet();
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

      startDate = slotDateDstReverseResult({
        parentSlotDate: slot.addTimeStart,
        slotDate: startDate,
        timezone: slot.timezone,
      });

      endDate = slotDateDstReverseResult({
        parentSlotDate: slot.addTimeStart,
        slotDate: endDate,
        timezone: slot.timezone,
      });

      const rRule = slot?.rRuleEnd ? slot?.rRuleEnd : endDate;
      rruleSet.rrule(
        new RRule({
          freq,
          dtstart: moment(slot?.addTimeStart).tz(slot.timezone).utc().toDate(),
          byweekday:
            freq === RRule.DAILY
              ? weekdaysArrayForSummAndCal({
                  slotFullTime: slot?.addTimeStart,
                  slotTimezone: slot?.timezone,
                  userTimezone: slot?.timezone,
                  currentSlotTimeStart: startDate,
                  eventStartDate: startDate,
                })
              : undefined,
          until: rRule ? rRule : undefined,
        }),
      );

      // ******************************
      if (slot?.Children?.length > 0) {
        const excludeDates = slot?.Children?.map(
          (child: any) => child?.addTimeStart,
        );
        excludeDates?.forEach((date: string) => {
          const dateExclude = moment(date).utc().toDate();
          rruleSet?.exdate(dateExclude);
        });
      }
      // ******************************
      const occurrences = rruleSet
        .all()
        .map((date: any) => moment(date).format());
      const lastOccurrence = occurrences[occurrences?.length - 1];

      // Occurrences already taught are stored as children and excluded above.
      // If every occurrence up to the end date is a child there is nothing left
      // to find, and the series used to be left open-ended, so it kept
      // producing sessions for the finished course. Fall back to the last
      // occurrence of the plain series.
      const plainOccurrences = new RRule({
        freq,
        dtstart: moment(slot?.addTimeStart).tz(slot.timezone).utc().toDate(),
        byweekday:
          freq === RRule.DAILY
            ? weekdaysArrayForSummAndCal({
                slotFullTime: slot?.addTimeStart,
                slotTimezone: slot?.timezone,
                userTimezone: slot?.timezone,
                currentSlotTimeStart: startDate,
                eventStartDate: startDate,
              })
            : undefined,
        until: rRule ? rRule : undefined,
      }).all();
      const lastPlainOccurrence = plainOccurrences.length
        ? moment(plainOccurrences[plainOccurrences.length - 1]).format()
        : undefined;

      const rRuleEnd = slot?.rRuleEnd ? slot?.rRuleEnd : endDate;
      rruleSet.rrule(
        new RRule({
          freq,
          dtstart: moment(slot?.addTimeEnd).tz(slot.timezone).utc().toDate(),
          byweekday:
            freq === RRule.DAILY
              ? weekdaysArrayForSummAndCal({
                  slotFullTime: slot?.addTimeEnd,
                  slotTimezone: slot?.timezone,
                  userTimezone: slot?.timezone,
                  currentSlotTimeStart: endDate,
                  eventStartDate: endDate,
                })
              : undefined,
          until: rRuleEnd ? rRuleEnd : undefined,
        }),
      );

      // ******************************
      if (slot?.Children?.length > 0) {
        const excludeDates = slot?.Children?.map(
          (child: any) => child?.addTimeStart,
        );
        excludeDates?.forEach((date: string) => {
          const dateExclude = moment(date).utc().toDate();
          rruleSet?.exdate(dateExclude);
        });
      }
      // ******************************
      const occurrencesEnd = rruleSet
        .all()
        .map((date: any) => moment(date).format());
      const lastOccurrenceEnd = occurrencesEnd[occurrencesEnd?.length - 1];
      // console.log({ lastOccurrence, slotId: slot.id });
      const isTodaySlotStart = lastOccurrence
        ? moment(moment(lastOccurrence).tz(slot?.timezone).utc().format())
            .tz(slot.timezone)
            .utc()
            .isSameOrAfter(startDate)
        : moment(slot.addTimeStart).utc().isSameOrAfter(startDate);

      // Set rRuleEnd if missing or before startDate
      if (
        slot.repeat !== "no-repeat" &&
        (!slot.rRuleEnd || moment(slot.rRuleEnd).isBefore(startDate)) &&
        moment(slot.addTimeStart).isBefore(startDate)
      ) {
        // console.log("i am here in repeat slot with ali>>>>", slot.id);
        await db.slot.update({
          where: { id: slot.id },
          data: { rRuleEnd: lastOccurrenceEnd ?? lastPlainOccurrence },
        });
      }

      // Delete slots after startDate
      if (
        isTodaySlotStart &&
        !moment(slot.addTimeStart).isBefore(startDate) &&
        !moment(slot.addTimeStart).isSame(startDate)
      ) {
        await db.slot.update({
          where: { id: slot.id },
          data: { deleted: true },
        });
        continue;
      }
      if (
        isTodaySlotStart &&
        !moment(slot.addTimeStart).isBefore(startDate) &&
        moment(slot.addTimeStart).isSame(startDate)
      ) {
        await db.slot.update({
          where: { id: slot.id },
          data: { rRuleEnd: lastOccurrenceEnd },
        });
        continue;
      }
    } else {
      // For non-repeated slots, delete if after startDate
      if (moment(slot.addTimeStart).isAfter(startDate)) {
        // console.log("i am here in repeat slot with talha>>>>", slot.id);
        // console.log("i am here in no-repeat slot>>>>", slot.id);
        await db.slot.update({
          where: { id: slot.id },
          data: { deleted: true },
        });
        continue;
      }
    }
  }
};

export const stopOrDeleteOldSlots = async ({
  courseId,
  slotId,
  startDate,
  endDate,
  teacherId,
  studentId,
}: {
  slotId: number;
  courseId: number;
  startDate: any;
  endDate: any;
  teacherId: number | null | undefined;
  studentId: number;
}) => {
  const getAllSlots = await db.slot.findMany({
    where: {
      deleted: false,
      id: { not: +slotId },
      OR: [
        {
          rRuleEnd: {
            gte: startDate,
          },
        },
        {
          repeat: "no-repeat",
          addTimeStart: { gte: startDate },
        },
        {
          isParent: true,
          OR: [
            {
              rRuleEnd: {
                gte: startDate,
              },
            },
            {
              rRuleEnd: null,
            },
          ],
        },
      ],
      courseId: +courseId,
      AND: [
        {
          User: {
            some: {
              deleted: false,
              ...(teacherId && { Teacher: { id: teacherId } }),
            },
          },
        },
        {
          User: {
            some: {
              deleted: false,
              Student: { id: studentId },
            },
          },
        },
      ],
    },
    select: {
      id: true,
      addDate: true,
      addTimeStart: true,
      addTimeEnd: true,
      status: true,
      slotType: true,
      repeat: true,
      Course: true,
      timezone: true,
      rRuleEnd: true,
      Children: {
        where: { deleted: false, id: { not: +slotId } },
        include: {
          LessonAttempt: {
            where: { deleted: false },
            select: {
              id: true,
              Unit: { select: { id: true, title: true } },
              Lesson: { select: { id: true, title: true } },
              courseEnrollmentId: true,
            },
          },
        },
      },
      LessonAttempt: {
        where: { deleted: false },
        select: {
          id: true,
          Unit: { select: { id: true, title: true } },
          Lesson: { select: { id: true, title: true } },
          courseEnrollmentId: true,
        },
      },
      User: {
        select: {
          id: true,
          username: true,
          email: true,
          role: true,
          Hr: {
            select: { id: true, firstName: true, lastName: true },
          },
          MainScheduler: {
            select: { id: true, firstName: true, lastName: true },
          },
          Scheduler: {
            select: { id: true, firstName: true, lastName: true },
          },
          Admin: {
            select: { id: true, firstName: true, lastName: true },
          },
          Student: {
            select: { id: true, firstName: true, lastName: true },
          },
          Teacher: {
            select: { id: true, firstName: true, lastName: true },
          },
        },
      },
    },
    orderBy: { addTimeStart: "asc" },
  });
  await removeSLots({ endDate, startDate, slots: getAllSlots });
};
