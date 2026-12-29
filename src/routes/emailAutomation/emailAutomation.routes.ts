import express from 'express';
import authMiddleware from '../../middlewares/auth.middleware';
import { UserRole } from '@prisma/client';
import {
  globalEvent,
  unsubscribeUserEmail,
} from '../../controllers/mail/mail.controller';

const router = express.Router();

router.post('/', authMiddleware([UserRole.ADMIN]), globalEvent);
router.post('/unsubscribe', unsubscribeUserEmail);

export default router;
