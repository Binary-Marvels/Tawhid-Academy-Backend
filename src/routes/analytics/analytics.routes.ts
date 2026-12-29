import express from 'express';
import authMiddleware from '../../middlewares/auth.middleware';
import { UserRole } from '@prisma/client';
import {
  activeUser,
  completeRCD,
  otherStatusSlots,
  getSalaryGraph,
  demoGraph,
  userRoles,
} from '../../controllers/analytics/analytics.controllers';

const router = express.Router();

router.get(
  '/active-users',
  authMiddleware([UserRole.ADMIN, UserRole.MAIN_SCHEDULER]),
  activeUser
);
router.get(
  '/teacher-salaries-graph',
  authMiddleware([UserRole.ADMIN, UserRole.MAIN_SCHEDULER]),
  getSalaryGraph
);

router.get(
  '/complete-rcd',
  authMiddleware([UserRole.ADMIN, UserRole.MAIN_SCHEDULER]),
  completeRCD
);

router.get(
  '/other-status-slots',
  authMiddleware([UserRole.ADMIN, UserRole.MAIN_SCHEDULER]),
  otherStatusSlots
);
router.get(
  '/demo-status',
  authMiddleware([UserRole.ADMIN, UserRole.MAIN_SCHEDULER]),
  demoGraph
);
router.get(
  '/user-roles',
  authMiddleware([UserRole.ADMIN, UserRole.MAIN_SCHEDULER]),
  userRoles
);

export default router;
