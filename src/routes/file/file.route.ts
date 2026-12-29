import { UserRole } from "@prisma/client";
import {
  fileUpdate,
  fileDelete,
  downloadfile,
  fileCreate,
} from "../../controllers/file/file.controller";
import authMiddleware from "../../middlewares/auth.middleware";
import upload from "../../services/multer/multer.service";

const router = require("express").Router();

router.post(
  "/add",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.single("file"),
  fileCreate
);

router.patch(
  "/:fileId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  upload.single("file"),
  fileUpdate
);

router.delete(
  "/:fileId",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER]),
  fileDelete
);

router.get(
  "/:fileId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.STUDENT,
    UserRole.TEACHER,
    UserRole.LMS_MANAGER,
  ]),
  downloadfile
);

export default router;
