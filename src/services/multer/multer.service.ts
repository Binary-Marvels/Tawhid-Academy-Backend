import multer from "multer";
import { Request, Response, NextFunction } from "express";

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "uploads/");
  },
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${file.originalname}`);
  },
});

const fileFilter = (req: Request, file: any, cb: any) => {
  const allowedMimeTypes = [
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "text/plain",
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/gif",
    "image/bmp",
    "image/tiff",
    "image/svg+xml",
    "video/mp4",
    // audio for duas and kalmas
    "audio/mpeg",
    "audio/mp3",
    "audio/wav",
    "audio/x-wav",
    "audio/wave",
    "audio/mp4",
    "audio/x-m4a",
    "audio/aac",
    "audio/ogg",
    "audio/webm",
  ];

  const allowedExtensions =
    "TXT, PDF, DOC, DOCX, XLSX, PPTX, PNG, JPG, JPEG, WEBP, GIF, BMP, TIFF, SVG, MP4, MP3, WAV, M4A, AAC, OGG, WEBM";

  if (allowedMimeTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    const error = new Error(
      `File format ${file.mimetype} is not allowed. Allowed formats are: ${allowedExtensions}`
    );
    error.name = "INVALID_FILE_TYPE";
    cb(error, false);
  }
};

const multerInstance = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024 * 1024, // 10GB limit
  },
});

// Create a wrapper function that handles errors internally
const createUploadHandler = (uploadFunction: any) => {
  return (req: Request, res: Response, next: NextFunction) => {
    uploadFunction(req, res, (error: any) => {
      if (error) {
        // Handle multer errors
        if (error instanceof multer.MulterError) {
          let message = "";
          switch (error.code) {
            case "LIMIT_FILE_SIZE":
              message = "File size too large";
              break;
            case "LIMIT_FILE_COUNT":
              message = "Too many files uploaded";
              break;
            case "LIMIT_UNEXPECTED_FILE":
              message = "Unexpected file field";
              break;
            default:
              message = error.message;
          }
          return res.status(400).json({
            success: false,
            message: message,
            error: {
              type: "MULTER_ERROR",
              code: error.code,
            },
          });
        }

        // Handle custom file type errors
        if (error.name === "INVALID_FILE_TYPE") {
          return res.status(400).json({
            success: false,
            message: error.message,
            error: {
              type: "INVALID_FILE_TYPE",
            },
          });
        }

        // Handle other errors
        return res.status(400).json({
          success: false,
          message: error.message || "File upload failed",
          error: {
            type: "UPLOAD_ERROR",
          },
        });
      }

      // No error, continue to next middleware
      next();
    });
  };
};

// Create upload methods with built-in error handling
const upload = {
  single: (fieldName: string) =>
    createUploadHandler(multerInstance.single(fieldName)),

  array: (fieldName: string, maxCount?: number) =>
    createUploadHandler(multerInstance.array(fieldName, maxCount)),

  fields: (fields: { name: string; maxCount?: number }[]) =>
    createUploadHandler(multerInstance.fields(fields)),

  none: () => createUploadHandler(multerInstance.none()),

  any: () => createUploadHandler(multerInstance.any()),
};

// Keep the original error handling middleware for backward compatibility
export const handleMulterError = (
  error: any,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  if (error instanceof multer.MulterError) {
    let message = "";
    let statusCode = 400;

    switch (error.code) {
      case "LIMIT_FILE_SIZE":
        message = "File size too large";
        break;
      case "LIMIT_FILE_COUNT":
        message = "Too many files uploaded";
        break;
      case "LIMIT_UNEXPECTED_FILE":
        message = "Unexpected file field";
        break;
      default:
        message = error.message;
    }

    return res.status(statusCode).json({
      success: false,
      message: message,
      error: {
        type: "MULTER_ERROR",
        code: error.code,
      },
    });
  }

  if (error.name === "INVALID_FILE_TYPE") {
    return res.status(400).json({
      success: false,
      message: error.message,
      error: {
        type: "INVALID_FILE_TYPE",
      },
    });
  }

  if (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "File upload failed",
      error: {
        type: "UPLOAD_ERROR",
      },
    });
  }

  next();
};

// Legacy middleware functions (keep for backward compatibility)
export const uploadMiddleware = (fieldName: string) => [
  upload.single(fieldName),
];

export const uploadMultipleMiddleware = (
  fieldName: string,
  maxCount: number = 5
) => [upload.array(fieldName, maxCount)];

export default upload;
