import express from 'express';
import authMiddleware from '../../middlewares/auth.middleware';
import { UserRole } from '@prisma/client';
import {
  availableUsersForMultiSlots,
  getSlotsByTeacherId,
  shiftSlots,
} from '../../controllers/transfer/transfer.controller';

const router = express.Router();

router.get(
  '/get-slots',
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.HR,
    UserRole.SCHEDULER,
  ]),
  getSlotsByTeacherId
);

router.patch(
  '/shift-slots',
  authMiddleware([
    UserRole.ADMIN,
    UserRole.HR,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.AGENT,
  ]),
  shiftSlots
);

router.get(
  '/available-users',
  authMiddleware([
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.HR,
  ]),
  availableUsersForMultiSlots
);

export default router;
