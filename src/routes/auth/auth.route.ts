import express from "express";
import {
  createUserValidationRules,
  loginUserValidationRules,
  userNameValidationRules,
} from "../../middlewares/validations/auth.rules";
import { validate } from "../../middlewares/validations/validation";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import {
  changePassword,
  createProfile,
  createUser,
  deleteAssignedCourses,
  login,
  profileDp,
  updateProfile,
  usernameSuggestion,
  verifyLoginEmail,
} from "../../controllers/auth/auth.controller";
import upload from "../../services/multer/multer.service";

const router = express.Router();

router.post(
  "/username-suggestions",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.AGENT,
    UserRole.HR,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
  ]),
  userNameValidationRules,
  validate,
  usernameSuggestion,
);

router.post(
  "/signup",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.AGENT,
    UserRole.HR,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
  ]),
  upload.fields([{ name: "file", maxCount: 1 }, { name: "files" }]),

  createUserValidationRules,
  validate,
  createUser,
);

router.post(
  "/dp/:id",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.HR,
  ]),
  upload.single("file"),
  profileDp,
);

router.post("/login", loginUserValidationRules, validate, login);

router.post(
  "/update-profile",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.HR,
    UserRole.AGENT,
  ]),
  updateProfile,
);

router.post(
  "/delete-assigned-courses",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.HR,
    UserRole.AGENT,
  ]),
  deleteAssignedCourses,
);

router.post(
  "/profile/:username",
  authMiddleware([UserRole.ADMIN]),
  upload.array("file"),
  createProfile,
);

router.post(
  "/reset-password/user/:id",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.HR,
  ]),
  changePassword,
);

router.get(
  "/email-verification",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.HR,
    UserRole.AGENT,
    UserRole.LMS_MANAGER,
  ]),
  verifyLoginEmail,
);

export default router;
