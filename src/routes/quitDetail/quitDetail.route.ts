import express from 'express';
import authMiddleware from '../../middlewares/auth.middleware';
import { UserRole } from '@prisma/client';
import { quitDetailCreate } from '../../controllers/quitDetail/quitDetail.controller';

const router = express.Router();

router.post(
  '/',
  // authMiddleware([UserRole.ADMIN, UserRole.HR, UserRole.TEACHER]),
  quitDetailCreate
);

export default router;
