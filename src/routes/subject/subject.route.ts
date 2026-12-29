import express from "express";
import {
  createSubject,
  deleteSubjectById,
  getSubjectbyId,
  getSubjects,
  updateSubjectById,
} from "../../controllers/subject/subject.controller";
import upload from "../../services/multer/multer.service";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";

const router = express.Router();

router.post(
  "/",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.single("illustration"),
  createSubject,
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
  getSubjects,
);

router.get(
  "/:subjectId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  getSubjectbyId,
);

router.patch(
  "/:subjectId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  updateSubjectById,
);

router.delete(
  "/:subjectId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  deleteSubjectById,
);

export default router;
