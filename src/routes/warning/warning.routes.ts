import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import {
  createWarning,
  deleteWarning,
  getWarnings,
  markAsViewed,
} from "../../controllers/warning/warning.controller";

const router = express.Router();

router.post(
  "/",
  authMiddleware([
    UserRole.LMS_MANAGER,
    UserRole.MAIN_SCHEDULER,
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.HR,
  ]),
  createWarning,
);

// -- show warning as unviewed is handled in unpaid slot controller "getUnViewedSlotsOrWarnings" --

router.patch(
  "/unview/:warningId",
  authMiddleware([UserRole.TEACHER]),
  markAsViewed,
);

router.get(
  "/all",
  authMiddleware([
    UserRole.MAIN_SCHEDULER,
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  getWarnings,
);

router.delete(
  "/:id/delete",
  authMiddleware([
    UserRole.MAIN_SCHEDULER,
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  deleteWarning,
);

export default router;
