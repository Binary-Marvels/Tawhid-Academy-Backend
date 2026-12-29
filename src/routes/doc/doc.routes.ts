import express from 'express';
import authMiddleware from '../../middlewares/auth.middleware';
import { UserRole } from '@prisma/client';
import { addDocs, deleteDoc } from '../../controllers/doc/doc.controller';
import upload from '../../services/multer/multer.service';

const router = express.Router();

router.post(
  '/add/:username',
  authMiddleware([UserRole.ADMIN]),
  upload.array('file'),
  addDocs
);

router.delete('/', authMiddleware([UserRole.ADMIN]), deleteDoc);

export default router;
