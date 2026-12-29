import { Request, Response } from "express";
import db from "../../db";
import { UserRole } from "@prisma/client";

const slotCourseUpdation = async (req: Request, res: Response) => {
  try {
    const slotId = req?.params?.slotId as any;
    const { newCourseId, newTeacherId } = req.body;
    if (!newCourseId) {
      return res.status(400).json({ message: "course id is required!" });
    }
    const isSlot = await db.slot.findUnique({
      where: { id: +slotId, deleted: false },
      include: { User: { select: { id: true, role: true, username: true } } },
    });
    const teacher = isSlot?.User.find(
      (user) => user?.role === UserRole.TEACHER,
    );
    const student = isSlot?.User.find(
      (user) => user?.role === UserRole.STUDENT,
    );
    const oldCourseId = isSlot?.courseId;
    if (oldCourseId && student && teacher) {
      const oldCourseEnrollment = await db.courseEnrollment.findFirst({
        where: {
          deleted: false,
          courseId: oldCourseId,
          Teacher: {
            deleted: false,
            User: { deleted: false, archived: false, id: teacher?.id },
          },
          Student: {
            deleted: false,
            User: { deleted: false, archived: false, id: student?.id },
          },
        },
      });
      if (!oldCourseEnrollment) {
        return res
          .status(400)
          .json({ message: "Course enrollment not found!" });
      } else if (oldCourseEnrollment?.isCompleted === false) {
        return res.status(400).json({
          message: "Complete the previous course before starting new course!",
        });
      }
      let teacherId = undefined;
      if (newTeacherId) {
        teacherId = +newTeacherId;
      } else {
        teacherId = teacher?.id;
      }
      // console.log({ teacherId, newCourseId, student: student?.id });
      const isCourseEnrollment = await db.courseEnrollment.findFirst({
        where: {
          deleted: false,
          courseId: newCourseId,
          Teacher: {
            deleted: false,
            User: { deleted: false, archived: false, id: teacherId },
          },
          Student: {
            deleted: false,
            User: { deleted: false, archived: false, id: student?.id },
          },
        },
      });
      if (!isCourseEnrollment) {
        return res.status(400).json({
          message: `Please enroll this student with the ${teacher.username}!`,
        });
      }
    } else {
      return res.status(400).json({ message: "Requird data not found!" });
    }

    // console.log({ isSlot });
    return res.status(400).json({ message: "Requird data not found!" });
  } catch (error) {
    console.log("error<>>>>>>>>>>>>>>", error);
    return res.status(500).json({ message: "Internal Server Error" });
  }
};

export { slotCourseUpdation };
