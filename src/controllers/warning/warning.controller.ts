import { Request, Response } from "express";
import db from "../../db";
import { UserRole } from "@prisma/client";

const createWarning = async (req: Request, res: Response) => {
  try {
    const {
      reason,
      remarks,
      teacherId,
      slotId,
      studentId,
      final = false,
    }: {
      reason: string;
      remarks?: string;
      teacherId: number;
      slotId: number;
      studentId: number;
      final: boolean;
    } = req.body;

    if (!teacherId || !slotId || !studentId) {
      return res.status(400).json({
        message: `These fields "studentId, slotId, teacherId" are required`,
      });
    }

    const isTeacher = await db.teacher.findFirst({
      where: { deleted: false, userId: +teacherId },
    });

    if (!isTeacher) {
      return res.status(400).json({ messag: "Teacher not found!" });
    }
    const isStudent = await db.student.findFirst({
      where: { deleted: false, userId: +studentId },
    });

    if (!isStudent) {
      return res.status(400).json({ messag: "Student not found!" });
    }
    const isSlot = await db.slot.findFirst({
      where: { deleted: false, id: +slotId },
    });

    if (!isSlot) {
      return res.status(400).json({ messag: "Slot not found!" });
    }

    await db.teacherWarning.create({
      data: {
        reason,
        remarks,
        final,
        Slot: { connect: { id: isSlot.id } },
        Student: { connect: { id: isStudent.id } },
        Teacher: { connect: { id: isTeacher.id } },
      },
    });

    return res.status(200).json({ message: "Warning created successfully!" });
  } catch (error) {
    console.log("Error in createWarning", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const markAsViewed = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const { warningId } = req.params;

    if (!warningId) {
      return res.status(400).json({ message: "warningId is required" });
    }
    const teacher: any = await db.teacher.findFirst({
      where: { userId: +userId },
    });
    const updateWarning = await db.teacherWarning.update({
      where: {
        id: +warningId,
        deleted: false,
        teacherId: teacher.id,
      },
      data: {
        popupView: false,
      },
    });

    if (!updateWarning) {
      return res.status(400).json({ message: "warning not found!" });
    }
    return res
      .status(200)
      .json({ message: "You can check details in your profile." });
  } catch (error) {
    console.log("Error in markAsViewed", error);
    return res.status(500).json({ message: "Internal Server Error", error });
  }
};

const getWarnings = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    let teacherId: number | undefined = undefined;
    const startDate: any = req?.query?.startDate || undefined;
    const endDate: any = req?.query?.endDate || undefined;

    const user: any = await db.user.findFirst({
      where: { id: +userId, deleted: false },
    });

    if (user?.role === UserRole.TEACHER) {
      const teacher: any = await db.teacher.findFirst({
        where: { userId: +user.id },
      });

      if (!teacher) {
        return res.status(400).json({ message: "Teacher not found!" });
      }

      teacherId = teacher.id;
    } else {
      const tId =
        (req?.query?.teacherId && +req?.query?.teacherId) || undefined;

      if (!tId) {
        return res.status(400).json({ message: "teacherId is required!" });
      }

      const teacher: any = await db.teacher.findFirst({
        where: { userId: +tId },
      });

      if (!teacher) {
        return res.status(400).json({ message: "Teacher not found!" });
      }
      teacherId = teacher.id;
    }

    const skip = (req?.query?.skip && +req?.query?.skip) || 0;
    const take = (req?.query?.take && +req?.query?.take) || 10;

    const slotWarnings = await db.teacherWarning.findMany({
      where: {
        deleted: false,
        teacherId,
        ...(startDate && endDate
          ? {
              Slot: {
                addTimeStart: { gte: startDate, lte: endDate },
              },
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      select: {
        remarks: true,
        final: true,
        id: true,
        reason: true,
        Teacher: {
          select: {
            firstName: true,
            lastName: true,
            User: {
              select: {
                username: true,
              },
            },
          },
        },
        Student: {
          select: {
            firstName: true,
            lastName: true,
            User: {
              select: {
                username: true,
              },
            },
          },
        },
        Slot: {
          select: {
            addTimeStart: true,
            addTimeEnd: true,
            slotType: true,
            Course: {
              select: {
                title: true,
              },
            },
          },
        },
      },
      skip,
      take,
    });

    const count = await db.teacherWarning.count({
      where: {
        deleted: false,
        teacherId,
        ...(startDate && endDate
          ? {
              Slot: {
                addTimeStart: { gte: startDate, lte: endDate },
              },
            }
          : {}),
      },
    });

    return res.status(200).json({
      slotWarnings,
      count,
      nextFrom: count >= skip + take ? skip + take : false,
    });
  } catch (error) {
    console.log("error in getUnPaidSlots====>>>", error);
    return res.status(400).json({ message: "Internal Server Error!", error });
  }
};

export const deleteWarning = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!id) {
      return res.status(400).json({
        message: "Warning id is required!",
      });
    }

    const warning = await db.teacherWarning.findFirst({
      where: {
        id: +id,
        deleted: false,
      },
    });

    if (!warning) {
      return res.status(404).json({
        message: "Warning not found!",
      });
    }

    await db.teacherWarning.update({
      where: {
        id: +id,
      },
      data: { deleted: true },
    });

    return res.status(200).json({
      message: "Warning deleted successfully!",
    });
  } catch (error) {
    console.log("Error in deleteWarning:", error);

    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};

export { createWarning, markAsViewed, getWarnings };
