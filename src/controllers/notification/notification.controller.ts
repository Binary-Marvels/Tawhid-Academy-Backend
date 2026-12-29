import { Request, Response } from "express";
import db from "../../db";
import { sendingFirstLastName } from "../../utils/slot/slot.utils";
import { NotificationType } from "@prisma/client";

const getNotifications = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;

    const count = await db.notification.count({
      where: {
        type: {
          notIn: [
            NotificationType.SLOT_UPCOMING,
            NotificationType.RATING_REJECTED,
            NotificationType.RATING_RECEIVED,
            NotificationType.TEACHER_EVALUATION,
          ],
        },
        Users: {
          some: {
            id: userId,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    const notifications = await db.notification.findMany({
      where: {
        type: {
          notIn: [
            NotificationType.SLOT_UPCOMING,
            NotificationType.RATING_REJECTED,
            NotificationType.RATING_RECEIVED,
            NotificationType.TEACHER_EVALUATION,
          ],
        },
        Users: {
          some: {
            id: userId,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        description: true,
        type: true,
        createdAt: true,
        CreatedBy: {
          select: {
            id: true,
            username: true,
            role: true,
          },
        },
        Users: {
          select: {
            id: true,
            username: true,
            role: true,
            File: {
              select: {
                id: true,
                url: true,
              },
            },
            Admin: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
            Agent: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
            Hr: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
            Teacher: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
            Student: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
            MainScheduler: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
            Scheduler: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
          },
        },
        SeenBy: true,
        Slot: {
          where: { deleted: false },
          select: {
            addTimeStart: true,
            addTimeEnd: true,
            slotType: true,
          },
        },
      },
      skip,
      take,
    });

    const unseenNotifications = notifications.filter((notification: any) => {
      if (notification.SeenBy.length === 0) {
        return true;
      } else {
        for (const user of notification.SeenBy) {
          if (user.id === userId) {
            return false;
          }
          return true;
        }
      }
    });

    for (let i = 0; i < unseenNotifications.length; i++) {
      await db.notification.update({
        where: {
          id: unseenNotifications[i].id,
        },
        data: {
          SeenBy: {
            connect: {
              id: userId,
            },
          },
        },
      });
    }
    return res.status(200).json({
      notifications: notifications?.map((notification) => {
        return {
          ...notification,
          Users: notification?.Users.map((user) => {
            return {
              ...user,
              ...sendingFirstLastName({ user }),
            };
          }),
        };
      }),
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log("error in getting slots ===>>>", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

const getUpdatesNotifications = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;

    const count = await db.notification.count({
      where: {
        type: {
          in: [
            NotificationType.SLOT_UPCOMING,
            NotificationType.RATING_REJECTED,
            NotificationType.RATING_RECEIVED,
            NotificationType.TEACHER_EVALUATION,
          ],
        },
        Users: {
          some: {
            id: userId,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    const notifications = await db.notification.findMany({
      where: {
        type: {
          in: [
            NotificationType.SLOT_UPCOMING,
            NotificationType.RATING_REJECTED,
            NotificationType.RATING_RECEIVED,
            NotificationType.TEACHER_EVALUATION,
          ],
        },
        Users: {
          some: {
            id: userId,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        description: true,
        type: true,
        ratingId: true,
        teacherEvaluationId: true,
        createdAt: true,
        CreatedBy: {
          select: {
            id: true,
            username: true,
            role: true,
          },
        },
        Users: {
          select: {
            id: true,
            username: true,
            role: true,
            File: {
              select: {
                id: true,
                url: true,
              },
            },
            Admin: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
            Agent: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
            Hr: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
            Teacher: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
            Student: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
            MainScheduler: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
            Scheduler: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
          },
        },
        SeenBy: true,
        Slot: {
          where: { deleted: false },
          select: {
            addTimeStart: true,
            addTimeEnd: true,
            slotType: true,
          },
        },
      },
      skip,
      take,
    });

    const unseenNotifications = notifications.filter((notification: any) => {
      if (notification.SeenBy.length === 0) {
        return true;
      } else {
        for (const user of notification.SeenBy) {
          if (user.id === userId) {
            return false;
          }
          return true;
        }
      }
    });

    for (let i = 0; i < unseenNotifications.length; i++) {
      await db.notification.update({
        where: {
          id: unseenNotifications[i].id,
        },
        data: {
          SeenBy: {
            connect: {
              id: userId,
            },
          },
        },
      });
    }
    return res.status(200).json({
      notifications: notifications?.map((notification) => {
        return {
          ...notification,
          Users: notification?.Users.map((user) => {
            return {
              ...user,
              ...sendingFirstLastName({ user }),
            };
          }),
        };
      }),
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log("error in getting slots ===>>>", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

const getUneenNotificationscount = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    // get all unseen notifications count
    const count = await db.notification.count({
      where: {
        Users: {
          some: {
            id: userId,
          },
        },
        SeenBy: {
          none: {
            id: userId,
          },
        },
      },
    });

    return res.status(200).json({
      count,
    });
  } catch (error) {
    console.log("error in getting slots ===>>>", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

const readAllNotification = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const isUser = await db.user.findFirst({
      where: { id: userId, deleted: false, archived: false },
    });
    if (!isUser) {
      return res.status(400).json({ message: "User not exist!" });
    }
    const notifications = await db.notification.findMany({
      where: {
        Users: {
          some: {
            id: userId,
          },
        },
        SeenBy: { none: { id: userId } },
      },
    });
    if (notifications?.length > 0) {
      const updateNotificatons = notifications.map((noti: any) => {
        return db.notification.update({
          where: { id: noti?.id },
          data: { SeenBy: { connect: { id: userId } } },
        });
      });

      await db.$transaction(updateNotificatons);
      // for (let i = 0; i < notifications?.length; i++) {
      //   await db.notification.update({
      //     where: {
      //       id: notifications[i].id,
      //     },
      //     data: {
      //       SeenBy: {
      //         connect: {
      //           id: userId,
      //         },
      //       },
      //     },
      //   });
      // }
      return res
        .status(200)
        .json({ message: "All notifications marked as read!" });
    } else {
      return res
        .status(200)
        .json({ message: "There is no notifications to marked as read!" });
    }
  } catch (error) {
    console.log("error in getting slots ===>>>", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

export {
  getNotifications,
  getUneenNotificationscount,
  readAllNotification,
  getUpdatesNotifications,
};
