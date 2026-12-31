const { Queue, Worker } = require('bullmq');
import redisConnection from '../../utils/redis-configuration';
import { CourseType, SlotType, UserRole } from '@prisma/client';
import { sendTemplateEmail } from '../../controllers/mail/mail.controller';
import { formatSlotTime } from '../../utils/slot/slot.utils';
import db from '../../db';

const sendEmail = async (slot: any) => {
  const data = slot?.slot.slot;
  const student: any = data?.User?.find(
    (user: any) => user?.role === UserRole.STUDENT
  );
  const teacher = data?.User?.find(
    (user: any) => user?.role === UserRole.TEACHER
  );
  const formattedTime = formatSlotTime(data);
  const slotExist = await db.slot.findFirst({
    where: { deleted: false, id: data?.id },
  });

  console.log({
    slotExist,
    username: `${student?.Student?.firstName} ${student?.Student?.lastName}`,
    slotType: data?.slotType,
    data,
  });

  if (slotExist && student?.unsubscribe === false) {
    if (data?.slotType === SlotType.DEMO) {
      if (data?.reminder) {
        const templateType =
          data?.Course?.type === CourseType.ENGLISH
            ? 'demo-assessment-session-reminder-eng'
            : 'demo-assessment-session-reminder';
        sendTemplateEmail({
          userId: student?.id,
          userEmail: `${student?.Student?.alternateEmail}`,
          username: `${student?.Student?.firstName} ${student?.Student?.lastName}`,
          teacherName: `${teacher?.Teacher?.firstName} ${teacher?.Teacher?.lastName}`,
          time: formattedTime,
          zoomlink: data?.zoomlink,
          templateType,
          mailSubject: 'Upcoming Assessment Reminder',
        });
      } else {
        const templateType =
          data?.Course?.type === CourseType.ENGLISH
            ? 'what-to-expect-in-demo-eng'
            : 'what-to-expect-in-demo';

        sendTemplateEmail({
          userId: student?.id,
          userEmail: `${student?.Student?.alternateEmail}`,
          username: `${student?.Student?.firstName} ${student?.Student?.lastName}`,
          templateType,
          mailSubject: 'What to Expect in your Demo Session?',
          zoomlink: data?.zoomlink,
        });
      }
    } else if (data?.slotType === SlotType.REGULAR) {
      if (data?.login) {
        console.log('login email going to send ==============>>>>>>.');
        const templateType =
          data?.Course?.type === CourseType.ENGLISH
            ? 'login-detail-eng'
            : 'login-detail';

        sendTemplateEmail({
          userId: student?.id,
          userEmail: `${student?.Student?.alternateEmail}`,
          zoomEmail: `${student?.email}`,
          zoomPassword: `${student?.Student?.zoomPassword}`,
          username: `${student?.Student?.firstName} ${student?.Student?.lastName}`,
          templateType,
          mailSubject: 'Your Zoom Login Details for Regular Classes',
        });
      } else if (data?.checklist) {
        const templateType =
          data?.Course?.type === CourseType.ENGLISH
            ? 'tech-checklist-eng'
            : 'tech-checklist';
        sendTemplateEmail({
          userId: student?.id,
          userEmail: `${student?.Student?.alternateEmail}`,
          username: `${student?.Student?.firstName} ${student?.Student?.lastName}`,
          templateType,
          mailSubject: 'Are you prepared for your regular sessions?',
        });
      } else {
        const templateType =
          data?.Course?.type === CourseType.ENGLISH
            ? 'Terms-and-policy-eng'
            : 'Terms-and-policy';
        sendTemplateEmail({
          userId: student?.id,
          userEmail: `${student?.Student?.alternateEmail}`,
          username: `${student?.Student?.firstName} ${student?.Student?.lastName}`,
          templateType,
          mailSubject: ' Important Terms and Policies of Tawhid Academy',
        });
      }
    }
  } else {
    console.log('there is no student to send email to!');
  }
};

//create a new Queue
const EmailQueue = new Queue('EmailQueue', {
  connection: redisConnection,
});

// Queue worker
const sendEmailWorker = new Worker(
  'EmailQueue',
  async (job: any) => {
    try {
      console.log('jobName ===>>>', job?.name);
      if (job?.name === 'processEmail') {
        console.log('Processing email job ==================>>>>>>', job?.data);
        const slot = job?.data;
        await sendEmail({ slot });
      }
    } catch (error) {
      console.log('Error processing email job:', error);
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

// function addEmailJob({
//   jobName,
//   slot,
//   delay,
// }: {
//   jobName: string;
//   slot: any;
//   delay: number;
// }) {
//   EmailQueue.add(jobName, { slot }, { delay: delay });
// }
async function addEmailJob({
  jobName,
  slot,
  delay,
}: {
  jobName: string;
  slot: any;
  delay: number;
}) {
  try {
    const isPaused = await EmailQueue.isPaused();
    if (isPaused) {
      await EmailQueue.resume();
    }
    await EmailQueue.add(jobName, { slot }, { delay });
    console.log('Job added successfully.');
  } catch (error) {
    console.error('Error adding job:', error);
  }
}

async function resumeQueueIfPaused(queue: any) {
  const isPaused = await queue.isPaused();
  if (isPaused) {
    await queue.resume();
    console.log('Queue has been resumed.');
  }
}

// ceanup function
async function EmailCleanQueue() {
  try {
    await sendEmailWorker.pause();

    await Promise.all([
      EmailQueue.getWaiting(),
      EmailQueue.getActive(),
      EmailQueue.getDelayed(),
      EmailQueue.getCompleted(),
      EmailQueue.getFailed(),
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
        await resumeQueueIfPaused(EmailQueue);
        // Setting up the recurring job
      });
    await sendEmailWorker.resume();
    console.log('Queue has been cleaned.');
  } catch (error) {
    console.log('error ==========>>>>>>>>>', error);
  }
}

export { sendEmailWorker, addEmailJob, EmailQueue, EmailCleanQueue, sendEmail };
