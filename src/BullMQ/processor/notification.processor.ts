import moment from 'moment-timezone';
const { Queue, Worker } = require('bullmq');
import redisConnection from '../../utils/redis-configuration';

import { sendNotification } from '../services/notificationService';

//create a new Queue
const NotificationQueue = new Queue('NotificationQueue', {
  connection: redisConnection,
});

// Queue worker
const sendNotificationWorker = new Worker(
  'NotificationQueue',
  async (job: any) => {
    if (job?.name === 'processNotification') {
      const slot = job?.data;
      await sendNotification({ slot });
    }
  },
  {
    connection: redisConnection,
    concurrency: 200,
    limiter: {
      max: 200,
      duration: 3000,
    },
  }
);

// job initializer

function addNotificationJob({ slot, delay }: any = {}) {
  NotificationQueue.add('processNotification', { slot }, { delay: delay });
}
async function resumeQueueIfPaused(queue: any) {
  const isPaused = await queue.isPaused();
  if (isPaused) {
    await queue.resume();
    console.log('Queue has been resumed.');
  }
}

// ceanup function
async function NotificationCleanQueue() {
  try {
    await sendNotificationWorker.pause();

    await Promise.all([
      NotificationQueue.getWaiting(),
      NotificationQueue.getActive(),
      NotificationQueue.getDelayed(),
      NotificationQueue.getCompleted(),
      NotificationQueue.getFailed(),
    ])
      .then(async (results) => {
        for (const jobs of results) {
          for (const job of jobs) {
            try {
              await job?.remove();
            } catch (err: any) {
              console.warn(`Could not remove job ${job?.id}: ${err.message}`);
            }
          }
        }
      })
      .then(async () => {
        await resumeQueueIfPaused(NotificationQueue);
        // Setting up the recurring job
      });
    await sendNotificationWorker.resume();
    console.log('Queue has been cleaned.');
  } catch (error) {
    console.log('error ==========>>>>>>>>>', error);
  }
}

export {
  sendNotificationWorker,
  addNotificationJob,
  NotificationQueue,
  NotificationCleanQueue,
};
