import moment from 'moment-timezone';
import redisConnection from '../redis-configuration';
import { Queue } from 'bullmq';

function notificationTimeCheck({
  addDateTime,
  remainMinut,
}: {
  addDateTime: any;
  remainMinut: number;
}) {
  const today = moment().utc();
  const addDateTimeUtc = moment(addDateTime).utc();

  // compare with the current time with slot time
  const diffMinutes = addDateTimeUtc.diff(today, 'minutes'); // in min (for hour it should be 60 min)
  let milliSecond = moment.duration(diffMinutes, 'minutes').asMilliseconds(); // for hour it should be 600000

  if (milliSecond > 300000) {
    milliSecond = milliSecond - 300000;
  } else {
    milliSecond = 15;
  }

  if (diffMinutes >= 0 && diffMinutes <= remainMinut) {
    return { diffMinutes, milliSecond };
  } else {
    return { diffMinutes: null, milliSecond: null };
  }
}
// fetch the data from the queue
const jobsInQueue = async ({
  queueName,
  jobName,
}: {
  queueName: string;
  jobName: string;
}) => {
  // Fetch  jobs in all states
  const queue = new Queue(queueName, {
    connection: redisConnection,
  });
  const jobs = await Promise.all([
    queue.getJobs(['waiting', 'active', 'delayed', 'paused', 'completed']),
  ]);
  const flattenedJobs = jobs?.flat();

  let jobsInQueue = [];
  for (let job of flattenedJobs) {
    if (job?.name === jobName) {
      jobsInQueue?.push({
        data: job?.data.slot,
      });
    }
  }
  return jobsInQueue;
};

const removeOldCompletedOrFailedJobs = async ({
  queueName,
}: {
  queueName: any;
}) => {
  const queue = new Queue(queueName, {
    connection: redisConnection,
  });

  // Combine fetching of both completed and failed jobs into a single promise array
  const [completedJobs, failedJobs] = await Promise.all([
    queue.getJobs(['completed']),
    queue.getJobs(['failed']),
  ]);

  // Concatenate completed and failed jobs for processing
  const jobsToCheck = [...completedJobs, ...failedJobs];

  // Current time for comparison
  const now = moment().utc();

  for (const job of jobsToCheck) {
    // Determine the job's finished time (either when it completed or failed)
    const finishedTime = job.finishedOn ? moment(job.finishedOn).utc() : null;

    if (finishedTime) {
      // Calculate difference in minutes
      const differenceInMinutes = now.diff(finishedTime, 'minutes');

      // If the job finished more than 32 minutes ago, remove it
      if (differenceInMinutes > 32) {
        await job.remove();
        console.log(`Job ${job.id} removed`);
      }
    }
  }
};

export { notificationTimeCheck, jobsInQueue, removeOldCompletedOrFailedJobs };
