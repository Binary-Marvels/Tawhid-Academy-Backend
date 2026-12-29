import express from "express";
import {
  // availableUsersTransformed,
  deleteUser,
  getMainScheduler,
  getSchedulers,
  getTeachers,
  getUserById,
  getUsers,
  me,
  getStudents,
  getStudentsByTeacherId,
  actionPerformerUser,
  userArchived,
  getAllTeachersCount,
  getCreators,
  getUserEnrollmentById,
} from "../../controllers/user/user.controller";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import db from "../../db";
import { availableUsersTransformed } from "../../controllers/user/user.available";

const router = express.Router();

router.get(
  "/action-performer",
  authMiddleware([UserRole.ADMIN]),
  actionPerformerUser,
);

router.patch(
  "/archived-status/:userId",
  authMiddleware([UserRole.ADMIN, UserRole.HR]),
  userArchived,
);

router.get(
  "/students-by-teacher/:teacherId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.AGENT,
  ]),
  getStudentsByTeacherId,
);

router.get(
  "/me",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.STUDENT,
    UserRole.TEACHER,
    UserRole.SCHEDULER,
    UserRole.MAIN_SCHEDULER,
    UserRole.AGENT,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  me,
);

router.get(
  "/students",
  authMiddleware([
    UserRole.ADMIN,
     UserRole.TEACHER,
    UserRole.SCHEDULER,
    UserRole.MAIN_SCHEDULER,
    UserRole.AGENT,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  getStudents,
);

router.get("/ms", (req, res) => {
  return res.status(200).json({
    data: db.user.findFirst({
      where: {
        role: UserRole.MAIN_SCHEDULER,
        deleted: false,
      },
      select: {
        MainScheduler: {
          select: {
            UserTimeInfo: true,
          },
        },
      },
    }),
  });
});

router.get(
  "/",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.HR,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.STUDENT,
    UserRole.TEACHER,
    UserRole.AGENT,
    UserRole.LMS_MANAGER,
  ]),
  getUsers,
);

router.get(
  "/creators",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.HR,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.STUDENT,
    UserRole.TEACHER,
    UserRole.AGENT,
    UserRole.LMS_MANAGER,
  ]),
  getCreators,
);

router.get(
  "/available-users",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  availableUsersTransformed,
);

router.get(
  "/main-scheduler",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.HR,
    UserRole.SCHEDULER,
    UserRole.MAIN_SCHEDULER,
  ]),
  getMainScheduler,
);

router.get(
  "/scheduler",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.HR,
    UserRole.SCHEDULER,
    UserRole.MAIN_SCHEDULER,
  ]),
  getSchedulers,
);

router.get(
  "/teachers",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.HR,
    UserRole.MAIN_SCHEDULER,
    UserRole.AGENT,
    UserRole.SCHEDULER,
    UserRole.LMS_MANAGER,
  ]),
  getTeachers,
);

router.get(
  "/total-teachers",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.HR,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.LMS_MANAGER,
  ]),
  getAllTeachersCount,
);

router.get(
  "/:userId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.HR,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.STUDENT,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.LMS_MANAGER,
  ]),
  getUserById,
);


router.get(
  "/enrollments/:userId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.HR,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.STUDENT,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.LMS_MANAGER,
  ]),
  getUserEnrollmentById,
);

router.delete(
  "/delete/:userId",
  authMiddleware([
    UserRole.ADMIN,
    // UserRole.AGENT,
    UserRole.MAIN_SCHEDULER,
    // UserRole.SCHEDULER,
    UserRole.HR,
  ]),
  deleteUser,
);

export default router;
