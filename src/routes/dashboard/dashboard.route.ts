import express from 'express';
import authMiddleware from '../../middlewares/auth.middleware';
import { UserRole } from '@prisma/client';
import {
  dashboardFilters,
  getCompleteSlots,
  getDashboardStatus,
} from '../../controllers/dashboard/dashboard.controller';

const router = express.Router();

router.get(
  '/complete',
  authMiddleware([
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.STUDENT,
    UserRole.TEACHER,
    UserRole.HR,
  ]),
  getCompleteSlots
);

router.get(
  '/filters',
  authMiddleware([
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.STUDENT,
    UserRole.HR,
    UserRole.TEACHER,
  ]),
  dashboardFilters
);
router.get(
  '/status',
  authMiddleware([
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.STUDENT,
    UserRole.HR,
    UserRole.TEACHER,
    UserRole.LMS_MANAGER,
  ]),
  getDashboardStatus
);

export default router;
