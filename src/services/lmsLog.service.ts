import { LmsLogAction, LmsLogEntityType, PrismaClient } from "@prisma/client";

const db = new PrismaClient();

interface CreateLmsLogParams {
  entityType: LmsLogEntityType;
  entityId: number;
  action: LmsLogAction;
  actionBy: number; // userId
  description: string;
  previousData?: Record<string, any> | null;
  currentData?: Record<string, any> | null;
  metadata?: Record<string, any> | null;
}

export const createLmsLog = async (params: CreateLmsLogParams) => {
  try {
    return await db.lmsLog.create({
      data: {
        entityType: params.entityType,
        entityId: params.entityId,
        action: params.action,
        actionBy: params.actionBy,
        description: params.description,
      },
    });
  } catch (error) {
    // Logging should never crash the main flow
    console.error("[LmsLog] Failed to create log:", error);
  }
};