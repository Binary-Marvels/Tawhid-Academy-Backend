import { Request, Response } from "express";
import {
  getSlots,
  populateStats,
  slotsFormation,
} from "../../utils/summary/summary.utils";
import { initialFilterStats, initialStats } from "./summary.data";
import db from "../../db";
import { UserRole } from "@prisma/client";
import moment from "moment-timezone";

const getSummary = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    let selectedTeacher;
    const user = await db.user.findFirst({ where: { id: +userId } });

    const {
      startDate: sDate,
      endDate: eDate,
      teachers,
      agents,
      students,
      slotTypes,
      statuses,
      multipleTimeRows,
      selectedTimezone,
      isWorkingHours = false,
      ignoreArchivedUsers = "true",
    } = req.query as unknown as {
      startDate: string;
      endDate: string;
      teachers?: number[];
      agents?: number[];
      students?: number[];
      slotTypes?: string[];
      statuses?: string[];
      multipleTimeRows?: any;
      selectedTimezone: string;
      isWorkingHours?: string;
      ignoreArchivedUsers?: boolean;
    };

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

    if (!selectedTimezone) {
      return res.status(200).json({
        slotsFormatted: [],
        statsResult: {},
        parentSlots: [],
        teachers: [],
      });
    }

    const stats = initialStats;
    const filterTotalStats = initialFilterStats;

    const skipTeachers =
      (req?.query?.skipTeachers && +req?.query?.skipTeachers) || 0;
    const takeTeachers =
      (req?.query?.takeTeachers && +req?.query?.takeTeachers) || 5;
    if (user?.role === UserRole.TEACHER) {
      selectedTeacher = [user.id];
    } else {
      selectedTeacher = teachers;
    }

    // if slotType is FREE and some other status is comming then donot return any slot
    if (
      statuses &&
      statuses.length !== 0 &&
      slotTypes &&
      slotTypes.length === 1 &&
      slotTypes?.includes("FREE")
    ) {
      const statsResult = populateStats({
        stats,
        combinedSlots: [],
        filterTotalStats,
      });
      return res.status(200).json({
        slotsFormatted: [],
        statsResult,
      });
    } else {
      const {
        parentSlots,
        teachers: selectedTea,
        students: selectedStu,
      }: any = await getSlots({
        startDate,
        endDate,
        teachers: selectedTeacher,
        agentIds:
          agents && agents.length > 0
            ? agents.map((a: any) => Number(a))
            : undefined,
        // An agent may only see the demos they created themselves.
        ownDemosOnlyAgentId:
          user?.role === UserRole.AGENT ? user.id : undefined,
        students,
        slotTypes: !slotTypes
          ? undefined
          : slotTypes?.length > 0 && slotTypes?.includes("FREE") // if only FREE is comming then get all slots
            ? [
                "REGULAR",
                "COVER_UP",
                "DEMO",
                "TRAINING",
                "BREAK",
                "MEETING",
                "INTERVIEW",
                "LEAVE",
                "STUDENT_ON_LEAVE",
                "TEACHER_ON_LEAVE",
                "NOT_AVAILABLE",
                "RAMADAN_BREAK",
              ]
            : slotTypes?.filter((s: string) => s !== "FREE"), // disclude FREE from the list
        statuses,
        multipleTimeRows,
        skipTeachers,
        takeTeachers,
        ignoreArchivedUsers,
      });

      const { combinedSlots: slotsFormatted, statsResult } =
        await slotsFormation({
          parentSlots,
          startDate,
          endDate,
          slotTypes,
          statuses,
          teachers: selectedTea,
          stats,
          filterTotalStats,
          multipleTimeRows,
          selectedTimezone,
          students: selectedStu,
          SkipKey: `skip:${skipTeachers}-take:${takeTeachers}`,
        });

      return res.status(200).json({
        slotsFormatted,
        statsResult,
      });
    }
  } catch (error) {
    console.log("error in getting slots ===>>>", error);
    return res.status(500).json({ message: "Internal Server Error!" });
  }
};

export { getSummary };
