import { io } from '../index';

export const notificationSocket = () => {
  return io.of('/notifications').on('connection', (socket: any) => {
    console.log(`a user connected ${socket.id}`);

    socket.on('subscribeToNotifications', (userId: number) => {
      console.log(
        `-------------------------------------------User ${userId} subscribed to notifications-------------------------------------------`
      );

      const userSpecificChannel = `notifications-${userId}`;
      socket.join(userSpecificChannel);
    });

    socket.on('disconnect', (reason: string) => {
      console.log(
        '-----------------------User disconnected--------------------------',
        reason
      );
    });

    socket.on('reconnect', (attemptNumber: number) => {
      console.log(`Reconnected after ${attemptNumber} attempts`);
    });

    socket.on('reconnect_attempt', () => {
      console.log('Attempting to reconnect');
    });

    socket.on('reconnect_error', (error: any) => {
      console.error('Reconnection error:', error);
    });

    socket.on('reconnect_failed', () => {
      console.log('Failed to reconnect');
    });
  });
};

export function generateNotificationForUser({
  userIds,
}: {
  userIds: number[];
}) {
  userIds.forEach((userId) => {
    const userSpecificChannel = `notifications-${userId}`;
    io.of('/notifications').to(userSpecificChannel).emit(userSpecificChannel);
  });
}
