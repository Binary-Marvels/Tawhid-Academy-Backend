import { Request, Response } from "express";
import db from "../../db";
import moment from "moment-timezone";
import { getMushafSessionStudent } from "../../utils/learningAttempt/mushafSession.utils";

const addDua = async (req: Request, res: Response) => {
  try {
    const { title, points, translation, arabic, subtitle, transliteration } =
      req.body;

    const { illustration, audio } = req.files as any;

    if (!title || !points || !translation || !arabic || !illustration?.length) {
      return res.status(400).json({ message: "Missing required fields!" });
    }

    const lastDua = await db.dua.findFirst({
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

    const dua = await db.dua.create({
      data: {
        title,
        point: Number(points),
        translation,
        arabic,
        sequence: (lastDua?.sequence ?? 0) + 1,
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
      message: "Dua created successfully!",
      dua: { id: dua?.id, title: dua?.title },
    });
  } catch (error) {
    console.log("Error create Dua", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const updateDua = async (req: Request, res: Response) => {
  try {
    const { duaId } = req.params;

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

    if (!duaId || !title || !points || !translation || !arabic) {
      return res.status(400).json({
        message: "Missing required fields!",
      });
    }

    const dua = await db.dua.findFirst({
      where: {
        id: +duaId,
        deleted: false,
      },
    });

    if (!dua) {
      return res.status(404).json({
        message: "Dua not found!",
      });
    }

    await db.dua.update({
      where: {
        id: +duaId,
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
      message: "Dua updated successfully!",
    });
  } catch (error) {
    console.log("Error update Dua", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const deletedDua = async (req: Request, res: Response) => {
  try {
    const { duaId } = req.params;

    if (!duaId || isNaN(Number(duaId))) {
      return res.status(400).json({
        message: "Valid Dua Id is required!",
      });
    }

    const dua = await db.dua.findFirst({
      where: {
        id: Number(duaId),
        deleted: false,
      },
      select: {
        id: true,
      },
    });

    if (!dua) {
      return res.status(404).json({
        message: "Dua not found!",
      });
    }

    await db.dua.update({
      where: { id: +duaId },
      data: { deleted: true },
    });

    return res.status(200).json({
      message: "Dua deleted successfully!",
    });
  } catch (error) {
    console.log("Error delete Dua", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getDuas = async (req: Request, res: Response) => {
  try {
    const skip = Number(req?.query?.skip) || 0;
    const take = Number(req?.query?.take) || 10;
    const search = req?.query?.search as string | undefined;

    const count = await db.dua.count({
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

    const duas = await db.dua.findMany({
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
      duas,
      count,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log("Error get Duas", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getSessionDuas = async (req: Request, res: Response) => {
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

    const count = await db.dua.count({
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

    const duas = await db.dua.findMany({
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
        sequence: true,
        translation: true,
        DuaAttempts: {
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
    const order = await db.dua.findMany({
      where: { deleted: false },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    const positionOf = new Map(order.map((row, index) => [row.id, index + 1]));

    // Most recently completed dua for this student, so the session can open on it.
    // A dua that was retaken (its newest attempt is no longer completed) does not count.
    const recentCompleted = await db.learningAttempt.findMany({
      where: {
        studentId,
        contentType: "DUA",
        status: "COMPLETED",
        isSkipped: false,
        completedAt: { not: null },
        duaId: { not: null },
      },
      orderBy: { completedAt: "desc" },
      take: 100,
      select: { duaId: true },
    });
    const candidateIds = Array.from(
      new Set(recentCompleted.map((row) => row.duaId as number)),
    );
    const newestAttempts = candidateIds.length
      ? await db.learningAttempt.findMany({
          where: {
            studentId,
            contentType: "DUA",
            isSkipped: false,
            duaId: { in: candidateIds },
          },
          orderBy: { createdAt: "desc" },
          distinct: ["duaId"],
          select: { duaId: true, status: true },
        })
      : [];
    const stillCompleted = new Set(
      newestAttempts
        .filter((row) => row.status === "COMPLETED")
        .map((row) => row.duaId as number),
    );
    const lastCompletedId =
      candidateIds.find((id) => stillCompleted.has(id)) ?? null;

    return res.status(200).json({
      duas: duas.map((row) => ({ ...row, position: positionOf.get(row.id) ?? null })),
      count,
      lastCompletedId,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log("Error get Duas", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getDuaById = async (req: Request, res: Response) => {
  try {
    const { duaId } = req.params;

    if (!duaId || isNaN(Number(duaId))) {
      return res.status(400).json({
        message: "Valid duaId is required!",
      });
    }

    const dua = await db.dua.findFirst({
      where: {
        id: +duaId,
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

    if (!dua) {
      return res.status(404).json({
        message: "Dua not found!",
      });
    }

    return res.status(200).json({ dua });
  } catch (error) {
    console.log("Error get Dua by ID", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const duaByStudentId = async (req: Request, res: Response) => {
  try {
    const studentId = Number(req?.params?.studentId) || undefined;
    const search = req?.query?.search || "";
    const { startDate, endDate, status } = req.query;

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
      DuaAttempts: {
        some: {
          Student: {
            userId: studentId,
          },
          isSkipped: false,
          contentType: "DUA",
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

    const allDuas = await db.dua.findMany({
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
        DuaAttempts: {
          // only this student's own attempts, not whoever attempted it last
          where: {
            isSkipped: false,
            contentType: "DUA",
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

    // Individual counts based on each dua's latest attempt status
    const completedCount = allDuas.filter(
      (d) => d.DuaAttempts[0]?.status === "COMPLETED",
    ).length;
    const assignedCount = allDuas.filter(
      (d) => d.DuaAttempts[0]?.status === "ASSIGNED",
    ).length;

    const duas =
      status === "COMPLETED" || status === "ASSIGNED"
        ? allDuas.filter((d) => d.DuaAttempts[0]?.status === status)
        : allDuas;

    const count = duas.length;

    return res.status(200).json({
      duas,
      count,
      duaCounts: {
        completed: completedCount,
        assigned: assignedCount,
      },
    });
  } catch (error) {
    console.log("Error Activity By Student Id", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const duaAccountStats = async (req: Request, res: Response) => {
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

    const totalDuas = await db.dua.count({
      where: { deleted: false },
    });

    const duasWithLatestAttempt = await db.dua.findMany({
      where: {
        deleted: false,
        DuaAttempts: {
          some: {
            isSkipped: false,
            contentType: "DUA",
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
        DuaAttempts: {
          // only this student's own attempts, not whoever attempted it last
          where: {
            isSkipped: false,
            contentType: "DUA",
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

    const completedDuasList = duasWithLatestAttempt.filter(
      (k) => k.DuaAttempts[0]?.status === "COMPLETED",
    );
    const assignedDuasList = duasWithLatestAttempt.filter(
      (k) => k.DuaAttempts[0]?.status === "ASSIGNED",
    );

    const completedDuas = completedDuasList?.length;
    const assignedDuas = assignedDuasList?.length;

    const totalPoints = completedDuasList.reduce(
      (total, k) => total + (k.DuaAttempts[0]?.obtainedPoint || 0),
      0,
    );

    const lastCompletedEntry = completedDuasList
      .filter((k) => k.DuaAttempts[0]?.completedAt)
      .sort(
        (a, b) =>
          new Date(b.DuaAttempts[0]!.completedAt!).getTime() -
          new Date(a.DuaAttempts[0]!.completedAt!).getTime(),
      )[0];

    const lastCompletedDua = lastCompletedEntry
      ? {
          title: lastCompletedEntry.title,
          completedAt: lastCompletedEntry.DuaAttempts[0]?.completedAt,
        }
      : null;

    return res.status(200).json({
      totalDuas,
      completedDuas,
      lastCompletedDua,
      assignedDuas,
      totalPoints,
    });
  } catch (error) {
    console.log("Error fetching Dua account stats", error);

    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};

const recentlyCompletedDuas = async (req: Request, res: Response) => {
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

    const allDuas = await db.dua.findMany({
      where: {
        deleted: false,
        DuaAttempts: {
          some: {
            isSkipped: false,
            contentType: "DUA",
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
        DuaAttempts: {
          // only this student's own attempts, not whoever attempted it last
          where: {
            isSkipped: false,
            contentType: "DUA",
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

    const filteredByStatus = allDuas.filter(
      (a) => a.DuaAttempts[0]?.status === "COMPLETED",
    );

    const sortedDuas = filteredByStatus
      .filter((dua) => dua.DuaAttempts.length > 0)
      .sort((a, b) => {
        const aTime = new Date(a.DuaAttempts[0].updatedAt).getTime();
        const bTime = new Date(b.DuaAttempts[0].updatedAt).getTime();
        return bTime - aTime;
      })
      .slice(0, 6);

    return res.status(200).json({
      duas: sortedDuas?.map((attempt) => ({
        id: attempt?.id,
        title: attempt?.title,
        Image: attempt?.Image,
        attemptId: attempt?.DuaAttempts[0]?.id,
        status: attempt?.DuaAttempts[0]?.status,
        completedAt: attempt?.DuaAttempts[0]?.completedAt,
        updatedAt: attempt?.DuaAttempts[0]?.updatedAt,
        obtainedPoint: attempt?.DuaAttempts[0]?.obtainedPoint,
      })),
    });
  } catch (error) {
    console.log("Error fetching recently completed duas", error);

    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};

const duaComplete = async (req: Request, res: Response) => {
  try {
    const duaId = Number(req?.body?.duaId) || undefined;
    const lessonAttemptId = Number(req?.body?.lessonAttemptId) || undefined;
    const slotId = Number(req?.body?.slotId) || undefined;
    const learningAttemptId = Number(req?.body?.duaAttemptId) || undefined;

    if (!learningAttemptId) {
      // a Mushaf session has no lesson, it sends its slot instead
      if (!lessonAttemptId && !slotId) {
        return res.status(400).json({
          message: "Valid lessonAttemptId is required!",
        });
      }

      if (!duaId) {
        return res.status(400).json({
          message: "Valid duaId is required!",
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

      const dua = await db.dua.findFirst({
        where: {
          id: duaId,
          deleted: false,
        },
        select: {
          id: true,
          title: true,
          point: true,
        },
      });

      if (!dua) {
        return res.status(404).json({
          message: "Dua not found!",
        });
      }

      await db.learningAttempt.create({
        data: {
          duaId,
          lessonAttemptId,
          // only for a Mushaf session, a lesson is found through its attempt
          slotId: lessonAttemptId ? undefined : slotId,
          studentId,
          contentType: "DUA",
          status: "COMPLETED",
          completedAt: new Date(),
          obtainedPoint: dua?.point,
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

      const dua = await db.dua.findFirst({
        where: {
          id: duaId,
          deleted: false,
          DuaAttempts: {
            some: {
              id: learningAttemptId,
            },
          },
        },
      });

      if (!dua) {
        return res.status(400).json({
          message: "Dua not found!",
        });
      }

      await db.learningAttempt.update({
        where: {
          id: +learningAttempt?.id,
        },
        data: {
          status: "COMPLETED",
          completedAt: new Date(),
          obtainedPoint: dua?.point,
        },
      });
    }

    return res.status(200).json({
      message: "Dua memorised!",
    });
  } catch (error) {
    console.log("Error Complete Dua", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const duaRetake = async (req: Request, res: Response) => {
  try {
    // console.log({ body: req?.body });
    const learningAttemptId = Number(req?.body?.duaAttemptId) || undefined;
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
        Dua: {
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
        duaId: learningAttempt?.Dua?.id,
        lessonAttemptId,
        slotId: lessonAttemptId ? undefined : slotId,
        contentType: "DUA",
        status: "ASSIGNED",
        studentId: learningAttempt?.studentId,
        isRetake: true,
      },
    });

    return res.status(200).json({
      message: "Dua Retake!",
    });
  } catch (error) {
    console.log("Error Retake Dua", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

export {
  addDua,
  updateDua,
  deletedDua,
  getDuas,
  getSessionDuas,
  getDuaById,
  duaComplete,
  duaRetake,
  duaByStudentId,
  recentlyCompletedDuas,
  duaAccountStats,
};
