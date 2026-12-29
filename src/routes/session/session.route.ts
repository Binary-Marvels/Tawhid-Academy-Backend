import express from 'express';
import authMiddleware from '../../middlewares/auth.middleware';
import { UserRole } from '@prisma/client';
import {
  createSessionNote,
  deleteSessionNote,
  editSessionNote,
  getSessionNoteById,
  getSessionNotes,
} from '../../controllers/session/session-notes.controller';
import { demoSessionComplete, startSession } from '../../controllers/session/session.controller';

const router = express.Router();

router.post('/start', authMiddleware([UserRole.TEACHER]), startSession);
router.patch('/demo-complete', authMiddleware([UserRole.TEACHER]), demoSessionComplete);
router.post('/notes', authMiddleware([UserRole.TEACHER]), createSessionNote);
router.get('/notes', authMiddleware([UserRole.TEACHER]), getSessionNotes);
router.get(
  '/notes/:id',
  authMiddleware([UserRole.TEACHER]),
  getSessionNoteById
);
router.delete(
  '/notes/:noteId',
  authMiddleware([UserRole.TEACHER]),
  deleteSessionNote
);
router.patch('/notes/:id', authMiddleware([UserRole.TEACHER]), editSessionNote);
export default router;
