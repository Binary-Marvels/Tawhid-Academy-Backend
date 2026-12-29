import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import {
  getEmailLogs,
  getEmailLogsForGraph,
} from "../../controllers/emailLogs/emailLogs.controller";

const router = express.Router();
router.get("/", authMiddleware([UserRole.ADMIN, UserRole.AGENT]), getEmailLogs);
router.get("/graph", authMiddleware([UserRole.ADMIN]), getEmailLogsForGraph);

export default router;
