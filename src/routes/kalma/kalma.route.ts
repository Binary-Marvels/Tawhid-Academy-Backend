import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import upload from "../../services/multer/multer.service";
import {
  addKalma,
  deletedKalma,
  getKalmaById,
  getKalmas,
  getSessionKalmas,
  kalmaAccountStats,
  kalmaByStudentId,
  kalmaComplete,
  kalmaRetake,
  recentlyCompletedKalmas,
  updateKalma,
} from "../../controllers/kalma/kalma.controller";

const router = express.Router();

router.post(
  "/",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.fields([
    { name: "illustration", maxCount: 1 },
    { name: "audio", maxCount: 1 },
  ]),
  addKalma,
);

router.patch(
  "/:kalmaId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.fields([{ name: "audio", maxCount: 1 }]),
  updateKalma,
);

router.delete(
  "/:kalmaId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  deletedKalma,
);

router.get(
  "/",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  getKalmas,
);

router.get(
  "/session-kalmas",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  getSessionKalmas,
);
router.get(
  "/recently-completed",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  recentlyCompletedKalmas,
);
router.get(
  "/kalma-stats",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  kalmaAccountStats,
);
router.get(
  "/:kalmaId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  getKalmaById,
);

router.get(
  "/by-student/:studentId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  kalmaByStudentId,
);

router.post(
  "/complete",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  kalmaComplete,
);

router.post(
  "/retake",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  kalmaRetake,
);

export default router;
