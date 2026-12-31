import express from "express";
import { repairAutoCreatedSlotTimes } from "./utils/slot/repair-auto-slot-times";
import morgan from "morgan";
import dotenv from "dotenv";
import cors from "cors";
import path from "path";
import http from "http";
import { Server } from "socket.io";
import compression from "compression";
// routes paths
import authRoute from "./routes/auth/auth.route";
import userRoute from "./routes/user/user.route";
import reportRoute from "./routes/report/report.route";
import docRoute from "./routes/doc/doc.routes";
import courseRoute from "./routes/course/course.route";
import demoCourseRoute from "./routes/demoCourse/demoCourse.route";
import slotRoute from "./routes/slot/slot.route";
import teacherRoute from "./routes/teachers/teachers.route";
import summaryRoute from "./routes/summary/summary.route";
import dashboardRoute from "./routes/dashboard/dashboard.route";
import notificationRoute from "./routes/notification/notification.route";
import logsRoute from "./routes/logs/logs.route";
import slotHistory from "./routes/slotHistory/slotHistory.route";
import quitDetail from "./routes/quitDetail/quitDetail.route";
import student from "./routes/students/students.route";
import transferRoute from "./routes/transfer/transfer.route";
import analyticsRoute from "./routes/analytics/analytics.routes";
import globalEvent from "./routes/emailAutomation/emailAutomation.routes";
import emailLogs from "./routes/emailLogs/emailLogs.routes";
import warningRoutes from "./routes/warning/warning.routes";
import subjectRoutes from "./routes/subject/subject.route";
import unitRoutes from "./routes/unit/unit.route";
import lessonRoutes from "./routes/lesson/lesson.route";
import filesRoutes from "./routes/file/file.route";
import quizRoutes from "./routes/quiz/quiz.route";
import quizAttempt from "./routes/quiz-attempt/quiz-attempt.route";
import sequenceRoute from "./routes/sequence/sequence.route";
import sessionRoute from "./routes/session/session.route";
import libraryRoute from "./routes/library/library.route";
import { notificationSocket } from "./sockets/notification.socket";
import { clearAllQueues } from "./BullMQ/clear-allqueues";
import bodyParser from "body-parser";
import { allJobs } from "./allJobs";
import bullMasterApp from "./BullMQ/bullMq-declaration";
import db from "./db";
import { promisify } from "util";
import { pipeline } from "stream";
import { onlineStatusSocket } from "./sockets/onlineStatusSocket";
import ratingRoute from "./routes/rating/rating.route";
import teacherEvaluationRoute from "./routes/teacherEvaluation/teacherEvaluation.route";
import retentionBonusRoute from "./routes/retentionBonus/retentionBonus.route";
import {
  refreshExchangeRates,
  syncAllRetentionBonuses,
} from "./utils/retentionBonus/retentionBonus.utils";
import activityRoutes from "./routes/activity/activity.route";
import kalmaRoutes from "./routes/kalma/kalma.route";
import duaRoutes from "./routes/dua/dua.route";
import referFriend from "./routes/referFriend/referFriend.route";
import quranRoute from "./routes/mushaf/mushaf.route";
import bcrypt from "bcrypt";

const app = express();
app.use(bodyParser.json({ limit: "150mb" }));
app.use(bodyParser.urlencoded({ limit: "150mb", extended: true }));
const server = http.createServer(app);

dotenv.config();

const allowedOrigins = [process.env.FRONTEND_BASEURL, "http://localhost:3000"];

app.use(
  "/uploads",
  (req, res, next) => {
    const origin = req.headers.origin;

    if (allowedOrigins.includes(origin)) {
      res.header("Access-Control-Allow-Origin", origin);
    }

    res.header("Access-Control-Allow-Methods", "GET");
    next();
  },
  express.static(path.join(__dirname, "..", "uploads")),
);
app.use(
  "/templateImage",
  express.static(path.join(__dirname, "..", "templateImages")),
);

app.use(cors({})); // todo - add origins
app.use(morgan("dev"));
app.use(express.json({ limit: "100mb" }));
app.use(express.urlencoded({ extended: false }));
app.use(compression());
// api routes
app.use("/auth", authRoute);
app.use("/user", userRoute);
app.use("/doc", docRoute);
app.use("/course", courseRoute);
app.use("/slot", slotRoute);
app.use("/teacher", teacherRoute);
app.use("/summary", summaryRoute);
app.use("/dashboard", dashboardRoute);
app.use("/notification", notificationRoute);
app.use("/logs", logsRoute);
app.use("/report", reportRoute);
app.use("/slot-history", slotHistory);
app.use("/quit-detail", quitDetail);
app.use("/transfer", transferRoute);
app.use("/analytics", analyticsRoute);
app.use("/student", student);
app.use("/global-event", globalEvent);
app.use("/warning", warningRoutes);
app.use("/emailLog", emailLogs);
app.use("/subject", subjectRoutes);
app.use("/unit", unitRoutes);
app.use("/lesson", lessonRoutes);
app.use("/file", filesRoutes);
app.use("/quiz", quizRoutes);
app.use("/quiz-attempt", quizAttempt);
app.use("/sequence", sequenceRoute);
app.use("/session", sessionRoute);
app.use("/demo-course", demoCourseRoute);
app.use("/library", libraryRoute);
app.use("/rating", ratingRoute);
app.use("/teacher-evaluation", teacherEvaluationRoute);
app.use("/retention-bonus", retentionBonusRoute);
app.use("/activity", activityRoutes);
app.use("/kalma", kalmaRoutes);
app.use("/dua", duaRoutes);
app.use("/refer-friend", referFriend);

// -------------------------BullMQ start from here --------------------

app.use("/admin/queues", bullMasterApp);
app.post("/start-queues", (req, res) => {
  allJobs(res);
});
app.post("/clear-jobs", (req, res) =>
  clearAllQueues(["NotificationQueue", "MainJobQueue", "EmailQueue"], res),
);
app.use("/mushaf", quranRoute);
// -------------------------BullMQ End  here--------------------

app.get("/", async (req, res) => {
  res.send(`Tawhid Academy ${process.env.ENV} Server is running successfully!`);
});

// app.get("/update-users", async (req, res) => {
//   // const hashedPassword = decryptPassword({ encryptedPassword });
//   const hashedPassword = await bcrypt.hash("admin123", 10);

//   await db.user.updateMany({
//     data: {
//       email: "talhaaftab661@gmail.com",
//       password: hashedPassword,
//     },
//   });

//   return res.send("All users updated successfully");
// });

// app.get('/', async (req, res) => {
//   // await db.slotHistory.deleteMany();
//   // await db.quitDetails.deleteMany();
//   // await db.slot.deleteMany();
//   await db.option.deleteMany();
//   await db.question.deleteMany();
//   await db.quiz.deleteMany();
//   res.send('Work smoothly shahmir');
// });

// app.get('/delete', async (req, res) => {
//   if (
//     process.env.DATABASE_URL !==
//     'postgresql://doadmin:AVNS_S4Rq1WxWvqsy6B3K3H6@db-postgresql-nyc3-77915-do-user-15998631-0.c.db.ondigitalocean.com:25060/defaultdb?sslmode=require'
//   ) {
//     await db.slot.updateMany({
//       where: { deleted: false },
//       data: { deleted: true },
//     });
//     return res.send(`all slots deleted successfully ${Math.random()}`);
//   }
//   return res.send('you are using production database');
// });

// -------------------------Socket start from here--------------------

server.listen(process.env.PORT, () => {
  console.log(`Running on ${process.env.PORT}`);

  // Corrects next-course classes created an hour off by an old clock-change
  // bug. Idempotent and conservative; see repair-auto-slot-times.ts.
  setTimeout(() => void repairAutoCreatedSlotTimes(), 60 * 1000).unref();
  setInterval(
    () => void repairAutoCreatedSlotTimes(),
    6 * 60 * 60 * 1000,
  ).unref();
  // retention bonus: create rows for students who reached the milestone
  // (does nothing before the rules' start date)
  const syncRetention = () =>
    syncAllRetentionBonuses().catch((error) =>
      console.log("Retention bonus sync failed", error),
    );
  // exchange rates for paying teachers outside Pakistan (Rs -> their currency)
  const refreshRates = () =>
    refreshExchangeRates().catch((error) =>
      console.log("Exchange rate refresh failed", error),
    );
  setTimeout(refreshRates, 2 * 60 * 1000).unref();
  setInterval(refreshRates, 12 * 60 * 60 * 1000).unref();
  setTimeout(syncRetention, 5 * 60 * 1000).unref();
  setInterval(syncRetention, 6 * 60 * 60 * 1000).unref();
});

const streamPipeline = promisify(pipeline);

app.get("/api/proxy-image", async (req, res) => {
  const url = Array.isArray(req.query.url) ? req.query.url[0] : req.query.url;

  if (typeof url !== "string" || !url.startsWith("http")) {
    return res.status(400).send("Invalid or missing image URL");
  }

  try {
    const response = await fetch(url);
    if (!response.ok || !response.body) {
      return res.status(500).send("Failed to fetch image");
    }

    res.setHeader(
      "Content-Type",
      response.headers.get("content-type") || "image/jpeg",
    );
    // Convert web ReadableStream to Node.js Readable stream
    // @ts-ignore
    const nodeStream = response.body as unknown as NodeJS.ReadableStream;
    await streamPipeline(nodeStream, res);
  } catch (error) {
    console.error("Proxy error:", error);
    res.status(500).send("Proxy error");
  }
});

export const io = new Server(server, {
  transports: ["websocket"],
  cors: {
    origin: process.env.FRONTEND_BASEURL,
    methods: ["GET", "POST"],
  },
});

onlineStatusSocket();
notificationSocket();
