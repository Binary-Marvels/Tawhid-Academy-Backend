import db from '../../db';
import { createlogOperationInterface } from './logOperation.interface';

const createlogOperation = ({
  description,
  action,
  actionBy,
  performedOn,
}: createlogOperationInterface) => {
  return db.log.create({
    data: {
      action,
      description,

      ...(performedOn &&
        performedOn?.length > 0 && {
          performedOn: { connect: performedOn?.map((id: any) => id) },
        }),
      actionBy: {
        connect: {
          id: +actionBy,
        },
      },
    },
  });
};

export { createlogOperation };
