import { Request, Response } from "express";
import db from "../../db";
import { acquireLockBestEffort, releaseLock } from "../../utils/redis/lock";
import {
  findStaleOpenAttemptIds,
  loadLessonSequenceMap,
} from "../../utils/session/attempt-order";
import path from "path";
import { stat } from "fs/promises";
import { formatFileSize } from "../../utils/file/file.utils";
import {
  LmsLogAction,
  LmsLogEntityType,
  QuizAttemptStage,
  UserRole,
} from "@prisma/client";
import { validateRequiredFields } from "../../utils/validateRequiredFields";
import { getPreviousLessonNumber } from "../../utils/session/previousSession.utils";
import { nextLessonSeq } from "../../utils/session/nextLesson.utils";
import { createLmsLog } from "../../services/lmsLog.service";
import { finalizeCourseCompletion } from "../../utils/slot/finalize-course-completion";
import { findUnfinishedCourseLessonIds } from "../../utils/course/unfinished-lessons";
import { sumObtainedMarks } from "../../utils/quiz/answer-marks";

const addLesson = async (req: Request, res: Response) => {
  try {
    const {
      title,
      timeDuration,
      slideDeck,
      PreReqLessonId,
      difficulty,
      description,
      // detail,
      unitIds,
      quizIds,
      teacherNotes,
      noOfSlides,
    } = req.body;

    const { illustration, slides, lessonVideo, document, studentNotes } =
      req.files as any;
    const userId = (req as any)?.userId;

    if (
      !title ||
      !timeDuration ||
      !difficulty ||
      !unitIds ||
      !illustration ||
      !noOfSlides
    ) {
      return res.status(400).json({
        message:
          "title, timeDuration, slideDeck, illustration and unitIds are required!",
      });
    }

    const connectUnits = JSON.parse(unitIds);

    const findUnits = await db.unit.findMany({
      where: {
        id: { in: connectUnits },
        deleted: false,
      },
    });

    // Extract the IDs of the found units
    const foundUnitIds = findUnits.map((unit) => unit?.id);

    // Identify missing unit IDs
    const missingUnitIds = connectUnits?.filter(
      (id: any) => !foundUnitIds.includes(id),
    );

    if (missingUnitIds?.length > 0) {
      return res.status(400).json({
        message: `These unitIds ${missingUnitIds} units not found!`,
      });
    }

    const lessons = await db.lesson.findMany({
      where: {
        Unit: {
          some: {
            id: { in: findUnits?.map((item: any) => item?.id) },
          },
        },
        deleted: false,
      },
    });

    const findLesson = lessons?.find(
      (item) =>
        item?.title?.toLowerCase().replace(/\s/g, "") ===
        title.toLowerCase().replace(/\s/g, ""),
    );

    if (findLesson) {
      return res.status(400).json({
        message:
          "A lesson with the same title already exists in one of the units!",
      });
    }

    let preReqLesson;

    if (PreReqLessonId) {
      preReqLesson = await db.lesson.findUnique({
        where: {
          id: +PreReqLessonId,
          deleted: false,
        },
      });

      if (!preReqLesson) {
        return res.status(400).json({
          message: `A Pre Req Lesson with this id ${PreReqLessonId} is not found!`,
        });
      }
    }

    let quizes;
    if (quizIds && quizIds !== "undefined" && quizIds?.length > 0) {
      const connectQuiz = JSON.parse(quizIds);

      // Fetch quizzes based on the provided quizIds
      quizes = await db.quiz.findMany({
        where: {
          id: { in: connectQuiz },
        },
      });

      // Extract the IDs of the found quizzes
      const foundQuizIds = quizes?.map((quiz) => quiz?.id);

      // Identify missing quiz IDs
      const missingQuizIds = connectQuiz?.filter(
        (id: any) => !foundQuizIds?.includes(id),
      );

      // If there are missing quiz IDs, return an error
      if (missingQuizIds?.length > 0) {
        return res.status(400).json({
          message: `The following quiz IDs were not found: ${missingQuizIds.join(
            ", ",
          )}`,
        });
      }
    }

    const createdLesson = await db.lesson.create({
      data: {
        title,
        timeDuration,
        difficulty,
        ...(slideDeck && { slideDeck }),
        description,
        teacherNotes,
        noOfSlides: +noOfSlides,
        Unit: {
          connect: findUnits?.map((unit: any) => ({ id: unit?.id })),
        },
        ...(quizes && {
          Quiz: {
            connect: quizes?.map((quiz: any) => ({ id: quiz?.id })),
          },
        }),
        ...(preReqLesson && {
          PreReqLesson: {
            connect: {
              id: preReqLesson?.id,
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
        ...(slides &&
          slides?.length > 0 && {
            Slides: {
              create: {
                url: slides[0]?.path,
                mimeType: slides[0]?.mimetype,
              },
            },
          }),
        ...(lessonVideo?.length > 0 && {
          LessonVideo: {
            create: {
              url: lessonVideo[0]?.path,
              mimeType: lessonVideo[0]?.mimetype,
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
        ...(studentNotes?.length > 0 && {
          StudentNotes: {
            create: studentNotes?.map((item: any) => ({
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
        Unit: {
          select: {
            id: true,
          },
        },
      },
    });

    if (createdLesson && createdLesson?.Unit?.length > 0) {
      createdLesson?.Unit?.map(async (un: any) => {
        const getSequence = await db.lessonSequence.findMany({
          where: {
            unitId: un?.id,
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

        await db.lessonSequence.create({
          data: {
            sequence:
              getSequence?.length > 0 ? getSequence[0]?.sequence + 1 : 1,
            Unit: {
              connect: {
                id: un?.id,
              },
            },
            Lesson: {
              connect: {
                id: createdLesson?.id,
              },
            },
          },
        });
      });
    }

    return res.status(200).json({
      message: "Lesson created successfully!",
      lesson: {
        id: createdLesson?.id,
        title: createdLesson?.title,
      },
    });
  } catch (error) {
    console.log("Error creating lesson:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getLesson = async (req: Request, res: Response) => {
  try {
    const userId = (req as any)?.userId;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const search = req?.query?.search as string | undefined;
    const { courseId, unitId, subjectId, pagination } = req.query;
    const unitIds = req.query.unitIds as [];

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

    const lessons = await db.lesson.findMany({
      where: {
        ...(user?.role === UserRole.TEACHER
          ? {
              Unit: {
                some: {
                  Course: {
                    some: {
                      Teacher: {
                        some: { id: user?.Teacher?.id },
                      },
                    },
                  },
                },
              },
            }
          : {}),
        ...(user?.role === UserRole.STUDENT
          ? {
              Unit: {
                some: {
                  Course: {
                    some: {
                      Enrollment: {
                        some: { studentId: user?.Student?.id, deleted: false },
                      },
                    },
                  },
                },
              },
            }
          : {}),
        ...(unitIds?.length > 0 && {
          Unit: {
            some: {
              id: { in: unitIds?.map((id) => +id) },
            },
          },
        }),
        ...(unitId && {
          Unit: {
            some: {
              id: +unitId,
            },
          },
        }),
        ...(subjectId && {
          Unit: {
            some: {
              Course: { some: { deleted: false, subjectId: +subjectId } },
            },
          },
        }),
        ...(courseId && {
          Unit: {
            some: {
              Course: { some: { deleted: false, id: +courseId } },
            },
          },
        }),
        ...(courseId && {
          Unit: {
            some: {
              Course: { some: { deleted: false, id: +courseId } },
            },
          },
        }),
        ...(search
          ? {
              title: {
                contains: search,
                mode: "insensitive",
              },
            }
          : {}),
        deleted: false,
      },
      ...(pagination === "true" && { skip, take }),
      select: {
        id: true,
        title: true,
        description: true,
        slideDeck: true,
        updatedAt: true,
        createdAt: true,
        noOfSlides: true,
        timeDuration: true,
        Unit: {
          select: {
            id: true,
            title: true,
          },
        },
        LessonVideo: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        Quiz: true,
        Illustration: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        LessonSequence: {
          where: {
            ...(unitId && {
              Unit: {
                id: +unitId,
              },
            }),
            deleted: false,
          },
          select: {
            id: true,
            sequence: true,
          },
        },
        _count: {
          select: {
            Unit: {
              where: { deleted: false },
            },
            ...(user?.role === UserRole.STUDENT && {
              LessonAttempt: {
                where: {
                  deleted: false,
                  CourseEnrollment: {
                    studentId: user?.Student?.id,
                    deleted: false,
                  },
                },
              },
            }),
            Quiz: { where: { deleted: false } },
          },
        },
      },
    });

    let count;
    if (pagination === "true") {
      count = await db.lesson.count({
        where: {
          ...(user?.role === UserRole.TEACHER
            ? {
                Unit: {
                  some: {
                    Course: {
                      some: {
                        Teacher: {
                          some: { id: user?.Teacher?.id },
                        },
                      },
                    },
                  },
                },
              }
            : {}),
          ...(user?.role === UserRole.STUDENT
            ? {
                // LessonAttempt: {
                //   some: {
                //     deleted: false,
                //     CourseEnrollment: {
                //       studentId: user?.Student?.id,
                //       deleted: false,
                //     },
                //   },
                // },
                Unit: {
                  some: {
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
                  },
                },
              }
            : {}),
          ...(unitIds?.length > 0 && {
            Unit: {
              some: {
                id: { in: unitIds?.map((id) => +id) },
              },
            },
          }),
          ...(unitId && {
            Unit: {
              some: {
                id: +unitId,
              },
            },
          }),
          ...(subjectId && {
            Unit: {
              some: {
                Course: { some: { deleted: false, subjectId: +subjectId } },
              },
            },
          }),
          ...(courseId && {
            Unit: {
              some: {
                Course: { some: { deleted: false, id: +courseId } },
              },
            },
          }),
          ...(courseId && {
            Unit: {
              some: {
                Course: { some: { deleted: false, id: +courseId } },
              },
            },
          }),
          ...(search
            ? {
                title: {
                  contains: search,
                  mode: "insensitive",
                },
              }
            : {}),
          deleted: false,
        },
      });
    }

    const sortedLesson = unitId
      ? lessons?.sort(
          (a, b) =>
            a?.LessonSequence[0]?.sequence - b?.LessonSequence[0]?.sequence,
        )
      : lessons;

    return res.status(200).json({
      data: sortedLesson,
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

const getLessonById = async (req: Request, res: Response) => {
  try {
    const { lessonId } = req.params; // Extract lessonId from URL params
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
    // Validate lessonId
    if (!lessonId) {
      return res.status(400).json({ message: "Lesson ID is required!" });
    }

    // Fetch the lesson by ID
    const lesson: any = await db.lesson.findUnique({
      where: {
        id: +lessonId,
        deleted: false,
        ...(user?.role == UserRole.TEACHER && {
          Unit: {
            some: {
              Course: {
                some: { Teacher: { some: { id: user?.Teacher?.id } } },
              },
            },
          },
        }),
      },
      select: {
        id: true,
        title: true,
        description: true,
        difficulty: true,
        slideDeck: true,
        noOfSlides: true,
        Slides: {
          where: { deleted: false },
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        timeDuration: true,
        detail: true,
        updatedAt: true,
        createdAt: true,
        Unit: { where: { deleted: false }, select: { id: true, title: true } },
        Quiz: { where: { deleted: false }, select: { id: true, title: true } },
        LessonVideo: {
          where: { deleted: false },
          select: {
            id: true,
            url: true,
            mimeType: true,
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
        StudentNotes: {
          where: { deleted: false },
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        teacherNotes: true,
        Document: {
          where: { deleted: false },
          select: {
            id: true,
            url: true,
            mimeType: true,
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
        PreReqLesson: {
          where: { deleted: false },
          select: { id: true, title: true },
        },
        ActivitySequence: {
          where: {
            deleted: false,
          },
          select: {
            Activity: {
              select: {
                id: true,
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
              },
            },
          },
        },
        _count: {
          select: {
            ActivitySequence: {
              where: {
                deleted: false,
              },
            },
            Quiz: {
              where: {
                deleted: false,
              },
            },
            StudentNotes: {
              where: {
                deleted: false,
              },
            },
            Document: {
              where: {
                deleted: false,
              },
            },
            Unit: { where: { deleted: false } },
          },
        },
      },
    });

    // Check if the lesson exists
    if (!lesson && user?.role == UserRole.TEACHER) {
      return res.status(403).json({ message: "Lesson not found!" });
    } else if (!lesson) {
      return res.status(400).json({ message: "Lesson not found!" });
    }

    if (lesson?.CreatedBy) {
      lesson.CreatedBy.name = lesson?.CreatedBy?.Admin
        ? lesson?.CreatedBy?.Admin?.firstName +
          " " +
          lesson?.CreatedBy?.Admin?.lastName
        : lesson?.CreatedBy?.LmsManager
          ? lesson?.CreatedBy?.LmsManager?.firstName +
            " " +
            lesson?.CreatedBy?.LmsManager?.lastName
          : "";
    }

    if (lesson?.Document?.length > 0) {
      for (const document of lesson.Document) {
        try {
          const fileName = document.url;
          const filePath = path.join(process.cwd(), fileName);

          const stats = await stat(filePath);
          document.size = stats?.size && formatFileSize(stats?.size); // Add size property to document
        } catch (error) {
          console.error(`Error getting file size for ${document.url}:`, error);
          document.size = null; // Set to null if file doesn't exist or error occurs
        }
      }
    }
    if (lesson?.StudentNotes?.length > 0) {
      for (const StudentNote of lesson.StudentNotes) {
        try {
          const fileName = StudentNote.url;
          const filePath = path.join(process.cwd(), fileName);

          const stats = await stat(filePath);
          StudentNote.size = stats?.size && formatFileSize(stats?.size); // Add size property to document
        } catch (error) {
          console.error(
            `Error getting file size for ${StudentNote.url}:`,
            error,
          );
          StudentNote.size = null; // Set to null if file doesn't exist or error occurs
        }
      }
    }
    // Return the lesson as a response
    return res.status(200).json({ data: lesson });
  } catch (error) {
    console.log("Error fetching lesson by ID:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const updateLesson = async (req: Request, res: Response) => {
  try {
    const { lessonId } = req.params; // Extract lessonId from URL params
    const {
      title,
      difficulty,
      timeDuration,
      slideDeck,
      PreReqLessonId,
      description,
      detail,
      unitIds,
      teacherNotes,
      quizIds,
      noOfSlides,
    } = req.body;

    if (!lessonId) {
      return res.status(400).json({ message: "Lesson ID is required!" });
    }
    // Fetch the existing lesson
    const isLesson = await db.lesson.findUnique({
      where: { id: +lessonId },
      include: {
        Slides: { where: { deleted: false } },
        Unit: true,
        Quiz: true,
      },
    });

    if (!isLesson) {
      return res.status(400).json({ message: "Lesson not found!" });
    }

    let findUnits;

    if (unitIds) {
      // Fetch units to connect
      findUnits = await db.unit.findMany({
        where: {
          id: { in: unitIds },
          deleted: false,
        },
      });
      // Extract the IDs of the found units
      const foundUnitIds = findUnits.map((unit) => unit?.id);

      // Identify missing unit IDs
      const missingUnitIds = unitIds?.filter(
        (id: any) => !foundUnitIds.includes(id),
      );

      if (missingUnitIds?.length > 0) {
        return res.status(400).json({
          message: `These unitIds ${missingUnitIds} units not found!`,
        });
      }
      // Check for duplicate lesson title in the same units
      const duplicateLesson = await db.lesson.findFirst({
        where: {
          title: title,
          deleted: false,
          Unit: {
            some: {
              deleted: false,
              id: { in: findUnits?.map((unit) => unit.id) },
            },
          },
        },
      });

      if (duplicateLesson?.id && duplicateLesson?.id !== +lessonId) {
        return res.status(400).json({
          message:
            "A lesson with the same title already exists in one of the units!",
        });
      }
    }

    let preReqLesson;

    if (PreReqLessonId) {
      preReqLesson = await db.lesson.findUnique({
        where: {
          id: +PreReqLessonId,
          deleted: false,
        },
      });

      if (!preReqLesson) {
        return res.status(400).json({
          message: `A Pre Req Lesson with this id ${PreReqLessonId} is not found!`,
        });
      }
    }

    let quizes;

    if (quizIds) {
      // Fetch quizzes based on the provided quizIds
      quizes = await db.quiz.findMany({
        where: {
          id: { in: quizIds },
        },
      });

      // Extract the IDs of the found quizzes
      const foundQuizIds = quizes?.map((quiz) => quiz?.id);

      // Identify missing quiz IDs
      const missingQuizIds = quizIds?.filter(
        (id: any) => !foundQuizIds?.includes(id),
      );

      // If there are missing quiz IDs, return an error
      if (missingQuizIds?.length > 0) {
        return res.status(400).json({
          message: `The following quiz IDs were not found: ${missingQuizIds.join(
            ", ",
          )}`,
        });
      }
    }

    // Update the lesson
    await db.lesson.update({
      where: { id: +lessonId },
      data: {
        title,
        difficulty,
        timeDuration,
        teacherNotes,
        ...(slideDeck && {
          slideDeck,
        }),
        ...(isLesson?.Slides &&
          slideDeck && {
            Slides: {
              update: {
                deleted: true,
              },
            },
          }),
        description,
        noOfSlides: +noOfSlides,
        detail,
        ...(findUnits && {
          Unit: {
            disconnect: isLesson?.Unit?.map((unit) => ({ id: unit?.id })),
            connect: findUnits?.map((unit: any) => ({ id: unit?.id })),
          },
        }),
        ...(quizes && {
          Quiz: {
            disconnect: isLesson?.Quiz?.map((quiz) => ({ id: quiz?.id })),
            connect: quizes?.map((quiz: any) => ({ id: quiz?.id })),
          },
        }),
        ...(preReqLesson && {
          PreReqLesson: {
            connect: { id: preReqLesson?.id },
          },
        }),
      },
    });

    return res.status(200).json({ message: "Lesson updated successfully!" });
  } catch (error) {
    console.log("Error updating lesson:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const deleteLesson = async (req: Request, res: Response) => {
  try {
    const { lessonId } = req.params;

    if (!lessonId) {
      return res.status(400).json({ message: "Lesson ID is required!" });
    }

    const findLesson = await db.lesson.findFirst({
      where: {
        id: +lessonId,
        deleted: false,
      },
      select: {
        id: true,
        LessonAttempt: {
          where: { deleted: false },
          select: { id: true },
        },
      },
    });

    if (!findLesson) {
      return res.status(400).json({ message: "Lesson not found!" });
    }

    if (findLesson?.LessonAttempt?.length > 0) {
      return res.status(400).json({
        message:
          "This lesson cannot be deleted because it already has attempts!",
      });
    }
    // Update the lesson
    const lessonDelete = await db.lesson.update({
      where: { id: +lessonId, deleted: false },
      data: {
        deleted: true,
      },
      select: {
        LessonSequence: {
          select: {
            id: true,
          },
        },
      },
    });

    if (lessonDelete && lessonDelete?.LessonSequence?.length > 0) {
      lessonDelete?.LessonSequence?.map(async (se: any) => {
        await db.lessonSequence.update({
          where: { id: se?.id },
          data: {
            deleted: true,
          },
        });
      });
    }

    return res.status(200).json({ message: "Lesson deleted successfully!" });
  } catch (error) {
    console.log("Error updating lesson:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const addDocLesson = async (req: Request, res: Response) => {
  try {
    const { lessonId } = req.params;

    if (!lessonId || lessonId == "undefined") {
      return res.status(400).json({ message: "lesson ID is required!" });
    }

    const { slides, document, studentNotes, lessonVideo, illustration } =
      req.files as any;

    // Check if the course exists
    const existingLesson = await db.lesson.findUnique({
      where: {
        id: +lessonId,
        deleted: false,
      },
    });

    if (!existingLesson) {
      return res.status(400).json({ message: "Course not found!" });
    }

    // Update the course
    await db.lesson.update({
      where: {
        id: +lessonId,
        deleted: false,
      },
      data: {
        ...(document?.length > 0 && {
          Document: {
            create: document?.map((item: any) => ({
              url: item?.path,
              mimeType: item?.mimetype,
            })),
          },
        }),
        ...(slides &&
          slides?.length > 0 && {
            Slides: {
              create: {
                url: slides[0]?.path,
                mimeType: slides[0]?.mimetype,
              },
            },
            slideDeck: null,
          }),
        ...(studentNotes?.length > 0 && {
          StudentNotes: {
            create: studentNotes?.map((item: any) => ({
              url: item?.path,
              mimeType: item?.mimetype,
            })),
          },
        }),
        ...(lessonVideo?.length > 0 && {
          LessonVideo: {
            create: {
              url: lessonVideo[0]?.path,
              mimeType: lessonVideo[0]?.mimetype,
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
      },
    });

    return res.status(200).json({ message: "Document added successfully!" });
  } catch (error) {
    console.log("Error add document course:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const startLessonUnlocked = async (req: Request, res: Response) => {
  try {
    const { lessonId, courseId, slotId, studentId } = req.body;
    const requiredFields = ["lessonId", "courseId", "studentId", "slotId"];

    const missingFields = validateRequiredFields(req.body, requiredFields);

    if (missingFields.length > 0) {
      return res.status(400).json({
        message: "These fields are required!",
        missingFields,
      });
    }

    const isSlot = await db.slot.findUnique({
      where: {
        id: +slotId,
        deleted: false,
      },
      select: {
        id: true,
        slotType: true,
        User: {
          where: { deleted: false },
          select: { Teacher: true, Student: true, id: true, role: true },
        },
      },
    });
    if (!isSlot) {
      return res.status(400).json({ message: "Slot not found!" });
    }
    const student = isSlot.User.find(
      (user) => user?.role === "STUDENT",
    )?.Student;
    const teacher = isSlot.User.find(
      (user) => user?.role === "TEACHER",
    )?.Teacher;

    // A student can have more than one active enrolment in the same course
    // (one per teacher). For a regular class use the one of the teacher
    // starting the lesson, the same one the session page (getSlotById) and
    // completeLesson use. Taking "the newest" picked another teacher's
    // enrolment and blocked the lesson with that teacher's open lesson ("You
    // have an ongoing lesson attempt"). A cover-up class keeps using the
    // newest one, exactly like the session page and completeLesson do for it.
    const userId = (req as any).userId;
    const preferTeachersEnrollment = isSlot.slotType !== "COVER_UP";
    const findEnrollment = (ofThisTeacher: boolean) =>
      db.courseEnrollment.findFirst({
        where: {
          Student: {
            deleted: false,
            User: { deleted: false, archived: false, id: +studentId },
          },
          Course: { deleted: false, id: +courseId },
          deleted: false,
          isSkipped: false,
          ...(ofThisTeacher && {
            Teacher: { deleted: false, User: { id: +userId } },
          }),
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          courseId: true,
          LessonAttempt: {
            where: {
              // OR: [{ lessonId: +lessonId }, { isCompleted: false }],
              deleted: false,
            },
            select: {
              id: true,
              Lesson: { select: { id: true, title: true } },
              isCompleted: true,
              // needed to tell a real unfinished lesson from a leftover (see below)
              lessonId: true,
              unitId: true,
              isSkipped: true,
              completedSlides: true,
              createdAt: true,
              Unit: {
                select: {
                  id: true,
                  UnitSequence: {
                    where: { deleted: false, courseId: +courseId },
                    select: { sequence: true },
                  },
                },
              },
            },
          },
        },
      });
    const courseEnrollment =
      (preferTeachersEnrollment ? await findEnrollment(true) : null) ??
      (await findEnrollment(false));

    if (!courseEnrollment) {
      return res.status(403).json({ message: "Course enrollment not found!" });
    }

    if (!courseEnrollment?.courseId) {
      return res.status(400).json({ message: "Course ID is missing!" });
    }

    const isLesson = await db.lesson.findUnique({
      where: {
        id: +lessonId,
        deleted: false,
      },
      select: {
        id: true,
        Quiz: { where: { deleted: false } },
        PreReqLesson: {
          where: { deleted: false },
          select: { id: true, title: true },
        },
        Unit: {
          where: {
            deleted: false,
            Course: {
              some: { id: courseEnrollment?.courseId, deleted: false },
            },
          },
          select: {
            id: true,
            title: true,
            PreReqUnit: {
              where: { deleted: false },
              select: { id: true, title: true },
            },
          },
        },
        ActivitySequence: { where: { deleted: false } },
      },
    });

    if (!isLesson) {
      return res.status(400).json({ message: "Lesson not found!" });
    }
    // A leftover open attempt on a lesson the student skipped (never taught, no slides,
    // sitting behind everything already taught) is not an ongoing lesson. It used to
    // block starting the real next lesson with "You have an ongoing lesson attempt".
    const staleOpenAttemptIds = findStaleOpenAttemptIds(
      courseEnrollment?.LessonAttempt ?? [],
      await loadLessonSequenceMap(courseEnrollment?.LessonAttempt ?? []),
    );

    const isLessonAttemptNotCompleted = courseEnrollment?.LessonAttempt?.find(
      (la) => la?.isCompleted === false && !staleOpenAttemptIds.has(la?.id),
    );

    if (isLessonAttemptNotCompleted) {
      return res.status(400).json({
        message: `You have an ongoing lesson attempt for lesson: ${isLessonAttemptNotCompleted?.Lesson?.title}. Please complete it before starting a new lesson.`,
      });
    }

    const preReqLessonAttempt = await db.lessonAttempt.findFirst({
      where: {
        courseEnrollmentId: courseEnrollment?.id,
        lessonId: isLesson?.PreReqLesson?.id,
        deleted: false,
        isCompleted: true,
      },
    });

    if (isLesson?.PreReqLesson && !preReqLessonAttempt) {
      return res.status(400).json({
        message: `You must complete the prerequisite lesson: ${isLesson?.PreReqLesson?.title} before starting this lesson!`,
      });
    }

    const preReqUnitAttempt = await db.lessonAttempt.findFirst({
      where: {
        courseEnrollmentId: courseEnrollment?.id,
        unitId: isLesson?.Unit[0]?.id,
        deleted: false,
        isCompleted: true,
      },
    });
    if (isLesson?.Unit[0]?.PreReqUnit && !preReqUnitAttempt) {
      return res.status(400).json({
        message: `You must complete the prerequisite unit: ${isLesson?.Unit[0]?.title} before starting this lesson!`,
      });
    }

    const isLessonAttempt = courseEnrollment?.LessonAttempt?.find(
      (la) => la?.Lesson?.id === +lessonId,
    );

    const isPreviousLesson = await getPreviousLessonNumber({
      courseId,
      lessonId,
      unitId: isLesson?.Unit[0]?.id,
      studentId,
    });

    if (isPreviousLesson?.lessonId) {
      const isPreviousLessonCompleted = courseEnrollment?.LessonAttempt?.find(
        (la) => la?.Lesson?.id === isPreviousLesson?.lessonId,
      );

      if (!isPreviousLessonCompleted) {
        return res
          .status(400)
          .json({ message: "Please start previous lession first!" });
      }
    }

    if (isLesson?.Quiz.length > 0) {
    }

    if (
      courseEnrollment &&
      (!isLessonAttempt ||
        (isLessonAttempt && isLessonAttempt?.isCompleted === true))
    ) {
      const newLessonAttempt = await db.lessonAttempt.create({
        data: {
          Lesson: {
            connect: { id: +lessonId },
          },
          Unit: {
            connect: {
              id: +isLesson?.Unit[0]?.id,
            },
          },
          ...(teacher && { Teacher: { connect: { id: teacher?.id } } }),
          Slot: { connect: { id: +slotId } },
          CourseEnrollment: {
            connect: { id: courseEnrollment?.id },
          },
        },
      });
      if (isLesson?.Quiz?.length > 0 && student?.id && teacher?.id) {
        await db.quizAttempt.createMany({
          data: isLesson?.Quiz?.map((quiz: any) => ({
            lessonAttemptId: newLessonAttempt?.id,
            quizId: quiz?.id,
            studentId: student?.id,
            teacherId: teacher?.id,
          })),
        });
      }

      // if (
      //   isLesson?.ActivitySequence?.length > 0 &&
      //   student?.id &&
      //   teacher?.id
      // ) {
      //   await db.learningAttempt.createMany({
      //     data: isLesson?.ActivitySequence?.map((a: any) => ({
      //       activityId: a?.activityId,
      //       lessonAttemptId: newLessonAttempt?.id,
      //       contentType: "ACTIVITY",
      //       status: "ASSIGNED",
      //       studentId: student?.id,
      //       teacherId: teacher?.id,
      //     })),
      //   });
      // }

      // const kalmas = await db.kalma.findMany({
      //   where: {
      //     deleted: false,
      //     KalmaAttempts: {
      //       none: {
      //         Student: {
      //           id: student?.id,
      //         },
      //       },
      //     },
      //   },
      //   select: {
      //     id: true,
      //     title: true,
      //   },
      // });

      // if (kalmas && kalmas?.length > 0 && student?.id && teacher?.id) {
      //   await db.learningAttempt.createMany({
      //     data: kalmas?.map((a: any) => ({
      //       kalmaId: a?.id,
      //       status: "ASSIGNED",
      //       contentType: "KALMA",
      //       studentId: student?.id,
      //       teacherId: teacher?.id,
      //       lessonAttemptId: newLessonAttempt?.id,
      //     })),
      //   });
      // }

      // const duas = await db.dua.findMany({
      //   where: {
      //     deleted: false,
      //     DuaAttempts: {
      //       none: {
      //         Student: {
      //           id: student?.id,
      //         },
      //       },
      //     },
      //   },
      //   select: {
      //     id: true,
      //     title: true,
      //   },
      // });

      // if (duas && duas?.length > 0 && student?.id && teacher?.id) {
      //   await db.learningAttempt.createMany({
      //     data: duas?.map((a: any) => ({
      //       duaId: a?.id,
      //       contentType: "DUA",
      //       status: "ASSIGNED",
      //       studentId: student?.id,
      //       teacherId: teacher?.id,
      //       lessonAttemptId: newLessonAttempt?.id,
      //     })),
      //   });
      // }

      return res.status(200).json({ message: "Lesson  started successfully!" });
    } else if (
      courseEnrollment &&
      isLessonAttempt &&
      isLessonAttempt?.isCompleted === false
    ) {
      return res.status(200).json({ message: "Lesson already started!" });
    } else {
      return res
        .status(400)
        .json({ message: "The user is not enrolled in this course!" });
    }
  } catch (error) {
    console.log("Error start lesson:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getNextLesson = async (req: Request, res: Response) => {
  try {
    const { courseId, unitId, lessonId }: any = req.query;

    const data: any = await nextLessonSeq({ courseId, unitId, lessonId });
    if (data?.message) {
      return res.status(data?.status).json({ message: data?.message });
    } else {
      return res.status(200).json(data);
    }
  } catch (error: any) {
    return res.status(500).json({ message: error.message || "Server error." });
  }
};

const getPreviousLesson = async (req: Request, res: Response) => {
  try {
    const { courseId, unitId, lessonId, studentId } = req.query;
    let finalUnitId = Number(unitId);

    if (!courseId || !unitId || !lessonId || !studentId) {
      return res.status(400).json({ message: "Missing required ids." });
    }

    // 1. Get current lesson sequence
    const currentLessonSeq = await db.lessonSequence.findUnique({
      where: {
        deleted: false,
        unitId_lessonId: {
          unitId: Number(unitId),
          lessonId: Number(lessonId),
        },
      },
    });

    if (!currentLessonSeq) {
      return res
        .status(404)
        .json({ message: "Current lesson not found in sequence." });
    }

    // 2. Find previous lesson in same unit
    let prevLessonSeq = await db.lessonSequence.findFirst({
      where: {
        unitId: Number(unitId),
        sequence: { lt: currentLessonSeq?.sequence },
        deleted: false,
      },
      orderBy: { sequence: "desc" },
      include: {
        Lesson: {
          select: {
            id: true,
            slideDeck: true,
            teacherNotes: true,
            Document: true,
          },
        },
      },
    });

    // 3. If not found, go to previous unit
    if (!prevLessonSeq) {
      const currentUnitSeq = await db.unitSequence.findUnique({
        where: {
          deleted: false,
          courseId_unitId: {
            courseId: Number(courseId),
            unitId: Number(unitId),
          },
        },
      });

      if (!currentUnitSeq) {
        return res
          .status(404)
          .json({ message: "Current unit not found in course sequence." });
      }

      const prevUnitSeq = await db.unitSequence.findFirst({
        where: {
          courseId: Number(courseId),
          sequence: { lt: currentUnitSeq?.sequence },
          deleted: false,
          Unit: {
            deleted: false,
            Course: { some: { id: Number(courseId) } },
          },
        },
        orderBy: { sequence: "desc" },
        include: {
          Unit: {
            include: {
              LessonSequence: {
                where: { deleted: false },
                orderBy: { sequence: "desc" },
                take: 1,
                include: {
                  Lesson: {
                    select: {
                      id: true,
                      slideDeck: true,
                      teacherNotes: true,
                      Document: true,
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (prevUnitSeq && prevUnitSeq?.Unit?.LessonSequence?.length > 0) {
        prevLessonSeq = prevUnitSeq?.Unit?.LessonSequence[0];
        finalUnitId = prevUnitSeq?.unitId;
      }
    }

    if (!prevLessonSeq) {
      return res.status(404).json({ message: "No previous lesson found." });
    }

    // 4. Get session notes for this lesson
    const enrollment = await db.courseEnrollment.findFirst({
      where: {
        courseId: Number(courseId),
        studentId: Number(studentId),
        deleted: false,
      },
      select: { id: true },
    });
    let lessonAttemptId;
    if (enrollment) {
      const lessonAttempt = await db.lessonAttempt.findFirst({
        where: {
          courseEnrollmentId: enrollment?.id,
          lessonId: prevLessonSeq?.lessonId,
          deleted: false,
        },
      });
      lessonAttemptId = lessonAttempt?.id;
    }

    // 5. Return final response
    return res.status(200).json({
      courseId: Number(courseId),
      unitId: finalUnitId,
      lessonId: prevLessonSeq?.lessonId,
      lesson: prevLessonSeq?.Lesson,
      lessonAttemptId,
    });
  } catch (error: any) {
    return res.status(500).json({ message: error.message || "Server error." });
  }
};

const completeLesson = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const { lessonId } = req?.params;
    const { courseId, studentId, slotId } = req?.query as any;

    const requiredFields = ["lessonId", "courseId", "studentId", "slotId"];

    const missingFields = validateRequiredFields(
      { lessonId, courseId, studentId, slotId },
      requiredFields,
    );

    const slot = await db.slot.findFirst({
      where: { id: +slotId, deleted: false },
      select: { id: true, slotType: true, status: true },
    });
    if (missingFields?.length > 0) {
      return res.status(400).json({
        message: `${missingFields.map((f) => `${f} `)} fields are required!`,
      });
    }

    const courseEnrollement = await db.courseEnrollment.findFirst({
      where: {
        deleted: false,
        isSkipped: false,
        Course: {
          deleted: false,
          id: +courseId,
        },
        ...(slot?.slotType !== "COVER_UP" && {
          Teacher: {
            deleted: false,
            User: { deleted: false, archived: false, id: +userId },
          },
        }),
        Student: {
          deleted: false,
          User: { deleted: false, archived: false, id: +studentId },
        },
      },
      include: { LessonAttempt: true },
      orderBy: { createdAt: "desc" },
    });

    if (!courseEnrollement) {
      return res.status(404).json({ message: "Course enrollement not found!" });
    }

    // 1. Find the lesson with its prerequisite (if any)
    const lesson = await db.lesson.findUnique({
      where: { id: +lessonId, deleted: false },
      select: {
        title: true,
        PreReqLesson: { where: { deleted: false } },
      },
    });

    if (!lesson) {
      return res.status(404).json({ message: "Lesson not found!" });
    }

    const lessonActivities = await db.activityLessonSequence.findMany({
      where: {
        lessonId: +lessonId,
        deleted: false,
      },
      select: {
        id: true,
        sequence: true,
        Activity: {
          select: {
            id: true,
            title: true,
            point: true,
            description: true,
            embeddedIframeHtml: true,
            ActivityAttempts: {
              where: {
                Student: {
                  userId: +studentId,
                },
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

    const incompleteActivity = lessonActivities?.find(
      (item) => item?.Activity?.ActivityAttempts[0]?.status !== "COMPLETED",
    );

    if (incompleteActivity) {
      return res.status(400).json({
        message: `Activity "${incompleteActivity?.Activity?.title}" is not completed yet!`,
      });
    }

    // 2. If the lesson has a prerequisite, check if it's completed
    if (lesson?.PreReqLesson?.id) {
      const prereqAttempt = await db.lessonAttempt.findFirst({
        where: {
          lessonId: lesson?.PreReqLesson?.id, // prerequisite lesson ID
          courseEnrollmentId: +courseEnrollement?.id,
          deleted: false,
          isCompleted: false,
        },
      });

      if (prereqAttempt) {
        return res.status(400).json({
          message:
            "You must complete the prerequisite lesson before completing this one!",
        });
      }
    }

    // 3. Find the LessonAttempt for the current lesson
    const lessonAttempt = await db.lessonAttempt.findFirst({
      where: {
        lessonId: +lessonId,
        deleted: false,
        isCompleted: false,
        courseEnrollmentId: +courseEnrollement?.id,
      },
      include: {
        Slot: { where: { deleted: false, id: +slotId } },
        LearningAttempts: {
          where: { contentType: "ACTIVITY" },
          select: { Activity: { where: { deleted: false } } },
        },
      },
    });

    if (!lessonAttempt) {
      return res
        .status(400)
        .json({ message: "LessonAttempt not found for this lesson!" });
    }

    await db.lessonAttempt.update({
      where: { id: lessonAttempt?.id },
      data: { isCompleted: true },
    });
    const course = await db.course.findUnique({
      where: { id: +courseId },
      select: { title: true },
    });

    // Add teacher + student name fetch:
    const teacher = await db.teacher.findFirst({
      where: { User: { id: +userId } },
      select: { firstName: true, lastName: true },
    });
    const student = await db.student.findFirst({
      where: { userId: +studentId },
      select: { firstName: true, lastName: true },
    });
    const teacherName =
      `${teacher?.firstName || ""} ${teacher?.lastName || ""}`.trim();
    const studentName =
      `${student?.firstName || ""} ${student?.lastName || ""}`.trim();

    await createLmsLog({
      entityType: LmsLogEntityType.LESSON_ATTEMPT,
      entityId: lessonAttempt.id,
      action: LmsLogAction.LESSON_COMPLETED,
      actionBy: +userId,
      description: `Teacher (${teacherName}) completed lesson "${lesson.title}" in course "${course?.title}" for student (${studentName}).`,
    });
    const data: any = await nextLessonSeq({
      CourseEnrollmentId: +courseEnrollement?.id,
      courseId,
      unitId: lessonAttempt?.unitId,
      lessonId: +lessonId,
    });

    const isLastLessonInOrder = data?.message === "No next lesson found!";

    // The course is completed only when every one of its lessons is finished
    // (completed or skipped) for THIS enrolment. The old check here could
    // never find an unfinished lesson, so completing the last lesson in order
    // completed the course even with earlier lessons still open.
    const unfinishedLessonIds = await findUnfinishedCourseLessonIds({
      enrollmentId: +courseEnrollement.id,
      courseId: +courseId,
    });
    const isCourseFinished =
      unfinishedLessonIds !== null && unfinishedLessonIds.length === 0;

    // Whether this lesson was already finished before (i.e. this was a retake).
    const wasAlreadyFinished = courseEnrollement.LessonAttempt.some(
      (a) =>
        a.lessonId === +lessonId &&
        !a.deleted &&
        (a.isCompleted || a.isSkipped),
    );

    // Completes on the last lesson in order (as before), or when this lesson
    // was the last unfinished one even though it is earlier in the order,
    // which the old trigger missed and left the course open for good. A
    // retake of an earlier, already finished lesson completes nothing, as
    // before.
    if (isCourseFinished && (isLastLessonInOrder || !wasAlreadyFinished)) {
      const completion = await finalizeCourseCompletion({
        enrollment: courseEnrollement,
        courseId: +courseId,
        actionBy: +userId,
        completedSlot: lessonAttempt?.Slot[0] ?? null,
        description: `Course "${course?.title}" marked as completed for student (${studentName}) after final lesson "${lesson.title}".`,
      });

      if (completion.transitioned) {
        return res.status(200).json({
          message: `Lesson completed successfully. The course has also been marked as completed, and "${completion.nextCourse?.title}" has been assigned as the next course!`,
          nextCourse: completion.nextCourse,
          createdSlots: completion.createdSlots,
        });
      }
      return res.status(200).json({
        message:
          "Lesson completed successfully. The course has also been marked as completed!",
      });
    }

    if (isLastLessonInOrder && unfinishedLessonIds?.length) {
      const remaining = unfinishedLessonIds.length;
      return res.status(200).json({
        message: `Lesson completed successfully! ${remaining} earlier lesson${
          remaining === 1 ? " is" : "s are"
        } not completed yet, the course will be completed once ${
          remaining === 1 ? "it is" : "they are"
        } done.`,
      });
    }

    return res.status(200).json({ message: "Lesson completed successfully!" });
  } catch (error) {
    console.error("Error updating lesson:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getLessonQuizAttempt = async (req: Request, res: Response) => {
  try {
    const userId = (req as any)?.userId;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const search = req?.query?.search as string | undefined;

    const { lessonId } = req.query;

    if (!lessonId) {
      return res.status(400).json({
        message:
          "Please provide lessonId in query to fetch lesson quiz attempts.",
      });
    }

    const lid = Number(lessonId);

    // find user (to apply teacher scope)
    const user = await db.user.findFirst({
      where: { id: userId, deleted: false },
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

    // get quizzes under lesson
    const lessonWithQuizzes = await db.lesson.findUnique({
      where: { id: lid },
      select: { Quiz: { select: { id: true } } },
    });

    if (!lessonWithQuizzes) {
      return res.status(404).json({ message: "Lesson not found" });
    }

    const quizIds = lessonWithQuizzes.Quiz.map((q) => q.id);
    if (quizIds.length === 0) {
      return res.status(200).json({ data: [], count: 0, nextFrom: false });
    }

    // fetch quiz attempts (newest first)
    const quizAttempts = await db.quizAttempt.findMany({
      where: {
        status: {
          in: [
            QuizAttemptStage.ATTEMPTED,
            QuizAttemptStage.UNDER_REVIEW,
            QuizAttemptStage.RESULT_ANNOUNCED,
          ],
        },
        Teacher: { id: user?.Teacher?.id },
        quizId: { in: quizIds },
        ...(search
          ? {
              Student: {
                OR: [
                  { firstName: { contains: search, mode: "insensitive" } },
                  { lastName: { contains: search, mode: "insensitive" } },
                ],
              },
            }
          : {}),
      },
      select: {
        id: true,
        status: true,
        quizId: true,
        studentId: true,
        createdAt: true,
        Quiz: {
          select: {
            id: true,
            title: true,
            type: true, // MCQS | HYBRID | SHORT_QUESTION
            Question: { select: { marks: true } }, // sum marks
          },
        },
        AnswerAttempts: {
          select: { id: true, questionId: true, obtainedMarks: true },
        },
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
      },
      orderBy: { createdAt: "desc" }, // newest first
      skip,
      take,
    });

    // keep only latest attempt per (student, quiz)
    const attemptMap = new Map<string, any>();

    for (const attempt of quizAttempts) {
      const key = `${attempt.studentId}_${attempt.quizId}`;
      if (attemptMap.has(key)) continue; // skip older

      // compute totalMarks
      const totalMarks = attempt.Quiz.Question.reduce(
        (s, q) => s + (q.marks ?? 0),
        0,
      );

      // compute obtainedMarks based on rules
      let obtained: number | null = null;
      const quizType = attempt.Quiz?.type;
      const isShortOrHybrid =
        quizType === "SHORT_QUESTION" || quizType === "HYBRID";

      if (isShortOrHybrid) {
        if (attempt.status === "RESULT_ANNOUNCED") {
          obtained = sumObtainedMarks(attempt.AnswerAttempts);
        }
      } else {
        obtained = sumObtainedMarks(attempt.AnswerAttempts);
      }

      attemptMap.set(key, {
        attemptId: attempt.id,
        quizId: attempt.quizId,
        quizTitle: attempt.Quiz?.title,
        obtainedMarks: obtained,
        status: attempt.status,
        totalMarks,
        student: {
          id: attempt.Student.id,
          firstName: attempt.Student.firstName,
          lastName: attempt.Student.lastName,
          avatar: attempt.Student.User?.File ?? null,
        },
      });
    }

    const finalAttempts = Array.from(attemptMap.values());

    return res.status(200).json({
      data: finalAttempts,
      count: finalAttempts.length,
      nextFrom: finalAttempts.length >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.error("Error in getLessonQuizAttempt:", error);
    return res.status(500).json({
      message: "Internal Server Error",
      error: (error as any).message || error,
    });
  }
};

const updateCompletedSlides = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { completedSlides, isDemo } = req.body;

    if (!id || !completedSlides) {
      return res.status(400).json({
        message: "ID and No. of slides completed is required",
      });
    }

    let lessonAttempt;
    const actor = await db.teacher.findFirst({
      where: { User: { id: (req as any).userId } },
      select: { firstName: true, lastName: true },
    });
    const actorName =
      `${actor?.firstName || ""} ${actor?.lastName || ""}`.trim();
    if (isDemo === "false" || isDemo === false) {
      const lessonAttemptCheck = await db.lessonAttempt.findUnique({
        where: { id: Number(id), deleted: false },
        select: {
          id: true,
          isCompleted: true,
          Lesson: { select: { id: true, title: true, noOfSlides: true } },
        },
      });

      if (!lessonAttemptCheck) {
        return res.status(404).json({ message: "LessonAttempt not found!" });
      }

      if (lessonAttemptCheck?.isCompleted === true) {
        return res.status(404).json({
          message: "Slides can't be updated after lesson completion!",
        });
      }

      if (
        lessonAttemptCheck?.Lesson?.noOfSlides &&
        Number(completedSlides) > lessonAttemptCheck?.Lesson?.noOfSlides
      ) {
        return res.status(400).json({
          message: "Completed slides cannot be more than total slides!",
        });
      }
      lessonAttempt = await db.lessonAttempt.update({
        where: { id: Number(id) },
        data: { completedSlides: Number(completedSlides) },
      });

      await createLmsLog({
        entityType: LmsLogEntityType.LESSON_ATTEMPT,
        entityId: Number(id),
        action: LmsLogAction.SLIDES_UPDATED,
        actionBy: (req as any).userId,
        description: `Teacher (${actorName}) updated completed slides to ${completedSlides} for lesson "${lessonAttemptCheck?.Lesson?.title}".`,
      });
    } else {
      const assesmentAttemptCheck = await db.assessmentAttempt.findUnique({
        where: { id: Number(id), deleted: false },
        select: {
          id: true,
          Assessment: {
            select: {
              id: true,
              DemoCourse: {
                select: { id: true, title: true, noOfSlides: true },
              },
            },
          },
        },
      });

      if (!assesmentAttemptCheck) {
        return res.status(404).json({ message: "LessonAttempt not found!" });
      }
      if (
        assesmentAttemptCheck?.Assessment?.DemoCourse?.noOfSlides &&
        Number(completedSlides) >
          assesmentAttemptCheck?.Assessment?.DemoCourse?.noOfSlides
      ) {
        return res.status(400).json({
          message: "Completed slides cannot be more than total slides!",
        });
      }
      lessonAttempt = await db.assessmentAttempt.update({
        where: { id: Number(id) },
        data: { completedSlides: Number(completedSlides) },
      });

      await createLmsLog({
        entityType: LmsLogEntityType.ASSESSMENT_ATTEMPT,
        entityId: Number(id),
        action: LmsLogAction.SLIDES_UPDATED,
        actionBy: (req as any).userId,
        description: `Teacher (${actorName}) updated completed slides to ${completedSlides} for demo course "${assesmentAttemptCheck?.Assessment?.DemoCourse?.title}" (assessmentAttempt id: ${id}).`,
      });
    }

    return res.status(200).json({
      message: "LessonAttempt updated successfully",
      lessonAttempt,
    });
  } catch (error) {
    console.error("Error updating completed slides:", error);
    return res.status(500).json({ message: "Internal Server Error" });
  }
};

const getCompletedLessons = async (req: Request, res: Response) => {
  try {
    const courseId = Number(req.query.courseId);
    const studentUserId = Number(req.query.studentUserId);
    if (!courseId) {
      return res.status(400).json({ message: "courseId is required" });
    }

    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;

    // Lessons this student has started or completed in this course
    const attempts = await db.lessonAttempt.findMany({
      where: {
        deleted: false,
        CourseEnrollment: {
          deleted: false,
          courseId,
          Student: { userId: studentUserId },
        },
      },
      select: { lessonId: true },
    });
    const progressLessonIds = new Set(attempts.map((a) => a.lessonId));
    // the lesson currently open in the session also counts as progress
    const currentLessonId = Number(req.query.lessonId);
    if (currentLessonId) progressLessonIds.add(currentLessonId);

    const rows = await db.lessonSequence.findMany({
      where: {
        deleted: false,
        // only units that belong to this course
        Unit: {
          deleted: false,
          UnitSequence: { some: { courseId, deleted: false } },
        },
        Lesson: { deleted: false },
      },
      include: {
        Unit: {
          include: {
            // this course's unit position only
            UnitSequence: {
              where: { courseId, deleted: false },
              select: { sequence: true },
            },
          },
        },
        Lesson: {
          include: {
            Unit: true,
            LessonVideo: true,
            Illustration: true,
            Quiz: true,
          },
        },
      },
    });

    // Sort: unit order within the course, then lesson order within the unit
    const sorted = rows
      .map((row) => ({
        unitSequence:
          row.Unit.UnitSequence[0]?.sequence ?? Number.MAX_SAFE_INTEGER,
        lessonSequence: row.sequence,
        lesson: row.Lesson,
        unitId: row.unitId,
      }))
      .sort(
        (a, b) =>
          a.unitSequence - b.unitSequence ||
          a.unitId - b.unitId ||
          a.lessonSequence - b.lessonSequence ||
          a.lesson.id - b.lesson.id,
      );

    // Offer every lesson in course order up to the furthest one the student
    // has reached (or is on now), whether or not it was completed.
    let lastCompletedIndex = -1;
    sorted.forEach((r, index) => {
      if (progressLessonIds.has(r.lesson.id)) lastCompletedIndex = index;
    });
    const sortedUpToProgress = sorted.slice(0, lastCompletedIndex + 1);

    // A lesson can be attached to several units; keep only its first occurrence
    const seen = new Set<number>();
    const unique = sortedUpToProgress.filter((r) => {
      if (seen.has(r.lesson.id)) return false;
      seen.add(r.lesson.id);
      return true;
    });

    const count = unique.length;
    const data = unique.slice(skip, skip + take).map((r) => ({
      ...r.lesson,
      unitId: r.unitId,
      unitSequence: r.unitSequence,
      lessonSequence: r.lessonSequence,
    }));

    return res.status(200).json({
      data,
      count,
      nextFrom: count > skip + take ? skip + take : false,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ message: "Internal Server Error" });
  }
};

/**
 * Same protection as starting a session: two starts of the same lesson at once
 * must not both create a lesson attempt (and a second set of quizzes).
 */
const startLesson = async (req: Request, res: Response) => {
  const { lessonId, courseId, slotId, studentId } = req.body || {};
  const lockKey = `lesson-start:${courseId}:${studentId}:${lessonId}:${slotId}`;

  const lock = await acquireLockBestEffort(lockKey);
  if (lock.state === "busy") {
    return res.status(409).json({
      message: "This lesson is already being started. Please wait a moment.",
    });
  }

  try {
    return await startLessonUnlocked(req, res);
  } finally {
    if (lock.state === "held") await releaseLock(lockKey, lock.value);
  }
};

export {
  addLesson,
  updateLesson,
  addDocLesson,
  getLesson,
  getLessonById,
  deleteLesson,
  startLesson,
  getNextLesson,
  completeLesson,
  getPreviousLesson,
  getLessonQuizAttempt,
  updateCompletedSlides,
  getCompletedLessons,
};
