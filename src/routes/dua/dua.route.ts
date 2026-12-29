import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import upload from "../../services/multer/multer.service";
import {
  addDua,
  deletedDua,
  duaAccountStats,
  duaByStudentId,
  duaComplete,
  duaRetake,
  getDuaById,
  getDuas,
  getSessionDuas,
  recentlyCompletedDuas,
  updateDua,
} from "../../controllers/dua/dua.controller";

const router = express.Router();

router.post(
  "/",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.fields([
    { name: "illustration", maxCount: 1 },
    { name: "audio", maxCount: 1 },
  ]),
  addDua,
);

router.patch(
  "/:duaId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.fields([{ name: "audio", maxCount: 1 }]),
  updateDua,
);

router.delete(
  "/:duaId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  deletedDua,
);

router.get(
  "/",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  getDuas,
);
router.get(
  "/recently-completed",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  recentlyCompletedDuas,
);
router.get(
  "/dua-stats",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  duaAccountStats,
);

router.get(
  "/session-duas",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  getSessionDuas,
);

router.get(
  "/:duaId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  getDuaById,
);

router.get(
  "/by-student/:studentId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  duaByStudentId,
);

router.post(
  "/complete",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  duaComplete,
);

router.post(
  "/retake",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  duaRetake,
);

export default router;
