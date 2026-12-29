import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import {
  getTeachers,
  getTopTeachers,
  teacherDetail,
} from "../../controllers/teacher/teacher.controller";

const router = express.Router();

router.get(
  "/",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  getTeachers,
);
router.get(
  "/topTeachers",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  getTopTeachers,
);
router.get(
  "/profile/:userId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.MAIN_SCHEDULER,
    UserRole.HR,
    UserRole.TEACHER,
    UserRole.LMS_MANAGER,
    UserRole.STUDENT,
    UserRole.AGENT,
  ]),
  teacherDetail,
);

export default router;
