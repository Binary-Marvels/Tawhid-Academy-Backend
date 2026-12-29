import { Request, Response } from "express";
import { NotificationType, Prisma, UserRole } from "@prisma/client";
import db from "../../db";
import { generateNotificationForUser } from "../../sockets/notification.socket";
import { EVALUATION_BACKLOG_MONTHS } from "../../utils/teacherEvaluation/constants";
import { getActiveEvaluationSections } from "./evaluationQuestion.controller";
import { EvaluationCourse, resolveEvaluationClass } from "./evaluationClass";

const STAFF_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.LMS_MANAGER,
  UserRole.HR,
];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const TEXT_MAX_LENGTH = 2000;

/**
 * One question of an evaluation, as the question was when it was evaluated.
 * RATING (or no type, on older evaluations): scored from 1 to maxScore.
 * TEXT: written feedback in `text`, no score (maxScore and score are 0).
 */
interface EvaluationAnswer {
  questionId: number;
  sectionId: number;
  sectionTitle: string;
  title: string;
  description: string | null;
  type?: "RATING" | "TEXT";
  maxScore: number;
  score: number;
  text?: string | null;
}

const isTextAnswer = (answer: { type?: string }) => answer.type === "TEXT";

const personName = { select: { firstName: true, lastName: true } };
const userSelect = {
  id: true,
  username: true,
  role: true,
  Teacher: personName,
  Admin: personName,
  LmsManager: personName,
  Hr: personName,
};

const evaluationSelect = {
  id: true,
  month: true,
  levelClass: true,
  subjectId: true,
  courses: true,
  answers: true,
  totalScore: true,
  maxTotal: true,
  keyStrength: true,
  areaForImprovement: true,
  createdAt: true,
  updatedAt: true,
  teacherUserId: true,
  createdById: true,
  Teacher: { select: userSelect },
  CreatedBy: { select: userSelect },
};

/** First day (UTC) of the month a "YYYY-MM" string names, or null if it is not one. */
const parseMonth = (value: unknown): Date | null => {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value))
    return null;
  const [year, month] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1));
};

const currentMonthStart = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
};

/** The current month and the EVALUATION_BACKLOG_MONTHS before it. */
const isMonthAllowed = (month: Date) => {
  const current = currentMonthStart();
  const earliest = new Date(
    Date.UTC(
      current.getUTCFullYear(),
      current.getUTCMonth() - EVALUATION_BACKLOG_MONTHS,
      1,
    ),
  );
  return month >= earliest && month <= current;
};

const monthLabel = (month: Date) =>
  `${MONTH_NAMES[month.getUTCMonth()]} ${month.getUTCFullYear()}`;

const optionalText = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  return value.trim().slice(0, TEXT_MAX_LENGTH) || null;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/**
 * Scores every rated question with a whole number from 1 to its max score, and
 * takes the (optional) written feedback of every text question.
 * `scores` is { [questionId]: score }, `texts` is { [questionId]: text }; when
 * `texts` is not sent, text answers keep `previousTexts` (amending).
 * Returns the answers, or an error message.
 */
const scoreAnswers = (
  questions: Omit<EvaluationAnswer, "score" | "text">[],
  scores: unknown,
  texts: unknown,
  previousTexts: Record<number, string | null> = {},
): { answers: EvaluationAnswer[] } | { error: string } => {
  if (!isRecord(scores)) {
    return { error: "Please rate every question." };
  }
  if (texts !== undefined && texts !== null && !isRecord(texts)) {
    return { error: "Invalid feedback." };
  }
  const answers: EvaluationAnswer[] = [];
  for (const question of questions) {
    if (isTextAnswer(question)) {
      const text = isRecord(texts)
        ? optionalText(texts[question.questionId])
        : previousTexts[question.questionId] ?? null;
      answers.push({ ...question, type: "TEXT", maxScore: 0, score: 0, text });
      continue;
    }
    const score = Number(
      (scores as Record<string, unknown>)[question.questionId],
    );
    if (!Number.isInteger(score) || score < 1 || score > question.maxScore) {
      return {
        error: `Please rate "${question.title}" from 1 to ${question.maxScore} stars.`,
      };
    }
    answers.push({ ...question, score });
  }
  return { answers };
};

/** Only rated questions count towards the score. */
const totals = (answers: EvaluationAnswer[]) => {
  const rated = answers.filter((answer) => !isTextAnswer(answer));
  return {
    totalScore: rated.reduce((sum, answer) => sum + answer.score, 0),
    maxTotal: rated.reduce((sum, answer) => sum + answer.maxScore, 0),
  };
};

const BANDS = ["Excellent", "Good", "Needs Improvement"] as const;
const EXCELLENT_MIN = 0.8; // score / maxScore >= 80%
const GOOD_MIN = 0.5; // score / maxScore >= 50%

const addMonths = (date: Date, count: number) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + count, 1));

const monthKey = (date: Date) =>
  `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;

/** "Feb 2026" (chart axis label) */
const shortMonthLabel = (date: Date) =>
  `${MONTH_NAMES[date.getUTCMonth()].slice(0, 3)} ${date.getUTCFullYear()}`;

const readAnswers = (answers: unknown): EvaluationAnswer[] =>
  Array.isArray(answers) ? (answers as EvaluationAnswer[]) : [];

/** The rated answers only: text feedback has no score, so it stays out of the graphs. */
const readRatedAnswers = (answers: unknown): EvaluationAnswer[] =>
  readAnswers(answers).filter((answer) => !isTextAnswer(answer));

const bandIndex = (score: number, maxScore: number) => {
  if (maxScore <= 0) return 2;
  const ratio = score / maxScore;
  if (ratio >= EXCELLENT_MIN) return 0;
  if (ratio >= GOOD_MIN) return 1;
  return 2;
};

/** Teachers only ever see their own data; staff can pass ?teacherUserId= */
const resolveTeacherScope = async (req: Request, userId: number) => {
  const me = await db.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  return me?.role === UserRole.TEACHER
    ? userId
    : Number(req.query.teacherUserId) || undefined;
};

const notifyTeacher = async ({
  evaluationId,
  teacherUserId,
  createdById,
  month,
  totalScore,
  maxTotal,
  updated,
}: {
  evaluationId: number;
  teacherUserId: number;
  createdById: number;
  month: Date;
  totalScore: number;
  maxTotal: number;
  updated: boolean;
}) => {
  try {
    const label = monthLabel(month);
    // an evaluation of text feedback only has no score to show
    const score = maxTotal ? `: ${totalScore}/${maxTotal}` : "";
    await db.notification.create({
      data: {
        description: updated
          ? `Your ${label} evaluation was updated${score}.`
          : `Your ${label} evaluation is ready${score}.`,
        type: NotificationType.TEACHER_EVALUATION,
        TeacherEvaluation: { connect: { id: evaluationId } },
        Users: { connect: [{ id: teacherUserId }] },
        CreatedBy: { connect: { id: createdById } },
      },
      select: { id: true },
    });
    generateNotificationForUser({ userIds: [teacherUserId] });
  } catch (error) {
    // a failed notification must not fail the evaluation itself
    console.error("Error notifying teacher of evaluation:", error);
  }
};

const serverError = (res: Response, error: unknown) => {
  console.error(error);
  return res.status(500).json({ message: "Internal Server Error!", error });
};

const getTeacherEvaluations = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const me = await db.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    const skip = Number(req.query.skip) || 0;
    const take = Math.min(Number(req.query.take) || 10, 100);

    // teachers only ever see their own evaluations
    const teacherUserId =
      me?.role === UserRole.TEACHER
        ? userId
        : Number(req.query.teacherUserId) || undefined;

    let month: Date | undefined;
    if (req.query.month) {
      const parsed = parseMonth(req.query.month);
      if (!parsed)
        return res
          .status(400)
          .json({ message: "Month must be in YYYY-MM format." });
      month = parsed;
    }

    const where: Prisma.TeacherEvaluationWhereInput = {
      deleted: false,
      ...(teacherUserId ? { teacherUserId } : {}),
      ...(month ? { month } : {}),
    };

    const [count, evaluations] = await Promise.all([
      db.teacherEvaluation.count({ where }),
      db.teacherEvaluation.findMany({
        where,
        orderBy: [{ month: "desc" }, { createdAt: "desc" }],
        skip,
        take,
        select: evaluationSelect,
      }),
    ]);

    return res.status(200).json({
      evaluations,
      count,
      nextFrom: skip + take < count ? skip + take : false,
    });
  } catch (error) {
    return serverError(res, error);
  }
};

const getTeacherEvaluationById = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const id = Number(req.params.id);
    if (!id)
      return res
        .status(400)
        .json({ message: "Valid evaluation id is required." });

    const me = await db.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    const evaluation = await db.teacherEvaluation.findFirst({
      where: {
        id,
        deleted: false,
        ...(me?.role === UserRole.TEACHER ? { teacherUserId: userId } : {}),
      },
      select: evaluationSelect,
    });
    if (!evaluation)
      return res.status(404).json({ message: "Evaluation not found." });

    return res.status(200).json({ evaluation });
  } catch (error) {
    return serverError(res, error);
  }
};

const createTeacherEvaluation = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const teacherUserId = Number(req.body?.teacherUserId);
    const month = parseMonth(req.body?.month);

    if (!teacherUserId)
      return res.status(400).json({ message: "Please select a teacher." });
    if (!month)
      return res.status(400).json({ message: "Please select a valid month." });
    if (!isMonthAllowed(month)) {
      return res.status(400).json({
        message: `Evaluations can only be created for the current month or the last ${EVALUATION_BACKLOG_MONTHS} months.`,
      });
    }

    // scored against the questions as they are now
    const sections = await getActiveEvaluationSections();
    const questions = sections.flatMap((section) =>
      section.Questions.map((question) => ({
        questionId: question.id,
        sectionId: section.id,
        sectionTitle: section.title,
        title: question.title,
        description: question.description,
        type: question.type,
        maxScore: question.maxScore,
      })),
    );
    if (!questions.length) {
      return res
        .status(400)
        .json({ message: "No evaluation questions have been set up yet." });
    }
    const scored = scoreAnswers(questions, req.body?.scores, req.body?.texts);
    if ("error" in scored)
      return res.status(400).json({ message: scored.error });

    const evaluatedClass = await resolveEvaluationClass(
      req.body,
      teacherUserId,
    );
    if ("error" in evaluatedClass)
      return res.status(400).json({ message: evaluatedClass.error });

    const teacher = await db.user.findFirst({
      where: { id: teacherUserId, role: UserRole.TEACHER, deleted: false },
      select: { id: true },
    });
    if (!teacher)
      return res.status(404).json({ message: "Teacher not found." });

    // a teacher can have several evaluations in a month (e.g. one per course/subject)

    const { totalScore, maxTotal } = totals(scored.answers);
    const evaluation = await db.teacherEvaluation.create({
      data: {
        teacherUserId,
        createdById: userId,
        month,
        levelClass: evaluatedClass.levelClass,
        subjectId: evaluatedClass.subjectId,
        courses: evaluatedClass.courses as unknown as Prisma.InputJsonValue,
        answers: scored.answers as unknown as Prisma.InputJsonValue,
        totalScore,
        maxTotal,
        keyStrength: optionalText(req.body?.keyStrength),
        areaForImprovement: optionalText(req.body?.areaForImprovement),
      },
      select: evaluationSelect,
    });

    await notifyTeacher({
      evaluationId: evaluation.id,
      teacherUserId,
      createdById: userId,
      month,
      totalScore,
      maxTotal,
      updated: false,
    });

    return res
      .status(201)
      .json({ message: "Evaluation submitted.", evaluation });
  } catch (error) {
    return serverError(res, error);
  }
};

const updateTeacherEvaluation = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const id = Number(req.params.id);
    if (!id)
      return res
        .status(400)
        .json({ message: "Valid evaluation id is required." });

    const evaluation = await db.teacherEvaluation.findFirst({
      where: { id, deleted: false },
      select: {
        id: true,
        createdById: true,
        teacherUserId: true,
        month: true,
        answers: true,
        subjectId: true,
        courses: true,
      },
    });
    if (!evaluation)
      return res.status(404).json({ message: "Evaluation not found." });
    if (evaluation.createdById !== userId) {
      return res.status(403).json({
        message: "Only the person who created this evaluation can amend it.",
      });
    }

    // amended against its own questions, as they were when it was evaluated
    const previousAnswers = readAnswers(evaluation.answers);
    const questions = previousAnswers.map(
      ({ score, text, ...question }) => question,
    );
    const previousTexts = Object.fromEntries(
      previousAnswers
        .filter(isTextAnswer)
        .map((answer) => [answer.questionId, answer.text ?? null]),
    );
    const scored = scoreAnswers(
      questions,
      req.body?.scores,
      req.body?.texts,
      previousTexts,
    );
    if ("error" in scored)
      return res.status(400).json({ message: scored.error });

    // the class is only changed when it is sent
    let classUpdate: Prisma.TeacherEvaluationUncheckedUpdateInput = {};
    if (req.body?.subjectId !== undefined) {
      const evaluatedClass = await resolveEvaluationClass(
        req.body,
        evaluation.teacherUserId,
        {
          subjectId: evaluation.subjectId,
          courses:
            (evaluation.courses as unknown as EvaluationCourse[] | null) ?? [],
        },
      );
      if ("error" in evaluatedClass) {
        return res.status(400).json({ message: evaluatedClass.error });
      }
      classUpdate = {
        levelClass: evaluatedClass.levelClass,
        subjectId: evaluatedClass.subjectId,
        courses: evaluatedClass.courses as unknown as Prisma.InputJsonValue,
      };
    }

    // the month can be moved, but only to an open month
    let { month } = evaluation;
    if (req.body?.month !== undefined) {
      const parsed = parseMonth(req.body.month);
      if (!parsed)
        return res
          .status(400)
          .json({ message: "Please select a valid month." });
      if (parsed.getTime() !== evaluation.month.getTime()) {
        if (!isMonthAllowed(parsed)) {
          return res.status(400).json({
            message: `Evaluations can only be moved to the current month or the last ${EVALUATION_BACKLOG_MONTHS} months.`,
          });
        }
        month = parsed;
      }
    }

    const { totalScore, maxTotal } = totals(scored.answers);
    const updated = await db.teacherEvaluation.update({
      where: { id },
      data: {
        month,
        answers: scored.answers as unknown as Prisma.InputJsonValue,
        totalScore,
        maxTotal,
        ...classUpdate,
        ...(req.body?.keyStrength !== undefined
          ? { keyStrength: optionalText(req.body.keyStrength) }
          : {}),
        ...(req.body?.areaForImprovement !== undefined
          ? { areaForImprovement: optionalText(req.body.areaForImprovement) }
          : {}),
      },
      select: evaluationSelect,
    });

    await notifyTeacher({
      evaluationId: id,
      teacherUserId: evaluation.teacherUserId,
      createdById: userId,
      month,
      totalScore,
      maxTotal,
      updated: true,
    });

    return res
      .status(200)
      .json({ message: "Evaluation updated.", evaluation: updated });
  } catch (error) {
    return serverError(res, error);
  }
};

// GET /?months=12&endMonth=2027-01&teacherUserId=
const getMonthlyAssessment = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const teacherUserId = await resolveTeacherScope(req, userId);

    const monthsCount = Math.min(
      Math.max(parseInt(req.query.months as string, 10) || 12, 1),
      24,
    );

    let end = currentMonthStart();
    if (req.query.endMonth) {
      const parsed = parseMonth(req.query.endMonth);
      if (!parsed)
        return res
          .status(400)
          .json({ message: "endMonth must be in YYYY-MM format." });
      end = parsed;
    }

    const start = addMonths(end, -(monthsCount - 1));

    const evaluations = await db.teacherEvaluation.findMany({
      where: {
        deleted: false,
        ...(teacherUserId ? { teacherUserId } : {}),
        month: { gte: start, lt: addMonths(end, 1) },
      },
      select: { month: true, answers: true },
    });

    // every month in range exists, so the chart axis has no gaps
    const buckets = new Map<
      string,
      { bands: number[]; score: number; maxScore: number }
    >();
    for (let i = 0; i < monthsCount; i += 1) {
      buckets.set(monthKey(addMonths(start, i)), {
        bands: [0, 0, 0],
        score: 0,
        maxScore: 0,
      });
    }

    evaluations.forEach((evaluation) => {
      const bucket = buckets.get(monthKey(evaluation.month));
      if (!bucket) return;
      readRatedAnswers(evaluation.answers).forEach((answer) => {
        bucket.bands[bandIndex(answer.score, answer.maxScore)] += answer.score;
        bucket.score += answer.score;
        bucket.maxScore += answer.maxScore;
      });
    });

    // values are % of the month's maximum score, so a bar's height is the
    // month's overall score in % (several evaluations in one month are pooled)
    const toPercent = (value: number, max: number) =>
      max ? Math.round((value / max) * 1000) / 10 : 0;

    const months = Array.from({ length: monthsCount }, (_, i) => {
      const date = addMonths(start, i);
      const { bands, score, maxScore } = buckets.get(monthKey(date))!;
      return {
        month: monthKey(date),
        label: shortMonthLabel(date),
        values: bands.map((value) => toPercent(value, maxScore)),
        score,
        maxScore,
        percent: toPercent(score, maxScore),
      };
    });

    return res.status(200).json({ types: BANDS, months });
  } catch (error) {
    return serverError(res, error);
  }
};

// GET /?month=2026-12&limit=20&teacherUserId=
const getAssessmentAnalytics = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const teacherUserId = await resolveTeacherScope(req, userId);

    // every section by default, at most 20
    const limit = Math.min(
      Math.max(parseInt(req.query.limit as string, 10) || 20, 1),
      20,
    );

    let month = currentMonthStart();
    if (req.query.month) {
      const parsed = parseMonth(req.query.month);
      if (!parsed)
        return res
          .status(400)
          .json({ message: "Month must be in YYYY-MM format." });
      month = parsed;
    }

    const evaluations = await db.teacherEvaluation.findMany({
      where: {
        deleted: false,
        ...(teacherUserId ? { teacherUserId } : {}),
        month: { gte: month, lt: addMonths(month, 1) },
      },
      select: { answers: true },
    });

    // sum score and max per section from the stored snapshot
    const bySection = new Map<
      number,
      { id: number; title: string; score: number; maxScore: number }
    >();
    evaluations.forEach((evaluation) => {
      readRatedAnswers(evaluation.answers).forEach((answer) => {
        const current = bySection.get(answer.sectionId) ?? {
          id: answer.sectionId,
          title: answer.sectionTitle,
          score: 0,
          maxScore: 0,
        };
        current.score += answer.score;
        current.maxScore += answer.maxScore;
        bySection.set(answer.sectionId, current);
      });
    });

    // keep the admin-defined section order (old evaluations may point at deleted sections)
    const sections = await db.evaluationSection.findMany({
      where: { id: { in: [...bySection.keys()] } },
      select: { id: true, sequence: true },
    });
    const sequenceById = new Map(sections.map((s) => [s.id, s.sequence]));

    const allCourses = [...bySection.values()]
      .sort(
        (a, b) =>
          (sequenceById.get(a.id) ?? 0) - (sequenceById.get(b.id) ?? 0) ||
          a.id - b.id,
      )
      .map((c) => ({
        id: c.id,
        title: c.title,
        score: c.score,
        maxScore: c.maxScore,
        percent: c.maxScore
          ? Math.round((c.score / c.maxScore) * 1000) / 10
          : 0,
      }));

    const courses = allCourses.slice(0, limit);

    return res.status(200).json({
      month: monthKey(month),
      courses,
    });
  } catch (error) {
    return serverError(res, error);
  }
};

export {
  STAFF_ROLES,
  getTeacherEvaluations,
  getTeacherEvaluationById,
  createTeacherEvaluation,
  updateTeacherEvaluation,
  getMonthlyAssessment,
  getAssessmentAnalytics,
};
