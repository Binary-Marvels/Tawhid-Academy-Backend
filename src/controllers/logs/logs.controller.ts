import { Request, Response } from "express";
import db from "../../db";

const getLogs = async (req: Request, res: Response) => {
  try {
    const skip = (req?.query?.skip && +req?.query?.skip) || 0;
    const take = (req?.query?.take && +req?.query?.take) || 10;
    // const actions: any = req?.query?.actions || [];
    const studentId = req?.query?.studentId ? +req.query.studentId : undefined;
    const userIds: any =
      req?.query?.userIds && typeof req.query.userIds === "string"
        ? JSON.parse(req.query.userIds)
        : [];
    const actions: any =
      req?.query?.actions && typeof req.query.actions === "string"
        ? JSON.parse(req.query.actions)
        : [];

    const startDate: any = req.query.startDate
      ? req.query.startDate
      : undefined;
    const endDate: any = req.query.endDate ? req.query.endDate : undefined;

    const isoDatePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

    if (
      (startDate && !isoDatePattern.test(startDate)) ||
      (endDate && !isoDatePattern.test(endDate))
    ) {
      return res.status(400).json({
        message:
          "Invalid start or end date format. Date must be in the ISO-String!",
      });
    }

    const count = await db.log.count({
      where: {
        deleted: false,
        createdAt: { gte: startDate, lte: endDate },
        ...(userIds?.length > 0 && {
          userId: {
            in: userIds,
          },
        }),

        ...(actions?.length > 0 && {
          action: {
            in: actions,
          },
        }),
        ...(studentId && {
          performedOn: {
            some: {
              id: studentId,
            },
          },
        }),
      },
    });
    const logs = await db.log.findMany({
      where: {
        deleted: false,

        ...(userIds?.length > 0 && {
          userId: {
            in: userIds,
          },
        }),
        ...(studentId && {
          performedOn: {
            some: {
              id: studentId,
            },
          },
        }),
        createdAt: { gte: startDate, lte: endDate },
        ...(actions?.length > 0 && {
          action: {
            in: actions,
          },
        }),
      },
      include: {
        actionBy: {
          select: {
            id: true,
            username: true,
            role: true,
            Admin: { select: { id: true, firstName: true, lastName: true } },
            Scheduler: {
              select: { id: true, firstName: true, lastName: true },
            },
            MainScheduler: {
              select: { id: true, firstName: true, lastName: true },
            },
            Hr: { select: { id: true, firstName: true, lastName: true } },
            Agent: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take,
    });
    return res.status(200).json({
      logs,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const downloadLogsInJson = async (req: Request, res: Response) => {
  try {
    const logs = await db.log.findMany({
      where: { deleted: false },
      include: { actionBy: { select: { username: true } } },
    });

    // Convert logs to JSON string
    const jsonLogs = JSON.stringify(logs, null, 2);

    // Set headers to inform the browser to download the file
    res.header("Content-Type", "application/json");
    res.attachment("logs.json");

    // Send the JSON data as a file
    return res.status(200).send(jsonLogs);
  } catch (error) {
    console.log("error in downloadLogsInJson", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};
const getLmsLogs = async (req: Request, res: Response) => {
  try {
    const skip = (req?.query?.skip && +req?.query?.skip) || 0;
    const take = (req?.query?.take && +req?.query?.take) || 10;

    const actionBy: any =
      req?.query?.userIds && typeof req.query.userIds === "string"
        ? JSON.parse(req.query.userIds)
        : [];

    const actions: any =
      req?.query?.actions && typeof req.query.actions === "string"
        ? JSON.parse(req.query.actions)
        : [];

    const startDate: any = req.query.startDate
      ? req.query.startDate
      : undefined;

    const endDate: any = req.query.endDate
      ? req.query.endDate
      : undefined;

    const isoDatePattern =
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

    if (
      (startDate && !isoDatePattern.test(startDate)) ||
      (endDate && !isoDatePattern.test(endDate))
    ) {
      return res.status(400).json({
        message:
          "Invalid start or end date format. Date must be in the ISO-String!",
      });
    }

    const whereClause: any = {
      deleted: false,

      createdAt: {
        ...(startDate && { gte: startDate }),
        ...(endDate && { lte: endDate }),
      },

      ...(actions?.length > 0 && {
        action: {
          in: actions,
        },
      }),
      ...(actionBy?.length > 0 && {
        actionBy: {
          in: actionBy,
        },
      }),
    };

    const count = await db.lmsLog.count({
      where: whereClause,
    });

    const logs = await db.lmsLog.findMany({
      where: whereClause,

      include: {
        ActionUser: {
          select: {
            id: true,
            username: true,
            role: true,
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
            // Scheduler: {
            //   select: {
            //     id: true,
            //     firstName: true,
            //     lastName: true,
            //   },
            // },
            // MainScheduler: {
            //   select: {
            //     id: true,
            //     firstName: true,
            //     lastName: true,
            //   },
            // },
            // Hr: {
            //   select: {
            //     id: true,
            //     firstName: true,
            //     lastName: true,
            //   },
            // },
            // Agent: {
            //   select: {
            //     id: true,
            //     firstName: true,
            //     lastName: true,
            //   },
            // },
          },
        },
      },

      orderBy: {
        createdAt: "desc",
      },

      skip,
      take,
    });

    return res.status(200).json({
      logs,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};
export { getLogs, downloadLogsInJson, getLmsLogs };
