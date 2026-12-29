import { LogAction } from '@prisma/client';

export interface createlogOperationInterface {
  description: string;
  actionBy: Number;
  performedOn?: Number[];
  action: LogAction;
}
