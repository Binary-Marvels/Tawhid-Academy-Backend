import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import {
  addQuestionQuiz,
  createQuiz,
  deleteQuestionById,
  deleteQuiz,
  getQuestionById,
  getQuizAttemp,
  getQuizByAttemptId,
  getQuizById,
  getQuizzes,
  updateQuestionById,
  updateQuiz,
} from "../../controllers/quiz/quiz.controller";
import upload from "../../services/multer/multer.service";
import {
  getAllAlreadyCheckedQuizRequests,
  getAllAttemptedQuizRequests,
  getAllCheckQuizRequests,
  getQuizStats,
} from "../../controllers/quiz-request/quiz-request.controller";

const router = express.Router();

router.post(
  "/",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.fields([
    { name: "questionImage" },
    { name: "optionOneImg" },
    { name: "optionTwoImg" },
    { name: "optionThreeImg" },
    { name: "correctOptionImg" },
    { name: "quizImage" },
  ]),
  createQuiz,
);

router.patch(
  "/:quizId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  updateQuiz,
);

router.post(
  "/:quizId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.fields([
    { name: "questionImage" },
    { name: "optionOneImg" },
    { name: "optionTwoImg" },
    { name: "optionThreeImg" },
    { name: "correctOptionImg" },
  ]),
  addQuestionQuiz,
);

router.get(
  "/",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER, UserRole.AGENT, UserRole.TEACHER]),
  getQuizzes,
);

router.get(
  "/get/check-requests",
  authMiddleware([
    UserRole.TEACHER,
    UserRole.ADMIN,
    UserRole.HR,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
  ]),
  getAllCheckQuizRequests,
);

router.get(
  "/get/already-checked-requests",
  authMiddleware([
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
    UserRole.ADMIN,
    UserRole.HR,
  ]),
  getAllAlreadyCheckedQuizRequests,
);

router.get(
  "/get/all-attempted-quizzes",
  authMiddleware([
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
    UserRole.ADMIN,
    UserRole.HR,
  ]),
  getAllAttemptedQuizRequests,
);

router.get(
  "/get/stats",
  authMiddleware([
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
    UserRole.ADMIN,
    UserRole.HR,
  ]),
  getQuizStats,
);

router.get("/quiz-attemp", authMiddleware([UserRole.TEACHER]), getQuizAttemp);

router.get(
  "/quiz-attempt-by-id/:quizAttemptId",
  authMiddleware([UserRole.TEACHER]),
  getQuizByAttemptId,
);

router.get(
  "/:quizId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER, UserRole.AGENT, UserRole.TEACHER]),
  getQuizById,
);

router.get(
  "/question/:questionId",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.TEACHER]),
  getQuestionById,
);

router.patch(
  "/question/:questionId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.fields([
    { name: "questionImage" },
    { name: "optionOneImg" },
    { name: "optionTwoImg" },
    { name: "optionThreeImg" },
    { name: "correctOptionImg" },
  ]),
  updateQuestionById,
);

router.delete(
  "/question/:questionId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),

  deleteQuestionById,
);

router.delete(
  "/:quizId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  deleteQuiz,
);

export default router;
