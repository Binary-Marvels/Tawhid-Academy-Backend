import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import {
  getAssignedActiveStudents,
  getCourseDetails,
  getCourseStudents,
  getLessonDetails,
  getSlotStudents,
  getStudentCourses,
  getStudentsByLesson,
  getStudentsByTeacherCourse,
  getTopStudents,
  studentsByCountries,
  studentStats,
  upcommingSessionsStudent,
} from "../../controllers/students/students.controller";

const router = express.Router();

router.get(
  "/by-timezone",
  authMiddleware([UserRole.ADMIN, UserRole.MAIN_SCHEDULER]),
  studentsByCountries,
);

router.get(
  "/topStudents",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  getTopStudents,
);

router.get(
  "/slots",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.TEACHER,
    UserRole.SCHEDULER,
    UserRole.MAIN_SCHEDULER,
    UserRole.AGENT,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  getSlotStudents,
);

router.get(
  "/by-teacher-and-course",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.TEACHER,
    UserRole.SCHEDULER,
    UserRole.MAIN_SCHEDULER,
    UserRole.AGENT,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  getStudentsByTeacherCourse,
);

router.get(
  "/by-teacher-and-course-detail",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.TEACHER,
    UserRole.SCHEDULER,
    UserRole.MAIN_SCHEDULER,
    UserRole.AGENT,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  getCourseStudents,
);

router.get(
  "/assigned-active-student",
  authMiddleware([
    UserRole.TEACHER,
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.LMS_MANAGER,
    UserRole.SCHEDULER,
  ]),
  getAssignedActiveStudents,
);

router.get(
  "/by-lesson/:lessonId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.TEACHER,
    UserRole.SCHEDULER,
    UserRole.MAIN_SCHEDULER,
    UserRole.AGENT,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  getStudentsByLesson,
);

router.get(
  "/:userId/stats",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.STUDENT,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
  ]),
  studentStats,
);

router.get(
  "/upcoming-sessions/:userId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.STUDENT,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
  ]),
  upcommingSessionsStudent,
);

router.get(
  "/get-courses/:id",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.STUDENT,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
  ]),
  getStudentCourses,
);

router.get(
  "/course-detail",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.STUDENT,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
  ]),
  getCourseDetails,
);

router.get(
  "/lesson-detail",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.STUDENT,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
  ]),
  getLessonDetails,
);

export default router;
