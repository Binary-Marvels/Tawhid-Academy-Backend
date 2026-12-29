import { QuizAttemptStage, UserRole } from "@prisma/client";
import db from "../../db";
import { Request, Response } from "express";
import { latestAnswerPerQuestion } from "../../utils/quiz/answer-marks";

// Marks and total for an attempt with each question counted once. A quiz
// submitted twice stored its answers twice, which doubled both numbers.
const attemptMarks = (answers: any[] | null | undefined) => {
  const once = latestAnswerPerQuestion(answers);
  return {
    totalObtainedMarks: once.reduce((s, a) => s + (a.obtainedMarks || 0), 0),
    totalMarks: once.reduce((s, a) => s + (a.Question?.marks || 0), 0),
  };
};

const getAllCheckQuizRequests = async (req: Request, res: Response) => {
  try {
    const loggedInUserId = (req as any).userId;

    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;

    const teacherId = req.query?.teacherId ? Number(req.query.teacherId) : null;

    const { startDate, endDate, lessonId, studentId, search } = req.query;

    let isTeacher: any = null;

    if (teacherId) {
      isTeacher = await db.user.findFirst({
        where: {
          Teacher: { id: teacherId },
          deleted: false,
        },
      });

      if (!isTeacher) {
        return res.status(400).json({
          message: "Invalid teacherUserId provided",
        });
      }
    }

    const isUser = await db.user.findUnique({
      where: { id: Number(loggedInUserId), deleted: false },
    });

    let userId: number | undefined = undefined;

    if (
      isUser?.role === UserRole.ADMIN ||
      isUser?.role === UserRole.HR ||
      isUser?.role === UserRole.LMS_MANAGER ||
      isUser?.role === UserRole.AGENT
    ) {
      userId = teacherId ? isTeacher?.id : undefined;
    } else if (isUser?.role === UserRole.TEACHER) {
      userId = loggedInUserId;
    }

    const whereClause: any = {
      QuizAttempt: {
        status: {
          in: [QuizAttemptStage.UNDER_REVIEW, QuizAttemptStage.ATTEMPTED],
        },
        ...(studentId && {
          Student: { User: { id: Number(studentId) } },
        }),
        ...(lessonId && {
          Quiz: {
            Lesson: { some: { id: Number(lessonId) } },
          },
        }),
        ...(search && {
          Quiz: {
            title: {
              contains: search,
              mode: "insensitive",
            },
          },
        }),
      },
    };

    if (userId) {
      whereClause.Teacher = {
        deleted: false,
        User: { deleted: false, archived: false, id: +userId },
      };
    }

    if (startDate || endDate) {
      whereClause.createdAt = {};
      if (startDate) whereClause.createdAt.gte = new Date(startDate as string);
      if (endDate) whereClause.createdAt.lte = new Date(endDate as string);
    }

    const count = await db.checkQuizRequest.count({ where: whereClause });

    const requests = await db.checkQuizRequest.findMany({
      where: whereClause,
      include: {
        QuizAttempt: {
          include: {
            LessonAttempt: {
              where: {
                deleted: false,
                Lesson: {
                  deleted: false,
                  ...(lessonId && { id: Number(lessonId) }),
                },
              },
              select: { Lesson: { select: { id: true, title: true } } },
            },
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                User: {
                  select: {
                    id: true,
                    File: { select: { id: true, mimeType: true, url: true } },
                  },
                },
              },
            },
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                User: {
                  select: {
                    id: true,
                    ReceivedRatings: {
                      where: { deleted: false, status: "APPROVED" },
                      select: {
                        id: true,
                        RatingAnswers: {
                          select: {
                            id: true,
                            value: true,
                          },
                        },
                      },
                    },
                    File: { select: { id: true, mimeType: true, url: true } },
                  },
                },
              },
            },
            AnswerAttempts: {
              select: {
                id: true,
                obtainedMarks: true,
                Question: { select: { id: true, marks: true } },
              },
            },
            Quiz: { select: { id: true, title: true } },
          },
        },
      },
      skip,
      take,
      orderBy: { createdAt: "desc" },
    });

    const updatedRequests = requests.map((r) => {
      const { totalObtainedMarks, totalMarks } = attemptMarks(
        r?.QuizAttempt?.AnswerAttempts,
      );
      return { ...r, totalObtainedMarks, totalMarks };
    });

    return res.status(200).json({
      requests: updatedRequests,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.error("Error fetching check quiz requests:", error);
    return res.status(500).json({
      message: "Failed to fetch check quiz requests",
      error,
    });
  }
};

const getAllAlreadyCheckedQuizRequests = async (
  req: Request,
  res: Response,
) => {
  try {
    const loggedInUserId = (req as any).userId;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const teacherId = req.query?.teacherId ? Number(req.query.teacherId) : null;

    const { startDate, endDate, lessonId, studentId, search }: any = req.query;

    let isTeacher: any = null;
    if (teacherId) {
      isTeacher = await db.user.findFirst({
        where: { Teacher: { id: teacherId }, deleted: false },
      });

      if (!isTeacher) {
        return res.status(400).json({ message: "Invalid teacherUserId" });
      }
    }

    const isUser = await db.user.findUnique({
      where: { id: Number(loggedInUserId), deleted: false },
      select: {
        id: true,
        role: true,
        Student: { select: { id: true } },
      },
    });

    if (!isUser) return res.status(400).json({ message: "Invalid user" });

    let userId: number | undefined = undefined;

    if (["ADMIN", "HR", "LMS_MANAGER"].includes(isUser.role)) {
      userId = teacherId ? isTeacher?.id : undefined;
    } else if (isUser.role === UserRole.TEACHER) {
      userId = loggedInUserId;
    } else if (isUser.role === UserRole.STUDENT) {
      if (!studentId) {
        return res.status(400).json({
          message: "studentId is required for students",
        });
      }

      if (Number(studentId) !== isUser?.id) {
        return res.status(403).json({
          message: "Students can only view their own quiz",
        });
      }
    }

    const whereClause: any = {
      status: QuizAttemptStage.RESULT_ANNOUNCED,
      ...(studentId && { Student: { User: { id: Number(studentId) } } }),
      ...(lessonId && {
        LessonAttempt: {
          Lesson: { id: Number(lessonId), deleted: false },
        },
      }),
      ...(search && {
        Quiz: {
          title: {
            contains: search,
            mode: "insensitive",
          },
        },
      }),
    };

    if (userId) {
      whereClause.Teacher = { userId: Number(userId) };
    }

    if (startDate || endDate) {
      whereClause.createdAt = {};
      if (startDate) whereClause.createdAt.gte = new Date(startDate as string);
      if (endDate) whereClause.createdAt.lte = new Date(endDate as string);
    }

    const checkedGroups = await db.quizAttempt.groupBy({
      by: ["quizId", "studentId"],
      where: whereClause,
    });

    const count = checkedGroups?.length ?? 0;

    const requests = await db.quizAttempt.findMany({
      where: whereClause,
      distinct: ["quizId", "studentId"],
      include: {
        Quiz: { select: { id: true, title: true } },
        Student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            User: {
              select: {
                id: true,
                File: { select: { id: true, url: true, mimeType: true } },
              },
            },
          },
        },
        Teacher: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            User: {
              select: {
                id: true,
                ReceivedRatings: {
                  where: { deleted: false, status: "APPROVED" },
                  select: {
                    id: true,
                    RatingAnswers: {
                      select: {
                        id: true,
                        value: true,
                      },
                    },
                  },
                },
                File: { select: { id: true, mimeType: true, url: true } },
              },
            },
          },
        },
        LessonAttempt: {
          select: { id: true, Lesson: { select: { id: true, title: true } } },
        },
        AnswerAttempts: {
          select: {
            id: true,
            obtainedMarks: true,
            Question: { select: { id: true, marks: true } },
          },
        },
        CheckQuizRequest: true,
      },
      skip,
      take,
      orderBy: { createdAt: "desc" },
    });

    const updatedRequests = requests.map((r) => {
      const { totalObtainedMarks, totalMarks } = attemptMarks(
        r.AnswerAttempts,
      );
      return { ...r, totalObtainedMarks, totalMarks };
    });

    return res.status(200).json({
      requests: updatedRequests,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.error("Error fetching already checked quiz requests:", error);
    return res.status(500).json({
      message: "Failed to fetch already checked quiz requests",
      error,
    });
  }
};

const getAllAttemptedQuizRequests = async (req: Request, res: Response) => {
  try {
    const loggedInUserId = (req as any).userId;

    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const teacherId = req.query?.teacherId ? Number(req.query.teacherId) : null;
    const { startDate, endDate, lessonId, studentId, search } = req.query;

    // --- shared role/teacher resolution ---
    let isTeacher: any = null;
    if (teacherId) {
      isTeacher = await db.user.findFirst({
        where: { Teacher: { id: teacherId }, deleted: false },
      });
      if (!isTeacher) {
        return res
          .status(400)
          .json({ message: "Invalid teacherUserId provided" });
      }
    }

    const isUser = await db.user.findUnique({
      where: { id: Number(loggedInUserId), deleted: false },
      select: { id: true, role: true, Student: { select: { id: true } } },
    });

    if (!isUser) return res.status(400).json({ message: "Invalid user" });

    let userId: number | undefined = undefined;

    if (
      isUser.role === UserRole.ADMIN ||
      isUser.role === UserRole.HR ||
      isUser.role === UserRole.LMS_MANAGER
    ) {
      userId = teacherId ? isTeacher?.id : undefined;
    } else if (isUser.role === UserRole.TEACHER) {
      userId = loggedInUserId;
    } else if (isUser.role === UserRole.STUDENT) {
      if (!studentId) {
        return res
          .status(400)
          .json({ message: "studentId is required for students" });
      }
      if (Number(studentId) !== isUser?.id) {
        return res
          .status(403)
          .json({ message: "Students can only view their own quiz" });
      }
    }

    // --- date filter (shared shape) ---
    const dateFilter: any = {};
    if (startDate || endDate) {
      dateFilter.createdAt = {};
      if (startDate) dateFilter.createdAt.gte = new Date(startDate as string);
      if (endDate) dateFilter.createdAt.lte = new Date(endDate as string);
    }

    // --- pending (CheckQuizRequest) where clause ---
    const pendingWhere: any = {
      QuizAttempt: {
        status: {
          in: [QuizAttemptStage.UNDER_REVIEW, QuizAttemptStage.ATTEMPTED],
        },
        ...(studentId && { Student: { User: { id: Number(studentId) } } }),
        ...(lessonId && {
          Quiz: { Lesson: { some: { id: Number(lessonId) } } },
        }),
        ...(search && {
          Quiz: {
            title: {
              contains: search,
              mode: "insensitive",
            },
          },
        }),
      },
      ...dateFilter,
    };
    if (userId) {
      pendingWhere.Teacher = {
        deleted: false,
        User: { deleted: false, archived: false, id: +userId },
      };
    }

    // --- checked (QuizAttempt) where clause ---
    const checkedWhere: any = {
      status: QuizAttemptStage.RESULT_ANNOUNCED,
      ...(studentId && { Student: { User: { id: Number(studentId) } } }),
      ...(lessonId && {
        LessonAttempt: { Lesson: { id: Number(lessonId), deleted: false } },
      }),
      ...dateFilter,
      ...(search && {
        Quiz: {
          title: {
            contains: search,
            mode: "insensitive",
          },
        },
      }),
    };
    if (userId) {
      checkedWhere.Teacher = { userId: Number(userId) };
    }

    // Fetch skip+take from each source so that after merging and re-sorting
    // by createdAt, slicing to [skip, skip+take) is still accurate.
    const fetchLimit = skip + take;

    const [pendingCount, pendingRequests, checkedGroups, checkedRequests] =
      await Promise.all([
        db.checkQuizRequest.count({ where: pendingWhere }),
        db.checkQuizRequest.findMany({
          where: pendingWhere,
          include: {
            QuizAttempt: {
              include: {
                LessonAttempt: {
                  where: {
                    deleted: false,
                    Lesson: {
                      deleted: false,
                      ...(lessonId && { id: Number(lessonId) }),
                    },
                  },
                  select: { Lesson: { select: { id: true, title: true } } },
                },
                Student: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    User: {
                      select: {
                        id: true,
                        File: {
                          select: { id: true, mimeType: true, url: true },
                        },
                      },
                    },
                  },
                },
                Teacher: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    User: {
                      select: {
                        id: true,
                        ReceivedRatings: {
                          where: { deleted: false, status: "APPROVED" },
                          select: {
                            id: true,
                            RatingAnswers: {
                              select: { id: true, value: true },
                            },
                          },
                        },
                        File: {
                          select: { id: true, mimeType: true, url: true },
                        },
                      },
                    },
                  },
                },
                AnswerAttempts: {
                  select: {
                    id: true,
                    obtainedMarks: true,
                    Question: { select: { id: true, marks: true } },
                  },
                },
                Quiz: { select: { id: true, title: true } },
              },
            },
          },
          take: fetchLimit,
          orderBy: { createdAt: "desc" },
        }),
        db.quizAttempt.groupBy({
          by: ["quizId", "studentId"],
          where: checkedWhere,
        }),
        db.quizAttempt.findMany({
          where: checkedWhere,
          distinct: ["quizId", "studentId"],
          include: {
            Quiz: { select: { id: true, title: true } },
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                User: {
                  select: {
                    id: true,
                    File: { select: { id: true, mimeType: true, url: true } },
                  },
                },
              },
            },
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                User: {
                  select: {
                    id: true,
                    ReceivedRatings: {
                      where: { deleted: false, status: "APPROVED" },
                      select: {
                        id: true,
                        RatingAnswers: { select: { id: true, value: true } },
                      },
                    },
                    File: { select: { id: true, mimeType: true, url: true } },
                  },
                },
              },
            },
            LessonAttempt: {
              select: {
                id: true,
                Lesson: { select: { id: true, title: true } },
              },
            },
            AnswerAttempts: {
              select: {
                id: true,
                obtainedMarks: true,
                Question: { select: { id: true, marks: true } },
              },
            },
            CheckQuizRequest: true,
          },
          take: fetchLimit,
          orderBy: { createdAt: "desc" },
        }),
      ]);

    const checkedCount = checkedGroups.length;

    const withMarks = (list: any[], getAttempts: (r: any) => any[]) =>
      list.map((r) => {
        const { totalObtainedMarks, totalMarks } = attemptMarks(getAttempts(r));
        return { ...r, totalObtainedMarks, totalMarks };
      });

    const taggedPending = withMarks(
      pendingRequests,
      (r) => r?.QuizAttempt?.AnswerAttempts || [],
    ).map((r) => ({ ...r, type: "pending" as const }));
    const taggedChecked = withMarks(
      checkedRequests,
      (r) => r.AnswerAttempts,
    ).map((r) => ({
      ...r,
      type: "checked" as const,
    }));

    const merged = [...taggedPending, ...taggedChecked]
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )
      .slice(skip, skip + take);

    const totalCount = pendingCount + checkedCount;

    return res.status(200).json({
      requests: merged,
      count: totalCount,
      nextFrom: totalCount >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.error("Error fetching quiz requests:", error);
    return res.status(500).json({
      message: "Failed to fetch quiz requests",
      error,
    });
  }
};

const getQuizStats = async (req: Request, res: Response) => {
  try {
    const loggedInUserId = (req as any).userId;
    const teacherId = req.query?.teacherId ? Number(req.query.teacherId) : null;

    const { startDate, endDate, lessonId, studentId, status } = req.query;

    let isTeacher: any = null;
    if (teacherId) {
      isTeacher = await db.user.findFirst({
        where: { Teacher: { id: teacherId }, deleted: false },
      });

      if (!isTeacher) {
        return res.status(400).json({ message: "Invalid teacherUserId" });
      }
    }

    const isUser = await db.user.findUnique({
      where: { id: Number(loggedInUserId), deleted: false },
      select: {
        id: true,
        role: true,
        Student: { select: { id: true } },
      },
    });

    if (!isUser) return res.status(400).json({ message: "Invalid user" });

    let userId: number | undefined = undefined;

    if (["ADMIN", "HR", "LMS_MANAGER"].includes(isUser.role)) {
      userId = teacherId ? isTeacher?.id : undefined;
    } else if (isUser.role === UserRole.TEACHER) {
      userId = loggedInUserId;
    } else if (isUser.role === UserRole.STUDENT) {
      if (!studentId) {
        return res.status(400).json({
          message: "studentId is required for students",
        });
      }

      if (Number(studentId) !== isUser?.id) {
        return res.status(403).json({
          message: "Students can only view their own quiz",
        });
      }
    }

    // --- resolve status filter ---
    const statusParam = (status as string)?.toLowerCase() || "all";

    const statusMap: Record<string, QuizAttemptStage[]> = {
      all: [
        QuizAttemptStage.UNDER_REVIEW,
        QuizAttemptStage.ATTEMPTED,
        QuizAttemptStage.RESULT_ANNOUNCED,
      ],
      completed: [QuizAttemptStage.RESULT_ANNOUNCED],
      in_progress: [QuizAttemptStage.UNDER_REVIEW, QuizAttemptStage.ATTEMPTED],
    };

    const statusFilter = statusMap[statusParam];

    if (!statusFilter) {
      return res.status(400).json({
        message: "Invalid status. Must be one of: all, completed, in_progress",
      });
    }

    const whereClause: any = {
      status: { in: statusFilter },
      ...(studentId && { Student: { User: { id: Number(studentId) } } }),
      ...(lessonId && {
        LessonAttempt: {
          Lesson: { id: Number(lessonId), deleted: false },
        },
      }),
    };

    if (userId) {
      whereClause.Teacher = { userId: Number(userId) };
    }

    if (startDate || endDate) {
      whereClause.createdAt = {};
      if (startDate) whereClause.createdAt.gte = new Date(startDate as string);
      if (endDate) whereClause.createdAt.lte = new Date(endDate as string);
    }

    const requests = await db.quizAttempt.findMany({
      where: whereClause,
      select: {
        id: true,
        startedAt: true,
        endedAt: true,
        Quiz: { select: { id: true, title: true } },
        AnswerAttempts: {
          select: {
            id: true,
            obtainedMarks: true,
            Question: { select: { id: true, marks: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const dateFilter: any = {};
    if (startDate || endDate) {
      dateFilter.createdAt = {};
      if (startDate) dateFilter.createdAt.gte = new Date(startDate as string);
      if (endDate) dateFilter.createdAt.lte = new Date(endDate as string);
    }

    // --- pending (CheckQuizRequest) where clause ---
    const pendingWhere: any = {
      QuizAttempt: {
        status: {
          in: [QuizAttemptStage.UNDER_REVIEW, QuizAttemptStage.ATTEMPTED],
        },
        ...(studentId && { Student: { User: { id: Number(studentId) } } }),
        ...(lessonId && {
          Quiz: { Lesson: { some: { id: Number(lessonId) } } },
        }),
      },
      ...dateFilter,
    };
    if (userId) {
      pendingWhere.Teacher = {
        deleted: false,
        User: { deleted: false, archived: false, id: +userId },
      };
    }

    // --- checked (QuizAttempt) where clause ---
    const checkedWhere: any = {
      status: QuizAttemptStage.RESULT_ANNOUNCED,
      ...(studentId && { Student: { User: { id: Number(studentId) } } }),
      ...(lessonId && {
        LessonAttempt: { Lesson: { id: Number(lessonId), deleted: false } },
      }),
      ...dateFilter,
    };
    if (userId) {
      checkedWhere.Teacher = { userId: Number(userId) };
    }

    const [pendingCount, checkedGroups] = await Promise.all([
      db.checkQuizRequest.count({ where: pendingWhere }),
      db.quizAttempt.groupBy({
        by: ["quizId", "studentId"],
        where: checkedWhere,
      }),
    ]);

    const checkedCount = checkedGroups.length;

    // Compute per-attempt totals + time spent
    const scored = requests.map((r) => {
      const { totalObtainedMarks, totalMarks } = attemptMarks(
        r.AnswerAttempts,
      );
      const percentage =
        totalMarks > 0 ? (totalObtainedMarks / totalMarks) * 100 : 0;

      // Only count time for attempts that actually have both timestamps
      // (in-progress attempts may have startedAt but no endedAt yet).
      const timeSpentSeconds =
        r.startedAt && r.endedAt
          ? Math.max(
              0,
              Math.floor(
                (new Date(r.endedAt).getTime() -
                  new Date(r.startedAt).getTime()) /
                  1000,
              ),
            )
          : 0;

      return {
        quizId: r.Quiz?.id,
        quizTitle: r.Quiz?.title,
        totalObtainedMarks,
        totalMarks,
        percentage,
        timeSpentSeconds,
      };
    });

    let totalQuizzes = 0;

    if (status === "all") {
      totalQuizzes = pendingCount + checkedCount;
    } else if (status === "completed") {
      totalQuizzes = checkedCount;
    } else if (status === "in_progress") {
      totalQuizzes = pendingCount;
    }

    const averageScore =
      scored.length > 0
        ? Math.round(
            scored.reduce((sum, s) => sum + s.percentage, 0) / scored.length,
          )
        : 0;

    // "Highest Score" is the best single attempt, shown as obtained/total (e.g. 30/30)
    const highest = scored.reduce<(typeof scored)[number] | null>(
      (best, curr) => {
        if (!best) return curr;
        if (
          curr.percentage > best.percentage ||
          (curr.percentage === best.percentage &&
            curr.totalObtainedMarks > best.totalObtainedMarks)
        ) {
          return curr;
        }
        return best;
      },
      null,
    );

    const totalTimeSpentSeconds = scored.reduce(
      (sum, s) => sum + s.timeSpentSeconds,
      0,
    );

    const hours = Math.floor(totalTimeSpentSeconds / 3600);
    const minutes = Math.floor((totalTimeSpentSeconds % 3600) / 60);
    const seconds = totalTimeSpentSeconds % 60;

    const totalTimeSpentFormatted =
      hours > 0
        ? `${hours}h ${minutes}m`
        : minutes > 0
          ? `${minutes}m ${seconds}s`
          : `${seconds}s`;

    return res.status(200).json({
      totalQuizzes,
      averageScore,
      highestScore: highest
        ? {
            obtainedMarks: highest.totalObtainedMarks,
            totalMarks: highest.totalMarks,
            quizTitle: highest.quizTitle,
          }
        : null,
      totalTimeSpentSeconds,
      totalTimeSpentFormatted,
    });
  } catch (error) {
    console.error("Error fetching quiz stats:", error);
    return res.status(500).json({
      message: "Failed to fetch quiz stats",
      error,
    });
  }
};

export {
  getAllCheckQuizRequests,
  getAllAlreadyCheckedQuizRequests,
  getAllAttemptedQuizRequests,
  getQuizStats,
};
