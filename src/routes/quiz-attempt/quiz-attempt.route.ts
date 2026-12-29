import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import {
  getQuizAttemptById,
  quizAttempt,
  updateQuizAttemptById,
} from "../../controllers/quiz-attempt/quiz-attempt.controller";

const router = express.Router();

router.post(
  "/",
  authMiddleware([UserRole.TEACHER, UserRole.ADMIN, UserRole.HR]),
  quizAttempt,
);

router.get(
  "/:id",
  authMiddleware([
    UserRole.TEACHER,
    UserRole.STUDENT,
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.HR,
  ]),
  getQuizAttemptById,
);

router.patch(
  "/:id",
  authMiddleware([UserRole.TEACHER, UserRole.ADMIN, UserRole.HR]),
  updateQuizAttemptById,
);

export default router;
