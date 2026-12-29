import { Request, Response } from 'express';
import db from '../../db';
import moment from 'moment-timezone';

const getSlotsWithRRule = async (req: Request, res: Response) => {
  try {
    const getSlots = await db.slot.findMany({
      where: {
        deleted: false,
        repeat: { not: 'no-repeat' },
        rRuleEnd: { not: null },
      },
      select: {
        id: true,
        addTimeEnd: true,
        addTimeStart: true,
        addDate: true,
        rRuleEnd: true,
      },
      orderBy: { id: 'asc' },
    });
    const filteredSlots = getSlots.filter(
      (slot) =>
        moment(slot.addDate).format('HH:mm:ss') ===
        moment(slot.rRuleEnd).format('HH:mm:ss')
    );
    return res
      .status(200)
      .json({ count: filteredSlots?.length, filteredSlots });
  } catch (error) {
    console.log('error in getting slots ===>>>', error);
    return res.status(500).json({ message: 'Internal Server Error!' });
  }
};

export { getSlotsWithRRule };
