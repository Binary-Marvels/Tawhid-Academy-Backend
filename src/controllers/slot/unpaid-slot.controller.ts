import { Request, Response } from 'express';
import db from '../../db';
import { UserRole } from '@prisma/client';
import moment from 'moment-timezone';

const getUnViewedSlotsOrWarnings = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const teacher: any = await db.teacher.findFirst({
      where: { userId: +userId },
    });
    let slotWarning = undefined;
    const data = await db.unPaidSlot.findFirst({
      where: { deleted: false, popupView: true, teacherId: teacher.id },
      select: {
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
            slotType: true,
            status: true,
            addTimeEnd: true,
            Course: {
              select: {
                title: true,
              },
            },
          },
        },
      },
    });

    if (data) {
      slotWarning = {
        ...data,
        warning: false,
      };
    }

    if (!data) {
      const data = await db.teacherWarning.findFirst({
        where: { deleted: false, popupView: true, teacherId: teacher.id },
        select: {
          id: true,
          reason: true,
          remarks: true,
          final: true,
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
              slotType: true,
              status: true,
              addTimeEnd: true,
              Course: {
                select: {
                  title: true,
                },
              },
            },
          },
        },
      });

      if (data) {
        slotWarning = {
          ...data,
          warning: true,
        };
      }
    }

    return res.status(200).json({ slotWarning });
  } catch (error) {
    console.log('error in getUnViewedUnPaidSlots====>>>', error);
    return res.status(400).json({ message: 'Internal Server Error!', error });
  }
};

const makeViewUnPaidSlot = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const { unpaidSlotId } = req.params;

    if (!unpaidSlotId) {
      return res.status(400).json({ message: 'unpaidSlotId is required' });
    }
    const teacher: any = await db.teacher.findFirst({
      where: { userId: +userId },
    });
    const updateSlot = await db.unPaidSlot.update({
      where: {
        id: +unpaidSlotId,
        deleted: false,
        teacherId: teacher.id,
      },
      data: {
        popupView: false,
      },
    });

    if (!updateSlot) {
      return res.status(400).json({ message: 'unpaid slot not found!' });
    }
    return res
      .status(200)
      .json({ message: 'You can check details in your profile.' });
  } catch (error) {
    console.log('error in makeViewUnPaidSlot====>>>', error);
    return res.status(400).json({ message: 'Internal Server Error!', error });
  }
};

const getUnPaidSlots = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const startDate: any = req?.query?.startDate || undefined;
    const endDate: any = req?.query?.endDate || undefined;
    let teacherId: number | undefined = undefined;

    const user: any = await db.user.findFirst({
      where: { id: +userId, deleted: false },
    });

    if (user?.role === UserRole.TEACHER) {
      const teacher: any = await db.teacher.findFirst({
        where: { userId: +user.id },
      });

      if (!teacher) {
        return res.status(400).json({ message: 'Teacher not found!' });
      }
      teacherId = teacher.id;
    } else {
      const tId =
        (req?.query?.teacherId && +req?.query?.teacherId) || undefined;

      if (!tId) {
        return res.status(400).json({ message: 'teacherId is required!' });
      }

      const teacher: any = await db.teacher.findFirst({
        where: { userId: +tId },
      });

      if (!teacher) {
        return res.status(400).json({ message: 'Teacher not found!' });
      }
      teacherId = teacher.id;
    }

    const skip = (req?.query?.skip && +req?.query?.skip) || 0;
    const take = (req?.query?.take && +req?.query?.take) || 10;

    const slotWarnings = await db.unPaidSlot.findMany({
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
      orderBy: { createdAt: 'desc' },
      select: {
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

    const count = await db.unPaidSlot.count({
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
    console.log('error in getUnPaidSlots====>>>', error);
    return res.status(400).json({ message: 'Internal Server Error!', error });
  }
};

export { getUnViewedSlotsOrWarnings, getUnPaidSlots, makeViewUnPaidSlot };
