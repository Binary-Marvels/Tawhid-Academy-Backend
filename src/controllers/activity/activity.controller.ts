import { Request, Response } from "express";
import db from "../../db";
import { UserRole } from "@prisma/client";
import moment from "moment-timezone";
import { title } from "process";

// Ids sent as an array or (multipart forms) a JSON string; undefined when not sent
const parseIds = (ids: any): number[] | undefined => {
  if (ids === undefined || ids === null || ids === "") return undefined;
  const parsed = typeof ids === "string" ? JSON.parse(ids) : ids;
  return Array.from(new Set<number>(parsed.map(Number)));
};

const demoCoursesExist = async (demoCourseIds: number[]) => {
  if (!demoCourseIds.length) return true;
  const count = await db.demoCourse.count({
    where: { id: { in: demoCourseIds }, deleted: false },
  });
  return count === demoCourseIds.length;
};

const addActivity = async (req: Request, res: Response) => {
  try {
    const { title, tag, points, lessonIds, demoCourseIds, description, html } =
      req.body;

    const parsedLessonIds =
      (typeof lessonIds === "string" ? JSON.parse(lessonIds) : lessonIds) ?? [];
    const parsedDemoCourseIds = parseIds(demoCourseIds);

    const { illustration } = req.files as any;

    if (
      !title ||
      !points ||
      !tag ||
      (!parsedLessonIds?.length && !parsedDemoCourseIds?.length) ||
      !illustration?.length ||
      !description ||
      !html
    ) {
      return res.status(400).json({ message: "Missing required fields!" });
    }

    const lessons = await db.lesson.findMany({
      where: {
        id: {
          in: parsedLessonIds.map(Number),
        },
        deleted: false,
      },
      select: {
        id: true,
      },
    });

    if (lessons?.length !== parsedLessonIds?.length) {
      return res
        .status(400)
        .json({ message: "One or more lessons not found!" });
    }

    if (!(await demoCoursesExist(parsedDemoCourseIds ?? []))) {
      return res
        .status(400)
        .json({ message: "One or more demo courses not found!" });
    }

    const activitySequenceData = await Promise.all(
      parsedLessonIds.map(async (lessonId: number) => {
        const lastSequence = await db.activityLessonSequence.findFirst({
          where: {
            lessonId: Number(lessonId),
            deleted: false,
          },
          orderBy: {
            sequence: "desc",
          },
        });

        return {
          lessonId: Number(lessonId),
          sequence: (lastSequence?.sequence ?? 0) + 1,
        };
      }),
    );

    const activity = await db.activity.create({
      data: {
        title,
        point: Number(points),
        tag,
        description,
        embeddedIframeHtml: html,
        ActivitySequence: {
          create: activitySequenceData,
        },
        ...(parsedDemoCourseIds?.length && {
          DemoCourse: { connect: parsedDemoCourseIds.map((id) => ({ id })) },
        }),
        ...(illustration?.length > 0 && {
          Image: {
            create: {
              url: illustration[0]?.path,
              mimeType: illustration[0]?.mimetype,
            },
          },
        }),
      },
      select: {
        id: true,
        title: true,
      },
    });

    return res.status(200).json({
      message: "Activity created successfully!",
      activity: { id: activity?.id, title: activity?.title },
    });
  } catch (error) {
    console.log("Error create Activity", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const updateActivity = async (req: Request, res: Response) => {
  try {
    const { activityId } = req.params;

    const { title, tag, points, lessonIds, demoCourseIds, description, html } =
      req.body;

    const parsedLessonIds =
      (typeof lessonIds === "string" ? JSON.parse(lessonIds) : lessonIds) ?? [];
    const parsedDemoCourseIds = parseIds(demoCourseIds);

    if (
      !activityId ||
      !title ||
      !points ||
      !tag ||
      (!parsedLessonIds?.length && !parsedDemoCourseIds?.length) ||
      !description ||
      !html
    ) {
      return res.status(400).json({
        message: "Missing required fields!",
      });
    }

    const activity = await db.activity.findFirst({
      where: {
        id: +activityId,
        deleted: false,
      },
    });

    if (!activity) {
      return res.status(404).json({
        message: "Activity not found!",
      });
    }

    const lessons = await db.lesson.findMany({
      where: {
        id: {
          in: parsedLessonIds?.map(Number),
        },
        deleted: false,
      },
      select: {
        id: true,
      },
    });

    if (lessons?.length !== parsedLessonIds?.length) {
      return res.status(400).json({
        message: "One or more lessons not found!",
      });
    }

    if (!(await demoCoursesExist(parsedDemoCourseIds ?? []))) {
      return res
        .status(400)
        .json({ message: "One or more demo courses not found!" });
    }

    const existingRelations = await db.activityLessonSequence.findMany({
      where: {
        activityId: +activityId,
      },
    });

    const activeLessonIds = existingRelations
      .filter((x) => !x?.deleted)
      .map((x) => x?.lessonId);

    const lessonIdsToDelete = activeLessonIds.filter(
      (id) => !parsedLessonIds?.includes(id),
    );

    const lessonIdsToAdd = parsedLessonIds.filter(
      (id: number) => !activeLessonIds?.includes(id),
    );

    await db.$transaction(async (tx) => {
      await tx.activity.update({
        where: {
          id: +activityId,
        },
        data: {
          title,
          point: Number(points),
          tag,
          description,
          embeddedIframeHtml: html,
          // not sent: leave the linked demo courses as they are
          ...(parsedDemoCourseIds && {
            DemoCourse: { set: parsedDemoCourseIds.map((id) => ({ id })) },
          }),
        },
      });

      // Soft delete removed lessons
      if (lessonIdsToDelete?.length > 0) {
        await tx.activityLessonSequence.updateMany({
          where: {
            activityId: +activityId,
            lessonId: {
              in: lessonIdsToDelete,
            },
            deleted: false,
          },
          data: {
            deleted: true,
          },
        });
      }

      // Add / Restore lessons
      for (const lessonId of lessonIdsToAdd) {
        const existingRelation = existingRelations.find(
          (x) => x?.lessonId === lessonId,
        );

        // Restore previously deleted relation
        if (existingRelation) {
          await tx.activityLessonSequence.update({
            where: {
              id: existingRelation?.id,
            },
            data: {
              deleted: false,
            },
          });

          continue;
        }

        // Create brand-new relation
        const lastSequence = await tx.activityLessonSequence.findFirst({
          where: {
            lessonId,
            deleted: false,
          },
          orderBy: {
            sequence: "desc",
          },
        });

        await tx.activityLessonSequence.create({
          data: {
            activityId: +activityId,
            lessonId,
            sequence: (lastSequence?.sequence ?? 0) + 1,
          },
        });
      }
    });

    return res.status(200).json({
      message: "Activity updated successfully!",
    });
  } catch (error) {
    console.log("Error update Activity", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const deletedActivity = async (req: Request, res: Response) => {
  try {
    const { activityId } = req.params;

    if (!activityId || isNaN(Number(activityId))) {
      return res.status(400).json({
        message: "Valid activityId is required!",
      });
    }

    const activity = await db.activity.findFirst({
      where: {
        id: Number(activityId),
        deleted: false,
      },
      select: {
        id: true,
      },
    });

    if (!activity) {
      return res.status(400).json({
        message: "Activity not found!",
      });
    }

    await db.$transaction([
      db.activity.update({
        where: { id: +activityId },
        data: { deleted: true },
      }),
      db.activityLessonSequence.updateMany({
        where: {
          activityId: +activityId,
        },
        data: {
          deleted: true,
        },
      }),
    ]);

    return res.status(200).json({
      message: "Activity deleted successfully!",
    });
  } catch (error) {
    console.log("Error delete Activity", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getActivities = async (req: Request, res: Response) => {
  try {
    const skip = Number(req?.query?.skip) || 0;
    const take = Number(req?.query?.take) || 10;
    const lessonId = Number(req?.query?.lessonId) || undefined;
    const unitId = Number(req?.query?.unitId) || undefined;
    const courseId = Number(req?.query?.courseId) || undefined;
    // demo sessions: only the activities linked to this demo course
    const demoCourseId = Number(req?.query?.demoCourseId) || undefined;
    const search = req?.query?.search as string | undefined;
    // all=true: every activity, not only those from lessons the teacher has taught. Used by
    // demo sessions, which have no lesson, so the teacher can show any activity
    const all = req?.query?.all === "true";

    const userId = (req as any).userId;

    let teacherId: number | undefined;

    const user = await db.user.findFirst({
      where: {
        id: userId,
        deleted: false,
      },
      select: {
        id: true,
        role: true,
      },
    });

    if (user?.role === UserRole.TEACHER && !all) {
      const teacher = await db.teacher.findUnique({
        where: {
          userId: user.id,
        },
        select: {
          id: true,
        },
      });

      teacherId = teacher?.id;
    }

    const where: any = {
      deleted: false,
      ...(search && {
        title: {
          contains: search,
          mode: "insensitive",
        },
      }),
      ...(demoCourseId && {
        DemoCourse: { some: { id: demoCourseId, deleted: false } },
      }),
    };

    // Build the nested Lesson filter for unit/course, merged with teacher filter
    const lessonFilter: any = {};

    if (unitId || courseId) {
      lessonFilter.Unit = {
        some: {
          deleted: false,
          ...(unitId && { id: unitId }),
          ...(courseId && {
            Course: {
              some: {
                id: courseId,
                deleted: false,
              },
            },
          }),
        },
      };
    }

    // Teacher-specific filter merges into the same Lesson object
    if (user?.role === UserRole.TEACHER && teacherId) {
      lessonFilter.LessonAttempt = {
        some: {
          teacherId,
          deleted: false,
        },
      };
    }

    // Only set ActivitySequence if any relevant filter is active
    if (
      lessonId ||
      unitId ||
      courseId ||
      (user?.role === UserRole.TEACHER && teacherId)
    ) {
      where.ActivitySequence = {
        some: {
          deleted: false,
          ...(lessonId && { lessonId }),
          ...(Object.keys(lessonFilter).length > 0 && {
            Lesson: lessonFilter,
          }),
        },
      };
    }

    const count = await db.activity.count({ where });

    const activities = await db.activity.findMany({
      where,
      skip,
      take,
      include: {
        Image: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        DemoCourse: {
          where: { deleted: false },
          select: { id: true, title: true },
        },
        ActivitySequence: {
          where: {
            deleted: false,
          },
          include: {
            Lesson: {
              select: {
                id: true,
                title: true,
                Unit: {
                  where: { deleted: false },
                  select: {
                    id: true,
                    Course: {
                      where: { deleted: false },
                      select: { id: true },
                    },
                  },
                },
              },
            },
          },
          orderBy: {
            sequence: "asc",
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    const activitiesWithCounts = activities.map((activity) => {
      const lessonIds = new Set<number>();
      const unitIds = new Set<number>();
      const courseIds = new Set<number>();

      activity.ActivitySequence.forEach((seq) => {
        const lesson = seq.Lesson;
        if (!lesson) return;

        lessonIds.add(lesson.id);

        lesson.Unit?.forEach((unit) => {
          unitIds.add(unit.id);
          unit.Course?.forEach((course) => {
            courseIds.add(course.id);
          });
        });
      });

      return {
        ...activity,
        totalLessons: lessonIds.size,
        totalUnits: unitIds.size,
        totalCourses: courseIds.size,
      };
    });

    return res.status(200).json({
      activities: activitiesWithCounts,
      count,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log("Error get Activities", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getActivityById = async (req: Request, res: Response) => {
  try {
    const { activityId } = req.params;

    if (!activityId || isNaN(Number(activityId))) {
      return res.status(400).json({
        message: "Valid activityId is required!",
      });
    }

    const activity = await db.activity.findFirst({
      where: {
        id: +activityId,
        deleted: false,
      },
      select: {
        id: true,
        tag: true,
        title: true,
        point: true,
        description: true,
        embeddedIframeHtml: true,
        Image: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        DemoCourse: {
          where: { deleted: false },
          select: { id: true, title: true },
        },
        // Removed lessons are soft deleted; leave them out so the edit
        // form doesn't show (and re-save) them.
        ActivitySequence: {
          where: {
            deleted: false,
          },
          select: {
            Lesson: {
              select: {
                id: true,
                title: true,
              },
            },
          },
        },
      },
    });

    if (!activity) {
      return res.status(404).json({
        message: "Activity not found!",
      });
    }

    return res.status(200).json({ activity });
  } catch (error) {
    console.log("Error get Activity by ID", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const activityByLessonId = async (req: Request, res: Response) => {
  try {
    const lessonId = Number(req?.params?.lessonId) || undefined;
    const studentId = Number(req?.query?.studentId) || 0;

    if (!lessonId) {
      return res.status(400).json({
        message: "Valid lessonId is required!",
      });
    }

    if (!studentId) {
      return res.status(400).json({
        message: "Valid studentId is required!",
      });
    }

    const lesson = await db.lesson.findFirst({
      where: {
        id: +lessonId,
        deleted: false,
      },
    });

    if (!lesson) {
      return res.status(404).json({
        message: "Lesson not found!",
      });
    }

    const student = await db.student.findFirst({
      where: {
        id: +studentId,
        deleted: false,
      },
    });

    if (!student) {
      return res.status(404).json({
        message: "Student not found!",
      });
    }

    const lessonActivities = await db.activityLessonSequence.findMany({
      where: {
        lessonId,
        deleted: false,
      },
      select: {
        id: true,
        sequence: true,
        Activity: {
          select: {
            id: true,
            tag: true,
            title: true,
            point: true,
            description: true,
            embeddedIframeHtml: true,
            ActivityAttempts: {
              where: {
                studentId,
                isSkipped: false,
                contentType: "ACTIVITY",
              },
              take: 1,
              orderBy: { createdAt: "desc" },
              select: {
                id: true,
                status: true,
                isRetake: true,
              },
            },
            Image: {
              select: {
                id: true,
                url: true,
                mimeType: true,
              },
            },
          },
        },
      },
    });

    return res.status(200).json({
      activities: lessonActivities,
    });
  } catch (error) {
    console.log("Error Activity By Lesson Id", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const activityByStudentId = async (req: Request, res: Response) => {
  try {
    const studentId = Number(req?.params?.studentId) || undefined;
    const search = req?.query?.search || "";
    const lessonId = Number(req?.query?.lessonId) || undefined;
    const unitId = Number(req?.query?.unitId) || undefined;
    const courseId = Number(req?.query?.courseId) || undefined;
    const { startDate, endDate, status, takeMin } = req?.query;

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
      ActivityAttempts: {
        some: {
          isSkipped: false,
          contentType: "ACTIVITY",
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

    const lessonFilter: any = {};

    if (unitId || courseId) {
      lessonFilter.Unit = {
        some: {
          deleted: false,
          ...(unitId && { id: unitId }),
          ...(courseId && {
            Course: {
              some: {
                id: courseId,
                deleted: false,
              },
            },
          }),
        },
      };
    }

    // Only set ActivitySequence if any relevant filter is active
    if (lessonId || unitId || courseId) {
      where.ActivitySequence = {
        some: {
          deleted: false,
          ...(lessonId && { lessonId }),
          ...(Object.keys(lessonFilter).length > 0 && {
            Lesson: lessonFilter,
          }),
        },
      };
    }

    const allActivities = await db.activity.findMany({
      where,
      select: {
        id: true,
        tag: true,
        title: true,
        point: true,
        description: true,
        Image: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        ActivityAttempts: {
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

    // Individual counts based on each activity's latest attempt status
    const completedCount = allActivities.filter(
      (a) => a.ActivityAttempts[0]?.status === "COMPLETED",
    ).length;
    const assignedCount = allActivities.filter(
      (a) => a.ActivityAttempts[0]?.status === "ASSIGNED",
    ).length;

    const filteredByStatus =
      status === "COMPLETED" || status === "ASSIGNED"
        ? allActivities.filter((a) => a.ActivityAttempts[0]?.status === status)
        : allActivities;

    const count = filteredByStatus.length;

    // Sort so the most recently completed/updated activity comes first
    const sortedActivities = [...filteredByStatus].sort((a, b) => {
      const aTime = a.ActivityAttempts[0]?.updatedAt
        ? new Date(a.ActivityAttempts[0].updatedAt).getTime()
        : 0;
      const bTime = b.ActivityAttempts[0]?.updatedAt
        ? new Date(b.ActivityAttempts[0].updatedAt).getTime()
        : 0;
      return bTime - aTime;
    });

    const activities =
      takeMin === "true" ? sortedActivities.slice(0, 12) : sortedActivities;

    return res.status(200).json({
      activities,
      count,
      activityCounts: {
        completed: completedCount,
        assigned: assignedCount,
      },
    });
  } catch (error) {
    console.log("Error Activity By Student Id", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const activityByTeacherId = async (req: Request, res: Response) => {
  try {
    const teacherId = Number(req?.params?.teacherId) || undefined;
    const skip = Number(req?.query?.skip) || 0;
    const take = Number(req?.query?.take) || 10;
    const startDate: any = req?.query?.startDate || undefined;
    const endDate: any = req?.query?.endDate || undefined;

    if (!teacherId) {
      return res.status(400).json({
        message: "Valid teacherId is required!",
      });
    }

    const where: any = {
      deleted: false,
      ActivityAttempts: {
        some: {
          Teacher: {
            id: teacherId,
          },
          isSkipped: false,
          ...(startDate &&
            endDate && {
              updatedAt: {
                gte: startDate,
                lte: endDate,
              },
            }),
          contentType: "ACTIVITY",
        },
      },
    };

    const count = await db.activity.count({
      where,
    });

    const activities = await db.activity.findMany({
      where,
      skip,
      take,
      select: {
        id: true,
        tag: true,
        title: true,
        point: true,
        description: true,
        Image: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        ActivityAttempts: {
          orderBy: { updatedAt: "desc" },
          take: 1,
          select: {
            id: true,
            status: true,
            completedAt: true,
            updatedAt: true,
            obtainedPoint: true,
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
            Teacher: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        },
      },
    });

    return res.status(200).json({
      activities,
      count,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log("Error Activity By Student Id", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const activityAccountStats = async (req: Request, res: Response) => {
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

    const totalActivities = await db.activity.count({
      where: {
        deleted: false,
        // demo-only activities are never assigned to students
        NOT: {
          DemoCourse: { some: {} },
          ActivitySequence: { none: { deleted: false } },
        },
      },
    });

    const activitiesWithLatestAttempt = await db.activity.findMany({
      where: {
        deleted: false,
        ActivityAttempts: {
          some: {
            isSkipped: false,
            contentType: "ACTIVITY",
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
        ActivityAttempts: {
          orderBy: { updatedAt: "desc" },
          take: 1,
          select: {
            id: true,
            status: true,
            completedAt: true,
            obtainedPoint: true,
          },
        },
      },
    });

    const completedActivitiesList = activitiesWithLatestAttempt.filter(
      (k) => k.ActivityAttempts[0]?.status === "COMPLETED",
    );
    const assignedActivitiesList = activitiesWithLatestAttempt.filter(
      (k) => k.ActivityAttempts[0]?.status === "ASSIGNED",
    );

    const completedActivities = completedActivitiesList?.length;
    const assignedActivities = assignedActivitiesList?.length;

    const totalPoints = completedActivitiesList.reduce(
      (total, k) => total + (k.ActivityAttempts[0]?.obtainedPoint || 0),
      0,
    );

    const lastCompletedEntry = completedActivitiesList
      .filter((k) => k.ActivityAttempts[0]?.completedAt)
      .sort(
        (a, b) =>
          new Date(b.ActivityAttempts[0]!.completedAt!).getTime() -
          new Date(a.ActivityAttempts[0]!.completedAt!).getTime(),
      )[0];

    const lastCompletedActivity = lastCompletedEntry
      ? {
          title: lastCompletedEntry.title,
          completedAt: lastCompletedEntry.ActivityAttempts[0]?.completedAt,
        }
      : null;

    return res.status(200).json({
      totalActivities,
      completedActivities,
      assignedActivities,
      lastCompletedActivity,
      totalPoints,
    });
  } catch (error) {
    console.log("Error fetching Activity account stats", error);

    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};

const recentlyCompletedActivities = async (req: Request, res: Response) => {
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

    const allActivities = await db.activity.findMany({
      where: {
        deleted: false,
        ActivityAttempts: {
          some: {
            isSkipped: false,
            contentType: "ACTIVITY",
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
        tag: true,
        title: true,
        point: true,
        description: true,
        Image: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        ActivityAttempts: {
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

    const filteredByStatus = allActivities.filter(
      (a) => a.ActivityAttempts[0]?.status === "COMPLETED",
    );

    const sortedActivities = filteredByStatus
      .filter((activity) => activity.ActivityAttempts.length > 0)
      .sort((a, b) => {
        const aTime = new Date(a.ActivityAttempts[0].updatedAt).getTime();
        const bTime = new Date(b.ActivityAttempts[0].updatedAt).getTime();
        return bTime - aTime;
      })
      .slice(0, 6);

    return res.status(200).json({
      activities: sortedActivities.map((attempt) => ({
        id: attempt?.id,
        title: attempt?.title,
        Image: attempt?.Image,
        attemptId: attempt?.ActivityAttempts[0]?.id,
        status: attempt?.ActivityAttempts[0]?.status,
        completedAt: attempt?.ActivityAttempts[0]?.completedAt,
        updatedAt: attempt?.ActivityAttempts[0]?.updatedAt,
        obtainedPoint: attempt?.ActivityAttempts[0]?.obtainedPoint,
      })),
    });
  } catch (error) {
    console.log("Error fetching recently completed Activities", error);

    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};

const activityStart = async (req: Request, res: Response) => {
  try {
    const activityId = Number(req?.params?.activityId) || undefined;
    const lessonAttemptId = Number(req?.body?.lessonAttemptId) || undefined;

    if (!activityId) {
      return res.status(400).json({
        message: "Valid activityId is required!",
      });
    }

    if (!lessonAttemptId) {
      return res.status(400).json({
        message: "Valid lessonAttemptId is required!",
      });
    }

    const activity = await db.activity.findFirst({
      where: {
        id: +activityId,
        deleted: false,
      },
    });

    if (!activity) {
      return res.status(400).json({
        message: "Activity not found!",
      });
    }

    const lessonAttempt = await db.lessonAttempt.findFirst({
      where: {
        id: +lessonAttemptId,
        deleted: false,
      },
      select: {
        CourseEnrollment: {
          select: {
            id: true,
            Student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
            Teacher: {
              select: {
                id: true,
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

    await db.learningAttempt.create({
      data: {
        activityId,
        contentType: "ACTIVITY",
        lessonAttemptId,
        status: "ASSIGNED",
        studentId: lessonAttempt?.CourseEnrollment?.Student?.id,
        teacherId: lessonAttempt?.CourseEnrollment?.Teacher?.id,
      },
    });

    return res.status(200).json({
      message: "Activity Started!",
    });
  } catch (error) {
    console.log("Error Complete Activity", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const activityComplete = async (req: Request, res: Response) => {
  try {
    const learningAttemptId = Number(req?.params?.attemptId) || undefined;

    if (!learningAttemptId) {
      return res.status(400).json({
        message: "Valid learningAttemptId is required!",
      });
    }

    const activity = await db.activity.findFirst({
      where: {
        deleted: false,
        ActivityAttempts: {
          some: {
            id: learningAttemptId,
          },
        },
      },
    });

    if (!activity) {
      return res.status(400).json({
        message: "Activity not found!",
      });
    }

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

    await db.learningAttempt.update({
      where: {
        id: +learningAttempt?.id,
      },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        obtainedPoint: activity?.point,
      },
    });

    return res.status(200).json({
      message: "Attempt Completed!",
    });
  } catch (error) {
    console.log("Error Complete Activity", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const activityRetake = async (req: Request, res: Response) => {
  try {
    const learningAttemptId = Number(req?.params?.attemptId) || undefined;

    if (!learningAttemptId) {
      return res.status(400).json({
        message: "Valid learningAttemptId is required!",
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
        Activity: {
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

    await db.learningAttempt.create({
      data: {
        activityId: learningAttempt?.Activity?.id,
        lessonAttemptId: learningAttempt?.lessonAttemptId,
        contentType: "ACTIVITY",
        status: "ASSIGNED",
        studentId: learningAttempt?.studentId,
        isRetake: true,
      },
    });

    return res.status(200).json({
      message: "Attempt Retake!",
    });
  } catch (error) {
    console.log("Error Retake Activity", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

export {
  addActivity,
  updateActivity,
  deletedActivity,
  getActivities,
  getActivityById,
  activityByStudentId,
  activityByTeacherId,
  activityByLessonId,
  activityAccountStats,
  recentlyCompletedActivities,
  activityStart,
  activityComplete,
  activityRetake,
};
