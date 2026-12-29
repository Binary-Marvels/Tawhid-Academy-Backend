import { Request, Response } from "express";
import db from "../../db";
import { removeFiles } from "../../utils/file/file.utils";
import path from "path";
import fs from "fs";

const fileUpdate = async (req: Request, res: Response) => {
  try {
    const { fileId } = req?.params;

    if (!fileId || fileId === "undefined") {
      return res.status(400).json({
        message: "File id is required!",
      });
    }

    const { file } = req as any;
    const getFileById = await db.file.findFirst({
      where: {
        id: +fileId,
      },
    });

    if (getFileById) {
      // to remove the file from upload folder
      removeFiles(getFileById);
      await db.file.update({
        where: {
          id: +getFileById.id,
        },
        data: {
          mimeType: file?.mimetype,
          url: file?.path,
        },
      });
      return res.status(200).json({
        message: " File updated successfully!",
      });
    } else {
      return res.status(400).json({ message: "File is not exist!" });
    }
  } catch (err) {
    console.log("Error", err);
    return res
      .status(500)
      .json({ message: "Internal server error!", error: err });
  }
};

const fileDelete = async (req: Request, res: Response) => {
  try {
    const { fileId } = req?.params;

    if (!fileId) {
      return res.status(400).json({
        message: "File id is required!",
      });
    }

    const getFileById = await db.file.findFirst({
      where: {
        id: +fileId,
      },
    });

    if (getFileById) {
      // to remove the file from upload folder
      removeFiles(getFileById);
      await db.file.update({
        where: {
          id: +getFileById.id,
        },
        data: { deleted: true },
      });
      return res.status(200).json({
        message: " File deleted successfully!",
      });
    } else {
      return res.status(400).json({ message: "File is not exist!" });
    }
  } catch (err) {
    console.log("Error", err);
    return res
      .status(500)
      .json({ message: "Internal server error!", error: err });
  }
};

const downloadfile = async (req: Request, res: Response): Promise<any> => {
  try {
    const { fileId } = req.params;

    if (!fileId) {
      return res.status(400).json({ message: "fileId not found!" });
    }

    const file = await db.file.findUnique({
      where: {
        id: +fileId,
        deleted: false,
      },
    });

    if (!file) {
      return res.status(404).json({ message: "file not found" });
    }

    // Resolve the absolute path to the file
    const resolvedPath = path.join(__dirname, "../../../", file.url);

    // Verify file exists before attempting to send
    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({ message: "File not found on server" });
    }

    // Set proper headers
    res.setHeader("Content-Type", file.mimeType || "application/octet-stream");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${encodeURIComponent(
        file?.url?.split("-")?.[1] || "download",
      )}"`,
    );

    // Stream the file
    const fileStream = fs.createReadStream(resolvedPath);
    fileStream.pipe(res);

    fileStream.on("error", (err: any) => {
      console.error("File stream error:", err);
      res.status(500).json({ message: "Error streaming file" });
    });
  } catch (err: any) {
    console.error("Error downloading file:", err);
    return res.status(500).json({
      message: err?.message || "An error occurred",
    });
  }
};

const fileCreate = async (req: Request, res: Response) => {
  try {
    const { file } = req as any;

    if (!file) {
      return res.status(400).json({
        message: "File is required!",
      });
    }

    const { subjectId, courseId, unitId, lessonId, quizId, demoCourseId } =
      req.body;

    const relations: any = {};

    if (subjectId)
      relations.SubjectIllustration = { connect: { id: Number(subjectId) } };
    if (courseId)
      relations.CourseIllustration = { connect: { id: Number(courseId) } };
    if (unitId)
      relations.UnitIllustration = { connect: { id: Number(unitId) } };
    if (lessonId)
      relations.LessonIllustration = { connect: { id: Number(lessonId) } };
    if (quizId) relations.Quiz = { connect: { id: Number(quizId) } };
    if (demoCourseId)
      relations.DemoCourseIllustration = {
        connect: { id: Number(demoCourseId) },
      };

    // Allow only ONE relation
    if (Object.keys(relations).length !== 1) {
      return res.status(400).json({
        message: "Provide exactly one relation ID!",
      });
    }

    await db.file.create({
      data: {
        mimeType: file.mimetype,
        url: file.path,
        ...relations,
      },
    });

    return res.status(201).json({
      message: "File uploaded successfully!",
    });
  } catch (err) {
    console.error("Error:", err);
    return res.status(500).json({
      message: "Internal server error!",
      error: err,
    });
  }
};

export { fileUpdate, fileDelete, downloadfile, fileCreate };
