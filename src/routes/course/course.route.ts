import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import {
  addCourse,
  addDocCourse,
  deletedCourse,
  getCourse,
  getCourseById,
  getFilteredCourses,
  getNextCourse,
  getSlotCourse,
  getStudentCourse,
  getTopCourses,
  updateCourse,
  getCourseUnitsWithLessons,
  getCourseEnrollments,
} from "../../controllers/course/course.controller";
import upload from "../../services/multer/multer.service";

const router = express.Router();

router.get(
  "/",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.AGENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.STUDENT,
    UserRole.HR,
  ]),
  getCourse,
);

router.get(
  "/flowis",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.AGENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.STUDENT,
    UserRole.HR,
  ]),
  getFilteredCourses,
);

router.get(
  "/unit-lesson",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.TEACHER,
    UserRole.AGENT,
    UserRole.LMS_MANAGER,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.STUDENT,
    UserRole.HR,
  ]),
  getCourseUnitsWithLessons,
);

router.get(
  "/slots",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.AGENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.STUDENT,
    UserRole.HR,
  ]),
  getSlotCourse,
);

router.get(
  "/enroll-student",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER, UserRole.TEACHER]),
  getStudentCourse,
);

router.get(
  "/topCourses",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  getTopCourses,
);

router.get(
  "/:courseId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  getCourseById,
);

router.get(
  "/next-course/:courseId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.HR,
  ]),
  getNextCourse,
);

router.post(
  "/",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.fields([{ name: "illustration", maxCount: 1 }, { name: "document" }]),
  addCourse,
);

router.patch(
  "/:courseId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  updateCourse,
);

router.delete(
  "/:courseId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  deletedCourse,
);

router.post(
  "/doc/:courseId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.fields([{ name: "document" }]),
  addDocCourse,
);

router.get(
  "/:courseId/enrollments",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  getCourseEnrollments,
);

export default router;
