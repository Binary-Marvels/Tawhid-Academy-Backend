import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import upload from "../../services/multer/multer.service";
import {
  activityAccountStats,
  activityByLessonId,
  activityByStudentId,
  activityByTeacherId,
  activityComplete,
  activityRetake,
  activityStart,
  addActivity,
  deletedActivity,
  getActivities,
  getActivityById,
  recentlyCompletedActivities,
  updateActivity,
} from "../../controllers/activity/activity.controller";

const router = express.Router();

router.post(
  "/",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.fields([{ name: "illustration", maxCount: 1 }]),
  addActivity,
);

router.patch(
  "/:activityId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  updateActivity,
);

router.delete(
  "/:activityId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  deletedActivity,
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
  getActivities,
);

router.get(
  "/by-student/:studentId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  activityByStudentId,
);

router.get(
  "/recently-completed",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  recentlyCompletedActivities,
);

router.get(
  "/activity-stats",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  activityAccountStats,
);

router.get(
  "/by-teacher/:teacherId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  activityByTeacherId,
);

router.get(
  "/by-lesson/:lessonId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  activityByLessonId,
);

router.get(
  "/:activityId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  getActivityById,
);

router.post(
  "/start/:activityId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  activityStart,
);

router.post(
  "/complete/:attemptId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  activityComplete,
);

router.post(
  "/retake/:attemptId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  activityRetake,
);

export default router;
