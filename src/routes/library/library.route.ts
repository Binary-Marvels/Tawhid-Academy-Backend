import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import upload from "../../services/multer/multer.service";
import {
  addBook,
  completeReadingBook,
  deleteBook,
  getAllBooks,
  getBookById,
  getPopularAllBooks,
  getStudentBooks,
  saveBook,
  startReadingBook,
  unSaveBook,
  updateBook,
  updateReadingProgress,
} from "../../controllers/library/library.controller";

const router = express.Router();

router.get(
  "/book/popular",
  authMiddleware([UserRole.STUDENT, UserRole.ADMIN]),
  getPopularAllBooks,
);
router.post(
  "/",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.fields([
    { name: "image", maxCount: 1 },
    { name: "file", maxCount: 1 },
  ]),
  addBook,
);

router.get(
  "/books",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getAllBooks,
);

router.get(
  "/books/student",
  authMiddleware([UserRole.STUDENT]),
  getStudentBooks,
);

router.get(
  "/book/:id",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER, UserRole.STUDENT]),
  getBookById,
);

router.patch(
  "/book/:id",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.fields([
    { name: "image", maxCount: 1 },
    { name: "file", maxCount: 1 },
  ]),
  updateBook,
);

router.delete(
  "/book/:id",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  deleteBook,
);

router.post("/book/save/:bookId", authMiddleware([UserRole.STUDENT]), saveBook);

router.post(
  "/book/unsave/:bookId",
  authMiddleware([UserRole.STUDENT]),
  unSaveBook,
);

router.post(
  "/book/start-reading/:bookId",
  authMiddleware([UserRole.STUDENT]),
  startReadingBook,
);

router.post(
  "/book/complete-reading/:bookId",
  authMiddleware([UserRole.STUDENT]),
  completeReadingBook,
);

router.patch(
  "/book/progress/:bookId",
  authMiddleware([UserRole.STUDENT]),
  updateReadingProgress,
);

export default router;
