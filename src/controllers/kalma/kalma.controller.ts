import { Request, Response } from "express";
import db from "../../db";
import moment from "moment-timezone";
import { getMushafSessionStudent } from "../../utils/learningAttempt/mushafSession.utils";

const addKalma = async (req: Request, res: Response) => {
  try {
    const { title, points, translation, arabic, subtitle, transliteration } =
      req.body;

    const { illustration, audio } = req.files as any;

    if (!title || !points || !translation || !arabic || !illustration?.length) {
      return res.status(400).json({ message: "Missing required fields!" });
    }

    const lastKalma = await db.kalma.findFirst({
      where: {
        deleted: false,
      },
      orderBy: {
        sequence: "desc",
      },
      select: {
        sequence: true,
      },
    });

    const kalma = await db.kalma.create({
      data: {
        title,
        point: Number(points),
        translation,
        arabic,
        sequence: (lastKalma?.sequence ?? 0) + 1,
        subtitle: subtitle?.trim() || null,
        transliteration: transliteration?.trim() || null,
        Image: {
          create: {
            url: illustration[0]?.path,
            mimeType: illustration[0]?.mimetype,
          },
        },
        ...(audio?.length
          ? {
              Audio: {
                create: { url: audio[0]?.path, mimeType: audio[0]?.mimetype },
              },
            }
          : {}),
      },
      select: {
        id: true,
        title: true,
      },
    });

    return res.status(200).json({
      message: "Kalma created successfully!",
      kalma: { id: kalma?.id, title: kalma?.title },
    });
  } catch (error) {
    console.log("Error create Kalma", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const updateKalma = async (req: Request, res: Response) => {
  try {
    const { kalmaId } = req.params;

    const {
      title,
      points,
      translation,
      arabic,
      subtitle,
      transliteration,
      removeAudio,
    } = req.body;

    const audio = (req.files as any)?.audio;

    if (!kalmaId || !title || !points || !translation || !arabic) {
      return res.status(400).json({
        message: "Missing required fields!",
      });
    }

    const kalma = await db.kalma.findFirst({
      where: {
        id: +kalmaId,
        deleted: false,
      },
    });

    if (!kalma) {
      return res.status(400).json({
        message: "Kalma not found!",
      });
    }

    await db.kalma.update({
      where: {
        id: +kalmaId,
      },
      data: {
        title,
        point: Number(points),
        translation,
        arabic,
        // left out of the request = keep what is saved
        ...(subtitle !== undefined && { subtitle: subtitle?.trim() || null }),
        ...(transliteration !== undefined && {
          transliteration: transliteration?.trim() || null,
        }),
        ...(audio?.length
          ? {
              Audio: {
                create: { url: audio[0]?.path, mimeType: audio[0]?.mimetype },
              },
            }
          : `${removeAudio}` === "true" && { Audio: { disconnect: true } }),
      },
    });

    return res.status(200).json({
      message: "Kalma updated successfully!",
    });
  } catch (error) {
    console.log("Error update Kalma", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const deletedKalma = async (req: Request, res: Response) => {
  try {
    const { kalmaId } = req.params;

    if (!kalmaId || isNaN(Number(kalmaId))) {
      return res.status(400).json({
        message: "Valid Kalma Id is required!",
      });
    }

    const kalma = await db.kalma.findFirst({
      where: {
        id: Number(kalmaId),
        deleted: false,
      },
      select: {
        id: true,
      },
    });

    if (!kalma) {
      return res.status(404).json({
        message: "Kalma not found!",
      });
    }

    await db.kalma.update({
      where: { id: +kalmaId },
      data: { deleted: true },
    });

    return res.status(200).json({
      message: "Kalma deleted successfully!",
    });
  } catch (error) {
    console.log("Error delete Kalma", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getKalmas = async (req: Request, res: Response) => {
  try {
    const skip = Number(req?.query?.skip) || 0;
    const take = Number(req?.query?.take) || 10;
    const search = req?.query?.search as string | undefined;

    const count = await db.kalma.count({
      where: {
        deleted: false,
        ...(search && {
          title: {
            contains: search,
            mode: "insensitive",
          },
        }),
      },
    });

    const kalmas = await db.kalma.findMany({
      where: {
        deleted: false,
        ...(search && {
          title: {
            contains: search,
            mode: "insensitive",
          },
        }),
      },
      skip,
      take,
      select: {
        id: true,
        title: true,
        point: true,
        arabic: true,
        translation: true,
        sequence: true,
        subtitle: true,
        transliteration: true,
        Audio: { select: { url: true, mimeType: true } },
        Image: {
          select: {
            url: true,
            mimeType: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return res.status(200).json({
      kalmas,
      count,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log("Error get Kalmas", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getSessionKalmas = async (req: Request, res: Response) => {
  try {
    const skip = Number(req?.query?.skip) || 0;
    const take = Number(req?.query?.take) || 10;
    const studentId = Number(req?.query?.studentId) || undefined;
    const search = req?.query?.search as string | undefined;

    if (!studentId) {
      return res.status(400).json({ message: "Student id is required!" });
    }

    const student = await db.student.findFirst({
      where: {
        id: studentId,
        deleted: false,
      },
      select: {
        id: true,
        userId: true,
        firstName: true,
        lastName: true,
      },
    });

    if (!student) {
      return res.status(400).json({ message: "Student not found!" });
    }

    const count = await db.kalma.count({
      where: {
        deleted: false,
        ...(search && {
          title: {
            contains: search,
            mode: "insensitive",
          },
        }),
      },
    });

    const kalmas = await db.kalma.findMany({
      where: {
        deleted: false,
        ...(search && {
          title: {
            contains: search,
            mode: "insensitive",
          },
        }),
      },
      skip,
      take,
      select: {
        id: true,
        title: true,
        point: true,
        arabic: true,
        translation: true,
        sequence: true,
        KalmaAttempts: {
          where: {
            studentId,
            isSkipped: false,
          },
          take: 1,
          orderBy: { createdAt: "desc" },
        },
        subtitle: true,
        transliteration: true,
        Audio: { select: { url: true, mimeType: true } },
        Image: {
          select: {
            url: true,
            mimeType: true,
          },
        },
      },
      orderBy: {
        createdAt: "asc",
      },
    });

    // Real position in the full list, so numbers stay right while searching.
    const order = await db.kalma.findMany({
      where: { deleted: false },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    const positionOf = new Map(order.map((row, index) => [row.id, index + 1]));

    // Most recently completed kalma for this student, so the session can open on it.
    // A kalma that was retaken (its newest attempt is no longer completed) does not count.
    const recentCompleted = await db.learningAttempt.findMany({
      where: {
        studentId,
        contentType: "KALMA",
        status: "COMPLETED",
        isSkipped: false,
        completedAt: { not: null },
        kalmaId: { not: null },
      },
      orderBy: { completedAt: "desc" },
      take: 100,
      select: { kalmaId: true },
    });
    const candidateIds = Array.from(
      new Set(recentCompleted.map((row) => row.kalmaId as number)),
    );
    const newestAttempts = candidateIds.length
      ? await db.learningAttempt.findMany({
          where: {
            studentId,
            contentType: "KALMA",
            isSkipped: false,
            kalmaId: { in: candidateIds },
          },
          orderBy: { createdAt: "desc" },
          distinct: ["kalmaId"],
          select: { kalmaId: true, status: true },
        })
      : [];
    const stillCompleted = new Set(
      newestAttempts
        .filter((row) => row.status === "COMPLETED")
        .map((row) => row.kalmaId as number),
    );
    const lastCompletedId =
      candidateIds.find((id) => stillCompleted.has(id)) ?? null;

    return res.status(200).json({
      kalmas: kalmas.map((row) => ({ ...row, position: positionOf.get(row.id) ?? null })),
      count,
      lastCompletedId,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log("Error get Kalmas", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getKalmaById = async (req: Request, res: Response) => {
  try {
    const { kalmaId } = req.params;

    if (!kalmaId || isNaN(Number(kalmaId))) {
      return res.status(400).json({
        message: "Valid kalmaId is required!",
      });
    }

    const kalma = await db.kalma.findFirst({
      where: {
        id: +kalmaId,
        deleted: false,
      },
      select: {
        id: true,
        title: true,
        point: true,
        arabic: true,
        translation: true,
        sequence: true,
        subtitle: true,
        transliteration: true,
        Audio: { select: { url: true, mimeType: true } },
        Image: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
      },
    });

    if (!kalma) {
      return res.status(404).json({
        message: "Kalma not found!",
      });
    }

    return res.status(200).json({ kalma });
  } catch (error) {
    console.log("Error get Kalma by ID", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const kalmaByStudentId = async (req: Request, res: Response) => {
  try {
    const studentId = Number(req?.params?.studentId) || undefined;
    const search = req?.query?.search || "";
    const { startDate, endDate, status } = req?.query;

    let start: Date;
    let end: Date;

    if (!startDate || !endDate) {
      start = moment()?.startOf("month").toDate();
      end = moment()?.endOf("month").toDate();
    } else {
      start = moment(startDate as string)
        .startOf("day")
        .toDate();
      end = moment(endDate as string)
        .endOf("day")
        .toDate();
    }

    if (!studentId) {
      return res.status(400).json({
        message: "Valid studentId is required!",
      });
    }

    const where: any = {
      deleted: false,
      ...(search && {
        title: {
          contains: search,
          mode: "insensitive",
        },
      }),
      KalmaAttempts: {
        some: {
          isSkipped: false,
          contentType: "KALMA",
          Student: {
            userId: studentId,
          },
          ...(startDate &&
            endDate && {
              updatedAt: {
                gte: start,
                lte: end,
              },
            }),
        },
      },
    };

    const allKalmas = await db.kalma.findMany({
      where,
      select: {
        id: true,
        title: true,
        point: true,
        translation: true,
        arabic: true,
        Image: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        KalmaAttempts: {
          // only this student's own attempts, not whoever attempted it last
          where: {
            isSkipped: false,
            contentType: "KALMA",
            Student: { userId: studentId },
          },
          orderBy: {
            updatedAt: "desc",
          },
          take: 1,
          select: {
            id: true,
            status: true,
            completedAt: true,
            obtainedPoint: true,
          },
        },
      },
      // same sequence as the teacher's list
      orderBy: { createdAt: "asc" },
    });

    // Individual counts based on each kalma's latest attempt status
    const completedCount = allKalmas.filter(
      (k) => k.KalmaAttempts[0]?.status === "COMPLETED",
    ).length;
    const assignedCount = allKalmas.filter(
      (k) => k.KalmaAttempts[0]?.status === "ASSIGNED",
    ).length;

    const kalmas =
      status === "COMPLETED" || status === "ASSIGNED"
        ? allKalmas.filter((k) => k.KalmaAttempts[0]?.status === status)
        : allKalmas;

    const count = kalmas.length;

    return res.status(200).json({
      kalmas,
      count,
      kalmaCounts: {
        completed: completedCount,
        assigned: assignedCount,
      },
    });
  } catch (error) {
    console.log("Error Activity By Student Id", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const kalmaAccountStats = async (req: Request, res: Response) => {
  try {
    const studentId = Number(req?.query?.studentId);
    const { startDate, endDate }: any = req?.query;

    if (!studentId) {
      return res.status(400).json({
        message: "Valid studentId is required!",
      });
    }

    let start: Date;
    let end: Date;

    if (!startDate || !endDate) {
      start = moment().startOf("month").toDate();
      end = moment().endOf("month").toDate();
    } else {
      start = moment(startDate as string)
        .startOf("day")
        .toDate();
      end = moment(endDate as string)
        .endOf("day")
        .toDate();
    }

    const totalKalmas = await db.kalma.count({
      where: { deleted: false },
    });

    const kalmasWithLatestAttempt = await db.kalma.findMany({
      where: {
        deleted: false,
        KalmaAttempts: {
          some: {
            isSkipped: false,
            contentType: "KALMA",
            Student: {
              userId: studentId,
            },
            ...(startDate &&
              endDate && {
                updatedAt: {
                  gte: start,
                  lte: end,
                },
              }),
          },
        },
      },
      select: {
        id: true,
        title: true,
        KalmaAttempts: {
          // only this student's own attempts, not whoever attempted it last
          where: {
            isSkipped: false,
            contentType: "KALMA",
            Student: { userId: studentId },
          },
          orderBy: { updatedAt: "desc" },
          take: 1,
          select: {
            id: true,
            status: true,
            completedAt: true,
            updatedAt: true,
            obtainedPoint: true,
          },
        },
      },
    });

    const completedKalmasList = kalmasWithLatestAttempt.filter(
      (k) => k.KalmaAttempts[0]?.status === "COMPLETED",
    );
    const assignedKalmasList = kalmasWithLatestAttempt.filter(
      (k) => k.KalmaAttempts[0]?.status === "ASSIGNED",
    );

    const completedKalmas = completedKalmasList?.length;
    const assignedKalmas = assignedKalmasList?.length;

    const totalPoints = completedKalmasList.reduce(
      (total, k) => total + (k.KalmaAttempts[0]?.obtainedPoint || 0),
      0,
    );

    const lastCompletedEntry = completedKalmasList
      .filter((k) => k.KalmaAttempts[0]?.completedAt)
      .sort(
        (a, b) =>
          new Date(b.KalmaAttempts[0]!.completedAt!).getTime() -
          new Date(a.KalmaAttempts[0]!.completedAt!).getTime(),
      )[0];

    const lastCompletedKalmas = lastCompletedEntry
      ? {
          title: lastCompletedEntry.title,
          completedAt: lastCompletedEntry.KalmaAttempts[0]?.completedAt,
        }
      : null;

    return res.status(200).json({
      totalKalmas,
      completedKalmas,
      lastCompletedKalmas,
      assignedKalmas,
      totalPoints,
    });
  } catch (error) {
    console.log("Error fetching Kalma account stats", error);

    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};

const recentlyCompletedKalmas = async (req: Request, res: Response) => {
  try {
    const studentId = Number(req?.query?.studentId);
    const { startDate, endDate }: any = req?.query;

    let start: Date;
    let end: Date;

    if (!startDate || !endDate) {
      start = moment()?.startOf("month").toDate();
      end = moment()?.endOf("month").toDate();
    } else {
      start = moment(startDate as string)
        .startOf("day")
        .toDate();
      end = moment(endDate as string)
        .endOf("day")
        .toDate();
    }

    if (!studentId) {
      return res.status(400).json({
        message: "Valid studentId is required!",
      });
    }

    const allKalmas = await db.kalma.findMany({
      where: {
        deleted: false,
        KalmaAttempts: {
          some: {
            isSkipped: false,
            contentType: "KALMA",
            Student: {
              userId: studentId,
            },
            ...(startDate &&
              endDate && {
                updatedAt: {
                  gte: start,
                  lte: end,
                },
              }),
          },
        },
      },
      select: {
        id: true,
        title: true,
        point: true,
        Image: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        KalmaAttempts: {
          // only this student's own attempts, not whoever attempted it last
          where: {
            isSkipped: false,
            contentType: "KALMA",
            Student: { userId: studentId },
          },
          orderBy: { updatedAt: "desc" },
          take: 1,
          select: {
            id: true,
            status: true,
            completedAt: true,
            updatedAt: true,
            obtainedPoint: true,
          },
        },
      },
    });

    const filteredByStatus = allKalmas?.filter(
      (a) => a?.KalmaAttempts[0]?.status === "COMPLETED",
    );

    const sortedKalmas = filteredByStatus
      .filter((kalma) => kalma.KalmaAttempts.length > 0)
      .sort((a, b) => {
        const aTime = new Date(a.KalmaAttempts[0].updatedAt).getTime();
        const bTime = new Date(b.KalmaAttempts[0].updatedAt).getTime();
        return bTime - aTime;
      })
      .slice(0, 6);

    return res.status(200).json({
      kalmas: sortedKalmas?.map((attempt) => ({
        id: attempt?.id,
        title: attempt?.title,
        Image: attempt?.Image,
        attemptId: attempt?.KalmaAttempts?.[0]?.id,
        status: attempt?.KalmaAttempts?.[0]?.status,
        completedAt: attempt?.KalmaAttempts?.[0]?.completedAt,
        updatedAt: attempt?.KalmaAttempts?.[0]?.updatedAt,
        obtainedPoint: attempt?.KalmaAttempts?.[0]?.obtainedPoint,
      })),
    });
  } catch (error) {
    console.log("Error fetching recently completed kalmas", error);

    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};

const kalmaComplete = async (req: Request, res: Response) => {
  try {
    const kalmaId = Number(req?.body?.kalmaId) || undefined;
    const lessonAttemptId = Number(req?.body?.lessonAttemptId) || undefined;
    const slotId = Number(req?.body?.slotId) || undefined;
    const learningAttemptId = Number(req?.body?.kalmaAttemptId) || undefined;

    if (!learningAttemptId) {
      // a Mushaf session has no lesson, it sends its slot instead
      if (!lessonAttemptId && !slotId) {
        return res.status(400).json({
          message: "Valid lessonAttemptId is required!",
        });
      }

      if (!kalmaId) {
        return res.status(400).json({
          message: "Valid kalmaId is required!",
        });
      }

      let studentId: number;

      if (lessonAttemptId) {
        const lessonAttempt = await db.lessonAttempt.findFirst({
          where: {
            id: lessonAttemptId,
            deleted: false,
          },
          select: {
            id: true,
            CourseEnrollment: {
              select: {
                Student: {
                  select: {
                    id: true,
                    userId: true,
                    firstName: true,
                    lastName: true,
                  },
                },
              },
            },
          },
        });

        if (!lessonAttempt) {
          return res.status(404).json({
            message: "Lesson Attemt not found!",
          });
        }

        studentId = lessonAttempt.CourseEnrollment.Student.id;
      } else {
        const student = await getMushafSessionStudent(slotId as number);

        if (!student) {
          return res.status(404).json({
            message: "Mushaf session not found!",
          });
        }

        studentId = student.id;
      }

      const kalma = await db.kalma.findFirst({
        where: {
          id: kalmaId,
          deleted: false,
        },
        select: {
          id: true,
          title: true,
          point: true,
        },
      });

      if (!kalma) {
        return res.status(404).json({
          message: "Kalma not found!",
        });
      }

      await db.learningAttempt.create({
        data: {
          kalmaId,
          lessonAttemptId,
          // only for a Mushaf session, a lesson is found through its attempt
          slotId: lessonAttemptId ? undefined : slotId,
          studentId,
          contentType: "KALMA",
          status: "COMPLETED",
          completedAt: new Date(),
          obtainedPoint: kalma?.point,
        },
      });
    } else {
      const learningAttempt = await db.learningAttempt.findFirst({
        where: {
          id: +learningAttemptId,
        },
      });

      if (!learningAttempt) {
        return res.status(400).json({
          message: "Learning Attempt not found!",
        });
      }

      const kalma = await db.kalma.findFirst({
        where: {
          id: kalmaId,
          deleted: false,
          KalmaAttempts: {
            some: {
              id: learningAttemptId,
            },
          },
        },
      });

      if (!kalma) {
        return res.status(400).json({
          message: "Kalma not found!",
        });
      }

      await db.learningAttempt.update({
        where: {
          id: +learningAttempt?.id,
        },
        data: {
          status: "COMPLETED",
          completedAt: new Date(),
          obtainedPoint: kalma?.point,
        },
      });
    }

    return res.status(200).json({
      message: "Kalma memorised!",
    });
  } catch (error) {
    console.log("Error Complete Kalma", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const kalmaRetake = async (req: Request, res: Response) => {
  try {
    const learningAttemptId = Number(req?.body?.kalmaAttemptId) || undefined;
    const lessonAttemptId = Number(req?.body?.lessonAttemptId) || undefined;
    const slotId = Number(req?.body?.slotId) || undefined;

    if (!learningAttemptId) {
      return res.status(400).json({
        message: "Valid learningAttemptId is required!",
      });
    }

    // a Mushaf session has no lesson, it sends its slot instead
    if (!lessonAttemptId && !slotId) {
      return res.status(400).json({
        message: "Valid lessonAttemptId is required!",
      });
    }

    const learningAttempt = await db.learningAttempt.findFirst({
      where: {
        id: +learningAttemptId,
      },
      select: {
        id: true,
        lessonAttemptId: true,
        studentId: true,
        Kalma: {
          select: {
            id: true,
          },
        },
      },
    });

    if (!learningAttempt) {
      return res.status(400).json({
        message: "Learning Attempt not found!",
      });
    }

    if (lessonAttemptId) {
      const lessonAttempt = await db.lessonAttempt.findFirst({
        where: {
          id: +lessonAttemptId,
        },
        select: {
          id: true,
          CourseEnrollment: {
            select: {
              Student: {
                select: {
                  id: true,
                  userId: true,
                  firstName: true,
                  lastName: true,
                },
              },
            },
          },
        },
      });

      if (!lessonAttempt) {
        return res.status(400).json({
          message: "Lesson Attempt not found!",
        });
      }
    } else {
      const student = await getMushafSessionStudent(slotId as number);

      if (!student || student.id !== learningAttempt.studentId) {
        return res.status(404).json({
          message: "Mushaf session not found!",
        });
      }
    }

    await db.learningAttempt.create({
      data: {
        kalmaId: learningAttempt?.Kalma?.id,
        lessonAttemptId,
        slotId: lessonAttemptId ? undefined : slotId,
        contentType: "KALMA",
        status: "ASSIGNED",
        studentId: learningAttempt?.studentId,
        isRetake: true,
      },
    });

    return res.status(200).json({
      message: "Kalma Retake!",
    });
  } catch (error) {
    console.log("Error Retake Kalma", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

export {
  addKalma,
  updateKalma,
  deletedKalma,
  getKalmas,
  getSessionKalmas,
  getKalmaById,
  kalmaComplete,
  kalmaRetake,
  kalmaByStudentId,
  recentlyCompletedKalmas,
  kalmaAccountStats,
};
