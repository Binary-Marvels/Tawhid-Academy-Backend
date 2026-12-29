import { Request, Response } from 'express';
import moment from 'moment-timezone';
import db from '../../db';
import { SlotStatus, SlotType, UserRole } from '@prisma/client';
import { calculateGraphSalary } from '../../utils/analytics/analytics.utils';

const activeUser = async (req: Request, res: Response) => {
  try {
    const { isDashboard } = req.query;
    // Grouping active users by role and counting them
    const userCounts = await db.user.groupBy({
      by: ['role'],
      where: {
        deleted: false,
        archived: false,
      },
      _count: {
        role: true,
      },
    });

    // Organizing the counts by user role
    const counts = {
      students:
        userCounts.find((user) => user.role === UserRole.STUDENT)?._count
          .role || 0,
      teachers:
        userCounts.find((user) => user.role === UserRole.TEACHER)?._count
          .role || 0,
      otherusers: userCounts.reduce((count, user) => {
        if (user.role !== UserRole.STUDENT && user.role !== UserRole.TEACHER) {
          return count + user._count.role;
        }
        return count;
      }, 0),
    };
    let inActiveUsersCounts;
    if (isDashboard) {
      const inActiveUsers = await db.user.groupBy({
        by: ['role'],
        where: {
          deleted: false,
          archived: true,
        },
        _count: {
          role: true,
        },
      });

      // Organizing the counts by user role
      inActiveUsersCounts = {
        students:
          inActiveUsers.find((user) => user.role === UserRole.STUDENT)?._count
            .role || 0,
        teachers:
          inActiveUsers.find((user) => user.role === UserRole.TEACHER)?._count
            .role || 0,
        otherusers: inActiveUsers.reduce((count, user) => {
          if (
            user.role !== UserRole.STUDENT &&
            user.role !== UserRole.TEACHER
          ) {
            return count + user._count.role;
          }
          return count;
        }, 0),
      };
    }
    return res.status(200).json({ counts, inActiveUsersCounts });
  } catch (error) {
    console.log('error in activeUser', error);
    return res.status(500).json({ message: 'Internal Server Error!', error });
  }
};

const completeRCD = async (req: Request, res: Response) => {
  try {
    const completeSlots = await db.slot.groupBy({
      by: ['slotType'],
      where: {
        deleted: false,
        isParent: false,
        slotType: { in: [SlotType.REGULAR, SlotType.COVER_UP, SlotType.DEMO] },
        status: SlotStatus.COMPLETE,
      },
      _count: { slotType: true },
    });

    // Extracting only the counts from the result
    const counts = completeSlots.map((slot) => ({
      slotType: slot.slotType,
      count: slot._count.slotType,
    }));

    return res.status(200).json({ counts });
  } catch (error) {
    console.log('error in completeRCD', error);
    return res.status(500).json({ message: 'Internal Server Error!', error });
  }
};

// const getSalaryGraph = async (req: Request, res: Response) => {
//   try {
//     // const sDate: any = req?.query?.startDate || undefined;
//     // const eDate: any = req?.query?.endDate || undefined;
//     const startDate = moment()
//       .startOf('month')
//       .subtract(1, 'year')
//       .utc()
//       .format();
//     const endDate = moment().endOf('month').subtract(1, 'month').utc().format();
//     // const startDate = sDate
//     //   ? sDate
//     //   : moment()
//     //       .startOf('day')
//     //       // .subtract(1, 'month')
//     //       .subtract(1, 'year')
//     //       .utc()
//     //       .format();
//     // const endDate = eDate
//     //   ? eDate
//     //   : moment().subtract(1, 'month').endOf('day').utc().format();
//     // console.log('startDate', startDate, 'endDate', endDate);

//     const users: any = await db.user.findMany({
//       where: {
//         deleted: false,
//         archived: false,
//         role: UserRole.TEACHER,
//       },
//       select: {
//         id: true,
//         Teacher: {
//           select: {
//             wageRate: true,
//             PayType: true,
//           },
//         },
//       },
//     });

//     for (const user of users) {
//       const slots = await db.slot.findMany({
//         where: {
//           User: { some: { id: user.id } },
//           deleted: false,
//           OR: [
//             { slotType: SlotType.COVER_UP },
//             { slotType: SlotType.DEMO },
//             { slotType: SlotType.REGULAR },
//           ],
//           status: SlotStatus.COMPLETE,
//           addTimeStart: { gte: startDate, lte: endDate },
//         },
//         select: { addTimeStart: true, addTimeEnd: true },
//       });

//       user.Slot = slots;
//     }

//     const salaries = await calculateGraphSalary({ users, startDate, endDate });

//     return res.status(200).json({
//       salaries,
//     });
//   } catch (error) {
//     console.log('error in getSalaryGraph===>>>', error);
//     return res.status(500).json({ message: 'Internal Server Error!', error });
//   }
// };
const getSalaryGraph = async (req: Request, res: Response) => {
  try {
    const yearParam = req?.query?.year;
    const year = parseInt(yearParam as string, 10);

    const targetYear = !isNaN(year) ? year : moment().year();

    const startDate = moment()
      .year(targetYear)
      .startOf('year')
      .utc()
      .format();

    const endDate = moment()
      .year(targetYear)
      .endOf('year')
      .utc()
      .format();

    const users: any = await db.user.findMany({
      where: {
        deleted: false,
        archived: false,
        role: UserRole.TEACHER,
      },
      select: {
        id: true,
        Teacher: {
          select: {
            wageRate: true,
            PayType: true,
          },
        },
      },
    });

    for (const user of users) {
      const slots = await db.slot.findMany({
        where: {
          User: { some: { id: user?.id } },
          deleted: false,
          OR: [
            { slotType: SlotType.COVER_UP },
            { slotType: SlotType.DEMO },
            { slotType: SlotType.REGULAR },
          ],
          status: SlotStatus.COMPLETE,
          addTimeStart: { gte: startDate, lte: endDate },
        },
        select: { addTimeStart: true, addTimeEnd: true },
      });

      user.Slot = slots;
    }

    const salaries = await calculateGraphSalary({ users, startDate, endDate });

    return res.status(200).json({
      salaries,
    });
  } catch (error) {
    console.log('error in getSalaryGraph===>>>', error);
    return res.status(500).json({ message: 'Internal Server Error!', error });
  }
};

const otherStatusSlots = async (req: Request, res: Response) => {
  try {
    const completeSlots = await db.slot.groupBy({
      by: ['status'],
      where: {
        deleted: false,
        isParent: false,
        slotType: { in: [SlotType.REGULAR, SlotType.COVER_UP, SlotType.DEMO] },
        status: { notIn: [SlotStatus.FREE, SlotStatus.SCHEDULED] },
      },
      _count: { status: true },
    });

    // Extracting only the counts from the result
    const counts = completeSlots.map((slot) => ({
      status: slot.status,
      count: slot._count.status,
    }));

    return res.status(200).json({ counts });
  } catch (error) {
    console.log('error in completeRCD', error);
    return res.status(500).json({ message: 'Internal Server Error!', error });
  }
};

// const demoGraph = async (req: Request, res: Response) => {
//   try {
     
//     const sDate: any = req?.query?.startDate || undefined;
//     const eDate: any = req?.query?.endDate || undefined;
//     const startDate = sDate
//       ? sDate
//       : moment().startOf('day').subtract(1, 'month').utc().format();
//     const endDate = eDate ? eDate : moment().endOf('day').utc().format();
 
//     const demos: any = await db.$queryRaw`
//   SELECT 
//     date_trunc('day', "addTimeStart") as "date", 
//     COUNT(*) as "_count"
//   FROM 
//     "Slot"
//   WHERE 
//     "deleted" = false AND
//     "slotType" = 'DEMO' AND  
//     "addTimeStart" >= ${startDate}::timestamp AND 
//     "addTimeStart" <= ${endDate}::timestamp
//   GROUP BY 
//     date_trunc('day', "addTimeStart")
//   ORDER BY 
//     "date";
// `;
//     const converted: any = await db.$queryRaw`
//   SELECT 
//     date_trunc('day', "addTimeStart") as "date", 
//     COUNT(*) as "_count"
//   FROM 
//     "Slot"
//   WHERE 
//     "deleted" = false AND
//     "slotType" = 'DEMO' AND  
//     "converted" = true AND  
//     "addTimeStart" >= ${startDate}::timestamp AND 
//     "addTimeStart" <= ${endDate}::timestamp
//   GROUP BY 
//     date_trunc('day', "addTimeStart")
//   ORDER BY 
//     "date";
// `;
 
//     // Convert BigInt values to strings
//     const allDemos = demos?.map((row: any) => ({
//       ...row,
//       _count: row._count.toString(),
//     }));
//     // Convert BigInt values to strings
//     const convertedDemos = converted?.map((row: any) => ({
//       ...row,
//       _count: row._count.toString(),
//     }));

//     res.status(200).json({ allDemos, convertedDemos });
//   } catch (err: any) {
//     console.log('error >>>>>>>>>>>', err);
//     res.status(500).json({ message: err.message });
//   }
// };
const demoGraph = async (req: Request, res: Response) => {
  try {
    const duration: string = (req?.query?.duration as string) || 'Week'; 

  let startDate: string;
let endDate: string;

switch (duration?.toLowerCase()) {
  case 'month':
    startDate = moment().startOf('month').utc().format();
    endDate = moment().endOf('month').utc().format();
    break;
  case 'year':
    startDate = moment().startOf('year').utc().format();
    endDate = moment().endOf('year').utc().format();
    break;
  case 'week':
  default:
    startDate = moment().startOf('isoWeek').utc().format();
    endDate = moment().endOf('isoWeek').utc().format();
    break;
}


    // Query all DEMO slots
    const demos: any = await db.$queryRaw`
      SELECT 
        date_trunc('day', "addTimeStart") AS "date", 
        COUNT(*) AS "_count"
      FROM 
        "Slot"
      WHERE 
        "deleted" = false AND
        "slotType" = 'DEMO' AND  
        "addTimeStart" >= ${startDate}::timestamp AND 
        "addTimeStart" <= ${endDate}::timestamp
      GROUP BY 
        date_trunc('day', "addTimeStart")
      ORDER BY 
        "date";
    `;

    // Query converted DEMO slots
    const converted: any = await db.$queryRaw`
      SELECT 
        date_trunc('day', "addTimeStart") AS "date", 
        COUNT(*) AS "_count"
      FROM 
        "Slot"
      WHERE 
        "deleted" = false AND
        "slotType" = 'DEMO' AND  
        "converted" = true AND  
        "addTimeStart" >= ${startDate}::timestamp AND 
        "addTimeStart" <= ${endDate}::timestamp
      GROUP BY 
        date_trunc('day', "addTimeStart")
      ORDER BY 
        "date";
    `;

    // Convert BigInt counts to strings for JSON serialization
    const allDemos = demos?.map((row: any) => ({
      ...row,
      _count: row._count.toString(),
    }));

    const convertedDemos = converted?.map((row: any) => ({
      ...row,
      _count: row._count.toString(),
    }));

    res.status(200).json({ allDemos, convertedDemos });
  } catch (err: any) {
    console.error('error >>>>>>>>>>>', err);
    res.status(500).json({ message: err.message });
  }
};

const userRoles = async (req: Request, res: Response) => {
  try {
    const users = await db.user.groupBy({
      by: ['role'],
      where: {
        deleted: false,
        archived: false,
      },
      _count: true,
      _max: { createdAt: true },
    });
    res.status(200).json(users);
  } catch (err: any) {
    console.log('error >>>>>>>>>>>', err);
    res.status(500).json({ message: err.message });
  }
};

export {
  activeUser,
  completeRCD,
  otherStatusSlots,
  getSalaryGraph,
  demoGraph,
  userRoles,
};
