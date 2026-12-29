import db from "../../db";

type AttemptLike = {
  id: number;
  lessonId?: number | null;
  unitId?: number | null;
  isCompleted?: boolean | null;
  isSkipped?: boolean | null;
  completedSlides?: number | null;
  createdAt?: Date | string | null;
  Lesson?: { id?: number | null } | null;
  Unit?: {
    id?: number | null;
    UnitSequence?: { sequence?: number | null }[] | null;
  } | null;
};

export type LessonSequenceMap = Map<string, number>;

/** `${unitId}:${lessonId}` -> the lesson's position inside that unit. */
export const loadLessonSequenceMap = async (
  attempts: AttemptLike[],
): Promise<LessonSequenceMap> => {
  const lessonIds = [
    ...new Set(
      attempts
        .map((a) => a.Lesson?.id ?? a.lessonId)
        .filter((id): id is number => typeof id === "number"),
    ),
  ];
  const map: LessonSequenceMap = new Map();
  if (lessonIds.length === 0) return map;

  const rows = await db.lessonSequence.findMany({
    where: { deleted: false, lessonId: { in: lessonIds } },
    select: { unitId: true, lessonId: true, sequence: true },
  });
  rows.forEach((r) => map.set(`${r.unitId}:${r.lessonId}`, r.sequence));
  return map;
};

const lessonOf = (a: AttemptLike) => a.Lesson?.id ?? a.lessonId ?? null;
const unitOf = (a: AttemptLike) => a.Unit?.id ?? a.unitId ?? null;

/** Where an attempt sits in the course: unit order first, then lesson order. */
const positionOf = (a: AttemptLike, lessonSequence: LessonSequenceMap) => {
  const unitSeq = a.Unit?.UnitSequence?.[0]?.sequence ?? 0;
  const lessonSeq = lessonSequence.get(`${unitOf(a)}:${lessonOf(a)}`) ?? 0;
  return unitSeq * 1000 + lessonSeq;
};

const time = (a: AttemptLike) =>
  a.createdAt ? new Date(a.createdAt).getTime() : 0;

/**
 * Open attempts that are leftovers rather than real work in progress.
 *
 * A lesson the student already knew was skipped, but a separate open attempt on
 * it can still exist (the skip was applied after it was started, or the next
 * lesson was computed from the wrong place and the teacher started it). Such an
 * attempt sits behind everything the student has actually been taught, has no
 * progress, and used to hijack "the current lesson", sending the teacher back
 * to an earlier unit as soon as the real lesson was completed.
 *
 * Conservative on purpose: it is only an attempt that
 *   - is open (not completed, not skipped) and has no progress,
 *   - is for a lesson that has a skipped attempt and was never really taught,
 *   - sits before the furthest lesson the student has completed.
 * A retake of a lesson that was really taught is never touched.
 */
export const findStaleOpenAttemptIds = <T extends AttemptLike>(
  attempts: T[],
  lessonSequence: LessonSequenceMap,
): Set<number> => {
  const stale = new Set<number>();

  const taughtPositions = attempts
    .filter((a) => a.isCompleted && !a.isSkipped)
    .map((a) => positionOf(a, lessonSequence));
  if (taughtPositions.length === 0) return stale;
  const frontier = Math.max(...taughtPositions);

  const skippedLessons = new Set(
    attempts.filter((a) => a.isSkipped).map((a) => lessonOf(a)),
  );
  const taughtLessons = new Set(
    attempts.filter((a) => a.isCompleted && !a.isSkipped).map((a) => lessonOf(a)),
  );

  for (const a of attempts) {
    if (a.isCompleted || a.isSkipped) continue;
    if ((a.completedSlides ?? 0) > 0) continue;

    const lesson = lessonOf(a);
    if (!skippedLessons.has(lesson) || taughtLessons.has(lesson)) continue;
    if (positionOf(a, lessonSequence) < frontier) stale.add(a.id);
  }

  return stale;
};

/**
 * The enrolment's attempts in a meaningful order, so that "the last one" is
 * the current lesson: skipped lessons first, then lessons taught in course
 * order (the furthest one last), then work in progress, newest last. Stale open
 * attempts are left out. The list used to be unsorted, so "last" was whatever
 * row the database returned last.
 */
export const orderAttemptsForSession = <T extends AttemptLike>(
  attempts: T[],
  lessonSequence: LessonSequenceMap,
): T[] => {
  const stale = findStaleOpenAttemptIds(attempts, lessonSequence);
  const kept = attempts.filter((a) => !stale.has(a.id));

  const byPosition = (a: T, b: T) =>
    positionOf(a, lessonSequence) - positionOf(b, lessonSequence) ||
    time(a) - time(b) ||
    a.id - b.id;

  const skipped = kept.filter((a) => a.isSkipped).sort(byPosition);
  const taught = kept
    .filter((a) => !a.isSkipped && a.isCompleted)
    .sort(byPosition);
  const open = kept
    .filter((a) => !a.isSkipped && !a.isCompleted)
    .sort((a, b) => time(a) - time(b) || a.id - b.id);

  return [...skipped, ...taught, ...open];
};
