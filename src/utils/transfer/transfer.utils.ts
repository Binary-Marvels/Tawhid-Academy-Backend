import moment from 'moment-timezone';
import { RRule, RRuleSet } from 'rrule';
import db from '../../db';

const findLastOccurrence = ({
  rRuleEnd,
  slotRRuleEnd,
  repeat,
  addTimeStart,
}: {
  slotRRuleEnd: any;
  rRuleEnd: any;
  repeat: string;
  addTimeStart: any;
}) => {
  const rruleAddSet = new RRuleSet();
  let frequency;
  let repeatedValue: any;
  if (repeat === 'Weekly') {
    frequency = RRule.WEEKLY;
    repeatedValue = 'Week';
  } else if (repeat === 'Yearly') {
    repeatedValue = 'Year';
    frequency = RRule.YEARLY;
  } else if (repeat === 'Monthly') {
    repeatedValue = 'Month';
    frequency = RRule.MONTHLY;
  } else if (repeat === 'Daily') {
    repeatedValue = 'day';
    frequency = RRule.DAILY;
  }
  const weekdays = [RRule.MO, RRule.TU, RRule.WE, RRule.TH, RRule.FR, RRule.SA];
  // Add a rule to repeat

  rruleAddSet.rrule(
    new RRule({
      freq: frequency,
      dtstart: new Date(addTimeStart),
      byweekday: frequency === RRule.DAILY ? weekdays : undefined,
      until: slotRRuleEnd ? new Date(slotRRuleEnd) : undefined,
    })
  );

  const occurrences = rruleAddSet.between(
    new Date(moment(addTimeStart).startOf('day').toISOString()),
    new Date(moment(rRuleEnd).add(1, repeatedValue).endOf('day').toISOString())
  );

  const closeDate = occurrences.find((date) =>
    moment(date).isSameOrAfter(rRuleEnd)
  );
  return closeDate;
};

// find all recursive slots which are repeated "Monthly" "Weekly" "daily"

const findRepetedRecursiveChild = async ({
  slotId,
  date,
  noRepeat,
}: {
  slotId: number;
  date: any;
  noRepeat: boolean;
}) => {
  let repeatedValue = '';
  if (noRepeat == false) {
    repeatedValue = `AND s."repeat" != 'no-repeat'`;
  }
  const recursive = `
                             WITH RECURSIVE children AS (
                              SELECT s.*
                              FROM "Slot" s
                              WHERE s.id = ${slotId} AND s."deleted" = FALSE
                              UNION ALL
                              SELECT s.*
                              FROM "Slot" s
                              INNER JOIN children c ON s."parentId" = c.id
                              WHERE s."deleted" = FALSE
                            )
                            SELECT s.*
                            FROM children s
                            WHERE
                              s.id <> ${slotId} -- Exclude the original slot
                              AND s."deleted" = FALSE
                              AND s."addDate" >= '${date.toISOString()}' -- Exclude slots with addDate less than newDate
                              ${repeatedValue}
                              AND (s."rRuleEnd" >= '${date.toISOString()}' OR s."rRuleEnd" IS NULL)
                            ORDER BY s."addTimeStart" ASC;

          `;
  const query: any = await db.$queryRawUnsafe(recursive);
  return query;
};

export { findLastOccurrence, findRepetedRecursiveChild };
