import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import {
  getSalaryReports,
  getTeacherStats,
  downloadSalaryReports,
  teacherStatsCsv,
  demoReport,
  teacherPerformance,
  demoReportCsv,
} from "../../controllers/report/report.controller";

const router = express.Router();

router.get(
  "/",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.HR,
    UserRole.TEACHER,
    UserRole.LMS_MANAGER,
  ]),
  getSalaryReports
);
router.get(
  "/download",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.HR,
    UserRole.TEACHER,
    UserRole.LMS_MANAGER,
  ]),
  downloadSalaryReports
);

router.get(
  "/stats",
  authMiddleware([UserRole.ADMIN, UserRole.HR, UserRole.LMS_MANAGER]),
  getTeacherStats
);

router.get(
  "/download/stats",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.HR,
    UserRole.TEACHER,
    UserRole.LMS_MANAGER,
  ]),
  teacherStatsCsv
);

router.get(
  "/demoReport",
  authMiddleware([UserRole.ADMIN, UserRole.HR, UserRole.LMS_MANAGER]),
  demoReport
);
router.get(
  "/download/demoReport",
  authMiddleware([UserRole.ADMIN, UserRole.HR, UserRole.LMS_MANAGER]),
  demoReportCsv
);

router.get(
  "/teacher-performance",
  authMiddleware([UserRole.ADMIN, UserRole.HR, UserRole.LMS_MANAGER]),
  teacherPerformance
);

export default router;
