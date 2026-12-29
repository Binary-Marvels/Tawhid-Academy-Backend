import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import upload from "../../services/multer/multer.service";
import {
  addDemoCourse,
  addDemoCourseAssessment,
  addDocDemoCourse,
  AttemptAssessment,
  deleteDemoCourse,
  deleteDemoCourseAssessment,
  getAttemtedAssessmentById,
  getDemoCourseAssessmentById,
  getDemoCourseAssessments,
  getDemoCourseById,
  getDemoCourses,
  getSubmitedAssessments,
  getUnSubmitedAssessmentById,
  getUnSubmitedAssessments,
  updateDemoCourse,
  updateDemoCourseAssessment,
} from "../../controllers/demoCourse/demoCourse.controller";

const router = express.Router();

router.get(
  "/get-submited-assesment",
  authMiddleware([
    UserRole.TEACHER,
    UserRole.STUDENT,
    UserRole.LMS_MANAGER,
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.AGENT,
  ]),
  getSubmitedAssessments,
);
router.get(
  "/get-inprogress-assesment",
  authMiddleware([
    UserRole.TEACHER,
    UserRole.LMS_MANAGER,
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.AGENT,
  ]),
  getUnSubmitedAssessments,
);

router.get(
  "/get-inprogress-assesment/:assessmentAttemptId",
  authMiddleware([
    UserRole.TEACHER,
    UserRole.LMS_MANAGER,
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.AGENT,
  ]),
  getUnSubmitedAssessmentById,
);

router.get(
  "/assessment",
  authMiddleware([
    UserRole.TEACHER,
    UserRole.LMS_MANAGER,
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.AGENT,
  ]),
  getDemoCourseAssessments,
);

router.get(
  "/attempted-assessment/:id",
  authMiddleware([
    UserRole.TEACHER,
    UserRole.STUDENT,
    UserRole.LMS_MANAGER,
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.AGENT,
  ]),
  getAttemtedAssessmentById,
);

router.get(
  "/assessment/:id",
  authMiddleware([
    UserRole.TEACHER,
    UserRole.LMS_MANAGER,
    UserRole.ADMIN,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.AGENT,
  ]),
  getDemoCourseAssessmentById,
);

router.post(
  "/assessment",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER, UserRole.TEACHER]),
  addDemoCourseAssessment,
);

router.patch(
  "/assessment/:id",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER, UserRole.TEACHER]),
  updateDemoCourseAssessment,
);

router.delete(
  "/assessment/:id",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER, UserRole.TEACHER]),
  deleteDemoCourseAssessment,
);

router.get(
  "/",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.LMS_MANAGER,
    UserRole.TEACHER,
    UserRole.AGENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.STUDENT,
    UserRole.HR,
  ]),
  getDemoCourses,
);

router.get(
  "/:id",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER, UserRole.TEACHER]),
  getDemoCourseById,
);

router.post(
  "/",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER, UserRole.TEACHER]),
  upload.fields([
    { name: "illustration", maxCount: 1 },
    { name: "slides", maxCount: 1 },
    { name: "document" },
  ]),
  addDemoCourse,
);

router.patch(
  "/:id",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER, UserRole.TEACHER]),
  updateDemoCourse,
);

router.delete(
  "/:id",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER, UserRole.TEACHER]),
  deleteDemoCourse,
);

router.post(
  "/doc/:id",
  authMiddleware([UserRole.ADMIN, UserRole.LMS_MANAGER, UserRole.TEACHER]),
  upload.fields([{ name: "document" }, { name: "slides" }]),
  addDocDemoCourse,
);
router.post(
  "/attempt-assesment",
  authMiddleware([UserRole.TEACHER]),
  AttemptAssessment,
);
export default router;
