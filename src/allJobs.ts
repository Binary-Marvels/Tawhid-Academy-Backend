import { EmailCleanQueue } from './BullMQ/processor/email.processor';
import { MainJobCleanQueue } from './BullMQ/processor/mainJob.processor';
import { NotificationCleanQueue } from './BullMQ/processor/notification.processor';
const allJobs = (res: any) => {
  try {
    MainJobCleanQueue();
    NotificationCleanQueue();
    EmailCleanQueue();
    return res.status(200).json({ message: 'Queues are being started!' });
  } catch (err) {
    console.log(err);
    return res.status(500).json({ message: 'Internal Server Error!' });
  }
};
export { allJobs };
