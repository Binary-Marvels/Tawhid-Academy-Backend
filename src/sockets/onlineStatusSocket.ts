import { io } from '../index';
import { PrismaClient, UserRole } from '@prisma/client';

const prisma = new PrismaClient();

const categoryMap: Record<UserRole, 'STUDENT' | 'TEACHER' | 'OTHERS'> = {
  STUDENT: 'STUDENT',
  TEACHER: 'TEACHER',
  ADMIN: 'OTHERS',
  AGENT: 'OTHERS',
  HR: 'OTHERS',
  SCHEDULER: 'OTHERS',
  MAIN_SCHEDULER: 'OTHERS',
  LMS_MANAGER: 'OTHERS',
  SYSTEM: 'OTHERS',
};

let summary = {
  STUDENT: { online: 0, total: 0 },
  TEACHER: { online: 0, total: 0 },
  OTHERS: { online: 0, total: 0 },
  TOTAL: { online: 0, offline: 0 },
};

// Track all sockets for each user
const userSockets = new Map<number, Set<string>>(); // user ID → Set of socket IDs
const socketToUserMap = new Map<string, number>(); // socket ID → user ID

export const onlineStatusSocket = async () => {
  const allUsers = await prisma.user.findMany({
    where: { deleted: false, archived: false },
    select: { id: true, role: true },
  });

  // Reset summary
  summary = {
    STUDENT: { online: 0, total: 0 },
    TEACHER: { online: 0, total: 0 },
    OTHERS: { online: 0, total: 0 },
    TOTAL: { online: 0, offline: 0 },
  };

  // Count total users by category
  allUsers?.forEach((user) => {
    const cat = categoryMap[user?.role] || 'OTHERS';
    summary[cat].total++;
  });

  io.of('/status').on('connection', (socket) => {
    console.log(`✅ [Socket Connected] ${socket.id} connected to /status`);

    socket.on('registerUser', ({ userId }: { userId: number }) => {
      const user = allUsers?.find((u) => u?.id === userId);
      if (!user) return;

      const cat = categoryMap[user?.role] || 'OTHERS';

      // Check if this is the first socket for this user
      const isNewUser = !userSockets.has(userId);

      // Add socket to user's socket set
      if (!userSockets.has(userId)) {
        userSockets.set(userId, new Set());
      }
      userSockets.get(userId)?.add(socket.id);
      socketToUserMap.set(socket?.id, userId);

      // Only increment online count if this is the first connection
      if (isNewUser) {
        summary[cat].online++;
        updateTotalCounts();
      }
      io.of('/status').emit('statusUpdate', summary);
    });

    socket.on('disconnect', () => {
      const userId = socketToUserMap?.get(socket.id);
      if (!userId) return;

      // Remove this socket from the user's sockets
      const userSocketSet = userSockets?.get(userId);
      if (userSocketSet) {
        userSocketSet?.delete(socket.id);

        // If this was the last socket for this user
        if (userSocketSet?.size === 0) {
          const user = allUsers?.find((u) => u?.id === userId);
          if (user) {
            const cat = categoryMap[user?.role] || 'OTHERS';
            summary[cat].online--;
            userSockets.delete(userId);
            updateTotalCounts();
            io.of('/status').emit('statusUpdate', summary);
          }
        }
      }

      socketToUserMap.delete(socket?.id);
    });
  });
};

function updateTotalCounts() {
  const online =
    summary?.STUDENT?.online +
    summary?.TEACHER?.online +
    summary?.OTHERS?.online;
  const total =
    summary?.STUDENT?.total + summary?.TEACHER?.total + summary?.OTHERS?.total;
  const offline = total - online;

  summary.TOTAL.online = online;
  summary.TOTAL.offline = offline;
}

export const getCurrentSummary = () => summary;
