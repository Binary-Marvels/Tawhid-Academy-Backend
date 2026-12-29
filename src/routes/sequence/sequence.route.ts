import express from 'express';
import authMiddleware from '../../middlewares/auth.middleware';
import { UserRole } from '@prisma/client';
import {
  courseSequence,
  lessonQuizSequence,
  lessonSequence,
  unitQuizSequence,
  unitSequence,
} from '../../controllers/sequence/sequence.controller';

const router = express.Router();

router.post(
  '/course',
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  courseSequence
);
router.post(
  '/unit',
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  unitSequence
);
router.post(
  '/lesson',
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  lessonSequence
);
router.post(
  '/quiz-lesson',
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  lessonQuizSequence
);
router.post(
  '/quiz-unit',
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  unitQuizSequence
);

export default router;
