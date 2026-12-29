/** How many months before the current one an evaluation can still be created for. */
export const EVALUATION_BACKLOG_MONTHS = 3;

/** Each question is rated with its own number of stars, from 1 up to this. */
export const EVALUATION_MAX_QUESTION_SCORE = 20;

/** Labels for questions scored out of 5, as on the client's evaluation form. */
export const EVALUATION_SCALE = [
  { value: 1, label: "Poor (Needs Urgent Action)" },
  { value: 2, label: "Below Average" },
  { value: 3, label: "Satisfactory" },
  { value: 4, label: "Very Good" },
  { value: 5, label: "Exceptional" },
];
