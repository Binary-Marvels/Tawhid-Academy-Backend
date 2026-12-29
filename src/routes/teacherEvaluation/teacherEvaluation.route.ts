import express from "express";
import { UserRole } from "@prisma/client";
import authMiddleware from "../../middlewares/auth.middleware";
import {
  STAFF_ROLES,
  createTeacherEvaluation,
  getAssessmentAnalytics,
  getMonthlyAssessment,
  getTeacherEvaluationById,
  getTeacherEvaluations,
  updateTeacherEvaluation,
} from "../../controllers/teacherEvaluation/teacherEvaluation.controller";
import {
  createEvaluationQuestion,
  createEvaluationSection,
  deleteEvaluationQuestion,
  deleteEvaluationSection,
  getEvaluationQuestions,
  updateEvaluationQuestion,
  updateEvaluationSection,
} from "../../controllers/teacherEvaluation/evaluationQuestion.controller";
import { getEvaluationClassOptions } from "../../controllers/teacherEvaluation/evaluationClass";

const router = express.Router();

// staff see every teacher's evaluations, a teacher only their own
const VIEW_ROLES: UserRole[] = [...STAFF_ROLES, UserRole.TEACHER];

// the questions: read by the form, managed by staff
router.get("/questions", authMiddleware(STAFF_ROLES), getEvaluationQuestions);
router.post("/sections", authMiddleware(STAFF_ROLES), createEvaluationSection);
router.patch(
  "/sections/:id",
  authMiddleware(STAFF_ROLES),
  updateEvaluationSection,
);
router.delete(
  "/sections/:id",
  authMiddleware(STAFF_ROLES),
  deleteEvaluationSection,
);
router.post(
  "/questions",
  authMiddleware(STAFF_ROLES),
  createEvaluationQuestion,
);
router.patch(
  "/questions/:id",
  authMiddleware(STAFF_ROLES),
  updateEvaluationQuestion,
);
router.delete(
  "/questions/:id",
  authMiddleware(STAFF_ROLES),
  deleteEvaluationQuestion,
);

// the subjects, courses and Mushaf an evaluation can be for
router.get(
  "/class-options",
  authMiddleware(STAFF_ROLES),
  getEvaluationClassOptions,
);

router.get(
  "/monthly-assessment",
  authMiddleware(VIEW_ROLES),
  getMonthlyAssessment,
);

router.get(
  "/assessment-analytics",
  authMiddleware(VIEW_ROLES),
  getAssessmentAnalytics,
);

// the evaluations
router.get("/", authMiddleware(VIEW_ROLES), getTeacherEvaluations);
router.get("/:id", authMiddleware(VIEW_ROLES), getTeacherEvaluationById);
router.post("/", authMiddleware(STAFF_ROLES), createTeacherEvaluation);
router.patch("/:id", authMiddleware(STAFF_ROLES), updateTeacherEvaluation);

export default router;
