import { UserRole } from '@prisma/client';
import express from 'express';
import authMiddleware from '../../middlewares/auth.middleware';
import {
  getNotifications,
  getUneenNotificationscount,
  getUpdatesNotifications,
  readAllNotification,
} from '../../controllers/notification/notification.controller';

const router = express.Router();

router.get(
  '/',
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.HR,
    UserRole.STUDENT,
    UserRole.TEACHER,
  ]),
  getNotifications
);

router.get(
  '/update',
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.HR,
    UserRole.STUDENT,
    UserRole.TEACHER,
  ]),
  getUpdatesNotifications
);

router.get(
  '/unseen-notifications-count',
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.HR,
    UserRole.STUDENT,
    UserRole.TEACHER,
  ]),
  getUneenNotificationscount
);
router.get(
  '/read-all-notification',
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.HR,
    UserRole.STUDENT,
    UserRole.TEACHER,
  ]),
  readAllNotification
);

export default router;
