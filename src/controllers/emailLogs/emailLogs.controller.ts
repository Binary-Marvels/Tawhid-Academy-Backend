import { Request, Response } from 'express';
import db from '../../db';
import { EmailStatus } from '@prisma/client';
import moment from 'moment-timezone';

const getEmailLogs = async (req: Request, res: Response) => {
  try {
    const skip = (req?.query?.skip && +req?.query?.skip) || 0;
    const take = (req?.query?.take && +req?.query?.take) || 10;
    const status: any = req?.query?.status;
    const userId: any =
      req?.query?.userId && typeof req.query.userId === 'string'
        ? +req?.query?.userId
        : undefined;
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
          'Invalid start or end date format. Date must be in the ISO-String!',
      });
    }

    const count = await db.emailLog.count({
      where: {
        deleted: false,
        createdAt: { gte: startDate, lte: endDate },

        ...(userId && { User: { deleted: false, id: userId } }),
        ...(status?.length > 0 && { status: status }),
      },
    });
    const emailLogs = await db.emailLog.findMany({
      where: {
        deleted: false,
        ...(userId && { User: { deleted: false, id: userId } }),
        createdAt: { gte: startDate, lte: endDate },
        ...(status?.length > 0 && { status: status }),
      },
    });
    return res.status(200).json({
      emailLogs,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Internal Server Error!', error });
  }
};
const getEmailLogsForGraph = async (req: Request, res: Response) => {
  try {
    const duration: string = (req?.query?.duration as string) || 'Week'; 
    
    let startDate: string;
    let endDate: string;
    let groupByFormat: string;

    switch (duration?.toLowerCase()) {
      case 'month':
        startDate = moment()?.startOf('month')?.utc()?.format();
        endDate = moment()?.endOf('month')?.utc()?.format();
        groupByFormat = 'day';
        break;
      case 'year':
        startDate = moment()?.startOf('year')?.utc()?.format();
        endDate = moment()?.endOf('year')?.utc()?.format();
        groupByFormat = 'month';
        break;
      case 'week':
      default:
        startDate = moment()?.startOf('isoWeek')?.utc()?.format();
        endDate = moment()?.endOf('isoWeek')?.utc()?.format();
        groupByFormat = 'day';
        break;
    }

    const emailLogs: any = await db.$queryRaw`
      SELECT 
        date_trunc(${groupByFormat}, "createdAt") AS "period",
        "status", 
        COUNT(*) AS "_count"
      FROM 
        "EmailLog"
      WHERE 
        "deleted" = false AND
        "createdAt" >= ${startDate}::timestamp AND 
        "createdAt" <= ${endDate}::timestamp
      GROUP BY 
        period, "status"
      ORDER BY 
        period;
    `;

    // Fix BigInt issue:
    const sanitizedEmailLogs = emailLogs?.map((row: any) => ({
      ...row,
      _count: Number(row._count),
    }));

    res.status(200).json({
      duration,
      startDate,
      endDate,
      data: sanitizedEmailLogs,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to get email logs data.' });
  }
};


export { getEmailLogs ,getEmailLogsForGraph};
