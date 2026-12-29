-- One-time repair: students moved to a new teacher before progress carried
-- over automatically.
--
-- Progress lives on the course enrollment, which belongs to one teacher. When
-- a student moved, the old enrollment was removed and the new teacher started
-- an empty one, so the lessons already taught were lost or had to be marked
-- "skipped". This brings each lesson the student completed on a removed
-- enrollment over to the student's current enrollment in the same course,
-- keeping the teacher who taught it:
--   * the lesson is missing on the current enrollment  -> it is moved over
--   * the current enrollment only has it as "skipped"  -> the skipped placeholder
--     is retired (soft-deleted) and the taught lesson moved over in its place
--   * a current teacher has taught it again            -> left as it is
--
-- It is careful not to change where the student is now:
--   * only completed lessons move, so a lesson never goes from done (or
--     skipped) back to "in progress";
--   * a lesson only moves if it is not further in the course than where the
--     student already is with the new teacher, so the lesson the new teacher
--     teaches next stays the same. Only an enrollment with nothing on it yet
--     takes the previous teacher's lessons as its starting point.
-- Nothing is hard-deleted, and running it again changes nothing.

-- the student's current enrollment per course (newest if there are several)
CREATE TEMP TABLE "_repair_active" AS
SELECT DISTINCT ON ("studentId", "courseId") id, "studentId", "courseId"
FROM "CourseEnrollment"
WHERE deleted = false AND "isSkipped" = false AND "courseId" IS NOT NULL
ORDER BY "studentId", "courseId", "createdAt" DESC, id DESC;

-- where a lesson sits in a course: unit order first, then lesson order
CREATE TEMP TABLE "_repair_position" AS
SELECT us."courseId", ls."unitId", ls."lessonId",
       MIN(us.sequence) * 1000 + MIN(ls.sequence) AS pos
FROM "LessonSequence" ls
JOIN "UnitSequence" us ON us."unitId" = ls."unitId" AND us.deleted = false
WHERE ls.deleted = false
GROUP BY us."courseId", ls."unitId", ls."lessonId";

-- completed lessons on removed enrollments that could come over: one per
-- (current enrollment, lesson), the most recent
CREATE TEMP TABLE "_repair_candidate" AS
SELECT DISTINCT ON (a.id, la."lessonId")
  la.id AS "attemptId", a.id AS "toEnrollmentId", la."lessonId",
  o."teacherId" AS "oldTeacherId", COALESCE(p.pos, 0) AS pos
FROM "LessonAttempt" la
JOIN "CourseEnrollment" o ON o.id = la."courseEnrollmentId"
JOIN "_repair_active" a ON a."studentId" = o."studentId" AND a."courseId" = o."courseId"
LEFT JOIN "_repair_position" p
  ON p."courseId" = a."courseId" AND p."unitId" = la."unitId" AND p."lessonId" = la."lessonId"
WHERE o.deleted = true
  AND o.id <> a.id
  AND la.deleted = false
  AND la."isSkipped" = false
  AND la."isCompleted" = true
  -- no current teacher of this course has taught this lesson themselves
  AND NOT EXISTS (
    SELECT 1 FROM "LessonAttempt" x
    JOIN "CourseEnrollment" c ON c.id = x."courseEnrollmentId"
    WHERE c."studentId" = a."studentId" AND c."courseId" = a."courseId"
      AND c.deleted = false
      AND x."lessonId" = la."lessonId"
      AND x.deleted = false AND x."isSkipped" = false
  )
  -- leave lessons whose skipped placeholder has a class, note or quiz on it
  AND NOT EXISTS (
    SELECT 1 FROM "LessonAttempt" x
    WHERE x."courseEnrollmentId" = a.id AND x."lessonId" = la."lessonId"
      AND x.deleted = false AND x."isSkipped" = true
      AND (
        EXISTS (SELECT 1 FROM "_LessonAttemptToSlot" s WHERE s."A" = x.id)
        OR EXISTS (SELECT 1 FROM "SessionNote" n WHERE n."lessonAttemptId" = x.id)
        OR EXISTS (SELECT 1 FROM "QuizAttempt" q WHERE q."lessonAttemptId" = x.id AND q."isSkipped" = false)
      )
  )
ORDER BY a.id, la."lessonId", la."updatedAt" DESC, la.id DESC;

-- where each of those current enrollments is now
CREATE TEMP TABLE "_repair_state" AS
SELECT e.id,
  COUNT(x.id) AS attempts,
  MAX(COALESCE(p.pos, 0)) FILTER (WHERE x."isCompleted" AND NOT x."isSkipped") AS "taughtPos",
  MAX(COALESCE(p.pos, 0)) FILTER (WHERE x."isSkipped") AS "skippedPos",
  MAX(COALESCE(p.pos, 0)) FILTER (WHERE NOT x."isCompleted" AND NOT x."isSkipped") AS "openPos",
  -- an untouched open lesson on a skipped lesson: the app can treat it as a
  -- leftover once a later lesson is completed, so such enrollments are left
  BOOL_OR(
    NOT x."isCompleted" AND NOT x."isSkipped" AND COALESCE(x."completedSlides", 0) = 0
    AND EXISTS (
      SELECT 1 FROM "LessonAttempt" k
      WHERE k."courseEnrollmentId" = e.id AND k."lessonId" = x."lessonId"
        AND k.deleted = false AND k."isSkipped" = true
    )
  ) AS "leftoverOpen"
FROM (SELECT DISTINCT "toEnrollmentId" AS id FROM "_repair_candidate") e
JOIN "CourseEnrollment" ce ON ce.id = e.id
LEFT JOIN "LessonAttempt" x ON x."courseEnrollmentId" = e.id AND x.deleted = false
LEFT JOIN "_repair_position" p
  ON p."courseId" = ce."courseId" AND p."unitId" = x."unitId" AND p."lessonId" = x."lessonId"
GROUP BY e.id;

-- the lessons that move: none further than where the student already is
CREATE TEMP TABLE "_repair_pick" AS
SELECT c.*
FROM "_repair_candidate" c
JOIN "_repair_state" s ON s.id = c."toEnrollmentId"
WHERE
  -- nothing on the new enrollment yet: continue from the previous teacher
  s.attempts = 0
  -- the new teacher has taught: only lessons before their furthest one
  OR (s."taughtPos" IS NOT NULL AND c.pos <= s."taughtPos")
  -- only lessons in progress: only lessons before the furthest one
  OR (s."taughtPos" IS NULL AND s."skippedPos" IS NULL AND c.pos <= s."openPos")
  -- only "skipped" placeholders: lessons up to the furthest skipped one, and
  -- only when the furthest skipped lesson itself was taught before (it then
  -- stays the furthest lesson)
  OR (
    s."taughtPos" IS NULL AND s."skippedPos" IS NOT NULL AND s."openPos" IS NULL
    AND c.pos <= s."skippedPos"
    AND EXISTS (
      SELECT 1 FROM "_repair_candidate" f
      WHERE f."toEnrollmentId" = c."toEnrollmentId" AND f.pos = s."skippedPos"
    )
  )
  -- "skipped" placeholders and a lesson in progress: the lesson in progress
  -- stays the current one, so lessons up to the furthest of them
  OR (
    s."taughtPos" IS NULL AND s."skippedPos" IS NOT NULL AND s."openPos" IS NOT NULL
    AND NOT s."leftoverOpen"
    AND c.pos <= GREATEST(s."skippedPos", s."openPos")
  );

-- retire the "skipped" placeholders the taught lessons replace (updatedAt is
-- left alone: some lists take a student's latest lesson by it)
UPDATE "LessonAttempt" x
SET deleted = true
FROM "_repair_pick" p
WHERE x."courseEnrollmentId" = p."toEnrollmentId"
  AND x."lessonId" = p."lessonId"
  AND x.deleted = false
  AND x."isSkipped" = true;

-- move the taught lessons (with their quizzes, notes and classes) across,
-- keeping who taught them
UPDATE "LessonAttempt" la
SET "courseEnrollmentId" = p."toEnrollmentId",
    "teacherId" = COALESCE(la."teacherId", p."oldTeacherId")
FROM "_repair_pick" p
WHERE la.id = p."attemptId";

DROP TABLE "_repair_pick";
DROP TABLE "_repair_state";
DROP TABLE "_repair_candidate";
DROP TABLE "_repair_position";
DROP TABLE "_repair_active";
