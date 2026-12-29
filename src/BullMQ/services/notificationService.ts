import { SlotType, UserRole } from '@prisma/client';
import { notificationTimeCheck } from '../../utils/notification/notification.utils';
import db from '../../db';
import { generateNotificationForUser } from '../../sockets/notification.socket';

const sendNotification = async ({ slot }: { slot: any }) => {
  try {
    // i want to get only remaining time of  slots start
    const upcommingSlot = slot?.slot?.slot;
    const upcommingSlotDate = slot?.slot?.slotDate;

    const slotTime = notificationTimeCheck({
      addDateTime: upcommingSlotDate,
      remainMinut: 15,
    });

    const system = await db.user.findFirst({
      where: {
        role: 'SYSTEM',
      },
    });
    if (!system) {
      console.log(
        '********** System not exist *************',
        slotTime?.diffMinutes
      );
    }

    if (slotTime?.diffMinutes === 5) {
      let description: any;
      // only for 5 minutes
      if (
        upcommingSlot?.slotType == SlotType.COVER_UP ||
        upcommingSlot?.slotType == SlotType.DEMO ||
        upcommingSlot?.slotType == SlotType.REGULAR
      ) {
        description = `You have a class in ${slotTime?.diffMinutes} minutes!`;
      } else if (upcommingSlot?.slotType == SlotType.INTERVIEW) {
        description = `You Have an Interview in ${slotTime?.diffMinutes} Minutes!`;
      } else if (upcommingSlot?.slotType == SlotType.MEETING) {
        description = `You Have a MEETING in ${slotTime?.diffMinutes} Minutes!`;
      }
      const users = upcommingSlot?.User?.map((user: any) => user?.id);
      if (upcommingSlot?.slotType == SlotType.DEMO) {
        upcommingSlot?.User;
        const slotUsers = await db.user.findMany({
          where: { id: { in: users } },
          select: {
            id: true,
            role: true,
            username: true,
            Student: { select: { id: true, firstName: true, lastName: true } },
            Teacher: { select: { id: true, firstName: true, lastName: true } },
          },
        });

        const student = slotUsers?.filter(
          (user: any) => user?.role === UserRole.STUDENT
        );
        const teacher = slotUsers?.filter(
          (user: any) => user?.role === UserRole.TEACHER
        );

        const schedulers = await db.user.findMany({
          where: {
            deleted: false,
            OR: [
              { role: UserRole.SCHEDULER },
              {
                role: UserRole.AGENT,
                Agent: { Student: { some: { id: student[0]?.Student?.id } } },
              },
            ],
          },
        });

        const schedulersId = schedulers?.map((user: any) => user?.id);

        await db.notification.create({
          data: {
            description: `There is a Demo class of Teacher
         ${teacher[0].Teacher?.firstName}-${teacher[0].Teacher?.lastName} with
          Student ${student[0].Student?.firstName}-${student[0].Student?.lastName}
           in ${slotTime?.diffMinutes} minutes!`,
            type: 'SLOT_UPCOMING',
            Slot: {
              connect: { id: upcommingSlot?.id },
            },
            Users: {
              connect: schedulersId?.map((user: any) => ({ id: user })),
            },
            CreatedBy: {
              connect: { id: system?.id },
            },
          },
        });

        generateNotificationForUser({ userIds: schedulersId });
      }

      await db.notification.create({
        data: {
          description: description,
          type: 'SLOT_UPCOMING',
          Slot: {
            connect: { id: upcommingSlot?.id },
          },
          Users: {
            connect: users?.map((user: any) => ({ id: user })),
          },
          CreatedBy: {
            connect: { id: system?.id },
          },
        },
      });

      generateNotificationForUser({ userIds: users });
    }
  } catch (err: any) {
    return err.message;
  }
};

export { sendNotification };
