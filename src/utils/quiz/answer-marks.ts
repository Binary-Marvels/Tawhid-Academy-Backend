type AnswerLike = {
  id?: number | null;
  questionId?: number | null;
  obtainedMarks?: number | null;
  Question?: { id?: number | null } | null;
};

/**
 * One answer per question.
 *
 * A quiz submitted more than once for the same attempt stored a full extra set
 * of answers each time, so an attempt could hold several rows for the same
 * question. Adding every row together produced scores above the quiz total
 * (for example 51 / 30).
 *
 * When a question has several rows the one that already has marks wins (a
 * teacher may have graded one copy), and otherwise the newest. Rows with no
 * question id are kept as they are.
 */
export const latestAnswerPerQuestion = <T extends AnswerLike>(
  answers: T[] | null | undefined,
): T[] => {
  const byQuestion = new Map<number, T>();
  const withoutQuestion: T[] = [];

  for (const answer of answers ?? []) {
    const questionId = answer.questionId ?? answer.Question?.id;

    if (questionId === undefined || questionId === null) {
      withoutQuestion.push(answer);
      continue;
    }

    const current = byQuestion.get(questionId);
    if (!current) {
      byQuestion.set(questionId, answer);
      continue;
    }

    const currentGraded = current.obtainedMarks !== null && current.obtainedMarks !== undefined;
    const answerGraded = answer.obtainedMarks !== null && answer.obtainedMarks !== undefined;

    if (answerGraded !== currentGraded) {
      if (answerGraded) byQuestion.set(questionId, answer);
      continue;
    }

    if ((answer.id ?? 0) > (current.id ?? 0)) byQuestion.set(questionId, answer);
  }

  return [...byQuestion.values(), ...withoutQuestion];
};

/** Marks obtained on an attempt, counting each question once. */
export const sumObtainedMarks = (answers: AnswerLike[] | null | undefined) =>
  latestAnswerPerQuestion(answers).reduce(
    (sum, answer) => sum + (answer.obtainedMarks || 0),
    0,
  );
