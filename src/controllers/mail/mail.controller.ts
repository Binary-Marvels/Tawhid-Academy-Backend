import { technologyChecklist } from "../../templates/tech-checklist.template";
import { demoAssessmentSessionReminder } from "../../templates/assesstment-session-reminder.template";
import { wecomeTemplate } from "../../templates/welcome.template";
import db from "../../db";
import { globalEventTemplate } from "../../templates/global-event.template";
import { Request, Response } from "express";
import { whatToExpectInDemo } from "../../templates/what-to-expect-demo.template";
import { regularSession } from "../../templates/regular-session.template";
import { demoAssessmentSessionBooked } from "../../templates/assesstment-session-booked";
import { ZoomLoginDetail } from "../../templates/zoom-login-detail";
import { TermsAndPolicies } from "../../templates/terms-and-policies";
import { TermsAndPoliciesEng } from "../../templates/english-templates/terms-and-policies-eng.template";
import { regularSessionEng } from "../../templates/english-templates/regular-session-eng.template";
import { demoAssessmentSessionReminderEng } from "../../templates/english-templates/assesstment-session-reminder-eng.template";
import { demoAssessmentSessionBookedEng } from "../../templates/english-templates/assesstment-session-booked-eng.template";
import { whatToExpectInDemoEng } from "../../templates/english-templates/what-to-expect-demo-eng.template";
import { ZoomLoginDetailEng } from "../../templates/english-templates/zoom-login-details-eng.template";
import { technologyChecklistEng } from "../../templates/english-templates/tech-checklist-eng.template";
import { AssessmentTemplate } from "../../templates/assessment-template";
const nodemailer = require("nodemailer");

// Create a transporter using your email service provider's settings
const transporter = nodemailer.createTransport({
  host: process.env.HOST,
  port: 465,
  secure: true,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASSWORD,
  },
  debug: true, //,
  connectionTimeout: 10000, // 5 seconds
  greetingTimeout: 10000, // 5 seconds
  socketTimeout: 10000, // 5 seconds
});

// Function to send an email
// export async function sendEmail({
//   mailOptions,
//   emailId,
// }: {
//   mailOptions: any;
//   emailId?: any;
// }) {
//   try {
//     const info = await transporter.sendMail(mailOptions);

//     console.log("info", info);
//     if (emailId) {
//       await db.emailLog.update({
//         where: { id: emailId },
//         data: { status: "SENT" },
//       });
//     }
//     return info;
//   } catch (error: any) {
//     if (emailId) {
//       await db.emailLog.update({
//         where: { id: emailId },
//         data: {
//           status: "FAILED",
//           errorReason: error?.rejectedErrors[0]?.response,
//         },
//       });
//     }
//     // throw new Error(error?.response || 'Error sending mail');
//     console.log("Error sending email respondse>>>>>>>>", error);
//     return error?.rejectedErrors[0]?.response;
//   }
// }

export async function sendEmail({
  mailOptions,
  emailId,
}: {
  mailOptions: any;
  emailId?: any;
}) {
  try {
    const info = await transporter.sendMail(mailOptions);

    console.log("Email sent successfully:", {
      messageId: info.messageId,
      accepted: info.accepted,
      rejected: info.rejected,
    });

    if (emailId) {
      await db.emailLog.update({
        where: { id: emailId },
        data: { status: "SENT" },
      });
    }

    return info;
  } catch (error: any) {
    const errorMessage =
      error?.response || error?.message || "Unknown email delivery error";

    console.error("Email sending failed:", {
      message: errorMessage,
      responseCode: error?.responseCode,
      code: error?.code,
    });

    if (emailId) {
      try {
        await db.emailLog.update({
          where: { id: emailId },
          data: {
            status: "FAILED",
            errorReason: String(errorMessage).slice(0, 1000),
          },
        });
      } catch (logError) {
        console.error("Failed to update email log:", logError);
      }
    }

    return {
      success: false,
      error: errorMessage,
    };
  }
}

// Function to send the reset password email
async function sendTemplateEmail({
  userEmail,
  username,
  templateType,
  mailSubject,
  time,
  answers,
  zoomlink,
  teacherName,
  course,
  zoomEmail,
  lesson,
  zoomPassword,
  closeDay,
  userId,
}: {
  userEmail: string;
  username: string;
  templateType: string;
  mailSubject: string;
  time?: any;
  answers?: any;
  course?: string;
  lesson?: number;
  userId: number;
  teacherName?: string;
  zoomPassword?: string;
  closeDay?: any;
  zoomEmail?: string;
  zoomlink?: string | "https://zoom.us/j/1234567890?pwd=examplepassword";
}) {
  let subject = "";
  let htmlContent = "";

  switch (templateType) {
    case "Terms-and-policy":
      subject = mailSubject;
      htmlContent = TermsAndPolicies({ username, userEmail });
      break;
    case "login-detail":
      subject = mailSubject;
      htmlContent = ZoomLoginDetail({
        username,
        zoomEmail,
        zoomPassword,
        userEmail,
      });
      break;
    case "what-to-expect-in-demo":
      subject = mailSubject;
      htmlContent = whatToExpectInDemo({ username, userEmail });
      break;
    case "demo-assessment-session-booked":
      subject = mailSubject;
      htmlContent = demoAssessmentSessionBooked({
        username,
        time,
        zoomlink,
        teacherName,
        userEmail,
      });
      break;
    case "demo-assessment-session-reminder":
      subject = mailSubject;
      htmlContent = demoAssessmentSessionReminder({
        username,
        time,
        zoomlink,
        teacherName,
        userEmail,
      });
      break;
    case "tech-checklist":
      subject = mailSubject;
      htmlContent = technologyChecklist({ username, userEmail });
      break;
    case "regular-session":
      subject = mailSubject;
      htmlContent = regularSession({
        username,
        time,
        teacherName,
        course,
        lesson,
        closeDay,
        userEmail,
      });
      break;
    case "welcome":
      subject = mailSubject;
      htmlContent = wecomeTemplate({ username, zoomlink, userEmail });
    // for english subjects
    case "login-detail-eng":
      subject = mailSubject;
      htmlContent = ZoomLoginDetailEng({
        username,
        zoomEmail,
        zoomPassword,
        userEmail,
      });
      break;
    case "what-to-expect-in-demo-eng":
      subject = mailSubject;
      htmlContent = whatToExpectInDemoEng({ username, userEmail });
      break;
    case "demo-assessment-session-booked-eng":
      subject = mailSubject;
      htmlContent = demoAssessmentSessionBookedEng({
        username,
        time,
        zoomlink,
        teacherName,
        userEmail,
      });
      break;
    case "demo-assessment-session-reminder-eng":
      subject = mailSubject;
      htmlContent = demoAssessmentSessionReminderEng({
        username,
        time,
        zoomlink,
        teacherName,
        userEmail,
      });
      break;
    case "tech-checklist-eng":
      subject = mailSubject;
      htmlContent = technologyChecklistEng({ username, userEmail });
      break;
    case "regular-session-eng":
      subject = mailSubject;
      htmlContent = regularSessionEng({
        username,
        time,
        teacherName,
        course,
        lesson,
        closeDay,
        userEmail,
      });
      break;
    case "Terms-and-policy-eng":
      subject = mailSubject;
      htmlContent = TermsAndPoliciesEng({ username, userEmail });
      break;
    case "Assessment":
      subject = mailSubject;
      htmlContent = AssessmentTemplate({ answers, studentName: username });
      break;

    default:
      throw new Error("Invalid email template type");
  }

  try {
    const email = await db.emailLog.create({
      data: {
        receipt: userEmail,
        subject,
        status: "PENDING",
        User: { connect: { id: userId } }, // associate with the user
      },
    });

    console.log("email details>>>>>>>>>>", email);
    const mailOptions = {
      from: `"Tawhid Academy" <${process.env.EMAIL_USER}>`,
      to: userEmail,
      subject: subject,
      html: `${htmlContent}`,
    };
    try {
      const info = await sendEmail({ mailOptions, emailId: email?.id });
      console.log("info ===>>>", info);
      return info;
    } catch (error: any) {
      console.error(
        "Error sending email:",
        `**************${error}*************`,
      );

      throw new Error(error?.response || "Error sending mail");
    }
  } catch (error: any) {
    console.log("parentError ===>>>", error);
    throw new Error(error || "Error sending mail");
  }
}

const globalEvent = async (req: Request, res: Response) => {
  const { htmlContent, subject, role, courseType } = req?.body;

  try {
    if (!htmlContent) {
      return res.status(400).json({ message: "Content not found" });
    }

    if (!subject) {
      return res.status(400).json({ message: "subject not found" });
    }

    const users = await db.user.findMany({
      where: {
        ...(role?.length > 0
          ? { role: { in: role } }
          : { role: { in: ["STUDENT", "TEACHER"] } }),
        deleted: false,
        archived: false,
        unsubscribe: false,
        ...(courseType?.length > 0 && {
          Slot: {
            some: {
              deleted: false,
              Course: { type: { in: courseType } },
            },
          },
        }),
      },
      select: {
        id: true,
        Student: { select: { alternateEmail: true } },
        Teacher: { select: { alternateEmail: true } },
      },
    });
    const userEmail = users
      .map((user) => ({
        userId: user.id,
        email:
          user.Student?.alternateEmail || user.Teacher?.alternateEmail || null,
      }))
      .filter((user) => user.email && user.email.trim() !== "");

    userEmail.map(async (user: any) => {
      if (user.email) {
        const email = await db.emailLog.create({
          data: {
            receipt: user?.email,
            subject,
            status: "PENDING",
            User: { connect: { id: user?.userId } }, // associate with the user
          },
        });
        const mailOptions = {
          from: `"Tawhid Academy" <${process.env.EMAIL_USER}>`,
          to: user?.email,
          subject: subject,
          html: globalEventTemplate({ htmlContent }),
        };

        try {
          const info = await sendEmail({ mailOptions, emailId: email?.id });

          return info;
        } catch (error: any) {
          console.error(
            "Error sending email:",
            `**************${error}*************`,
          );

          throw new Error(error?.response || "Error sending mail");
        }
      }
    });

    return res.status(200).json("Email sent successfully");
  } catch (error: any) {
    console.error("Error sending email:", error);
    return res.status(500).json({ message: "Error sending email" });
    // throw new Error(error?.response || 'Error sending mail');
  }
};

const unsubscribeUserEmail = async (req: Request, res: Response) => {
  const email: any = req?.body?.email;
  try {
    if (!email) {
      return res
        .status(400)
        .json({ message: "email is required for unsubscrib the email!" });
    }
    const users = await db.user.findMany({
      where: {
        deleted: false,
        OR: [
          { Admin: { alternateEmail: email } },
          { Student: { alternateEmail: email } },
          { Admin: { alternateEmail: email } },
          { Scheduler: { alternateEmail: email } },
          { MainScheduler: { alternateEmail: email } },
          { Agent: { alternateEmail: email } },
          { Hr: { alternateEmail: email } },
          { Teacher: { alternateEmail: email } },
        ],
      },
    });
    if (!users.length) {
      return res.status(400).json({ message: "No user found!" });
    }
    const unsubscribeUsers: any = [];
    for (const user of users) {
      const unSub = db.user.update({
        where: { deleted: false, id: user.id },
        data: { unsubscribe: true },
      });
      unsubscribeUsers.push(unSub);
    }
    await db.$transaction(unsubscribeUsers);
    return res.status(200).json({ messgae: "unsubscribe email successfully!" });
  } catch (err: any) {
    console.log("error in unsubscribe email>>>>>>>>>>>>>>>>", err?.message);
    return res.status(500).json({ messager: err.message });
  }
};

export { sendTemplateEmail, globalEvent, unsubscribeUserEmail };
