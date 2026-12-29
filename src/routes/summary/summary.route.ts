import { UserRole } from '@prisma/client';
import express from 'express';
import authMiddleware from '../../middlewares/auth.middleware';
import { getSummary } from '../../controllers/summary/summary.controller';

const router = express.Router();

router.get(
  '/',
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.TEACHER,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  getSummary
);

export default router;
