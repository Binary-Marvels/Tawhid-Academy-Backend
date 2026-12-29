import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import upload from "../../services/multer/multer.service";
import {
  addDocLesson,
  addLesson,
  completeLesson,
  deleteLesson,
  getCompletedLessons,
  getLesson,
  getLessonById,
  getLessonQuizAttempt,
  getNextLesson,
  getPreviousLesson,
  startLesson,
  updateCompletedSlides,
  updateLesson,
} from "../../controllers/lesson/lesson.controller";

const router = express.Router();

router.post(
  "/",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.fields([
    { name: "illustration", maxCount: 1 },
    { name: "slides", maxCount: 1 },
    { name: "lessonVideo", maxCount: 1 },
    { name: "document" },
    { name: "studentNotes" },
  ]),
  addLesson,
);

router.get(
  "/attempt-completed",
  authMiddleware([UserRole.TEACHER]),
  getCompletedLessons,
);

router.get(
  "/",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  getLesson,
);

router.get(
  "/quiz-attempt",
  authMiddleware([UserRole.TEACHER]),
  getLessonQuizAttempt,
);
router.get(
  "/previous-lesson",
  authMiddleware([UserRole.TEACHER]),
  getPreviousLesson,
);

router.get("/next-lesson", authMiddleware([UserRole.TEACHER]), getNextLesson);

router.get(
  "/:lessonId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  getLessonById,
);

router.patch(
  "/:lessonId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  updateLesson,
);

router.patch(
  "/complete-lesson/:lessonId",
  authMiddleware([UserRole.TEACHER]),
  completeLesson,
);

router.post(
  "/doc/:lessonId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.fields([
    { name: "document" },
    { name: "studentNotes" },
    { name: "slides" },
    { name: "illustration", maxCount: 1 },
    { name: "lessonVideo", maxCount: 1 },
  ]),
  addDocLesson,
);

router.post("/start-lesson", authMiddleware([UserRole.TEACHER]), startLesson);
router.patch(
  "/attempt/:id",
  authMiddleware([UserRole.TEACHER]),
  updateCompletedSlides,
);

router.delete(
  "/:lessonId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  deleteLesson,
);

export default router;
