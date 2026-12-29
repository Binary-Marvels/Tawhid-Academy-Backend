import { Request, Response } from "express";
import db from "../../db";
import { UserRole } from "@prisma/client";
import { syncUnitSequences } from "../../utils/unit/unit.utils";

const addUnit = async (req: Request, res: Response) => {
  try {
    const { title, courseIds, difficulty, description, PreReqUnitId } =
      req.body;
    const connectCourses = JSON.parse(courseIds);
    const userId = (req as any)?.userId;

    const { illustration, document } = req.files as any;

    if (!title || !courseIds || !difficulty || !description || !illustration) {
      return res.status(400).json({ message: "All fields are required!" });
    }

    const findCourses = await db.course.findMany({
      where: {
        id: { in: connectCourses },
        deleted: false,
      },
    });

    // Extract the IDs of the found courses
    const foundCourseIds = findCourses?.map((course) => course?.id);

    // Identify missing course IDs
    const missingCourseIds = connectCourses?.filter(
      (id: any) => !foundCourseIds?.includes(id),
    );

    if (missingCourseIds?.length > 0) {
      return res.status(400).json({
        message: `This courseIds ${missingCourseIds} courses not found!`,
      });
    }

    const units = await db.unit.findMany({
      where: {
        Course: {
          some: {
            id: { in: findCourses?.map((item: any) => item?.id) }, // Find units associated with any course in the list
          },
        },
        deleted: false,
      },
    });

    const findUnit = units?.find(
      (item) =>
        item?.title?.toLowerCase().replace(/\s/g, "") ===
        title.toLowerCase().replace(/\s/g, ""),
    );

    if (findUnit) {
      return res.status(400).json({
        message:
          "A unit with the same title already exists in one of the courses!",
      });
    }

    let preReqUnit;

    if (PreReqUnitId) {
      preReqUnit = await db.unit.findUnique({
        where: {
          id: +PreReqUnitId,
          deleted: false,
        },
      });

      if (!preReqUnit) {
        return res.status(400).json({
          message: `A Pre Req Unit this id${PreReqUnitId}  is not  found!`,
        });
      }
    }

    const createdUnit = await db.unit.create({
      data: {
        title,
        difficulty,
        description,
        Course: {
          connect: findCourses?.map((course: any) => ({ id: course.id })), // Connecting multiple courses
        },

        ...(preReqUnit && {
          PreReqUnit: {
            connect: {
              id: preReqUnit?.id,
            },
          },
        }),
        ...(illustration?.length > 0 && {
          Illustration: {
            create: {
              url: illustration[0]?.path,
              mimeType: illustration[0]?.mimetype,
            },
          },
        }),
        ...(document?.length > 0 && {
          Document: {
            create: document?.map((item: any) => ({
              url: item?.path,
              mimeType: item?.mimetype,
            })),
          },
        }),
        CreatedBy: {
          connect: { id: userId },
        },
      },
      select: {
        id: true,
        title: true,
        Course: {
          select: { id: true },
        },
      },
    });

    if (createdUnit && createdUnit?.Course?.length > 0) {
      createdUnit?.Course?.map(async (item: any) => {
        const getSequence = await db.unitSequence.findMany({
          where: {
            courseId: item?.id,
            deleted: false,
          },
          orderBy: {
            sequence: "desc",
          },
          take: 1,
          select: {
            id: true,
            sequence: true,
          },
        });

        await db.unitSequence.create({
          data: {
            sequence:
              getSequence?.length > 0 ? getSequence[0]?.sequence + 1 : 1,
            Course: {
              connect: {
                id: item?.id,
              },
            },
            Unit: {
              connect: {
                id: createdUnit?.id,
              },
            },
          },
        });
      });
    }

    return res.status(200).json({
      message: "Unit created successfully!",
      unit: { id: createdUnit?.id, title: createdUnit?.title },
    });
  } catch (error) {
    console.log(" error create course", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getUnits = async (req: Request, res: Response) => {
  try {
    const userId = (req as any)?.userId;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const search = req?.query?.search as string | undefined;
    const courseId = req.query.courseId;
    const { pagination } = req.query;

    const user = await db.user.findFirst({
      where: {
        id: userId,
        deleted: false,
      },
      select: {
        id: true,
        role: true,
        Teacher: {
          select: {
            id: true,
          },
        },
        Student: {
          select: {
            id: true,
          },
        },
      },
    });

    const units = await db.unit.findMany({
      where: {
        ...(user?.role === UserRole.TEACHER
          ? {
              Course: {
                some: { Teacher: { some: { id: user?.Teacher?.id } } },
              },
            }
          : {}),
        ...(user?.role === UserRole.STUDENT
          ? {
              // AttemptUnit: {
              //   some: {
              //     deleted: false,
              //     CourseEnrollment: {
              //       studentId: user?.Student?.id,
              //       deleted: false,
              //     },
              //   },
              // },
              Course: {
                some: {
                  Enrollment: {
                    some: {
                      studentId: user?.Student?.id,
                      deleted: false,
                    },
                  },
                },
              },
            }
          : {}),
        deleted: false,
        ...(courseId && {
          Course: {
            some: {
              id: +courseId,
            },
          },
        }),
        ...(search && {
          title: {
            contains: search,
            mode: "insensitive",
          },
        }),
      },
      ...(!courseId && {
        orderBy: {
          createdAt: "desc",
        },
      }),
      select: {
        id: true,
        title: true,
        description: true,
        createdAt: true,
        updatedAt: true,
        ...(courseId && {
          UnitSequence: { where: { courseId: +courseId, deleted: false } },
        }),
        Illustration: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        _count: {
          select: {
            Lesson: {
              where: {
                deleted: false,
                ...(user?.role === UserRole.STUDENT && {
                  LessonAttempt: {
                    some: {
                      deleted: false,
                      CourseEnrollment: {
                        Student: {
                          deleted: false,
                          User: {
                            deleted: false,
                            archived: false,
                            id: user?.id,
                          },
                        },
                      },
                    },
                  },
                }),
              },
            },
            Quiz: { where: { deleted: false } },
            Document: { where: { deleted: false } },
          },
        },
      },
      ...(pagination === "true" && { skip, take }),
    });

    const sortedUnits = courseId
      ? units?.sort(
          (a, b) => a?.UnitSequence[0]?.sequence - b?.UnitSequence[0]?.sequence,
        )
      : units;

    let count;

    if (pagination === "true") {
      count = await db.unit.count({
        where: {
          ...(user?.role === UserRole.TEACHER
            ? {
                Course: {
                  some: { Teacher: { some: { id: user?.Teacher?.id } } },
                },
              }
            : {}),
          ...(user?.role === UserRole.STUDENT
            ? {
                // AttemptUnit: {
                //   some: {
                //     deleted: false,
                //     CourseEnrollment: {
                //       studentId: user?.Student?.id,
                //       deleted: false,
                //     },
                //   },
                // },
                Course: {
                  some: {
                    Enrollment: {
                      some: {
                        studentId: user?.Student?.id,
                        deleted: false,
                      },
                    },
                  },
                },
              }
            : {}),
          deleted: false,
          ...(courseId && {
            Course: {
              some: {
                id: +courseId,
              },
            },
          }),
          ...(search && {
            title: {
              contains: search,
              mode: "insensitive",
            },
          }),
        },
      });
    }
    // Count total units for pagination metadata

    return res.status(200).json({
      data: sortedUnits,
      ...(pagination === "true" && {
        count,
        nextFrom: count && count >= take + skip ? take + skip : false,
      }),
    });
  } catch (error) {
    console.log("Error fetching units:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getUnitById = async (req: Request, res: Response) => {
  try {
    const { unitId } = req.params;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const userId = (req as any)?.userId;
    const user = await db.user.findFirst({
      where: {
        id: userId,
        deleted: false,
      },
      select: {
        id: true,
        role: true,
        Teacher: {
          select: {
            id: true,
          },
        },
      },
    });
    if (!unitId) {
      return res.status(400).json({ message: "Unit ID is required!" });
    }

    // Fetch the unit by ID
    const unit: any = await db.unit.findUnique({
      where: {
        id: +unitId,
        deleted: false,
        ...(user?.role === UserRole.TEACHER && {
          Course: {
            some: {
              deleted: false,
              Teacher:
                user?.role === UserRole.TEACHER
                  ? { some: { id: user?.Teacher?.id } }
                  : undefined,
            },
          },
        }),
      },
      select: {
        id: true,
        title: true,
        description: true,
        difficulty: true,
        Course: {
          select: {
            id: true,
            title: true,
            type: true,
          },
        },
        CreatedBy: {
          select: {
            Admin: { select: { id: true, firstName: true, lastName: true } },
            LmsManager: {
              select: { id: true, firstName: true, lastName: true },
            },
            id: true,
          },
        },
        _count: {
          select: {
            Course: {
              where: {
                deleted: false,
              },
            },
            Lesson: {
              where: {
                deleted: false,
              },
            },
            Document: {
              where: {
                deleted: false,
              },
            },
          },
        },

        Lesson: {
          skip,
          take,
          where: { deleted: false },

          select: {
            id: true,
            title: true,
            description: true,

            Illustration: {
              select: {
                id: true,
                url: true,
                mimeType: true,
              },
            },
            LessonVideo: {
              where: { deleted: false },
              select: {
                id: true,
                url: true,
                mimeType: true,
              },
            },
            _count: {
              select: {
                Document: {
                  where: {
                    deleted: false,
                  },
                },
                StudentNotes: {
                  where: {
                    deleted: false,
                  },
                },
                Quiz: {
                  where: {
                    deleted: false,
                  },
                },
              },
            },
          },
        },
        Illustration: {
          where: { deleted: false },
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        PreReqUnit: {
          where: { deleted: false },
          select: {
            id: true,
            title: true,
          },
        },
        Document: {
          where: { deleted: false },
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
      },
    });

    if (!unit && user?.role === UserRole.TEACHER) {
      return res.status(403).json({ message: "Unit not found!" });
    } else if (!unit) {
      return res.status(404).json({ message: "Unit not found!" });
    }
    if (unit?.CreatedBy) {
      unit.CreatedBy.name = unit?.CreatedBy?.Admin
        ? unit?.CreatedBy?.Admin?.firstName +
          " " +
          unit?.CreatedBy?.Admin?.lastName
        : unit?.CreatedBy?.LmsManager
          ? unit?.CreatedBy?.LmsManager?.firstName +
            " " +
            unit?.CreatedBy?.LmsManager?.lastName
          : "";
    }

    // Return the unit data
    return res.status(200).json({
      data: unit,
      count: unit?._count?.Lesson,
      nextFrom: unit?._count?.Lesson >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log("Error fetching unit by ID:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const updateUnit = async (req: Request, res: Response) => {
  try {
    const { unitId } = req.params;
    const {
      title,
      courseIds: cIds,
      description,
      difficulty,
      PreReqUnitId,
    } = req.body;
    const courseIds = cIds && JSON.parse(cIds);
    if (!unitId) {
      return res.status(400).json({ message: "Unit ID is required!" });
    }

    // Check if the unit exists
    const existingUnit = await db.unit.findUnique({
      where: {
        id: +unitId,
        deleted: false,
      },
      select: {
        id: true,
        Course: {
          select: {
            id: true,
          },
        },
      },
    });

    if (!existingUnit) {
      return res.status(404).json({ message: "Unit not found!" });
    }

    let findCourses: any = [];
    if (courseIds) {
      // Fetch courses to connect
      findCourses = await db.course.findMany({
        where: {
          id: { in: courseIds },
          deleted: false,
        },
      });

      // Extract the IDs of the found courses
      const foundCourseIds = findCourses?.map((course: any) => course?.id);

      // Identify missing course IDs
      const missingCourseIds = courseIds?.filter(
        (id: any) => !foundCourseIds.includes(id),
      );

      if (missingCourseIds?.length > 0) {
        return res.status(400).json({
          message: `These courseIds ${missingCourseIds} courses not found!`,
        });
      }
    }

    // Check if a unit with the same title already exists in the same courses
    if (title) {
      const units = await db.unit.findMany({
        where: {
          Course: {
            some: {
              id: { in: findCourses?.map((item: any) => +item?.id) },
            },
          },
          deleted: false,
        },
      });

      const findUnit = units?.find(
        (item) =>
          item?.id !== +unitId &&
          item?.title?.toLowerCase().replace(/\s/g, "") ===
            title.toLowerCase().replace(/\s/g, ""),
      );

      if (findUnit) {
        return res.status(400).json({
          message:
            "A unit with the same title already exists in one of the courses!",
        });
      }
    }

    let preReqUnit;
    if (PreReqUnitId) {
      preReqUnit = await db.unit.findUnique({
        where: {
          id: +PreReqUnitId,
          deleted: false,
        },
      });

      if (!preReqUnit) {
        return res.status(400).json({
          message: `A Pre Req Unit with id ${PreReqUnitId} is not found!`,
        });
      }
    }

    // Update the unit
    await db.unit.update({
      where: {
        id: +unitId,
      },
      data: {
        title,
        description,
        difficulty,
        ...(courseIds?.length > 0 && {
          Course: {
            // Disconnect courses that are not in the new list
            disconnect: findCourses
              ? existingUnit?.Course?.filter(
                  (course: any) =>
                    !findCourses.some((c: any) => c.id === course.id),
                ).map((course: any) => ({ id: course.id }))
              : [],
            // Connect new courses
            connect: findCourses?.map((course: any) => ({ id: course.id })),
          },
        }),
        ...(preReqUnit && {
          PreReqUnit: {
            connect: {
              id: preReqUnit?.id,
            },
          },
        }),
      },
    });

    // The course link changed above; keep each course's unit order in step.
    if (courseIds?.length > 0) {
      await syncUnitSequences({ unitId: +unitId, courseIds });
    }

    return res.status(200).json({ message: "Unit updated successfully!" });
  } catch (error) {
    console.log("Error updating unit:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const deleteUnit = async (req: Request, res: Response) => {
  try {
    const { unitId } = req.params;

    if (!unitId) {
      return res.status(400).json({ message: "Unit ID is required!" });
    }

    // Check if the unit exists
    const existingUnit = await db.unit.findUnique({
      where: {
        id: +unitId,
        deleted: false,
      },
      select: {
        id: true,
        Lesson: {
          where: { deleted: false },
          select: {
            id: true,
            LessonAttempt: { where: { deleted: false } },
          },
        },
      },
    });

    if (!existingUnit) {
      return res.status(404).json({ message: "Unit not found!" });
    }
    const hasLessonAttempts = existingUnit?.Lesson.some(
      (lesson) => lesson?.LessonAttempt?.length > 0,
    );

    if (hasLessonAttempts) {
      return res.status(400).json({
        message:
          "This unit cannot be deleted because some lessons already have attempts!",
      });
    }

    if (existingUnit?.Lesson?.length > 0) {
      return res.status(404).json({ message: "Unit have some lesson!" });
    }

    // Soft delete the unit by setting `deleted` to true
    const deleteUnit = await db.unit.update({
      where: {
        id: +unitId,
        deleted: false,
      },
      data: {
        deleted: true,
      },
      select: {
        UnitSequence: {
          where: { deleted: false },
          select: {
            id: true,
          },
        },
      },
    });

    if (deleteUnit && deleteUnit?.UnitSequence?.length > 0) {
      // Previously `.map(async ...)` without awaiting, so the response returned
      // before these ran. That left units soft deleted while their sequence
      // rows stayed live, and the orphans still showed up in course listings.
      await db.unitSequence.updateMany({
        where: {
          id: { in: deleteUnit?.UnitSequence?.map((se: any) => se?.id) },
          deleted: false,
        },
        data: { deleted: true },
      });
    }
    return res.status(200).json({ message: "Unit deleted successfully!" });
  } catch (error) {
    console.log("Error deleting unit:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const addDocUnit = async (req: Request, res: Response) => {
  try {
    const { unitId } = req.params;

    if (!unitId) {
      return res.status(400).json({ message: "Unit ID is required!" });
    }

    const { document } = req.files as any;

    if (document?.length === 0) {
      return res.status(400).json({ message: "Document files is required!" });
    }

    // Check if the course exists
    const existingCourse = await db.unit.findUnique({
      where: {
        id: +unitId,
        deleted: false,
      },
    });

    if (!existingCourse) {
      return res.status(404).json({ message: "Course not found!" });
    }

    // Update the course
    await db.unit.update({
      where: {
        id: +unitId,
        deleted: false,
      },
      data: {
        ...(document?.length > 0 && {
          Document: {
            create: document.map((item: any) => ({
              url: item?.path,
              mimeType: item?.mimetype,
            })),
          },
        }),
      },
    });

    return res.status(200).json({ message: "Add Document successfully!" });
  } catch (error) {
    console.log("Error add document course:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getStudentUnit = async (req: Request, res: Response) => {
  try {
    const userId = (req as any)?.userId;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const search = req?.query?.search as string | undefined;

    const unitId = req.query.unitId;

    if (!unitId) {
      return res.status(400).json({ message: "unitId is required" });
    }

    const user = await db.user.findFirst({
      where: { id: userId, deleted: false },
      select: {
        id: true,
        role: true,
        Teacher: { select: { id: true } },
      },
    });

    const count = await db.student.count({
      where: {
        CourseEnrollment: {
          some: {
            Course: {
              Unit: {
                some: { id: +unitId },
              },
            },
          },
        },
        deleted: false,
        ...(search
          ? {
              OR: [
                {
                  firstName: {
                    contains: search,
                    mode: "insensitive",
                  },
                },
                {
                  lastName: {
                    contains: search,
                    mode: "insensitive",
                  },
                },
              ],
            }
          : {}),
        ...(user?.role === UserRole.TEACHER
          ? {
              CourseEnrollment: {
                some: {
                  Teacher: { id: user?.Teacher?.id },
                  Course: {
                    Unit: {
                      some: { id: +unitId },
                    },
                  },
                },
              },
            }
          : {}),
      },
    });

    const students = await db.student.findMany({
      where: {
        CourseEnrollment: {
          some: {
            Course: {
              Unit: {
                some: { id: +unitId },
              },
            },
          },
        },
        ...(search
          ? {
              OR: [
                {
                  firstName: {
                    contains: search,
                    mode: "insensitive",
                  },
                },
                {
                  lastName: {
                    contains: search,
                    mode: "insensitive",
                  },
                },
              ],
            }
          : {}),
        deleted: false,
        ...(user?.role === UserRole.TEACHER
          ? {
              CourseEnrollment: {
                some: {
                  Teacher: { id: user?.Teacher?.id },
                  Course: {
                    Unit: {
                      some: { id: +unitId },
                    },
                  },
                },
              },
            }
          : {}),
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        User: {
          select: {
            id: true,
            username: true,
            File: { select: { id: true, url: true, mimeType: true } },
          },
        },
        CourseEnrollment: {
          where: {
            Course: {
              Unit: {
                some: { id: +unitId },
              },
            },
            deleted: false,
          },
          select: {
            id: true,
            LessonAttempt: {
              where: {
                deleted: false,
                Lesson: { Unit: { some: { id: +unitId } } },
              },
              distinct: ["lessonId", "unitId"],
              select: {
                id: true,
                isCompleted: true,
                unitId: true,
                lessonId: true,
              },
              orderBy: { updatedAt: "desc" },
            },
            Course: {
              select: {
                id: true,
                Unit: {
                  where: { id: +unitId, deleted: false },
                  select: {
                    id: true,
                    Lesson: {
                      where: { deleted: false },
                      select: {
                        id: true,
                        title: true,
                        LessonSequence: { select: { sequence: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      skip,
      take,
    });

    // Calculate progress for each student
    const formatted = students?.map((student) => {
      const enrollment = student?.CourseEnrollment[0];
      const unit = enrollment?.Course?.Unit[0]; // only one unit by filter
      const lessons = unit?.Lesson || [];
      const attempts = enrollment?.LessonAttempt || [];

      const totalLessons = lessons?.length;
      const completedLessonIds = attempts
        .filter((la) => la?.isCompleted)
        .map((la) => la?.id);
      const completedLessons = completedLessonIds?.length;

      const progress =
        totalLessons > 0
          ? Math.round((completedLessons / totalLessons) * 100)
          : 0;

      // ✅ Find last completed lesson by sequence
      const lessonsWithSeq = lessons?.map((l) => ({
        id: l?.id,
        title: l?.title,
        sequence: l?.LessonSequence?.[0]?.sequence || 0,
      }));

      lessonsWithSeq?.sort((a, b) => a?.sequence - b?.sequence);

      const lastCompleted = lessonsWithSeq
        ?.filter((l) => completedLessonIds?.includes(l.id))
        ?.sort((a, b) => b?.sequence - a?.sequence)[0];

      let currentLesson: { id: number; title: string } | null = null;
      if (lastCompleted) {
        currentLesson =
          lessonsWithSeq.find(
            (l) => l?.sequence === lastCompleted?.sequence + 1,
          ) || null;
      } else {
        // no completed → first lesson
        currentLesson = lessonsWithSeq[0] || null;
      }

      return {
        id: student?.id,
        name: `${student?.firstName} ${student?.lastName}`,
        avatar: student?.User?.File?.url,
        totalLessons,
        completedLessons,
        progress,
        currentLesson: currentLesson
          ? { id: currentLesson?.id, title: currentLesson?.title }
          : null,
      };
    });

    return res.status(200).json({
      students: formatted,
      count,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

export {
  addUnit,
  getUnits,
  getUnitById,
  updateUnit,
  deleteUnit,
  addDocUnit,
  getStudentUnit,
};
