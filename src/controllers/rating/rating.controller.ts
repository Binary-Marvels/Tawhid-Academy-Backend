import { Request, Response } from "express";
import db from "../../db";
import { NotificationType, RatingStatus, UserRole } from "@prisma/client";
import moment from "moment-timezone";
import { createNotification } from "../../services/notification/notification.services";
import { generateNotificationForUser } from "../../sockets/notification.socket";

const createRatingQuestions = async (req: Request, res: Response) => {
  try {
    const { questions } = req.body;
    const userId = (req as any)?.userId;

    if (!questions || !Array.isArray(questions) || questions?.length === 0) {
      return res.status(400).json({
        message: "Questions array is required",
      });
    }

    const formattedQuestions = questions?.map((q: { title: string }) => ({
      question: q?.title,
      createdById: userId,
    }));

    await db.ratingQuestion.createMany({
      data: formattedQuestions,
    });

    return res.status(200).json({
      message: "Rating questions created successfully",
    });
  } catch (err: any) {
    console.error("Error creating rating questions:", err);

    return res.status(500).json({
      message: "Internal server error",
      error: err?.message,
    });
  }
};

const updateRatingQuestion = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { title } = req.body;

    if (!title) {
      return res.status(400).json({ message: "Question title is required" });
    }

    const existingQuestion = await db.ratingQuestion.findUnique({
      where: { id: +id },
    });

    if (!existingQuestion || existingQuestion.deleted) {
      return res.status(400).json({ message: "Question not found" });
    }

    await db.ratingQuestion.update({
      where: { id: +id },
      data: { question: title },
    });

    return res.status(200).json({
      message: "Rating question updated successfully",
    });
  } catch (err: any) {
    console.error("Error updating rating question:", err);
    return res
      .status(500)
      .json({ message: "Internal server error", error: err.message });
  }
};

const getRatingQuestions = async (req: Request, res: Response) => {
  try {
    const questions = await db.ratingQuestion.findMany({
      where: {
        deleted: false,
      },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        question: true,
        createdAt: true,
        updatedAt: true,
        CreatedBy: {
          select: {
            id: true,
            username: true,
          },
        },
        _count: {
          select: {
            Answers: true,
          },
        },
      },
    });

    return res.status(200).json({
      data: questions,
    });
  } catch (err: any) {
    console.error("Error fetching rating questions:", err);
    return res.status(500).json({
      message: "Internal Server Error",
      error: err.message,
    });
  }
};

const deleteRatingQuestion = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!id) {
      return res.status(400).json({ message: "Question ID is required" });
    }

    const question = await db.ratingQuestion.findUnique({
      where: { id: +id },
    });

    if (!question || question?.deleted) {
      return res
        .status(400)
        .json({ message: "Question not found or already deleted" });
    }

    await db.ratingQuestion.update({
      where: { id: +id },
      data: { deleted: true },
    });

    return res.status(200).json({ message: "Question deleted successfully" });
  } catch (err: any) {
    console.error("Error deleting question:", err);
    return res.status(500).json({
      message: "Internal Server Error",
      error: err.message,
    });
  }
};

const createStudentRating = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const { toUserId, comment, answers } = req.body;

    if (!toUserId || !Array.isArray(answers) || answers.length === 0) {
      return res.status(400).json({
        message: "toUserId and answers are required",
      });
    }

    const toUser = await db.teacher.findFirst({
      where: { userId: toUserId },
    });

    if (!toUser) {
      return res.status(400).json({ message: "Teacher not found" });
    }

    const startOfMonth = moment().startOf("month").toDate();
    const endOfMonth = moment().endOf("month").toDate();

    const existingRating = await db.rating.findFirst({
      where: {
        fromUserId: userId,
        toUserId: toUserId,
        status: {
          in: [RatingStatus.APPROVED, RatingStatus.PENDING],
        },
        createdAt: {
          gte: startOfMonth,
          lte: endOfMonth,
        },
      },
    });

    if (existingRating) {
      return res.status(400).json({
        message: `You already rated this teacher in ${moment(
          existingRating.createdAt,
        ).format("MMMM YYYY")}.`,
        lastRatingDate: existingRating.createdAt,
      });
    }

    const questionIds = answers.map((a: any) => a.questionId);

    const existingQuestions = await db.ratingQuestion.findMany({
      where: {
        id: { in: questionIds },
        deleted: false,
      },
      select: { id: true },
    });

    const existingIds = existingQuestions?.map((q) => q?.id);

    const invalidIds = questionIds.filter((id) => !existingIds?.includes(id));

    if (invalidIds?.length > 0) {
      return res.status(400).json({
        message: `Invalid questionIds: ${invalidIds?.join(", ")}`,
      });
    }

    await db.rating.create({
      data: {
        FromUser: {
          connect: { id: userId },
        },
        ToUser: {
          connect: { id: toUserId },
        },
        comment: comment || null,
        RatingAnswers: {
          create: answers?.map((a: { questionId: number; value: number }) => ({
            questionId: a?.questionId,
            value: a?.value,
          })),
        },
      },
    });

    return res.status(201).json({
      message: "Rating submitted successfully",
    });
  } catch (err: any) {
    console.error("Error creating rating:", err);

    return res.status(500).json({
      message: "Internal Server Error",
      error: err.message,
    });
  }
};

const getStudentRatings = async (req: Request, res: Response) => {
  try {
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const search = (req.query.search as string) || undefined;
    const toUserId = req.query.toUserId
      ? Number(req.query.toUserId)
      : undefined;
    const loggedInUserId = (req as any).userId;

    const user = await db.user.findFirst({
      where: { id: loggedInUserId, deleted: false },
    });

    if (!user) {
      return res.status(400).json({ message: "user not found" });
    }

    const ratings = await db.rating.findMany({
      where: {
        ...(toUserId && { toUserId }),
        status: RatingStatus.APPROVED,
        ...(search
          ? {
              comment: {
                contains: search,
                mode: "insensitive",
              },
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      skip,
      take,
      select: {
        id: true,
        comment: true,
        createdAt: true,
        updatedAt: true,
        status: true,
        RatingAnswers: {
          select: {
            value: true,
          },
        },
        FromUser: {
          select: {
            id: true,
            username: true,
            Student: { select: { id: true, firstName: true, lastName: true } },
          },
        },
        ToUser: {
          select: {
            id: true,
            username: true,
            Teacher: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
    });

    const count = await db.rating.count({
      where: {
        ...(toUserId && { toUserId }),
        status: RatingStatus.APPROVED,
        ...(search
          ? {
              comment: {
                contains: search,
                mode: "insensitive",
              },
            }
          : {}),
      },
    });

    return res.status(200).json({
      data: ratings,
      count,
      nextFrom: count > skip + take ? skip + take : false,
    });
  } catch (err: any) {
    console.error("Error fetching ratings:", err);
    return res.status(500).json({
      message: "Internal Server Error",
      error: err.message,
    });
  }
};

export const getStudentRatingById = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);

    if (!id) {
      return res.status(400).json({
        message: "Rating ID is required",
      });
    }

    const rating = await db.rating.findUnique({
      where: { id, deleted: false },
      select: {
        id: true,
        comment: true,
        createdAt: true,
        updatedAt: true,
        status: true,
        FromUser: {
          select: {
            id: true,
            username: true,
            Student: { select: { id: true, firstName: true, lastName: true } },
          },
        },
        ToUser: {
          select: {
            id: true,
            username: true,
            Teacher: { select: { id: true, firstName: true, lastName: true } },
          },
        },
        RatingAnswers: {
          select: {
            id: true,
            value: true,
            questionId: true,
            Question: {
              select: {
                id: true,
                question: true,
              },
            },
          },
        },
      },
    });

    if (!rating) {
      return res.status(404).json({
        message: "Rating not found",
      });
    }

    return res.status(200).json({
      data: rating,
    });
  } catch (err: any) {
    console.error("Error fetching rating by id:", err);
    return res.status(500).json({
      message: "Internal Server Error",
      error: err.message,
    });
  }
};

const createSystemRating = async (req: Request, res: Response) => {
  try {
    const userId = (req as any)?.userId;
    const { type, comment } = req.body;

    if (!type) {
      return res.status(400).json({
        message: "Type is required",
      });
    }

    const existingRating = await db.systemRating.findUnique({
      where: { userId },
    });

    if (existingRating) {
      return res.status(400).json({
        message: "You have already submitted system rating",
      });
    }

    await db.systemRating.create({
      data: {
        User: { connect: { id: userId } },
        type,
        ...(comment && { comment }),
      },
    });

    return res.status(201).json({
      message: "System rating submitted successfully",
    });
  } catch (err: any) {
    console.error("Error creating system rating:", err);
    return res.status(500).json({
      message: "Internal Server Error",
      error: err.message,
    });
  }
};

const getSystemRatings = async (req: Request, res: Response) => {
  try {
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const search = (req.query.search as string) || undefined;
    const userId = req.query.userId ? Number(req.query.userId) : undefined;
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;

    if (userId) {
      const userExists = await db.user.findUnique({
        where: { id: userId, deleted: false },
      });

      if (!userExists) {
        return res.status(404).json({
          message: "User not found",
        });
      }
    }

    const ratings = await db.systemRating.findMany({
      where: {
        deleted: false,
        ...(search
          ? {
              comment: {
                contains: search,
                mode: "insensitive",
              },
            }
          : {}),
        ...(userId ? { userId } : {}),
        ...(startDate &&
          endDate && {
            createdAt: {
              gte: moment(startDate).startOf("day").utc().toDate(),
              lte: moment(endDate).endOf("day").utc().toDate(),
            },
          }),
      },
      orderBy: { createdAt: "desc" },
      skip,
      take,
      select: {
        id: true,
        type: true,
        comment: true,
        createdAt: true,
        updatedAt: true,
        User: {
          select: {
            id: true,
            username: true,
            email: true,
            Teacher: { select: { id: true, firstName: true, lastName: true } },
            Student: { select: { id: true, firstName: true, lastName: true } },
            MainScheduler: {
              select: { id: true, firstName: true, lastName: true },
            },
            Scheduler: {
              select: { id: true, firstName: true, lastName: true },
            },
            Agent: { select: { id: true, firstName: true, lastName: true } },
            Hr: { select: { id: true, firstName: true, lastName: true } },
            LmsManager: {
              select: { id: true, firstName: true, lastName: true },
            },
          },
        },
      },
    });

    const count = await db.systemRating.count({
      where: {
        deleted: false,
        ...(search
          ? {
              comment: {
                contains: search,
                mode: "insensitive",
              },
            }
          : {}),
        ...(userId ? { userId } : {}),
        ...(startDate &&
          endDate && {
            createdAt: {
              gte: moment(startDate).startOf("day").utc().toDate(),
              lte: moment(endDate).endOf("day").utc().toDate(),
            },
          }),
      },
    });

    return res.status(200).json({
      data: ratings,
      count,
      nextFrom: count > skip + take ? skip + take : false,
    });
  } catch (err: any) {
    console.error("Error fetching system ratings:", err);
    return res.status(500).json({
      message: "Internal Server Error",
      error: err.message,
    });
  }
};

const getTeacherRatings = async (req: Request, res: Response) => {
  try {
    const loggedInUserId = (req as any).userId;

    const user = await db.user.findFirst({
      where: { id: loggedInUserId, deleted: false },
    });

    if (!user) {
      return res.status(400).json({ message: "user not found" });
    }

    const teacherIdParam = req.params.teacherId;

    let targetUserId: number;

    if (
      (user?.role === UserRole.ADMIN ||
        user?.role === UserRole.LMS_MANAGER ||
        user?.role === UserRole.HR) &&
      teacherIdParam
    ) {
      targetUserId = Number(teacherIdParam);
    } else {
      targetUserId = loggedInUserId;
    }

    if (!targetUserId) {
      return res.status(400).json({
        message: "userId is required",
      });
    }

    const ratings = await db.rating.findMany({
      where: {
        toUserId: targetUserId,
        deleted: false,
      },
      select: {
        id: true,
        status: true,

        RatingAnswers: {
          select: {
            value: true,
          },
        },
      },
    });

    const starCount: any = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

    let total = 0;
    let count = 0;

    ratings.forEach((rating) => {
      rating.RatingAnswers.forEach((ans) => {
        const value = ans.value;

        if (value >= 1 && value <= 5) {
          starCount[value]++;
          total += value;
          count++;
        }
      });
    });

    const average = count ? total / count : 0;

    return res.status(200).json({
      data: {
        totalRatings: ratings.length,
        totalAnswers: count,
        averageRating: Number(average.toFixed(2)),
        stars: starCount,
      },
    });
  } catch (err: any) {
    console.error("Error fetching teacher ratings:", err);
    return res.status(500).json({
      message: "Internal Server Error",
      error: err.message,
    });
  }
};

const getTeacherRatingReview = async (req: Request, res: Response) => {
  try {
    const loggedInUserId = (req as any).userId;

    const user = await db.user.findFirst({
      where: { id: loggedInUserId, deleted: false },
    });

    if (!user) {
      return res.status(400).json({ message: "user not found" });
    }

    const teacherIdParam = req.params.teacherId;

    let targetUserId: number;

    if (
      (user?.role === UserRole.ADMIN ||
        user?.role === UserRole.LMS_MANAGER ||
        user?.role === UserRole.HR) &&
      teacherIdParam
    ) {
      targetUserId = Number(teacherIdParam);
    } else {
      targetUserId = loggedInUserId;
    }

    if (!targetUserId) {
      return res.status(400).json({
        message: "userId is required",
      });
    }

    const ratings = await db.rating.findMany({
      where: {
        toUserId: targetUserId,
        status: RatingStatus.APPROVED,
        deleted: false,
      },
      orderBy: {
        createdAt: "desc",
      },
      take: 3,
      select: {
        id: true,
        comment: true,
        createdAt: true,
        status: true,
        FromUser: {
          select: {
            id: true,
            email: true,
            File: {
              select: {
                id: true,
                url: true,
                mimeType: true,
              },
            },
            Student: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
          },
        },
        RatingAnswers: {
          select: {
            value: true,
          },
        },
      },
    });

    // ✅ Only required output
    const ratingList = ratings.map((rating) => {
      const values = rating.RatingAnswers.map((ans) => ans.value);

      const avg =
        values.length > 0
          ? values.reduce((a, b) => a + b, 0) / values.length
          : 0;

      return {
        ratingId: rating?.id,
        user: rating?.FromUser,
        values,
        comment: rating?.comment,
        average: Number(avg?.toFixed(2)),
        createdAt: rating?.createdAt,
      };
    });

    return res.status(200).json({
      ratings: ratingList,
    });
  } catch (err: any) {
    console.error("Error fetching teacher ratings:", err);
    return res.status(500).json({
      message: "Internal Server Error",
      error: err.message,
    });
  }
};

// "Ali Khan gave you a 4.5 ★ review." to the reviewed teacher. Never fails the
// approval: the notification is a side effect.
const notifyTeacherOfReview = async ({
  ratingId,
  approvedBy,
}: {
  ratingId: number;
  approvedBy: number;
}) => {
  try {
    const rating = await db.rating.findFirst({
      where: { id: ratingId, deleted: false },
      select: {
        toUserId: true,
        RatingAnswers: { select: { value: true } },
        FromUser: {
          select: {
            username: true,
            Student: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });
    if (!rating) return;

    const values = rating.RatingAnswers.map((a) => a.value).filter(
      (v) => v >= 1 && v <= 5,
    );
    const average = values.length
      ? values.reduce((sum, v) => sum + v, 0) / values.length
      : 0;
    const stars = Number(average.toFixed(1));
    const student = rating.FromUser?.Student;
    const studentName =
      `${student?.firstName ?? ""} ${student?.lastName ?? ""}`
        .replace(/\s+/g, " ")
        .trim() ||
      rating.FromUser?.username ||
      "A student";

    const notification = await db.notification.create({
      data: {
        description: stars
          ? `${studentName} gave you a ${stars} ★ review.`
          : `${studentName} gave you a review.`,
        type: NotificationType.RATING_RECEIVED,
        Rating: { connect: { id: ratingId } },
        Users: { connect: [{ id: rating.toUserId }] },
        CreatedBy: { connect: { id: approvedBy } },
      },
      select: { id: true },
    });
    if (notification) generateNotificationForUser({ userIds: [rating.toUserId] });
  } catch (error) {
    console.error("Error notifying teacher of review:", error);
  }
};

const updateRatingStatus = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const ratingId = Number(req?.params?.ratingId);
    const { status } = req.body;

    if (!ratingId || isNaN(ratingId)) {
      return res.status(400).json({
        message: "Valid ratingId is required",
      });
    }

    const allowedStatus = [RatingStatus.APPROVED, RatingStatus.REJECTED];

    if (!status || !allowedStatus.includes(status)) {
      return res.status(400).json({
        message: "Status must be APPROVED or REJECTED",
      });
    }

    const isUser = await db.user.findFirst({
      where: { id: userId, deleted: false },
    });

    const rating = await db.rating.findFirst({
      where: {
        id: ratingId,
        deleted: false,
      },
    });

    if (!rating) {
      return res.status(404).json({
        message: "Rating not found",
      });
    }

    if (rating?.status !== RatingStatus.PENDING) {
      return res.status(400).json({
        message: "Rating already processed",
      });
    }

    const updateRating = await db.rating.update({
      where: { id: ratingId },
      data: {
        status,
      },
    });

    // the teacher hears about a review once it is approved (only approved reviews
    // show on their profile), with the student's name and the review's stars
    if (updateRating?.status === RatingStatus.APPROVED) {
      await notifyTeacherOfReview({ ratingId, approvedBy: userId });
    }

    if (updateRating?.status === "REJECTED") {
      await createNotification({
        createdBy: userId,
        description: `Your rating has been rejected by ${isUser?.role} ${isUser?.username}.`,
        res,
        type: NotificationType.RATING_REJECTED,
        users: [updateRating?.fromUserId],
      });
    }

    return res.status(200).json({
      message: `Rating ${status.toLowerCase()} successfully`,
    });
  } catch (err: any) {
    console.error("Error updating rating status:", err);
    return res.status(500).json({
      message: "Internal Server Error",
      error: err.message,
    });
  }
};

const getAllRatings = async (req: Request, res: Response) => {
  try {
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const search = (req.query.search as string) || undefined;
    const toUserId = req.query.toUserId
      ? Number(req.query.toUserId)
      : undefined;
    const loggedInUserId = (req as any).userId;

    const user = await db.user.findFirst({
      where: { id: loggedInUserId, deleted: false },
    });

    if (!user) {
      return res.status(400).json({ message: "user not found" });
    }

    const ratings = await db.rating.findMany({
      where: {
        ...(toUserId && { toUserId }),
        ...(search
          ? {
              comment: {
                contains: search,
                mode: "insensitive",
              },
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      skip,
      take,
      select: {
        id: true,
        comment: true,
        createdAt: true,
        updatedAt: true,
        status: true,
        RatingAnswers: {
          select: {
            value: true,
          },
        },
        FromUser: {
          select: {
            id: true,
            username: true,
            File: {
              select: {
                id: true,
                url: true,
                mimeType: true,
              },
            },
            Student: { select: { id: true, firstName: true, lastName: true } },
          },
        },
        ToUser: {
          select: {
            id: true,
            username: true,
            Teacher: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
    });

    const count = await db.rating.count({
      where: {
        ...(toUserId && { toUserId }),
        ...(search
          ? {
              comment: {
                contains: search,
                mode: "insensitive",
              },
            }
          : {}),
      },
    });

    return res.status(200).json({
      data: ratings,
      count,
      nextFrom: count > skip + take ? skip + take : false,
    });
  } catch (err: any) {
    console.error("Error fetching ratings:", err);
    return res.status(500).json({
      message: "Internal Server Error",
      error: err.message,
    });
  }
};

const getApprovedRatings = async (req: Request, res: Response) => {
  try {
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const search = (req.query.search as string) || undefined;
    const toUserId = req.query.toUserId
      ? Number(req.query.toUserId)
      : undefined;
    const loggedInUserId = (req as any).userId;

    const user = await db.user.findFirst({
      where: { id: loggedInUserId, deleted: false },
    });

    if (!user) {
      return res.status(400).json({ message: "user not found" });
    }

    const ratings = await db.rating.findMany({
      where: {
        status: "APPROVED",
        ...(toUserId && { toUserId }),
        ...(search
          ? {
              comment: {
                contains: search,
                mode: "insensitive",
              },
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      skip,
      take,
      select: {
        id: true,
        comment: true,
        createdAt: true,
        updatedAt: true,
        status: true,
        RatingAnswers: {
          select: {
            value: true,
          },
        },
        FromUser: {
          select: {
            id: true,
            username: true,
            File: {
              select: {
                id: true,
                url: true,
                mimeType: true,
              },
            },
            Student: { select: { id: true, firstName: true, lastName: true } },
          },
        },
        ToUser: {
          select: {
            id: true,
            username: true,
            Teacher: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
    });

    const count = await db.rating.count({
      where: {
        status: "APPROVED",
        ...(toUserId && { toUserId }),
        ...(search
          ? {
              comment: {
                contains: search,
                mode: "insensitive",
              },
            }
          : {}),
      },
    });

    return res.status(200).json({
      data: ratings,
      count,
      nextFrom: count > skip + take ? skip + take : false,
    });
  } catch (err: any) {
    console.error("Error fetching ratings:", err);
    return res.status(500).json({
      message: "Internal Server Error",
      error: err.message,
    });
  }
};

export {
  createRatingQuestions,
  updateRatingQuestion,
  getRatingQuestions,
  deleteRatingQuestion,
  createStudentRating,
  createSystemRating,
  getSystemRatings,
  getStudentRatings,
  getTeacherRatings,
  getTeacherRatingReview,
  updateRatingStatus,
  getAllRatings,
  getApprovedRatings,
};
