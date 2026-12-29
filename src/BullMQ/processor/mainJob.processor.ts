const { Queue, Worker } = require('bullmq');
import moment from 'moment-timezone';
import redisConnection from '../../utils/redis-configuration';
import { MainJobService } from '../services/mainJobService';

// creating main job queue
const MainJobQueue = new Queue('MainJobQueue', {
  connection: redisConnection,
});

// main job Queue worker
const MainJobWorker = new Worker(
  'MainJobQueue',
  async (job: any) => {
    if (job?.name === 'repopulateMainJobQueue') {
      await Promise.all([
        MainJobQueue.getCompleted(),
        MainJobQueue.getFailed(),
      ]).then(async (results: any) => {
        for (const jobs of results) {
          for (const job of jobs) {
            try {
              await job?.remove();
            } catch (err: any) {
              console.warn(`Could not remove job ${job?.id}: ${err.message}`);
            }
          }
        }
      });

      await initializeJobs();
    }
  },
  {
    connection: redisConnection,
    concurrency: 1,
    limiter: {
      max: 1,
      duration: 3000,
    },
  }
);
// job initializer
async function initializeJobs() {
  try {
    await MainJobService();
  } catch (err: any) {
    throw err.data;
  }
}

function addMainJob({ slot }: any) {
  MainJobQueue.add('processMainJobQueue', { slot });
}

async function resumeQueueIfPaused(queue: any) {
  const isPaused = await queue.isPaused();
  if (isPaused) {
    await queue.resume();
    console.log('Queue has been resumed.');
  }
}

// cleanup function
async function MainJobCleanQueue() {
  try {
    await MainJobWorker.pause();

    await Promise.all([
      MainJobQueue.getWaiting(),
      MainJobQueue.getActive(),
      MainJobQueue.getDelayed(),
      MainJobQueue.getCompleted(),
      MainJobQueue.getFailed(),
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
        await initializeJobs();
        await resumeQueueIfPaused(MainJobQueue);
        // Setting up the recurring job
        MainJobQueue.add(
          'repopulateMainJobQueue',
          {},
          {
            repeat: {
              pattern: '*/15 * * * *',
            },
          }
        );
      });
    await MainJobWorker.resume();
    console.log('Queue has been cleaned.');
  } catch (error) {
    console.log('error ==========>>>>>>>>>', error);
  }
}

export { MainJobWorker, addMainJob, MainJobQueue, MainJobCleanQueue };
