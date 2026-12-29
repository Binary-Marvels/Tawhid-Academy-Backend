import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import {
  createRatingQuestions,
  createStudentRating,
  createSystemRating,
  deleteRatingQuestion,
  getAllRatings,
  getApprovedRatings,
  getRatingQuestions,
  getStudentRatingById,
  getStudentRatings,
  getSystemRatings,
  getTeacherRatingReview,
  getTeacherRatings,
  updateRatingQuestion,
  updateRatingStatus,
} from "../../controllers/rating/rating.controller";

const router = express.Router();

router.get(
  "/",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.TEACHER,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  getStudentRatings,
);

router.get(
  "/all",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.HR,
    UserRole.LMS_MANAGER,
    UserRole.STUDENT,
  ]),
  getAllRatings,
);

router.get(
  "/approved",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getApprovedRatings,
);

router.get(
  "/teacher-ratings/:teacherId",
  authMiddleware([
    UserRole.TEACHER,
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.HR,
  ]),
  getTeacherRatings,
);

router.get(
  "/teacher-rating-review/:teacherId",
  authMiddleware([
    UserRole.TEACHER,
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.HR,
  ]),
  getTeacherRatingReview,
);

router.get(
  "/detail/:id",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.TEACHER,
    UserRole.LMS_MANAGER,
    UserRole.HR,
  ]),
  getStudentRatingById,
);

router.post(
  "/question",
  authMiddleware([UserRole.ADMIN]),
  createRatingQuestions,
);

router.patch(
  "/question/:id",
  authMiddleware([UserRole.ADMIN]),
  updateRatingQuestion,
);

router.get(
  "/questions",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.STUDENT,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
  ]),
  getRatingQuestions,
);

router.delete(
  "/question/:id",
  authMiddleware([UserRole.ADMIN]),
  deleteRatingQuestion,
);

router.post("/submit", authMiddleware([UserRole.STUDENT]), createStudentRating);

router.post(
  "/system",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.STUDENT,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.MAIN_SCHEDULER,
  ]),
  createSystemRating,
);

router.post(
  "/update-status/:ratingId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  updateRatingStatus,
);

router.get("/system", authMiddleware([UserRole.ADMIN]), getSystemRatings);

export default router;
