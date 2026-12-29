import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import {
  addReferFriend,
  deletedReferFriend,
  contactedStudent,
  getReferedStudents,
  getReferFriend,
  getReferFriendById,
  rejectStudent,
  updateReferFriend,
  viewedAllReferals,
  getReferedStudent,
  rejectReferredStudentasync,
  convertReferredStudent,
} from "../../controllers/referFriend/referFriend.controller";

const router = express.Router();

router.post("/", addReferFriend);

router.patch(
  "/viewed",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.STUDENT,
    UserRole.TEACHER,
  ]),
  viewedAllReferals,
);

router.patch(
  "/:referId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.STUDENT,
    UserRole.TEACHER,
  ]),
  updateReferFriend,
);

router.delete(
  "/:referId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.STUDENT,
    UserRole.TEACHER,
  ]),
  deletedReferFriend,
);

router.get(
  "/",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.STUDENT,
    UserRole.TEACHER,
  ]),
  getReferFriend,
);

router.get(
  "/refered-students",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.STUDENT,
    UserRole.TEACHER,
  ]),
  getReferedStudents,
);

router.get(
  "/refered-students/contact/:studentId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.STUDENT,
    UserRole.TEACHER,
  ]),
  contactedStudent,
);

router.get(
  "/refered-students/reject/:studentId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.STUDENT,
    UserRole.TEACHER,
  ]),
  rejectStudent,
);

router.patch(
  "/refered-students/reject/:referId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.STUDENT,
    UserRole.TEACHER,
  ]),
  rejectReferredStudentasync,
);

router.patch(
  "/refered-students/convert/:referId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.STUDENT,
    UserRole.TEACHER,
  ]),
  convertReferredStudent,
);

router.get(
  "/refered-students/:studentId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.STUDENT,
    UserRole.TEACHER,
  ]),
  getReferedStudent,
);

router.get(
  "/:referId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.STUDENT,
    UserRole.TEACHER,
  ]),
  getReferFriendById,
);

export default router;
