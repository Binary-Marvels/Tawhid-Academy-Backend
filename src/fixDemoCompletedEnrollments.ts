/**
 * Un-completes regular course enrolments that were wrongly marked completed
 * when a demo assessment was submitted.
 *
 * Submitting a demo assessment used to mark "any enrolment of this teacher +
 * student" as completed. Once the demo enrolment is deleted (the student was
 * enrolled in the real course), that was the student's regular course, so new
 * classes failed with "The student has already completed this course!" and
 * sessions could not be started, which also left the course progress empty.
 *
 * An enrolment is only touched when ALL of these hold:
 *   - it is a regular course enrolment (courseId set), not deleted, completed,
 *   - its completion time is within 5 seconds of a demo assessment submission
 *     for the same student and teacher (that submission is what completed it;
 *     matched on the attempt or on its answers, which keep the submit time),
 *   - not a single lesson of it was actually taught (completed, not skipped).
 *
 * Dry run by default, it only prints what it would change:
 *   npx ts-node src/fixDemoCompletedEnrollments.ts
 * Apply:
 *   npx ts-node src/fixDemoCompletedEnrollments.ts --apply
 */
import db from "./db";

type Row = {
  enrollmentId: number;
  student: string | null;
  course: string | null;
  completeAt: Date;
  taught: bigint | number;
};

const findAffected = () =>
  db.$queryRaw<Row[]>`
    SELECT DISTINCT ce.id AS "enrollmentId",
           trim(coalesce(s."firstName", '') || ' ' || coalesce(s."lastName", '')) AS student,
           c.title AS course,
           ce."completeAt",
           (SELECT count(*) FROM "LessonAttempt" la
             WHERE la."courseEnrollmentId" = ce.id AND la.deleted = false
               AND la."isCompleted" = true AND la."isSkipped" = false) AS taught
    FROM "CourseEnrollment" ce
    JOIN "AssessmentAttempt" aa
      ON aa."studentId" = ce."studentId"
     AND aa."teacherId" = ce."teacherId"
     AND (
       abs(extract(epoch FROM (aa."updatedAt" - ce."completeAt"))) < 5
       -- the answers keep the original submit time even if the attempt was
       -- touched again later
       OR EXISTS (
         SELECT 1 FROM "AssessmentAnswer" an
          WHERE an."assessmentAttemptId" = aa.id
            AND abs(extract(epoch FROM (an."createdAt" - ce."completeAt"))) < 5
       )
     )
    LEFT JOIN "Course" c ON c.id = ce."courseId"
    LEFT JOIN "Student" s ON s.id = ce."studentId"
    WHERE ce."isCompleted" = true
      AND ce.deleted = false
      AND ce."courseId" IS NOT NULL
    ORDER BY ce."completeAt"`;

(async () => {
  const apply = process.argv.includes("--apply");

  const rows = (await findAffected()).filter((r) => Number(r.taught) === 0);

  console.log(
    `${rows.length} enrolment(s) wrongly completed by a demo assessment:`,
  );
  rows.forEach((r) =>
    console.log(
      `  #${r.enrollmentId}  ${r.student}  |  ${r.course}  |  completed ${r.completeAt.toISOString()}`,
    ),
  );

  if (!apply) {
    console.log("\nDry run, nothing changed. Run with --apply to fix them.");
    process.exit(0);
  }

  let fixed = 0;
  for (const r of rows) {
    const { count } = await db.courseEnrollment.updateMany({
      where: { id: r.enrollmentId, isCompleted: true, deleted: false },
      data: { isCompleted: false, completeAt: null },
    });
    fixed += count;
  }
  console.log(`\nFixed ${fixed} enrolment(s).`);
  process.exit(0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
