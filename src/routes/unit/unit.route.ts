import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import upload from "../../services/multer/multer.service";
import {
  addDocUnit,
  addUnit,
  deleteUnit,
  getStudentUnit,
  getUnitById,
  getUnits,
  updateUnit,
} from "../../controllers/unit/unit.controller";

const router = express.Router();

router.post(
  "/",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.fields([{ name: "illustration", maxCount: 1 }, { name: "document" }]),
  addUnit,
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
  getUnits,
);

router.get(
  "/enroll-student",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER, UserRole.TEACHER]),
  getStudentUnit,
);

router.get(
  "/:unitId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.STUDENT,
  ]),
  getUnitById,
);

router.patch(
  "/:unitId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  updateUnit,
);

router.delete(
  "/:unitId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  deleteUnit,
);

router.post(
  "/doc/:unitId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.fields([{ name: "document" }]),
  addDocUnit,
);
export default router;
