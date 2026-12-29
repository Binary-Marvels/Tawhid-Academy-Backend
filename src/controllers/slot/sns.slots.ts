import { Request, Response } from "express";
import db from "../../db";
import moment from "moment-timezone";

export const getStudentNoShowSlots = async (req: Request, res: Response) => {
  const userId = req?.params?.userId;
  const status: any = req?.query?.status || "STUDENT_NO_SHOW";
  const sDate: any = req?.query?.startDate || undefined;
  const eDate: any = req?.query?.endDate || undefined;
  const skip: any = Number(req?.query?.skip) || undefined;
  const take: any = Number(req?.query?.take) || undefined;
  const selectedTimezone: any = req?.query?.selectedTimezone || 'Europe/London';
  const isWorkingHours: any = req?.query?.isWorkingHours || false;
  const isConverted: any = req?.query?.isConverted || false;

  if (!userId) {
    return res.status(400).json({ message: "userId is required!" });
  }

  let startDate: any = sDate;
  let endDate: any = eDate;

  if (isWorkingHours === "true") {
    // console.log('sDate====>>>', sDate, eDate);
    const stPkt = moment(sDate).tz("Asia/Karachi").set("hours", 15).format();
    const enDate = moment(eDate).tz("Asia/Karachi").add(16, "hours");
    const etPkt = moment(stPkt)
      .tz("Asia/Karachi")
      .add(16, "hours")
      .set({
        date: enDate.date(),
        month: enDate.month(),
        year: enDate.year(),
      })
      .format();
    startDate = moment(stPkt).tz(selectedTimezone).utc().format();
    endDate = moment(etPkt).tz(selectedTimezone).utc().format();

    // console.log('startDate inner UTC ===>>>', { startDate, endDate });
  }

  try {
    const count = await db.slot.count({
      where: {
        deleted: false,
        repeat: "no-repeat",
        ...(startDate &&
          endDate && { addTimeStart: { gte: startDate, lte: endDate } }),
        User: {
          some: {
            id: +userId,
            deleted: false,
            role: "TEACHER",
          },
        },
        ...(status !== "DEMO" ? { status: status } : { status: "COMPLETE" }),
        ...(status === "DEMO" && { slotType: "DEMO" }),
        ...(status === "DEMO" && isConverted === "true" && { converted: true }),
      },
    });

    const slots = await db.slot.findMany({
      where: {
        deleted: false,
        repeat: "no-repeat",
        ...(startDate &&
          endDate && { addTimeStart: { gte: startDate, lte: endDate } }),
        User: {
          some: {
            id: +userId,
            deleted: false,
            role: "TEACHER",
          },
        },
        ...(status !== "DEMO" ? { status: status } : { status: "COMPLETE" }),
        ...(status === "DEMO" && { slotType: "DEMO" }),
        ...(status === "DEMO" && isConverted === "true" && { converted: true }),
      },
      select: {
        id: true,
        slotType: true,
        status: true,
        addTimeStart: true,
        addTimeEnd: true,
        timezone: true,
        User: {
          where: { deleted: false },
          select: {
            id: true,
            role: true,
            Student: { select: { firstName: true, lastName: true } },
            Teacher: { select: { firstName: true, lastName: true } },
          },
        },
      },
      skip,
      take,
    });
    return res.status(200).json({
      slots,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log("error in getting slots ===>>>", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};
