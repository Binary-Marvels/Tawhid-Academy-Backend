import { Queue } from 'bullmq';
import redisConnection from '../utils/redis-configuration';
import { closeWorkersByQueueNames } from './services/stop-all-workers';
import { sendNotificationWorker } from './processor/notification.processor';
import { MainJobWorker } from './processor/mainJob.processor';
import { sendEmailWorker } from './processor/email.processor';

async function clearAllQueues(queueNames: any, res: any) {
  try {
    console.log(
      '-----------------------------------Called-------------------------------'
    );
    // ************************ close all workers and pause all quese ************************
    await closeWorkersByQueueNames(queueNames, [
      MainJobWorker,
      sendNotificationWorker,
      sendEmailWorker,
    ]);

    // ************************ close all workers and pause all quese ************************
    // await new Promise((resolve) => setTimeout(resolve, 3000));

    for (const queueName of queueNames) {
      const queue = new Queue(queueName, {
        connection: redisConnection,
      });

      // Fetch and remove jobs in all states
      const jobs = await Promise.all([
        queue.getJobs([
          'waiting',
          'active',
          'delayed',
          'paused',
          'completed',
          'failed',
        ]),
      ]);

      const jobsActive = await Promise.all([queue.getJobs(['active'])]);

      if (jobsActive?.flat()?.length == 0) {
        for (const job of jobs?.flat()) {
          await job?.remove();
        }
      } else {
        const timeout =
          jobsActive?.flat()?.length && jobsActive?.flat()?.length * 3000;
        await new Promise((resolve) => setTimeout(resolve, timeout));
        for (const job of jobs?.flat()) {
          await job?.remove();
        }
      }
      console.log(`Cleared all jobs in queue: ${queueName}`);
    }
    console.log('All queues have been cleared.');
    return res.status(200).json({
      message: 'All queues have been cleared.',
    });
  } catch (error) {
    console.error('Error clearing queues:', error);
  }
}

export { clearAllQueues };
