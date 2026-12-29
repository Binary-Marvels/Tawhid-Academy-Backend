import { Request, Response } from 'express';
import db from '../../db';
import { AUTO_CREATED_SLOT_DESCRIPTION_PREFIX } from '../../utils/slot/flowise-course-transition';

const getSlotHistory = async (req: Request, res: Response) => {
  try {
    const skip = (req?.query?.skip && +req?.query?.skip) || 0;
    const take = (req?.query?.take && +req?.query?.take) || 10;
    const slotId = (req?.query?.slotId && +req?.query?.slotId) || null;

    if (!slotId) {
      return res.status(400).json({ message: `Slot not found!` });
    }

    let count = await db.slotHistory.count({
      where: {
        deleted: false,
        slotId,
      },
    });

    let history: any = await db.slotHistory.findMany({
      where: {
        deleted: false,
        slotId,
      },
      include: {
        User: {
          select: {
            id: true,
            username: true,
            role: true,
            File: true,
            Admin: { select: { id: true, firstName: true, lastName: true } },
            Agent: { select: { id: true, firstName: true, lastName: true } },
            MainScheduler: {
              select: { id: true, firstName: true, lastName: true },
            },
            Hr: {
              select: { id: true, firstName: true, lastName: true },
            },
            Scheduler: {
              select: { id: true, firstName: true, lastName: true },
            },
            Student: { select: { id: true, firstName: true, lastName: true } },
            Teacher: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    });

    const query = `
                  WITH RECURSIVE parent AS (
                      SELECT s.*
                      FROM "Slot" s
                      WHERE s.id = ${slotId} -- Start with the current slot
                      UNION ALL
                      SELECT p.*
                      FROM "Slot" p
                      INNER JOIN parent c ON p.id = c."parentId" -- Traverse upwards through the hierarchy
                      WHERE c."parentId" IS NOT NULL
                  )
                  SELECT *
                  FROM parent
                  ORDER BY id ASC -- Ensure the first parent comes first
                  LIMIT 1; -- Fetch only the first parent
                `;

    const grandParent: any = await db.$queryRawUnsafe(query);
    if (grandParent[0]?.id) {
      const parentSlotHistory = await db.slotHistory.findMany({
        where: { slotId: grandParent[0].id, deleted: false },
        include: {
          User: {
            select: {
              id: true,
              username: true,
              role: true,
              File: true,
              Admin: { select: { id: true, firstName: true, lastName: true } },
              Agent: { select: { id: true, firstName: true, lastName: true } },
              MainScheduler: {
                select: { id: true, firstName: true, lastName: true },
              },
              Hr: {
                select: { id: true, firstName: true, lastName: true },
              },
              Scheduler: {
                select: { id: true, firstName: true, lastName: true },
              },
              Student: {
                select: { id: true, firstName: true, lastName: true },
              },
              Teacher: {
                select: { id: true, firstName: true, lastName: true },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });
      history = history.map((hist: any) => {
        const match = parentSlotHistory.find(
          (parent) =>
            parent.userId === hist.userId && parent.action === hist.action
        );
        return match ? { ...match } : hist;
      });
      const parentSlotHistoryCount = await db.slotHistory.count({
        where: { slotId: grandParent[0].id, deleted: false },
      });
      count = count + parentSlotHistoryCount;
    }
    // Entries written by the automatic next-course creation carry the teacher
    // whose lesson triggered it; flag them so the screen can say "System".
    history = history.map((hist: any) => ({
      ...hist,
      isAutomatic:
        typeof hist?.description === 'string' &&
        hist.description.startsWith(AUTO_CREATED_SLOT_DESCRIPTION_PREFIX),
    }));

    return res.status(200).json({
      history,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Internal Server Error!', error });
  }
};

export { getSlotHistory };
