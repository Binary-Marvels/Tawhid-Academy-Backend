import redisConnection from '../../utils/redis-configuration';

const { Queue } = require('bullmq');

async function closeWorkersByQueueNames(queueNames: any, workersMap: any) {
  for (const queueName of queueNames) {
    const queue = new Queue(queueName, {
      connection: redisConnection,
    });

    await queue.pause();

    for (const worker of workersMap) {
      try {
        await worker?.close(true);
        console.log('Worker has been successfully closed');
      } catch (error) {
        console.error('Error closing worker:', error);
      }
    }
  }
}

export { closeWorkersByQueueNames };
