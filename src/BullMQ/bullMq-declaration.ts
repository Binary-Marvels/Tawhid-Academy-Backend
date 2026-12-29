const bullMaster = require('bull-master');
import { EmailQueue } from './processor/email.processor';
import { MainJobQueue } from './processor/mainJob.processor';
import { NotificationQueue } from './processor/notification.processor';

const bullMasterApp = bullMaster({
  queues: [MainJobQueue, NotificationQueue, EmailQueue],
});

export = bullMasterApp;
