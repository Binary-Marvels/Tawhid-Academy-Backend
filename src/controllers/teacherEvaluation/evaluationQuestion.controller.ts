import { Request, Response } from "express";
import { EvaluationQuestionType } from "@prisma/client";
import db from "../../db";
import {
  EVALUATION_BACKLOG_MONTHS,
  EVALUATION_MAX_QUESTION_SCORE,
  EVALUATION_SCALE,
} from "../../utils/teacherEvaluation/constants";

const TITLE_MAX_LENGTH = 200;
const DESCRIPTION_MAX_LENGTH = 1000;

/** The active sections, in order, each with its active questions in order. */
export const getActiveEvaluationSections = () =>
  db.evaluationSection.findMany({
    where: { deleted: false },
    orderBy: [{ sequence: "asc" }, { id: "asc" }],
    select: {
      id: true,
      title: true,
      sequence: true,
      Questions: {
        where: { deleted: false },
        orderBy: [{ sequence: "asc" }, { id: "asc" }],
        select: {
          id: true,
          title: true,
          description: true,
          type: true,
          maxScore: true,
          sequence: true,
        },
      },
    },
  });

const cleanTitle = (value: unknown) =>
  typeof value === "string" ? value.trim().slice(0, TITLE_MAX_LENGTH) : "";

const cleanDescription = (value: unknown) => {
  if (typeof value !== "string") return null;
  return value.trim().slice(0, DESCRIPTION_MAX_LENGTH) || null;
};

const parseMaxScore = (value: unknown) => {
  const score = Number(value);
  return Number.isInteger(score) && score >= 1 && score <= EVALUATION_MAX_QUESTION_SCORE
    ? score
    : null;
};

/** RATING (stars) unless TEXT (written feedback, no score) is asked for. */
const parseType = (value: unknown): EvaluationQuestionType | null => {
  if (value === undefined || value === null || value === "") return EvaluationQuestionType.RATING;
  return Object.values(EvaluationQuestionType).includes(value as EvaluationQuestionType)
    ? (value as EvaluationQuestionType)
    : null;
};

const STARS_ERROR = `Number of stars must be a whole number from 1 to ${EVALUATION_MAX_QUESTION_SCORE}.`;

const parseSequence = (value: unknown) => {
  const sequence = Number(value);
  return Number.isInteger(sequence) && sequence >= 0 ? sequence : null;
};

const serverError = (res: Response, error: unknown) => {
  console.error(error);
  return res.status(500).json({ message: "Internal Server Error!", error });
};

/** The current questions, grouped by section, for the evaluation form and the admin screen. */
const getEvaluationQuestions = async (_req: Request, res: Response) => {
  try {
    const sections = await getActiveEvaluationSections();
    const maxTotal = sections
      .flatMap((section) => section.Questions)
      .filter((question) => question.type === EvaluationQuestionType.RATING)
      .reduce((sum, question) => sum + question.maxScore, 0);
    return res.status(200).json({
      sections,
      maxTotal,
      scale: EVALUATION_SCALE,
      backlogMonths: EVALUATION_BACKLOG_MONTHS,
      maxQuestionScore: EVALUATION_MAX_QUESTION_SCORE,
    });
  } catch (error) {
    return serverError(res, error);
  }
};

const createEvaluationSection = async (req: Request, res: Response) => {
  try {
    const title = cleanTitle(req.body?.title);
    if (!title) return res.status(400).json({ message: "Section title is required." });

    // new sections go to the end unless a position is given
    let sequence = parseSequence(req.body?.sequence);
    if (sequence === null) {
      const last = await db.evaluationSection.aggregate({
        where: { deleted: false },
        _max: { sequence: true },
      });
      sequence = (last._max.sequence ?? 0) + 1;
    }

    const section = await db.evaluationSection.create({ data: { title, sequence } });
    return res.status(201).json({ message: "Section added.", section });
  } catch (error) {
    return serverError(res, error);
  }
};

const updateEvaluationSection = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const section = await db.evaluationSection.findFirst({ where: { id, deleted: false } });
    if (!section) return res.status(404).json({ message: "Section not found." });

    const data: { title?: string; sequence?: number } = {};
    if (req.body?.title !== undefined) {
      const title = cleanTitle(req.body.title);
      if (!title) return res.status(400).json({ message: "Section title is required." });
      data.title = title;
    }
    if (req.body?.sequence !== undefined) {
      const sequence = parseSequence(req.body.sequence);
      if (sequence === null) return res.status(400).json({ message: "Invalid position." });
      data.sequence = sequence;
    }

    const updated = await db.evaluationSection.update({ where: { id }, data });
    return res.status(200).json({ message: "Section updated.", section: updated });
  } catch (error) {
    return serverError(res, error);
  }
};

/** Removes a section and its questions from new evaluations; past ones keep them. */
const deleteEvaluationSection = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const section = await db.evaluationSection.findFirst({ where: { id, deleted: false } });
    if (!section) return res.status(404).json({ message: "Section not found." });

    await db.$transaction([
      db.evaluationQuestion.updateMany({ where: { sectionId: id }, data: { deleted: true } }),
      db.evaluationSection.update({ where: { id }, data: { deleted: true } }),
    ]);
    return res.status(200).json({ message: "Section deleted." });
  } catch (error) {
    return serverError(res, error);
  }
};

const createEvaluationQuestion = async (req: Request, res: Response) => {
  try {
    const sectionId = Number(req.body?.sectionId);
    const title = cleanTitle(req.body?.title);
    const type = parseType(req.body?.type);
    if (!type) return res.status(400).json({ message: "Invalid question type." });
    // text questions are answered in writing and have no score
    const maxScore =
      type === EvaluationQuestionType.TEXT ? 0 : parseMaxScore(req.body?.maxScore ?? 5);

    if (!title) return res.status(400).json({ message: "Question title is required." });
    if (maxScore === null) return res.status(400).json({ message: STARS_ERROR });
    const section = await db.evaluationSection.findFirst({
      where: { id: sectionId, deleted: false },
    });
    if (!section) return res.status(404).json({ message: "Section not found." });

    let sequence = parseSequence(req.body?.sequence);
    if (sequence === null) {
      const last = await db.evaluationQuestion.aggregate({
        where: { sectionId, deleted: false },
        _max: { sequence: true },
      });
      sequence = (last._max.sequence ?? 0) + 1;
    }

    const question = await db.evaluationQuestion.create({
      data: {
        sectionId,
        title,
        description: cleanDescription(req.body?.description),
        type,
        maxScore,
        sequence,
      },
    });
    return res.status(201).json({ message: "Question added.", question });
  } catch (error) {
    return serverError(res, error);
  }
};

/** Edits apply to new evaluations only; past ones keep the question as it was. */
const updateEvaluationQuestion = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const question = await db.evaluationQuestion.findFirst({ where: { id, deleted: false } });
    if (!question) return res.status(404).json({ message: "Question not found." });

    const data: {
      title?: string;
      description?: string | null;
      type?: EvaluationQuestionType;
      maxScore?: number;
      sequence?: number;
      sectionId?: number;
    } = {};
    if (req.body?.title !== undefined) {
      const title = cleanTitle(req.body.title);
      if (!title) return res.status(400).json({ message: "Question title is required." });
      data.title = title;
    }
    if (req.body?.description !== undefined) data.description = cleanDescription(req.body.description);
    let type = question.type;
    if (req.body?.type !== undefined) {
      const parsed = parseType(req.body.type);
      if (!parsed) return res.status(400).json({ message: "Invalid question type." });
      type = parsed;
      data.type = parsed;
    }
    if (type === EvaluationQuestionType.TEXT) {
      data.maxScore = 0;
    } else if (req.body?.maxScore !== undefined || question.type !== type) {
      // a text question turned into a rated one needs its number of stars
      const maxScore = parseMaxScore(req.body?.maxScore ?? 5);
      if (maxScore === null) return res.status(400).json({ message: STARS_ERROR });
      data.maxScore = maxScore;
    }
    if (req.body?.sequence !== undefined) {
      const sequence = parseSequence(req.body.sequence);
      if (sequence === null) return res.status(400).json({ message: "Invalid position." });
      data.sequence = sequence;
    }
    if (req.body?.sectionId !== undefined && Number(req.body.sectionId) !== question.sectionId) {
      const section = await db.evaluationSection.findFirst({
        where: { id: Number(req.body.sectionId), deleted: false },
      });
      if (!section) return res.status(404).json({ message: "Section not found." });
      data.sectionId = section.id;
    }

    const updated = await db.evaluationQuestion.update({ where: { id }, data });
    return res.status(200).json({ message: "Question updated.", question: updated });
  } catch (error) {
    return serverError(res, error);
  }
};

const deleteEvaluationQuestion = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const question = await db.evaluationQuestion.findFirst({ where: { id, deleted: false } });
    if (!question) return res.status(404).json({ message: "Question not found." });

    await db.evaluationQuestion.update({ where: { id }, data: { deleted: true } });
    return res.status(200).json({ message: "Question deleted." });
  } catch (error) {
    return serverError(res, error);
  }
};

export {
  getEvaluationQuestions,
  createEvaluationSection,
  updateEvaluationSection,
  deleteEvaluationSection,
  createEvaluationQuestion,
  updateEvaluationQuestion,
  deleteEvaluationQuestion,
};
