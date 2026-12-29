import express from 'express';
import authMiddleware from '../../middlewares/auth.middleware';
import { UserRole } from '@prisma/client';
import {
  downloadLogsInJson,
  getLmsLogs,
  getLogs,
} from '../../controllers/logs/logs.controller';

const router = express.Router();

router.get('/', authMiddleware([UserRole.ADMIN]), getLogs);
router.get('/lms', authMiddleware([UserRole.ADMIN,UserRole.LMS_MANAGER]), getLmsLogs);
router.get('/download-json', downloadLogsInJson);

export default router;
