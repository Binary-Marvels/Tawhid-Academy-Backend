import express from "express";
import { UserRole } from "@prisma/client";
import authMiddleware from "../../middlewares/auth.middleware";
import {
  BONUS_STAFF_ROLES,
  getRetentionBonuses,
  getRetentionOverview,
  getRetentionRules,
  getRetentionTeachers,
  refreshRetentionRates,
  saveRetentionRates,
  runRetentionSync,
  saveRetentionRules,
  updateRetentionBonuses,
} from "../../controllers/retentionBonus/retentionBonus.controller";

const router = express.Router();

// a teacher sees their own page, staff any teacher's
router.get(
  "/overview",
  authMiddleware([...BONUS_STAFF_ROLES, UserRole.TEACHER]),
  getRetentionOverview,
);

router.get("/teachers", authMiddleware(BONUS_STAFF_ROLES), getRetentionTeachers);
router.get("/bonuses", authMiddleware(BONUS_STAFF_ROLES), getRetentionBonuses);
router.patch("/bonuses", authMiddleware(BONUS_STAFF_ROLES), updateRetentionBonuses);
router.get("/rules", authMiddleware(BONUS_STAFF_ROLES), getRetentionRules);
router.put("/rules", authMiddleware([UserRole.ADMIN]), saveRetentionRules);
router.post("/sync", authMiddleware(BONUS_STAFF_ROLES), runRetentionSync);
router.put("/rates", authMiddleware([UserRole.ADMIN]), saveRetentionRates);
router.post("/rates/refresh", authMiddleware([UserRole.ADMIN]), refreshRetentionRates);

export default router;
