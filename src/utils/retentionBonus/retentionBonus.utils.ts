import {
  ExchangeRate,
  Prisma,
  RetentionBonusRule,
  RetentionBonusStatus,
  SlotType,
} from "@prisma/client";
import https from "https";
import db from "../../db";

// Student retention bonus.
//
// A teacher-student "journey" is worked out from their REGULAR classes: each
// class series covers its start date to its end date (or "still running"),
// and series with gaps of up to JOIN_GAP_DAYS between them count as one stay.
// From the later of the first class and the rule's start date, every day the
// student stays counts, except days the student is on leave (the rule's
// pause slot types). When the counted days reach the rule's requiredDays, a
// RetentionBonus row is created for staff to approve and pay. Nothing has to
// be run by hand: the rows are made when a teacher's page is opened and by a
// background sync every few hours.

const DAY = 24 * 60 * 60 * 1000;
// classes of one student this close together are one stay (a class moved,
// a series edited, a short break between terms)
const JOIN_GAP_DAYS = 14;
// leave days this close together are one holiday (weekly classes on leave)
const LEAVE_JOIN_DAYS = 7;
// a quit up to this many days before/after a stay ends explains the end
const QUIT_MATCH_DAYS = 30;
const OPEN_END = Number.MAX_SAFE_INTEGER;

export const DEFAULT_RULE_COUNTRY = "Default";

const STUDENT_LEAVE_TYPES: SlotType[] = [SlotType.STUDENT_ON_LEAVE];

const dayOf = (date: Date | string) =>
  Math.floor(new Date(date).getTime() / DAY);
const dateOfDay = (day: number) => new Date(day * DAY);
const isoDay = (day: number) => dateOfDay(day).toISOString().slice(0, 10);
const monthKey = (day: number) => isoDay(day).slice(0, 7);

export type JourneyStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "PAUSED"
  | "ENDED"
  | RetentionBonusStatus;

export type Journey = {
  studentId: number;
  studentUserId: number;
  name: string;
  username: string | null;
  courses: string[];
  firstClass: string;
  // the stay the bonus is about (the current one, or the one that earned it)
  stayStart: string;
  stayEnd: string | null;
  countedFrom: string | null;
  countedDays: number;
  pausedDays: number;
  requiredDays: number;
  reachedAt: string | null;
  estimatedCompletion: string | null;
  onLeaveNow: boolean;
  active: boolean;
  // false: the student left before the bonus started, nothing to show
  inProgram: boolean;
  status: JourneyStatus;
  bonus: null | {
    id: number;
    amount: number;
    currency: string;
    currencySymbol: string;
    status: RetentionBonusStatus;
    reachedAt: string;
    reviewedAt: string | null;
    payrollMonth: string | null;
    paidAt: string | null;
    note: string | null;
  };
};

export type Drop = {
  studentId: number;
  name: string;
  date: string;
  reason: string | null;
  courses: string[];
};

export const getRules = async () => {
  const rules = await db.retentionBonusRule.findMany({ orderBy: { id: "asc" } });
  return rules;
};

// the teacher country values used by the app (utils/countryOptions on the
// client) and the currency each one is paid in
export const COUNTRY_CURRENCY: Record<string, { currency: string; symbol: string }> = {
  pakistan: { currency: "PKR", symbol: "Rs" },
  egypt: { currency: "EGP", symbol: "EGP" },
  unitedstates: { currency: "USD", symbol: "$" },
  unitedkingdom: { currency: "GBP", symbol: "£" },
  scotland: { currency: "GBP", symbol: "£" },
  unitedarabemirates: { currency: "AED", symbol: "AED" },
  newzealand: { currency: "NZD", symbol: "NZ$" },
  canada: { currency: "CAD", symbol: "C$" },
  australia: { currency: "AUD", symbol: "A$" },
  ireland: { currency: "EUR", symbol: "€" },
  nigeria: { currency: "NGN", symbol: "₦" },
  india: { currency: "INR", symbol: "₹" },
  indonesia: { currency: "IDR", symbol: "Rp" },
  malasia: { currency: "MYR", symbol: "RM" },
  malaysia: { currency: "MYR", symbol: "RM" },
  denmark: { currency: "DKK", symbol: "kr" },
  sweden: { currency: "SEK", symbol: "kr" },
  japan: { currency: "JPY", symbol: "¥" },
};

// "unitedKingdom", "United Kingdom", " united kingdom " -> "unitedkingdom"
const countryKey = (country?: string | null) =>
  (country || "").toLowerCase().replace(/[^a-z]/g, "");

export const BASE_CURRENCY = "PKR";
export const BASE_SYMBOL = "Rs";

export const getRates = async () => {
  const rows = await db.exchangeRate.findMany();
  return new Map(rows.map((r) => [r.currency, r]));
};

// 97.3875 -> 97.39; large amounts (NGN, IDR, JPY) to whole numbers
const roundMoney = (value: number) =>
  value >= 1000 ? Math.round(value) : Math.round(value * 100) / 100;

export type BonusTerms = {
  ruleId: number;
  // the rule row used: the teacher's country, or "Default"
  ruleCountry: string;
  // in PKR
  baseAmount: number;
  currency: string;
  currencySymbol: string;
  // 1 PKR = exchangeRate of currency (1 for PKR)
  exchangeRate: number | null;
  rateDate: Date | null;
  rateSource: string | null;
  // what the teacher gets in their currency; null when no rate is known
  amount: number | null;
  fixedLocalAmount: boolean;
  requiredDays: number;
  startDate: Date;
  pauseSlotTypes: SlotType[];
  active: boolean;
};

/**
 * What a teacher is paid: the rule for their country (or the Default rule),
 * amount in Pakistani rupees converted to the currency of their country.
 * Teachers with no country (or one we don't know) are paid in rupees.
 */
export const termsForCountry = (
  rules: RetentionBonusRule[],
  rates: Map<string, ExchangeRate>,
  country?: string | null,
): BonusTerms | null => {
  const key = countryKey(country);
  const own = key ? rules.find((r) => countryKey(r.country) === key) : undefined;
  const rule = own || rules.find((r) => r.country === DEFAULT_RULE_COUNTRY);
  if (!rule) return null;
  const money = COUNTRY_CURRENCY[key] || { currency: BASE_CURRENCY, symbol: BASE_SYMBOL };
  const base = {
    ruleId: rule.id,
    ruleCountry: rule.country,
    baseAmount: rule.amount,
    currency: money.currency,
    currencySymbol: money.symbol,
    requiredDays: rule.requiredDays,
    startDate: rule.startDate,
    pauseSlotTypes: rule.pauseSlotTypes,
    active: rule.active,
  };
  if (money.currency === BASE_CURRENCY) {
    return { ...base, exchangeRate: 1, rateDate: null, rateSource: null, amount: rule.amount, fixedLocalAmount: false };
  }
  if (own && own.fixedLocalAmount !== null && own.fixedLocalAmount !== undefined) {
    return {
      ...base,
      exchangeRate: rule.amount ? own.fixedLocalAmount / rule.amount : null,
      rateDate: null,
      rateSource: "fixed",
      amount: own.fixedLocalAmount,
      fixedLocalAmount: true,
    };
  }
  const rate = rates.get(money.currency);
  return {
    ...base,
    exchangeRate: rate ? rate.ratePerPkr : null,
    rateDate: rate ? rate.rateDate : null,
    rateSource: rate ? rate.source : null,
    amount: rate ? roundMoney(rule.amount * rate.ratePerPkr) : null,
    fixedLocalAmount: false,
  };
};

// built-in https so it works on any Node version
const getJson = (url: string) =>
  new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: 20000 }, (res) => {
      let body = "";
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("end", () => {
        if ((res.statusCode || 0) >= 400) {
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(error);
        }
      });
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
  });

const RATES_URL = `https://open.er-api.com/v6/latest/${BASE_CURRENCY}`;

/** Updates the automatic rates (manual ones are left alone). */
export const refreshExchangeRates = async () => {
  const data: any = await getJson(RATES_URL);
  if (data?.result !== "success" || !data?.rates) {
    throw new Error("Exchange rates not available");
  }
  const rateDate = data.time_last_update_unix
    ? new Date(data.time_last_update_unix * 1000)
    : new Date();
  const currencies = [...new Set(Object.values(COUNTRY_CURRENCY).map((c) => c.currency))]
    .filter((c) => c !== BASE_CURRENCY);
  let updated = 0;
  for (const currency of currencies) {
    const ratePerPkr = Number(data.rates[currency]);
    if (!(ratePerPkr > 0)) continue;
    const existing = await db.exchangeRate.findUnique({ where: { currency } });
    if (existing?.manual) continue;
    await db.exchangeRate.upsert({
      where: { currency },
      create: { currency, ratePerPkr, source: "open.er-api.com", rateDate },
      update: { ratePerPkr, source: "open.er-api.com", rateDate },
    });
    updated += 1;
  }
  return { updated, rateDate };
};

type Interval = { start: number; end: number };

const mergeIntervals = (intervals: Interval[], gap: number) => {
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  sorted.forEach((it) => {
    const last = out[out.length - 1];
    if (last && it.start <= (last.end === OPEN_END ? OPEN_END : last.end + gap)) {
      last.end = Math.max(last.end, it.end);
    } else out.push({ ...it });
  });
  return out;
};

// leave days -> holidays: single leave classes close together become one span
const leaveSpans = (slots: { addTimeStart: Date; rRuleEnd: Date | null; repeat: string }[]) => {
  const spans: Interval[] = [];
  const singles: number[] = [];
  slots.forEach((s) => {
    const start = dayOf(s.addTimeStart);
    if (s.repeat !== "no-repeat") {
      spans.push({ start, end: s.rRuleEnd ? dayOf(s.rRuleEnd) : start });
    } else singles.push(start);
  });
  singles.sort((a, b) => a - b);
  let run: Interval | null = null;
  singles.forEach((d) => {
    if (run && d - run.end <= LEAVE_JOIN_DAYS) run.end = d;
    else {
      if (run) spans.push(run);
      run = { start: d, end: d };
    }
  });
  if (run) spans.push(run);
  return spans;
};

const studentName = (s: { firstName: string; lastName: string }) =>
  `${s.firstName || ""} ${s.lastName || ""}`.replace(/\s+/g, " ").trim();

const toBonus = (b: any): Journey["bonus"] => ({
  id: b.id,
  amount: b.amount,
  currency: b.currency,
  currencySymbol: b.currencySymbol,
  status: b.status,
  reachedAt: new Date(b.reachedAt).toISOString(),
  reviewedAt: b.reviewedAt ? new Date(b.reviewedAt).toISOString() : null,
  payrollMonth: b.payrollMonth,
  paidAt: b.paidAt ? new Date(b.paidAt).toISOString() : null,
  note: b.note,
});

/**
 * Everything about one teacher's students: journeys toward the bonus, drops
 * and monthly movement. With sync, rows are created for newly reached
 * milestones.
 */
export const getTeacherRetention = async (
  teacherId: number,
  { sync = true, now = new Date() }: { sync?: boolean; now?: Date } = {},
) => {
  const teacher = await db.teacher.findFirst({
    where: { id: teacherId },
    select: {
      id: true,
      userId: true,
      firstName: true,
      lastName: true,
      country: true,
      hiringDate: true,
      deleted: true,
    },
  });
  if (!teacher) return null;

  const [rules, rates] = await Promise.all([getRules(), getRates()]);
  const rule = termsForCountry(rules, rates, teacher.country);
  const today = dayOf(now);

  const classes = await db.slot.findMany({
    where: {
      deleted: false,
      slotType: SlotType.REGULAR,
      User: { some: { id: teacher.userId } },
      OR: [
        { isParent: true, NOT: { repeat: "no-repeat" } },
        { repeat: "no-repeat", parentId: null },
      ],
    },
    select: {
      addTimeStart: true,
      rRuleEnd: true,
      repeat: true,
      Course: { select: { title: true } },
      User: {
        select: {
          id: true,
          username: true,
          Student: { select: { id: true, firstName: true, lastName: true } },
        },
      },
    },
  });

  type StudentInfo = {
    studentId: number;
    userId: number;
    name: string;
    username: string | null;
    courses: Set<string>;
    intervals: Interval[];
  };
  const students = new Map<number, StudentInfo>();
  classes.forEach((c) => {
    const start = dayOf(c.addTimeStart);
    const end =
      c.repeat === "no-repeat" ? start : c.rRuleEnd ? dayOf(c.rRuleEnd) : OPEN_END;
    if (end < start) return;
    c.User.forEach((u) => {
      if (!u.Student || u.id === teacher.userId) return;
      let info = students.get(u.Student.id);
      if (!info) {
        info = {
          studentId: u.Student.id,
          userId: u.id,
          name: studentName(u.Student),
          username: u.username,
          courses: new Set(),
          intervals: [],
        };
        students.set(u.Student.id, info);
      }
      if (c.Course?.title) info.courses.add(c.Course.title);
      info.intervals.push({ start, end });
    });
  });

  const studentIds = [...students.keys()];
  const userIds = [...students.values()].map((s) => s.userId);

  // leave: the student's own leave classes, and teacher-wide breaks
  const pauseTypes = rule?.pauseSlotTypes?.length ? rule.pauseSlotTypes : [];
  const pauseFrom = rule ? new Date(rule.startDate.getTime() - 400 * DAY) : now;
  const leaveSlots = pauseTypes.length && userIds.length
    ? await db.slot.findMany({
        where: {
          deleted: false,
          slotType: { in: pauseTypes },
          OR: [{ rRuleEnd: null }, { rRuleEnd: { gte: pauseFrom } }],
          User: { some: { id: { in: [...userIds, teacher.userId] } } },
        },
        select: {
          addTimeStart: true,
          rRuleEnd: true,
          repeat: true,
          slotType: true,
          User: { select: { id: true } },
        },
      })
    : [];
  const leaveByUser = new Map<number, typeof leaveSlots>();
  const teacherBreaks: typeof leaveSlots = [];
  leaveSlots.forEach((s) => {
    const ids = s.User.map((u) => u.id);
    const forStudents = ids.filter((id) => id !== teacher.userId && userIds.includes(id));
    if (forStudents.length) {
      forStudents.forEach((id) => {
        const list = leaveByUser.get(id) || [];
        list.push(s);
        leaveByUser.set(id, list);
      });
    } else if (!STUDENT_LEAVE_TYPES.includes(s.slotType)) {
      teacherBreaks.push(s);
    }
  });
  const teacherSpans = leaveSpans(teacherBreaks);

  const quits = studentIds.length
    ? await db.quitDetails.findMany({
        where: { deleted: false, teacherId: teacher.id, studentId: { in: studentIds } },
        select: {
          studentId: true,
          quitDate: true,
          createdAt: true,
          reason: true,
          transferToId: true,
        },
      })
    : [];

  const bonuses = studentIds.length
    ? await db.retentionBonus.findMany({
        where: { teacherId: teacher.id, studentId: { in: studentIds } },
      })
    : [];
  const bonusByStudent = new Map(bonuses.map((b) => [b.studentId, b]));

  const journeys: Journey[] = [];
  const drops: Drop[] = [];
  const toCreate: Prisma.RetentionBonusCreateManyInput[] = [];
  const startDay = rule ? dayOf(rule.startDate) : OPEN_END;
  let missingRate = false;

  students.forEach((info) => {
    const stays = mergeIntervals(info.intervals, JOIN_GAP_DAYS);
    const firstClass = stays[0].start;
    const studentQuits = quits.filter((q) => q.studentId === info.studentId);

    // how each finished stay ended
    stays.forEach((stay) => {
      if (stay.end === OPEN_END || stay.end >= today) return;
      const near = studentQuits
        .map((q) => ({ ...q, day: dayOf(q.quitDate || q.createdAt) }))
        .filter((q) => Math.abs(q.day - stay.end) <= QUIT_MATCH_DAYS)
        .sort((a, b) => b.day - a.day);
      const quit = near.find((q) => !q.transferToId);
      if (quit && !near.some((q) => q.transferToId && q.day >= quit.day)) {
        drops.push({
          studentId: info.studentId,
          name: info.name,
          date: isoDay(quit.day),
          reason: quit.reason || null,
          courses: [...info.courses],
        });
      }
    });

    const spans = [...leaveSpans(leaveByUser.get(info.userId) || []), ...teacherSpans];
    const paused = (day: number) => spans.some((s) => day >= s.start && day <= s.end);

    const existing = bonusByStudent.get(info.studentId);
    const required = existing?.requiredDays ?? rule?.requiredDays ?? 90;

    // walk the stays (after the start date) until one reaches the milestone
    let chosen: Interval = stays[stays.length - 1];
    let countedFrom: number | null = null;
    let counted = 0;
    let pausedDays = 0;
    let reachedDay: number | null = null;
    if (rule && rule.active) {
      for (const stay of stays) {
        const from = Math.max(stay.start, startDay);
        const until = Math.min(stay.end, today);
        if (from > until && !(stay.end === OPEN_END || stay.end >= today)) continue;
        chosen = stay;
        countedFrom = from;
        counted = 0;
        pausedDays = 0;
        reachedDay = null;
        for (let d = from; d <= until; d += 1) {
          if (paused(d)) pausedDays += 1;
          else {
            counted += 1;
            if (counted >= required) {
              reachedDay = d;
              break;
            }
          }
        }
        if (reachedDay !== null) break;
      }
    }

    const active = chosen.end === OPEN_END || chosen.end >= today;
    const onLeaveNow = active && paused(today);
    let status: JourneyStatus;
    if (existing) status = existing.status;
    else if (reachedDay !== null) status = RetentionBonusStatus.PENDING_APPROVAL;
    else if (!rule || !rule.active || today < startDay) status = "NOT_STARTED";
    else if (!active) status = "ENDED";
    else if (onLeaveNow) status = "PAUSED";
    else status = "IN_PROGRESS";

    if (!existing && reachedDay !== null && rule && countedFrom !== null) {
      // the amount is fixed on the day it is created, at that day's rate;
      // with no rate yet it is created on the next run that has one
      if (rule.amount === null) {
        missingRate = true;
      } else toCreate.push({
        teacherId: teacher.id,
        studentId: info.studentId,
        country: teacher.country || rule.ruleCountry,
        currency: rule.currency,
        currencySymbol: rule.currencySymbol,
        amount: rule.amount,
        baseAmount: rule.baseAmount,
        exchangeRate: rule.exchangeRate ?? 1,
        requiredDays: required,
        countedFrom: dateOfDay(countedFrom),
        reachedAt: dateOfDay(reachedDay),
      });
    }

    const remaining = Math.max(required - counted, 0);
    const estimate =
      reachedDay === null && active && rule?.active
        ? Math.max(today, startDay) + remaining
        : null;

    journeys.push({
      studentId: info.studentId,
      studentUserId: info.userId,
      name: info.name,
      username: info.username,
      courses: [...info.courses],
      firstClass: isoDay(firstClass),
      stayStart: isoDay(chosen.start),
      stayEnd: chosen.end === OPEN_END ? null : isoDay(chosen.end),
      countedFrom: countedFrom !== null ? isoDay(countedFrom) : null,
      countedDays: existing ? existing.requiredDays : Math.min(counted, required),
      pausedDays,
      requiredDays: required,
      reachedAt: existing
        ? new Date(existing.reachedAt).toISOString().slice(0, 10)
        : reachedDay !== null
          ? isoDay(reachedDay)
          : null,
      estimatedCompletion: estimate !== null ? isoDay(estimate) : null,
      onLeaveNow,
      active,
      inProgram: countedFrom !== null || !!existing,
      status,
      bonus: existing ? toBonus(existing) : null,
    });
  });

  if (sync && toCreate.length) {
    await db.retentionBonus.createMany({ data: toCreate, skipDuplicates: true });
    const created = await db.retentionBonus.findMany({
      where: { teacherId: teacher.id, studentId: { in: toCreate.map((c) => c.studentId) } },
    });
    created.forEach((b) => {
      const j = journeys.find((x) => x.studentId === b.studentId);
      if (j) {
        j.bonus = toBonus(b);
        j.status = b.status;
      }
    });
  }

  // one drop per student per month
  const seen = new Set<string>();
  const uniqueDrops = drops
    .sort((a, b) => a.date.localeCompare(b.date))
    .filter((d) => {
      const key = `${d.studentId}|${d.date.slice(0, 7)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  // movement per month, from the teacher's first day
  const firstDays = journeys.map((j) => dayOf(j.firstClass));
  const hired = teacher.hiringDate ? dayOf(teacher.hiringDate) : null;
  const firstDay = Math.min(...(hired !== null ? [hired] : []), ...firstDays, today);
  const months: { month: string; newlyAssigned: number; totalAssigned: number; dropped: number; drops: Drop[] }[] = [];
  let cursor = new Date(dateOfDay(firstDay));
  cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), 1));
  const lastMonth = monthKey(today);
  let total = 0;
  for (let guard = 0; guard < 240; guard += 1) {
    const key = cursor.toISOString().slice(0, 7);
    const newly = journeys.filter((j) => j.firstClass.slice(0, 7) === key).length;
    total += newly;
    const monthDrops = uniqueDrops.filter((d) => d.date.slice(0, 7) === key);
    months.push({ month: key, newlyAssigned: newly, totalAssigned: total, dropped: monthDrops.length, drops: monthDrops });
    if (key === lastMonth) break;
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
  }

  const current = journeys.filter((j) => j.active);
  const thisMonth = monthKey(today);
  const dropStudents = new Set(uniqueDrops.map((d) => d.studentId));

  return {
    teacher: {
      id: teacher.id,
      userId: teacher.userId,
      name: `${teacher.firstName} ${teacher.lastName}`.trim(),
      country: teacher.country,
    },
    rule,
    // a milestone was reached but there is no exchange rate yet
    missingRate,
    today: isoDay(today),
    since: isoDay(firstDay),
    journeys,
    drops: uniqueDrops,
    months,
    assignment: {
      totalAssigned: journeys.length,
      currentlyAssigned: current.length,
      onLeave: current.filter((j) => j.onLeaveNow).length,
      droppedThisMonth: uniqueDrops.filter((d) => d.date.slice(0, 7) === thisMonth).length,
      totalDropped: dropStudents.size,
    },
  };
};

export const summarizeBonuses = (
  journeys: Journey[],
) => {
  const withBonus = journeys.filter((j) => j.bonus);
  const sum = (list: Journey[]) =>
    Math.round(list.reduce((acc, j) => acc + (j.bonus?.amount || 0), 0) * 100) / 100;
  const earned = withBonus.filter((j) => j.bonus!.status !== RetentionBonusStatus.REJECTED);
  const approved = withBonus.filter((j) => j.bonus!.status === RetentionBonusStatus.APPROVED);
  const paid = withBonus.filter((j) => j.bonus!.status === RetentionBonusStatus.PAID);
  const inProgress = journeys.filter((j) => j.status === "IN_PROGRESS" || j.status === "PAUSED");
  return {
    totalEarned: sum(earned),
    milestonesCompleted: earned.length,
    nextPayroll: sum(approved),
    approvedCount: approved.length,
    inProgress: inProgress.length,
    withinMonth: inProgress.filter((j) => j.requiredDays - j.countedDays <= 30).length,
    paidTotal: sum(paid),
    paidCount: paid.length,
  };
};

let syncing = false;
/** Creates rows for every teacher's newly reached milestones. */
export const syncAllRetentionBonuses = async () => {
  if (syncing) return { teachers: 0, skipped: true };
  syncing = true;
  try {
    const rules = await getRules();
    const earliest = rules.filter((r) => r.active).map((r) => r.startDate.getTime());
    if (!earliest.length || Math.min(...earliest) > Date.now()) return { teachers: 0 };
    const teachers = await db.teacher.findMany({
      where: { deleted: false, User: { deleted: false } },
      select: { id: true },
    });
    for (const t of teachers) {
      try {
        await getTeacherRetention(t.id, { sync: true });
      } catch (error) {
        console.log("Retention bonus sync failed for teacher", t.id, error);
      }
    }
    return { teachers: teachers.length };
  } finally {
    syncing = false;
  }
};
