import { Request, Response } from "express";
import { Prisma, RetentionBonusStatus, SlotType, UserRole } from "@prisma/client";
import db from "../../db";
import {
  BASE_CURRENCY,
  COUNTRY_CURRENCY,
  DEFAULT_RULE_COUNTRY,
  getRates,
  getRules,
  refreshExchangeRates,
  getTeacherRetention,
  summarizeBonuses,
  syncAllRetentionBonuses,
} from "../../utils/retentionBonus/retentionBonus.utils";

// staff who see every teacher's bonuses and approve / pay them
export const BONUS_STAFF_ROLES: UserRole[] = [UserRole.ADMIN, UserRole.HR];

const me = (req: Request) =>
  db.user.findUnique({
    where: { id: (req as any).userId },
    select: { id: true, role: true, Teacher: { select: { id: true } } },
  });

/** GET /retention-bonus/overview?teacherId= (a teacher always gets their own) */
export const getRetentionOverview = async (req: Request, res: Response) => {
  try {
    const user = await me(req);
    let teacherId: number | undefined;
    if (user?.role === UserRole.TEACHER) teacherId = user.Teacher?.id;
    else teacherId = Number(req.query.teacherId) || undefined;
    if (!teacherId) {
      return res.status(400).json({ message: "Teacher is required!" });
    }

    const data = await getTeacherRetention(teacherId, { sync: true });
    if (!data) return res.status(404).json({ message: "Teacher not found!" });

    return res.status(200).json({
      ...data,
      summary: summarizeBonuses(data.journeys),
      journeys: data.journeys.filter((j) => j.inProgram),
    });
  } catch (error) {
    console.log("Error retention overview", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

/** GET /retention-bonus/bonuses: every teacher's bonuses, for approval and payroll */
export const getRetentionBonuses = async (req: Request, res: Response) => {
  try {
    const skip = Math.max(Number(req.query.skip) || 0, 0);
    const take = Math.min(Math.max(Number(req.query.take) || 20, 1), 100);
    const status = req.query.status as RetentionBonusStatus | undefined;
    const teacherId = Number(req.query.teacherId) || undefined;
    const search = `${req.query.search || ""}`.trim();
    const month = `${req.query.month || ""}`.trim(); // reached in "2027-04"

    const base: Prisma.RetentionBonusWhereInput = {
      ...(teacherId ? { teacherId } : {}),
      ...(search
        ? {
            OR: [
              { Student: { firstName: { contains: search, mode: "insensitive" } } },
              { Student: { lastName: { contains: search, mode: "insensitive" } } },
              { Teacher: { firstName: { contains: search, mode: "insensitive" } } },
              { Teacher: { lastName: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
      ...(/^\d{4}-\d{2}$/.test(month)
        ? {
            reachedAt: {
              gte: new Date(`${month}-01T00:00:00.000Z`),
              lt: new Date(
                Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1),
              ),
            },
          }
        : {}),
    };
    const where: Prisma.RetentionBonusWhereInput = {
      ...base,
      ...(status && Object.values(RetentionBonusStatus).includes(status) ? { status } : {}),
    };

    const [rows, count, totals] = await Promise.all([
      db.retentionBonus.findMany({
        where,
        skip,
        take,
        orderBy: [{ reachedAt: "desc" }, { id: "desc" }],
        include: {
          Teacher: { select: { id: true, firstName: true, lastName: true, country: true } },
          Student: { select: { id: true, firstName: true, lastName: true } },
          ReviewedBy: { select: { id: true, username: true } },
        },
      }),
      db.retentionBonus.count({ where }),
      db.retentionBonus.groupBy({
        by: ["status", "currency", "currencySymbol"],
        where: base,
        _sum: { amount: true },
        _count: { _all: true },
      }),
    ]);

    return res.status(200).json({
      bonuses: rows,
      count,
      totals: totals.map((t) => ({
        status: t.status,
        currency: t.currency,
        currencySymbol: t.currencySymbol,
        amount: t._sum.amount || 0,
        count: t._count._all,
      })),
    });
  } catch (error) {
    console.log("Error retention bonuses", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

const ACTIONS: Record<string, { to: RetentionBonusStatus; from: RetentionBonusStatus[] }> = {
  APPROVE: {
    to: RetentionBonusStatus.APPROVED,
    from: [RetentionBonusStatus.PENDING_APPROVAL, RetentionBonusStatus.ON_HOLD, RetentionBonusStatus.REJECTED],
  },
  HOLD: {
    to: RetentionBonusStatus.ON_HOLD,
    from: [RetentionBonusStatus.PENDING_APPROVAL, RetentionBonusStatus.APPROVED],
  },
  REJECT: {
    to: RetentionBonusStatus.REJECTED,
    from: [RetentionBonusStatus.PENDING_APPROVAL, RetentionBonusStatus.ON_HOLD, RetentionBonusStatus.APPROVED],
  },
  PAY: { to: RetentionBonusStatus.PAID, from: [RetentionBonusStatus.APPROVED] },
  // a payment marked by mistake goes back to approved
  UNPAY: { to: RetentionBonusStatus.APPROVED, from: [RetentionBonusStatus.PAID] },
};

/** PATCH /retention-bonus/bonuses  { ids, action, note?, payrollMonth? } */
export const updateRetentionBonuses = async (req: Request, res: Response) => {
  try {
    const { ids, action, note, payrollMonth } = req.body || {};
    const list: number[] = (Array.isArray(ids) ? ids : [ids]).map(Number).filter(Boolean);
    const rule = ACTIONS[`${action}`];
    if (!list.length || !rule) {
      return res.status(400).json({ message: "Bonus and a valid action are required!" });
    }
    if (action === "PAY" && !/^\d{4}-\d{2}$/.test(`${payrollMonth || ""}`)) {
      return res.status(400).json({ message: "Payroll month is required to mark as paid!" });
    }
    if ((action === "HOLD" || action === "REJECT") && !`${note || ""}`.trim()) {
      return res.status(400).json({ message: "Please add a note for the teacher." });
    }

    const rows = await db.retentionBonus.findMany({
      where: { id: { in: list } },
      select: { id: true, status: true },
    });
    const allowed = rows.filter((r) => rule.from.includes(r.status)).map((r) => r.id);
    if (!allowed.length) {
      return res.status(400).json({ message: "These bonuses cannot be changed this way." });
    }

    const userId = (req as any).userId;
    const now = new Date();
    await db.retentionBonus.updateMany({
      where: { id: { in: allowed } },
      data: {
        status: rule.to,
        ...(action === "PAY"
          ? { payrollMonth: `${payrollMonth}`, paidAt: now }
          : action === "UNPAY"
            ? { payrollMonth: null, paidAt: null }
            : { reviewedAt: now, reviewedById: userId }),
        ...(note !== undefined ? { note: `${note}`.trim() || null } : {}),
      },
    });

    return res.status(200).json({
      message: `${allowed.length} bonus${allowed.length === 1 ? "" : "es"} updated`,
      updated: allowed.length,
      skipped: list.length - allowed.length,
    });
  } catch (error) {
    console.log("Error update retention bonuses", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

/** GET /retention-bonus/rules */
export const getRetentionRules = async (_req: Request, res: Response) => {
  try {
    const [rules, rates] = await Promise.all([getRules(), getRates()]);
    return res.status(200).json({
      rules,
      currencies: COUNTRY_CURRENCY,
      baseCurrency: BASE_CURRENCY,
      rates: [...rates.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
    });
  } catch (error) {
    console.log("Error retention rules", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

/** PUT /retention-bonus/rules  { rules: [...] } (add or change; "Default" stays) */
export const saveRetentionRules = async (req: Request, res: Response) => {
  try {
    const input = Array.isArray(req.body?.rules) ? req.body.rules : [];
    const validTypes = Object.values(SlotType) as string[];
    const clean: (Omit<Prisma.RetentionBonusRuleCreateInput, "pauseSlotTypes"> & {
      id?: number;
      pauseSlotTypes: SlotType[];
    })[] = [];
    for (const r of input) {
      const country = `${r.country || ""}`.trim();
      const amount = Number(r.amount);
      const requiredDays = Number(r.requiredDays);
      const startDate = new Date(r.startDate);
      if (
        !country ||
        !(amount >= 0) ||
        !Number.isInteger(requiredDays) ||
        requiredDays < 1 ||
        Number.isNaN(startDate.getTime())
      ) {
        return res.status(400).json({ message: `Please check the rule for ${country || "a country"}.` });
      }
      // a fixed amount in the country's own currency (not for Default or PKR)
      const ownCurrency = COUNTRY_CURRENCY[country.toLowerCase().replace(/[^a-z]/g, "")]?.currency;
      const hasFixed = r.fixedLocalAmount !== null && r.fixedLocalAmount !== undefined && r.fixedLocalAmount !== "";
      const fixedLocalAmount = hasFixed ? Number(r.fixedLocalAmount) : null;
      if (hasFixed && (!(Number(fixedLocalAmount) > 0) || !ownCurrency || ownCurrency === BASE_CURRENCY)) {
        return res.status(400).json({ message: `A fixed amount can only be set for a country paid in another currency (${country}).` });
      }
      clean.push({
        id: Number(r.id) || undefined,
        country,
        amount,
        fixedLocalAmount,
        requiredDays,
        startDate: new Date(`${startDate.toISOString().slice(0, 10)}T00:00:00.000Z`),
        pauseSlotTypes: (Array.isArray(r.pauseSlotTypes) ? r.pauseSlotTypes : [])
          .filter((t: string) => validTypes.includes(t)) as SlotType[],
        active: r.active !== false,
      });
    }
    const names = clean.map((r) => r.country.toLowerCase());
    if (new Set(names).size !== names.length) {
      return res.status(400).json({ message: "Each country can have one rule." });
    }
    if (!names.includes(DEFAULT_RULE_COUNTRY.toLowerCase())) {
      return res.status(400).json({ message: "The Default rule is required." });
    }

    await db.$transaction(async (tx) => {
      const keep = clean.filter((r) => r.id).map((r) => r.id as number);
      // removed countries fall back to the Default rule
      await tx.retentionBonusRule.deleteMany({
        where: { id: { notIn: keep.length ? keep : [0] } },
      });
      for (const { id, ...data } of clean) {
        if (id) await tx.retentionBonusRule.update({ where: { id }, data });
        else await tx.retentionBonusRule.create({ data });
      }
    });

    return res.status(200).json({ message: "Retention bonus rules saved", rules: await getRules() });
  } catch (error) {
    console.log("Error save retention rules", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

/** POST /retention-bonus/sync: check every teacher now (also runs by itself) */
export const runRetentionSync = async (_req: Request, res: Response) => {
  try {
    const result = await syncAllRetentionBonuses();
    return res.status(200).json({ message: "Retention bonuses are up to date", ...result });
  } catch (error) {
    console.log("Error retention sync", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

/** GET /retention-bonus/teachers?search= for the staff teacher picker */
export const getRetentionTeachers = async (req: Request, res: Response) => {
  try {
    const search = `${req.query.search || ""}`.trim();
    const skip = Math.max(Number(req.query.skip) || 0, 0);
    const take = Math.min(Math.max(Number(req.query.take) || 20, 1), 50);
    const where: Prisma.TeacherWhereInput = {
      deleted: false,
      User: { deleted: false },
      ...(search
        ? {
            OR: [
              { firstName: { contains: search, mode: "insensitive" } },
              { lastName: { contains: search, mode: "insensitive" } },
              { User: { username: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };
    const [teachers, count] = await Promise.all([
      db.teacher.findMany({
        where,
        skip,
        take,
        orderBy: [{ firstName: "asc" }, { id: "asc" }],
        select: { id: true, firstName: true, lastName: true, country: true },
      }),
      db.teacher.count({ where }),
    ]);
    return res.status(200).json({ teachers, count });
  } catch (error) {
    console.log("Error retention teachers", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

/** POST /retention-bonus/rates/refresh: fetch today's rates now (also automatic) */
export const refreshRetentionRates = async (_req: Request, res: Response) => {
  try {
    const result = await refreshExchangeRates();
    return res.status(200).json({ message: `Exchange rates updated (${result.updated})`, ...result });
  } catch (error) {
    console.log("Error refresh exchange rates", error);
    return res.status(502).json({ message: "Could not get exchange rates right now. The saved rates are still used." });
  }
};

/**
 * PUT /retention-bonus/rates  { rates: [{ currency, ratePerPkr | null }] }
 * a number locks a manual rate; null switches the currency back to automatic
 */
export const saveRetentionRates = async (req: Request, res: Response) => {
  try {
    const input = Array.isArray(req.body?.rates) ? req.body.rates : [];
    const known = new Set(Object.values(COUNTRY_CURRENCY).map((c) => c.currency));
    for (const r of input) {
      const currency = `${r.currency || ""}`.toUpperCase();
      if (!known.has(currency) || currency === BASE_CURRENCY) {
        return res.status(400).json({ message: `Unknown currency ${currency || ""}.` });
      }
      if (r.ratePerPkr !== null && !(Number(r.ratePerPkr) > 0)) {
        return res.status(400).json({ message: `Please check the rate for ${currency}.` });
      }
    }
    const now = new Date();
    for (const r of input) {
      const currency = `${r.currency}`.toUpperCase();
      if (r.ratePerPkr === null) {
        await db.exchangeRate.updateMany({ where: { currency }, data: { manual: false } });
      } else {
        const ratePerPkr = Number(r.ratePerPkr);
        await db.exchangeRate.upsert({
          where: { currency },
          create: { currency, ratePerPkr, manual: true, source: "manual", rateDate: now },
          update: { ratePerPkr, manual: true, source: "manual", rateDate: now },
        });
      }
    }
    // currencies switched back to automatic get today's rate straight away
    if (input.some((r: any) => r.ratePerPkr === null)) {
      await refreshExchangeRates().catch((error) => console.log("Exchange rate refresh failed", error));
    }
    const rates = await getRates();
    return res.status(200).json({
      message: "Exchange rates saved",
      rates: [...rates.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
    });
  } catch (error) {
    console.log("Error save exchange rates", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};
