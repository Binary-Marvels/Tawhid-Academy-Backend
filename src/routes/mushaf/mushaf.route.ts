import { Router } from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import {
  bookmarkVerse,
  deleteBookmarkVerse,
  getBookmarkVerses,
  getChapterAudio,
  getChapterProgress,
  getChapters,
  getJuzs,
  getMushaf,
  getPages,
  getVerseRecitations,
  getReciters,
  getStudentProgress,
  getTranslations,
  getVerseAudio,
  getVerses,
  verseAttempt,
  getTafsirs,
  getVerseTafsir,
  getChapterInfo,
  getChapterTafsir,
} from "../../controllers/mushaf/mushaf.controller";

const router = Router();

// students can read the quran content and their own progress / bookmarks (checked in the
// controllers); adding / removing bookmarks and recording verses stay with the staff

router.get(
  "/",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getMushaf,
);

router.get(
  "/chapters",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getChapters,
);

router.get(
  "/chapters/:id/audio",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getChapterAudio,
);

router.get(
  "/chapters/:id/info",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getChapterInfo,
);

router.get(
  "/juzs",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getJuzs,
);

router.get(
  "/pages",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getPages,
);

router.get(
  "/verses",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getVerses,
);

router.get(
  "/student-progress/:studentId",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getStudentProgress,
);

router.get(
  "/student-chapter-progress/:chapterId",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getChapterProgress,
);

router.post(
  "/verses/bookmark/:enrollmentId",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER]),
  bookmarkVerse,
);

router.get(
  "/verses/bookmark/:enrollmentId",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getBookmarkVerses,
);

router.delete(
  "/verses/bookmark/:bookmarkId",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER]),
  deleteBookmarkVerse,
);

router.get(
  "/verses/recitations",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getVerseRecitations,
);

router.get(
  "/verses/:verseKey/audio",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getVerseAudio,
);

router.post(
  "/verses/attempt/:verseKey",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER]),
  verseAttempt,
);

router.get(
  "/reciters",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getReciters,
);

router.get(
  "/translations",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getTranslations,
);

router.get(
  "/tafsirs",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getTafsirs,
);

router.get(
  "/tafsirs/:tafsirId/chapter/:chapterNumber",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getChapterTafsir,
);

router.get(
  "/tafsirs/:tafsirId/:verseKey",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getVerseTafsir,
);

export default router;
