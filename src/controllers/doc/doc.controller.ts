import { Request, Response } from "express";
import db from "../../db";
import { LogAction, UserRole } from "@prisma/client";
import { errorThrower } from "../../utils/error-func";
import { File } from "../../common-interface-types/file.interface";
import path from "path";
import deleteFile from "../../services/file/file.services";
import { createlogOperation } from "../../services/logOperation/logOperation";

const addDocs = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const username = req.params.username;

    if (typeof username !== "string" || username.trim() === "") {
      return res.status(400).json({ message: "username is required!" });
    }

    const files: File[] = req.files as File[];

    errorThrower({
      status: 400,
      condition: files.length === 0,
      message: "File list must contain at least one file!",
      res,
    });

    const userInfo = await db.user.findFirst({
      where: { username, deleted: false },
      include: {
        Agent: true,
        Hr: true,
        MainScheduler: true,
        Scheduler: true,
        Teacher: true,
      },
    });

    errorThrower({
      status: 400,
      condition: !userInfo,
      message: "User not exists!",
      res,
    });

    let profileId: number | undefined = undefined;
    if (userInfo?.role === UserRole.TEACHER) {
      profileId = userInfo?.Teacher?.id;
    } else if (userInfo?.role === UserRole.HR) {
      profileId = userInfo?.Hr?.id;
    } else if (userInfo?.role === UserRole.MAIN_SCHEDULER) {
      profileId = userInfo?.MainScheduler?.id;
    } else if (userInfo?.role === UserRole.SCHEDULER) {
      profileId = userInfo?.Scheduler?.id;
    } else if (userInfo?.role === UserRole.AGENT) {
      profileId = userInfo?.Agent?.id;
    }

    errorThrower({
      status: 400,
      condition: !profileId,
      message: "Profile id must not be null!",
      res,
    });

    const documentAddition = db.file.createMany({
      data: files?.map((file) => ({
        url: file.path,
        mimeType: file.mimetype,
        agentId: userInfo?.role === UserRole.AGENT ? profileId : undefined,
        hrId: userInfo?.role === UserRole.HR ? profileId : undefined,
        mainSchedulerId:
          userInfo?.role === UserRole.MAIN_SCHEDULER ? profileId : undefined,
        schedulerId:
          userInfo?.role === UserRole.SCHEDULER ? profileId : undefined,
        teacherId: userInfo?.role === UserRole.TEACHER ? profileId : undefined,
      })),
      skipDuplicates: true,
    });
    const logOperation = createlogOperation({
      action: LogAction.DOC_ADDED,
      description: `${userInfo?.username}'s document added successfully!`,
      actionBy: +userId,
    });

    // Execute transaction
    await db.$transaction([documentAddition, logOperation]);
    return res.status(200).json({ message: "Docs added successfully!" });
  } catch (error) {
    console.log("error===>", error);
    return res.status(400).json({ message: "Internal Server Error!", error });
  }
};

const deleteDoc = async (req: Request, res: Response) => {
  try {
    if (!req.query.fileId || !req.query.userId)
      return res
        .status(400)
        .json({ message: "fileId and userId are required!" });

    const fileId: number = +req.query.fileId;
    const userId: number = +req.query.userId;
    const adminId = (req as any).userId;

    const userInfo = await db.user.findFirst({
      where: { id: +userId, deleted: false },
      include: {
        Hr: true,
        Teacher: true,
        MainScheduler: true,
        Scheduler: true,
        Agent: true,
      },
    });

    let profileId: number | undefined = undefined;
    if (userInfo?.role === UserRole.TEACHER) {
      profileId = userInfo?.Teacher?.id;
    } else if (userInfo?.role === UserRole.HR) {
      profileId = userInfo?.Hr?.id;
    } else if (userInfo?.role === UserRole.MAIN_SCHEDULER) {
      profileId = userInfo?.MainScheduler?.id;
    } else if (userInfo?.role === UserRole.SCHEDULER) {
      profileId = userInfo?.Scheduler?.id;
    } else if (userInfo?.role === UserRole.AGENT) {
      profileId = userInfo?.Agent?.id;
    }

    errorThrower({
      status: 400,
      condition: !fileId,
      message: "File id is required!",
      res,
    });

    const file = await db.file.findFirst({
      where: {
        id: +fileId,
        agentId: userInfo?.role === UserRole.AGENT ? profileId : undefined,
        hrId: userInfo?.role === UserRole.HR ? profileId : undefined,
        mainSchedulerId:
          userInfo?.role === UserRole.MAIN_SCHEDULER ? profileId : undefined,
        schedulerId:
          userInfo?.role === UserRole.SCHEDULER ? profileId : undefined,
        teacherId: userInfo?.role === UserRole.TEACHER ? profileId : undefined,
      },
      include: { User: true },
    });

    if (!file) return res.status(400).json({ message: "File not found!" });

    const fileDeleted = db.file.update({
      where: { id: +fileId },
      data: { deleted: true },
    });
    const parentDirectory = path.resolve(__dirname, "..", "..", "..");
    const fileName = path.basename(file.url);
    const filePathToDelete = path.join(parentDirectory, "uploads", fileName);

    await deleteFile(filePathToDelete);

    const logOperation = createlogOperation({
      action: LogAction.DOC_DELETED,
      description: `${file?.User?.username}'s document deleted successfully!`,
      actionBy: +adminId,
    });

    // Execute transaction
    await db.$transaction([fileDeleted, logOperation]);

    return res.status(200).json({ message: "File deleted successfully!" });
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

export { addDocs, deleteDoc };
