import express from "express";
import authMiddleware from "../../middlewares/auth.middleware";
import { UserRole } from "@prisma/client";
import {
  deleteSlotByStuId,
  updateSlot,
  getInvalidDateSlot,
  getAttendance,
  getAttendanceStats,
} from "../../controllers/slot/slot.controller";
import { getSlotsWithRRule } from "../../controllers/slot/rRule-slot";
import { upcommingSessions } from "../../controllers/slot/upcoming.controller";
import { bulkSlots } from "../../controllers/slot/bulk-slot";
import {
  getUnPaidSlots,
  getUnViewedSlotsOrWarnings,
  makeViewUnPaidSlot,
} from "../../controllers/slot/unpaid-slot.controller";
import { deleteSlot } from "../../controllers/slot/delete-slot.controller";
import {
  getSlotById,
  getSlots,
} from "../../controllers/slot/get-slots.controller";
import { createSlot } from "../../controllers/slot/create-slot";
import { getStudentNoShowSlots } from "../../controllers/slot/sns.slots";
import { getSlotForCalendar } from "../../controllers/slot/get-slot-by-id";

const router = express.Router();

router.get(
  "/getSlotForCalendar",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.STUDENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  getSlotForCalendar,
);

router.get("/rRule-date", getSlotsWithRRule);
router.get("/invalid-date-slots", getInvalidDateSlot);
router.get(
  "/upcoming/:userId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.MAIN_SCHEDULER,
    UserRole.HR,
    UserRole.TEACHER,
    UserRole.LMS_MANAGER,
  ]),
  upcommingSessions,
);
router.get(
  "/student-no-show/:userId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.MAIN_SCHEDULER,
    UserRole.HR,
    UserRole.TEACHER,
    UserRole.LMS_MANAGER,
  ]),
  getStudentNoShowSlots,
);

router.delete(
  "/student-slot-delete",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.MAIN_SCHEDULER,
    UserRole.HR,
  ]),
  deleteSlotByStuId,
);
router.post(
  "/",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.AGENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  createSlot,
);

router.get(
  "/attendance",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.STUDENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  getAttendance,
);

router.get(
  "/attendance-stats",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.STUDENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  getAttendanceStats,
);

router.get(
  "/:userId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.TEACHER,
    UserRole.STUDENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  getSlots,
);

router.get(
  "/slot-by-id/:slotId",
  authMiddleware([UserRole.ADMIN, UserRole.TEACHER, UserRole.LMS_MANAGER]),
  getSlotById,
);

router.delete(
  "/:slotId",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.HR,
    UserRole.MAIN_SCHEDULER,
    UserRole.SCHEDULER,
    UserRole.AGENT,
  ]),
  deleteSlot,
);

router.patch(
  "/",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  updateSlot,
);

router.patch(
  "/bulk-slot",
  authMiddleware([
    UserRole.ADMIN,
    UserRole.SCHEDULER,
    UserRole.AGENT,
    UserRole.MAIN_SCHEDULER,
    UserRole.HR,
  ]),
  bulkSlots,
);

router.get(
  "/unpaid-or-warnings/unviewed",
  authMiddleware([UserRole.TEACHER, UserRole.LMS_MANAGER]),
  getUnViewedSlotsOrWarnings,
);

router.get(
  "/unpaid/all",
  authMiddleware([
    UserRole.TEACHER,
    UserRole.ADMIN,
    UserRole.HR,
    UserRole.LMS_MANAGER,
  ]),
  getUnPaidSlots,
);
//

router.patch(
  "/unpaid/:unpaidSlotId",
  authMiddleware([UserRole.TEACHER]),
  makeViewUnPaidSlot,
);
export default router;
