import express from 'express';
import authMiddleware from '../../middlewares/auth.middleware';
import { UserRole } from '@prisma/client';
import { getSlotHistory } from '../../controllers/slotHistory/slotHistory.controller';

const router = express.Router();

router.get(
  '/',
  authMiddleware([
    UserRole.ADMIN,
    UserRole.HR,
    UserRole.AGENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
  ]),
  getSlotHistory
);

export default router;
