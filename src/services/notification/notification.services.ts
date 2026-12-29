import { NotificationType } from '@prisma/client';
import db from '../../db';
import { generateNotificationForUser } from '../../sockets/notification.socket';

const createNotification = async ({
  description,
  type,
  users,
  createdBy,
  res,
  slotId,
  createdUserId,
}: {
  description: string;
  type: NotificationType;
  users: number[];
  createdBy: number;
  res: any;
  slotId?: number;
  createdUserId?: number;
}) => {
  try {
    const notification = await db.notification.create({
      data: {
        description,
        type,
        ...(slotId && {
          Slot: {
            connect: { id: slotId },
          },
        }),
        ...(createdUserId && {
          CreatedUser: {
            connect: { id: createdUserId },
          },
        }),
        Users: {
          connect: users.map((user) => ({ id: user })),
        },
        CreatedBy: {
          connect: { id: createdBy },
        },
      },
    });
    generateNotificationForUser({ userIds: users });
    return notification;
  } catch (error) {
    console.log('error', error);
    return res.status(500).json({ message: 'Internal Server Error!', error });
  }
};

export { createNotification };
