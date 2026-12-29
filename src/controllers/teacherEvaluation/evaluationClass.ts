import { Request, Response } from "express";
import db from "../../db";

/** A course or the Mushaf an evaluation is for, named as it was when it was evaluated. */
export interface EvaluationCourse {
  type: "COURSE" | "MUSHAF";
  id: number;
  title: string;
}

const DEFAULT_SUBJECT = "quran";

const toIds = (value: unknown): number[] | null => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return null;
  const ids = value.map(Number);
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) return null;
  return Array.from(new Set(ids));
};

/**
 * The subjects, courses and Mushaf an evaluation can be for. Courses come with
 * their subject (the client lists the selected subject's courses) and whether
 * the teacher is assigned to them. The Mushaf is offered (for every subject)
 * only when the teacher has one assigned.
 */
export const getEvaluationClassOptions = async (req: Request, res: Response) => {
  try {
    const teacherUserId = Number(req.query.teacherUserId) || undefined;

    const [subjects, courses, teacher] = await Promise.all([
      db.subject.findMany({
        where: { deleted: false },
        orderBy: { id: "asc" },
        select: { id: true, title: true },
      }),
      db.course.findMany({
        where: { deleted: false, subjectId: { not: null } },
        orderBy: [{ level: "asc" }, { title: "asc" }],
        select: { id: true, title: true, subjectId: true },
      }),
      teacherUserId
        ? db.teacher.findFirst({
            where: { User: { id: teacherUserId } },
            select: {
              Course: { where: { deleted: false }, select: { id: true } },
              Mushaf: { select: { id: true, title: true, deleted: true } },
            },
          })
        : null,
    ]);
    const mushafs = teacher?.Mushaf && !teacher.Mushaf.deleted ? [teacher.Mushaf] : [];

    const assigned = new Set(teacher?.Course.map((course) => course.id) ?? []);
    const quran = subjects.find((subject) => subject.title.trim().toLowerCase() === DEFAULT_SUBJECT);

    return res.status(200).json({
      subjects: subjects.map((subject) => ({ id: subject.id, title: subject.title.trim() })),
      defaultSubjectId: quran?.id ?? subjects[0]?.id ?? null,
      courses: courses.map((course) => ({
        id: course.id,
        title: course.title.trim(),
        subjectId: course.subjectId,
        assigned: assigned.has(course.id),
      })),
      mushafs: mushafs.map((mushaf) => ({ id: mushaf.id, title: mushaf.title?.trim() || "Mushaf" })),
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

/**
 * Checks the subject and the courses/Mushaf chosen for an evaluation and names them.
 * Courses must belong to the subject; the Mushaf goes with any subject, but
 * only the one assigned to the teacher.
 * `previous` (when amending) keeps courses the evaluation already had, even if
 * they have since been deleted or moved.
 */
export const resolveEvaluationClass = async (
  body: any,
  teacherUserId: number,
  previous?: { subjectId: number | null; courses: EvaluationCourse[] },
): Promise<
  | { subjectId: number; courses: EvaluationCourse[]; levelClass: string }
  | { error: string }
> => {
  const subjectId = Number(body?.subjectId);
  if (!Number.isInteger(subjectId) || subjectId <= 0) return { error: "Please select a subject." };

  const courseIds = toIds(body?.courseIds);
  const mushafIds = toIds(body?.mushafIds);
  if (!courseIds || !mushafIds) return { error: "Invalid course selection." };
  if (!courseIds.length && !mushafIds.length) {
    return { error: "Please select at least one course." };
  }

  const subject = await db.subject.findFirst({
    where: { id: subjectId, deleted: false },
    select: { title: true },
  });
  if (!subject) return { error: "Subject not found." };

  const sameSubject = previous?.subjectId === subjectId;
  const kept = (type: EvaluationCourse["type"], id: number) =>
    sameSubject || type === "MUSHAF"
      ? previous?.courses.find((course) => course.type === type && course.id === id)
      : undefined;

  const [courses, teacher] = await Promise.all([
    db.course.findMany({
      where: { id: { in: courseIds }, subjectId, deleted: false },
      select: { id: true, title: true },
    }),
    db.teacher.findFirst({
      where: { User: { id: teacherUserId } },
      select: { Mushaf: { select: { id: true, title: true, deleted: true } } },
    }),
  ]);
  const assignedMushaf = teacher?.Mushaf && !teacher.Mushaf.deleted ? teacher.Mushaf : null;

  const chosen: EvaluationCourse[] = [];
  for (const id of courseIds) {
    const course = courses.find((c) => c.id === id);
    const title = course?.title.trim() ?? kept("COURSE", id)?.title;
    if (!title) return { error: `Course ${id} is not part of ${subject.title.trim()}.` };
    chosen.push({ type: "COURSE", id, title });
  }
  for (const id of mushafIds) {
    const title = assignedMushaf?.id === id
      ? assignedMushaf.title?.trim() || "Mushaf"
      : kept("MUSHAF", id)?.title;
    if (!title) return { error: "This teacher has no Mushaf assigned." };
    chosen.push({ type: "MUSHAF", id, title });
  }

  return {
    subjectId,
    courses: chosen,
    levelClass: `${subject.title.trim()}: ${chosen.map((course) => course.title).join(", ")}`,
  };
};
