import { Request, Response } from "express";
import db from "../../db";
import {
  AssessmentAttemptStatus,
  SlotHistoryAction,
  UserRole,
} from "@prisma/client";
import { formatFileSize } from "../../utils/file/file.utils";
import { stat } from "fs/promises";
import path from "path";
import { normalizeTitle } from "../../utils/normalizedTitle/normalizedTitle";
import moment from "moment-timezone";
import { sendTemplateEmail } from "../mail/mail.controller";

const addDemoCourse = async (req: Request, res: Response) => {
  try {
    const {
      title,
      recAge,
      difficulty,
      slideDeck,
      noOfSlides,
      description,
      teacherNotes,
      courseId,
    } = req.body;
    const userId = (req as any)?.userId;

    const { illustration, slides, document } = req.files as any;

    if (
      !illustration ||
      !title ||
      !recAge ||
      !difficulty ||
      !description ||
      // !slideDeck ||
      !noOfSlides ||
      !courseId
    ) {
      return res.status(400).json({ message: "All fields are required!" });
    }

    const course = await db.course.findUnique({
      where: {
        id: +courseId,
        deleted: false,
      },
      select: {
        id: true,
        type: true,
        title: true,
      },
    });

    if (!course) {
      return res.status(400).json({ message: "Course not found!" });
    }

    const createdCourse = await db.demoCourse.create({
      data: {
        title,
        recAge,
        difficulty,
        description,
        ...(slideDeck && { slideDeck }),
        noOfSlides: Number(noOfSlides),
        teacherNotes,
        Course: {
          connect: {
            id: course?.id,
          },
        },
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
            DemoCourseSlides: {
              create: {
                url: slides[0]?.path,
                mimeType: slides[0]?.mimetype,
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
          select: {
            id: true,
          },
        },
      },
    });

    return res.status(200).json({
      message: "Demo Course created successfully!",
      demoCourse: { id: createdCourse?.id, title: createdCourse?.title },
    });
  } catch (error) {
    console.log("Error creating demo course", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const updateDemoCourse = async (req: Request, res: Response) => {
  try {
    const { id } = req.params; // Course ID to update

    if (!id) {
      return res.status(400).json({ message: "Demo Course ID is required!" });
    }

    const {
      title,
      recAge,
      difficulty,
      slideDeck,
      noOfSlides,
      description,
      teacherNotes,
      courseId,
    } = req.body;

    // Check if the demo course exists
    const existingDemoCourse = await db.demoCourse.findUnique({
      where: {
        id: +id,
        deleted: false,
      },
      include: {
        DemoCourseSlides: true,
      },
    });

    if (!existingDemoCourse) {
      return res.status(404).json({ message: "Demo Course not found!" });
    }

    // Check if the course exists
    const course = await db.course.findUnique({
      where: {
        id: +courseId,
        deleted: false,
      },
      select: {
        id: true,
        title: true,
      },
    });

    // Update the demo course
    await db.demoCourse.update({
      where: {
        id: +id,
        deleted: false,
      },
      data: {
        title,
        recAge,
        difficulty,
        ...(slideDeck && {
          slideDeck,
          ...(existingDemoCourse?.DemoCourseSlides && {
            DemoCourseSlides: {
              update: {
                deleted: true,
              },
            },
          }),
        }),
        noOfSlides: Number(noOfSlides),
        description,
        ...(teacherNotes && { teacherNotes }),
        Course: {
          connect: {
            id: course?.id,
          },
        },
      },
    });

    return res
      .status(200)
      .json({ message: "Demo Course updated successfully!" });
  } catch (error) {
    console.log("Error updating demo course:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const deleteDemoCourse = async (req: Request, res: Response) => {
  try {
    const { id } = req.params; // Course ID to update

    if (!id) {
      return res.status(400).json({ message: "Demo Course ID is required!" });
    }

    // Check if the demo course exists
    const existingDemoCourse = await db.demoCourse.findUnique({
      where: {
        id: +id,
        deleted: false,
      },
      select: {
        Enrollment: true,
      },
    });

    if (!existingDemoCourse) {
      return res.status(400).json({ message: "Demo Course not found!" });
    }

    if (existingDemoCourse?.Enrollment?.length > 0) {
      return res.status(400).json({
        message:
          "This demo course cannot be deleted because students are enrolled in it!",
      });
    }

    // Update the course
    await db.demoCourse.update({
      where: {
        id: +id,
        deleted: false,
      },
      data: {
        deleted: true,
      },
    });

    return res
      .status(200)
      .json({ message: "Demo Course deleted successfully!" });
  } catch (error) {
    console.log("Error deleting demo course:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getDemoCourses = async (req: Request, res: Response) => {
  try {
    const userId = (req as any)?.userId;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const courseId = req.query.courseId;
    const search = req?.query?.search as string | undefined;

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

    let count;
    count = await db.demoCourse.count({
      where: {
        ...(user?.role === UserRole.TEACHER
          ? { Teacher: { some: { id: user?.Teacher?.id } } }
          : {}),
        ...(courseId && { courseId: +courseId }),
        ...(search && {
          title: {
            contains: search,
            mode: "insensitive",
          },
        }),
        deleted: false,
      },
    });

    const demoCourses = await db.demoCourse.findMany({
      where: {
        ...(user?.role === UserRole.TEACHER
          ? { Teacher: { some: { id: user?.Teacher?.id } } }
          : {}),
        ...(courseId && { courseId: +courseId }),
        ...(search && {
          title: {
            contains: search,
            mode: "insensitive",
          },
        }),
        deleted: false,
      },
      skip,
      take,
      orderBy: {
        createdAt: "asc",
      },
      select: {
        id: true,
        title: true,
        description: true,
        difficulty: true,
        noOfSlides: true,
        updatedAt: true,
        createdAt: true,
        recAge: true,
        _count: {
          select: {
            Enrollment: {
              where: {
                deleted: false,
                ...(user?.role === UserRole.TEACHER
                  ? { Teacher: { id: user?.Teacher?.id } }
                  : {}),
              },
            },
          },
        },
        Illustration: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
      },
    });

    return res.status(200).json({
      demoCourses,
      count,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getDemoCourseById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params; // Get course ID from URL params
    const userId = (req as any)?.userId;

    if (!id) {
      return res.status(400).json({ message: "Demo Course ID is required!" });
    }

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

    const demoCourse: any = await db.demoCourse.findUnique({
      where: {
        id: +id,
        deleted: false,
        ...(user?.role === UserRole.TEACHER && {
          Teacher: { some: { id: user?.Teacher?.id } },
        }),
      },
      select: {
        id: true,
        title: true,
        recAge: true,
        difficulty: true,
        slideDeck: true,
        noOfSlides: true,
        DemoCourseSlides: {
          where: { deleted: false },
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        description: true,
        teacherNotes: true,
        createdAt: true,
        updatedAt: true,
        Assessments: true,
        CreatedBy: {
          select: {
            Admin: { select: { id: true, firstName: true, lastName: true } },
            LmsManager: {
              select: { id: true, firstName: true, lastName: true },
            },
            id: true,
          },
        },
        Course: {
          select: {
            title: true,
            id: true,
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
        Document: {
          where: { deleted: false },
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        _count: {
          select: {
            Teacher: { where: { deleted: false } },
          },
        },
      },
    });

    if (!demoCourse && user?.role === UserRole.TEACHER) {
      return res.status(403).json({ message: "Course not found!" });
    } else if (!demoCourse) {
      return res.status(404).json({ message: "Course not found!" });
    }
    if (demoCourse?.Document?.length > 0) {
      for (const document of demoCourse.Document) {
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

    if (demoCourse?.CreatedBy) {
      demoCourse.CreatedBy.name = demoCourse?.CreatedBy?.Admin
        ? demoCourse?.CreatedBy?.Admin?.firstName +
          " " +
          demoCourse?.CreatedBy?.Admin?.lastName
        : demoCourse?.CreatedBy?.LmsManager
          ? demoCourse?.CreatedBy?.LmsManager?.firstName +
            " " +
            demoCourse?.CreatedBy?.LmsManager?.lastName
          : "";
    }
    return res.status(200).json({ demoCourse });
  } catch (error) {
    console.log({ error });
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const addDocDemoCourse = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!id) {
      return res.status(400).json({ message: "Demo Course ID is required!" });
    }

    const { slides, document } = req.files as any;

    if (document?.length === 0 || slides?.length === 0) {
      return res.status(400).json({ message: "Document files is required!" });
    }

    // Check if the course exists
    const existingDemoCourse = await db.demoCourse.findUnique({
      where: {
        id: +id,
        deleted: false,
      },
    });

    if (!existingDemoCourse) {
      return res.status(404).json({ message: "Demo Course not found!" });
    }

    // Update the demo course
    await db.demoCourse.update({
      where: {
        id: +id,
        deleted: false,
      },
      data: {
        ...(slides &&
          slides?.length > 0 && {
            DemoCourseSlides: {
              create: {
                url: slides[0]?.path,
                mimeType: slides[0]?.mimetype,
              },
            },
            slideDeck: null,
          }),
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

    return res.status(200).json({ message: "Documents added successfully!" });
  } catch (error) {
    console.log("Error adding document demo course:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const addDemoCourseAssessment = async (req: Request, res: Response) => {
  try {
    const { title, demoCourseId, questions } = req.body;

    if (!title || !demoCourseId || questions?.length === 0) {
      return res.status(400).json({ message: "All fields are required!" });
    }

    const course = await db.demoCourse.findUnique({
      where: {
        id: +demoCourseId,
        deleted: false,
      },
      select: {
        id: true,
        title: true,
      },
    });

    if (!course) {
      return res.status(400).json({ message: "Course not found!" });
    }

    const normalizedTitle = normalizeTitle(title);

    const existingAssessment = await db.assessment.findFirst({
      where: {
        deleted: false,
        demoCourseId: +demoCourseId,
        title: {
          equals: normalizedTitle,
          mode: "insensitive",
        },
      },
    });

    if (existingAssessment) {
      return res
        .status(400)
        .json({ message: `Assessment with title "${title}" already exist!` });
    }

    await db.assessment.create({
      data: {
        title,
        demoCourseId,
        Questions: {
          create: questions?.map((ques: any) => ({
            title: ques?.title,
            ...(ques.type === "RATING" && { rating: 5 }),
            type: ques?.type,
            sequence: ques?.sequence,
          })),
        },
      },
    });

    return res.status(200).json({
      message: "Assessment created successfully!",
    });
  } catch (error) {
    console.log("Error creating Assessment", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const updateDemoCourseAssessment = async (req: Request, res: Response) => {
  try {
    const { id } = req.params; // Assessment ID to update

    if (!id) {
      return res.status(400).json({ message: "Assessment ID is required!" });
    }

    const { title, demoCourseId, questions } = req.body;

    // Check if the Assessment exists
    const existingAssessment = await db.assessment.findUnique({
      where: {
        id: +id,
        deleted: false,
      },
      select: {
        title: true,
        Questions: {
          where: {
            deleted: false,
          },
        },
        _count: {
          select: {
            AssessmentAttempts: {
              where: { deleted: false },
            },
          },
        },
      },
    });

    if (!existingAssessment) {
      return res.status(404).json({ message: "Assessment not found!" });
    }

    if (existingAssessment?.title !== title) {
      const normalizedTitle = normalizeTitle(title);

      const existingTitleAssessment = await db.assessment.findFirst({
        where: {
          deleted: false,
          demoCourseId: +demoCourseId,
          title: {
            equals: normalizedTitle,
            mode: "insensitive",
          },
        },
      });

      if (existingTitleAssessment) {
        return res
          .status(400)
          .json({ message: `Assessment with title "${title}" already exist!` });
      }
    }

    const attemptsCount = existingAssessment?._count?.AssessmentAttempts;

    if (attemptsCount > 0) {
      return res.status(409).json({
        message:
          "This assessment cannot be edit because students have already attempted it.",
      });
    }
    const incomingQuestionIds = questions
      .filter((q: any) => q?.id)
      .map((q: any) => q.id);

    const existingQuestionIds = existingAssessment.Questions.map((q) => q.id);

    const questionsToDelete = existingQuestionIds.filter(
      (id) => !incomingQuestionIds.includes(id),
    );

    // Update the Assessment
    await db.$transaction(async (tx) => {
      await tx.assessment.update({
        where: {
          id: +id,
          deleted: false,
        },
        data: {
          title,
          DemoCourse: {
            connect: {
              id: +demoCourseId,
            },
          },
        },
      });

      if (questionsToDelete.length > 0) {
        await tx.assessmentQuestion.updateMany({
          where: {
            id: { in: questionsToDelete },
            deleted: false,
          },
          data: {
            deleted: true,
          },
        });
      }

      for (const question of questions) {
        if (question?.id) {
          await tx.assessmentQuestion.update({
            where: {
              id: question?.id,
              deleted: false,
            },
            data: {
              type: question?.type,
              title: question?.title,
              sequence: question?.sequence,
            },
          });
        } else {
          await tx.assessmentQuestion.create({
            data: {
              type: question?.type,
              title: question?.title,
              sequence: question?.sequence,
              Assessment: {
                connect: {
                  id: +id,
                },
              },
            },
          });
        }
      }
    });

    return res
      .status(200)
      .json({ message: "Assessment updated successfully!" });
  } catch (error) {
    console.log("Error updating Assessment:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const deleteDemoCourseAssessment = async (req: Request, res: Response) => {
  try {
    const { id } = req.params; // Course ID to update

    if (!id) {
      return res.status(400).json({ message: "Assessment ID is required!" });
    }

    // Check if the demo course exists
    const existingAssessment = await db.assessment.findUnique({
      where: {
        id: +id,
        deleted: false,
      },
      select: {
        _count: {
          select: {
            AssessmentAttempts: {
              where: { deleted: false },
            },
          },
        },
      },
    });

    if (!existingAssessment) {
      return res.status(404).json({ message: "Assessment not found!" });
    }

    const attemptsCount = existingAssessment?._count?.AssessmentAttempts;

    if (attemptsCount > 0) {
      return res.status(409).json({
        message:
          "This assessment cannot be deleted because students have already attempted it.",
      });
    }

    // Delete the course
    await db.assessment.update({
      where: {
        id: +id,
        deleted: false,
      },
      data: {
        deleted: true,
        Questions: {
          updateMany: {
            where: {
              deleted: false,
            },
            data: {
              deleted: true,
            },
          },
        },
      },
    });

    return res
      .status(200)
      .json({ message: "Assessment deleted successfully!" });
  } catch (error) {
    console.log("Error deleting Assessment:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getDemoCourseAssessments = async (req: Request, res: Response) => {
  try {
    const userId = (req as any)?.userId;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const demoCourseId = req.query.demoCourseId;

    if (!demoCourseId) {
      return res.status(400).json({ message: "Demo Course ID is required!" });
    }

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

    let count;
    count = await db.assessment.count({
      where: {
        ...(user?.role === UserRole.TEACHER
          ? {
              DemoCourse: {
                Teacher: { some: { User: { id: user?.id } } },
              },
            }
          : {}),
        demoCourseId: +demoCourseId,
        deleted: false,
      },
    });

    const assessment = await db.assessment.findMany({
      where: {
        ...(user?.role === UserRole.TEACHER
          ? {
              DemoCourse: {
                Teacher: { some: { User: { id: user?.id } } },
              },
            }
          : {}),

        demoCourseId: +demoCourseId,
        deleted: false,
      },
      skip,
      take,
      orderBy: {
        createdAt: "asc",
      },
      select: {
        id: true,
        title: true,
        updatedAt: true,
        createdAt: true,
        _count: {
          select: {
            Questions: {
              where: {
                deleted: false,
              },
            },
          },
        },
      },
    });

    return res.status(200).json({
      assessment,
      count,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getDemoCourseAssessmentById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params; // Get course ID from URL params
    const userId = (req as any)?.userId;

    if (!id) {
      return res.status(400).json({ message: "Assessment ID is required!" });
    }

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

    const assessment: any = await db.assessment.findUnique({
      where: {
        id: +id,
        deleted: false,
        ...(user?.role === UserRole.TEACHER && {
          DemoCourse: {
            Teacher: {
              some: {
                userId: user?.id,
              },
            },
          },
        }),
      },
      select: {
        id: true,
        title: true,
        DemoCourse: true,
        Questions: {
          where: { deleted: false },
          orderBy: { sequence: "asc" },
          select: {
            id: true,
            title: true,
            type: true,
            sequence: true,
          },
        },
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            Questions: { where: { deleted: false } },
          },
        },
      },
    });

    if (!assessment && user?.role === UserRole.TEACHER) {
      return res.status(403).json({ message: "Assessment not found!" });
    } else if (!assessment) {
      return res.status(404).json({ message: "Assessment not found!" });
    }

    return res.status(200).json({ assessment });
  } catch (error) {
    console.log({ error });
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const AttemptAssessment = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const { answers, assessmentId, studentId, assessmentAttemptId } = req.body;

    if (!assessmentId || !studentId) {
      return res.status(400).json({
        message: " assessmentId ,studentId are required!",
      });
    }

    const findTeacher = await db.teacher.findFirst({
      where: {
        userId: userId,
        deleted: false,
      },
    });

    if (!findTeacher) {
      return res.status(400).json({ message: "teacher is not found!" });
    }

    const findStudent = await db.student.findFirst({
      where: {
        id: +studentId,
        deleted: false,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        alternateEmail: true,
        User: {
          select: {
            email: true,
            id: true,
          },
        },
      },
    });

    if (!findStudent) {
      return res.status(400).json({ message: "student is not found!" });
    }

    const findAssessment = await db.assessment.findFirst({
      where: {
        id: +assessmentId,
        deleted: false,
      },
    });

    if (!findAssessment) {
      return res.status(400).json({ message: "Assessment is not found!" });
    }

    // Only the demo enrolment this assessment belongs to. Looking up any
    // enrolment of this teacher + student picked the student's regular course
    // (the demo enrolment is deleted once the student is enrolled), and that
    // regular course was then marked completed below, which blocked creating
    // its classes and hid its progress.
    const courseEnrollment = await db.courseEnrollment.findFirst({
      where: {
        deleted: false,
        teacherId: findTeacher.id,
        studentId: findStudent?.id,
        demoCourseId: findAssessment.demoCourseId,
      },
    });
    if (!courseEnrollment) {
      const assessmentAttempt = await db.assessmentAttempt.findUnique({
        where: {
          id: +assessmentAttemptId,
        },
      });

      if (!assessmentAttempt) {
        return res
          .status(400)
          .json({ message: "AssessmentAttempt is not found!" });
      }
    }
    const verifiedAnswers = [];

    for (const answer of answers) {
      const { questionId, shortAnswer } = answer;

      const findQuestion = await db.assessmentQuestion.findFirst({
        where: {
          id: +questionId,
          assessmentId: findAssessment?.id,
          deleted: false,
        },
      });

      if (!findQuestion) {
        return res
          .status(400)
          .json({ message: `Question with ID ${questionId} not found.` });
      }

      verifiedAnswers.push({
        findQuestionId: findQuestion?.id,
        findQuestion: findQuestion?.title,
        ...(findQuestion?.type === "RATING" && { ratingValue: shortAnswer }),
        ...(findQuestion?.type === "QUESTION" && { textAnswer: shortAnswer }),
        questionType: findQuestion?.type,
      });
    }

    if (assessmentAttemptId) {
      const assessmentAttempt = await db.assessmentAttempt.findUnique({
        where: {
          id: +assessmentAttemptId,
        },
      });

      if (!assessmentAttempt) {
        return res
          .status(400)
          .json({ message: "AssessmentAttempt not found!" });
      }
      await db.assessmentAttempt.update({
        where: {
          id: +assessmentAttemptId,
        },
        data: {
          Assessment: {
            connect: { id: findAssessment.id },
          },
          Student: {
            connect: { id: findStudent.id },
          },
          status: AssessmentAttemptStatus.SUBMITTED,
          ReviewedBy: {
            connect: { id: findTeacher.id },
          },
          ...(verifiedAnswers?.length > 0 && {
            Answers: {
              create: verifiedAnswers.map((answer) => ({
                assessmentQuestionId: answer.findQuestionId,
                textAnswer: answer.textAnswer ?? null,
                ratingValue: answer.ratingValue ?? null,
              })),
            },
          }),
        },
      });
      if (courseEnrollment?.id) {
        await db.courseEnrollment.update({
          where: {
            id: courseEnrollment.id,
          },
          data: { isCompleted: true, completeAt: new Date() },
        });
      }
    }

    sendTemplateEmail({
      userEmail: findStudent?.alternateEmail || "",
      username: `${findStudent?.firstName || ""} ${
        findStudent?.lastName || ""
      }`,
      userId: findStudent?.User?.id,
      answers: verifiedAnswers,
      templateType: "Assessment",
      mailSubject: "Assessment Completed",
    });

    return res
      .status(200)
      .json({ message: "Assessment submitted successfully." });
  } catch (err) {
    console.log(err);
    return res.status(500).json({ message: "Internal server error" });
  }
};

const getSubmitedAssessments = async (req: Request, res: Response) => {
  try {
    const userId = (req as any)?.userId;
    const courseId = req.query.courseId && Number(req.query.courseId);
    const studentId = req.query.studentId && Number(req.query.studentId);
    const teacherId = req.query.teacherId && Number(req.query.teacherId);
    const demoCreaterId =
      req.query.demoCreaterId && Number(req.query.demoCreaterId);

    const startDate =
      req.query.startDate &&
      moment(req?.query?.startDate as string)
        .startOf("day")
        .format();

    const endDate =
      req.query.endDate &&
      moment(req?.query?.endDate as string)
        .endOf("day")
        .format();

    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;

    const isUser = await db.user.findFirst({
      where: { deleted: false, id: +userId },
    });

    let isTeacher: any;
    if (teacherId) {
      isTeacher = await db.user.findFirst({
        where: { deleted: false, Teacher: { id: +teacherId } },
      });

      if (!isTeacher) {
        return res.status(400).json({
          message: "This is not found because the teacher ID is invalid.",
        });
      }
    }

    let isDemoCreater: any;
    if (demoCreaterId) {
      isDemoCreater = await db.user.findFirst({
        where: { deleted: false, Agent: { id: +demoCreaterId } },
      });

      if (!isDemoCreater) {
        return res.status(400).json({
          message: "This is not found because the Demo Creater ID is invalid.",
        });
      }
    }

    const count = await db.assessmentAttempt.count({
      where: {
        ...(endDate &&
          startDate && { createdAt: { gte: startDate, lte: endDate } }),
        deleted: false,
        status: "SUBMITTED",
        ...(isUser?.role === "TEACHER"
          ? {
              ReviewedBy: { User: { id: +userId } },
            }
          : isTeacher && {
              ReviewedBy: { User: { id: +isTeacher?.id } },
            }),
        ...(studentId && { Student: { id: +studentId } }),
        ...(courseId && { Assessment: { DemoCourse: { id: +courseId } } }),
        ...(demoCreaterId && {
          Slot: {
            History: {
              some: {
                User: {
                  Agent: {
                    id: +demoCreaterId,
                  },
                },
              },
            },
          },
        }),
      },
    });

    const assessment = await db.assessmentAttempt.findMany({
      where: {
        ...(endDate &&
          startDate && { createdAt: { gte: startDate, lte: endDate } }),
        deleted: false,
        status: "SUBMITTED",
        ...(isUser?.role === "TEACHER"
          ? {
              ReviewedBy: { User: { id: +userId } },
            }
          : isTeacher && {
              ReviewedBy: { User: { id: +isTeacher?.id } },
            }),

        ...(studentId && { Student: { id: +studentId } }),
        ...(courseId && { Assessment: { DemoCourse: { id: +courseId } } }),
        ...(demoCreaterId && {
          Slot: {
            History: {
              some: {
                User: {
                  Agent: {
                    id: +demoCreaterId,
                  },
                },
              },
            },
          },
        }),
      },
      include: {
        Assessment: {
          select: { DemoCourse: { select: { id: true, title: true } } },
        },
        Slot: {
          where: { deleted: false },
          select: {
            History: {
              where: { deleted: false, action: SlotHistoryAction.SLOT_CREATED },
              select: {
                User: {
                  select: {
                    Admin: {
                      where: { deleted: false },
                      select: { id: true, firstName: true, lastName: true },
                    },
                    Agent: {
                      where: { deleted: false },
                      select: { id: true, firstName: true, lastName: true },
                    },
                    Hr: {
                      where: { deleted: false },
                      select: { id: true, firstName: true, lastName: true },
                    },
                    MainScheduler: {
                      where: { deleted: false },
                      select: { id: true, firstName: true, lastName: true },
                    },
                    Scheduler: {
                      where: { deleted: false },
                      select: { id: true, firstName: true, lastName: true },
                    },
                  },
                },
              },
            },
          },
        },
        Student: {
          select: {
            User: {
              select: {
                id: true,
                File: {
                  where: { deleted: false },
                  select: { id: true, url: true, mimeType: true },
                },
              },
            },
            id: true,
            firstName: true,
            lastName: true,
          },
        },
        ReviewedBy: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { updatedAt: "desc" },
      skip,
      take,
    });

    return res.status(200).json({
      assessment,
      count,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getUnSubmitedAssessments = async (req: Request, res: Response) => {
  try {
    const userId = (req as any)?.userId;
    const slotStatus = req.query.slotStatus && req.query.slotStatus;
    const courseId = req.query.courseId && Number(req.query.courseId);
    const studentId = req.query.studentId && Number(req.query.studentId);
    const teacherId = req.query.teacherId && Number(req.query.teacherId);
    const demoCreaterId =
      req.query.demoCreaterId && Number(req.query.demoCreaterId);

    const startDate =
      req.query.startDate &&
      moment(req?.query?.startDate as string)
        .startOf("day")
        .format();
    const endDate =
      req.query.endDate &&
      moment(req?.query?.endDate as string)
        .endOf("day")
        .format();
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;

    const isUser = await db.user.findFirst({
      where: { deleted: false, id: +userId },
    });
    let isTeacher: any;
    if (teacherId) {
      isTeacher = await db.user.findFirst({
        where: { deleted: false, Teacher: { id: +teacherId } },
      });

      if (!isTeacher) {
        return res.status(400).json({
          message: "This is not found because the teacher ID is invalid.",
        });
      }
    }

    let isDemoCreater: any;
    if (demoCreaterId) {
      isDemoCreater = await db.user.findFirst({
        where: { deleted: false, Agent: { id: +demoCreaterId } },
      });

      if (!isDemoCreater) {
        return res.status(400).json({
          message: "This is not found because the Demo Creater ID is invalid.",
        });
      }
    }

    const where = {
      ...(endDate &&
        startDate && { createdAt: { gte: startDate, lte: endDate } }),
      deleted: false,
      status: "IN_PROGRESS",
      ...(isUser?.role === "TEACHER"
        ? {
            ReviewedBy: { User: { id: +userId } },
          }
        : isTeacher && {
            ReviewedBy: { User: { id: +isTeacher?.id } },
          }),
      Slot: {
        deleted: false,
        ...(slotStatus && { status: slotStatus }),
        ...(demoCreaterId && {
          History: {
            some: {
              User: {
                Agent: {
                  id: +demoCreaterId,
                },
              },
            },
          },
        }),
      },
      ...(studentId && { Student: { id: +studentId } }),
      ...(courseId && { Assessment: { DemoCourse: { id: +courseId } } }),
    };

    const count = await db.assessmentAttempt.count({
      where,
    });

    const assessment = await db.assessmentAttempt.findMany({
      where,
      include: {
        Assessment: {
          select: { DemoCourse: { select: { id: true, title: true } } },
        },
        Slot: {
          where: { deleted: false },
          select: {
            addTimeStart: true,
            addTimeEnd: true,
            timezone: true,
            id: true,
            status: true,
            slotType: true,
            History: {
              where: { deleted: false, action: SlotHistoryAction.SLOT_CREATED },
              select: {
                User: {
                  select: {
                    Admin: {
                      where: { deleted: false },
                      select: { id: true, firstName: true, lastName: true },
                    },
                    Agent: {
                      where: { deleted: false },
                      select: { id: true, firstName: true, lastName: true },
                    },
                    Hr: {
                      where: { deleted: false },
                      select: { id: true, firstName: true, lastName: true },
                    },
                    MainScheduler: {
                      where: { deleted: false },
                      select: { id: true, firstName: true, lastName: true },
                    },
                    Scheduler: {
                      where: { deleted: false },
                      select: { id: true, firstName: true, lastName: true },
                    },
                  },
                },
              },
            },
          },
        },
        Student: {
          select: {
            User: {
              select: {
                id: true,
                File: {
                  where: { deleted: false },
                  select: { id: true, url: true, mimeType: true },
                },
              },
            },
            id: true,
            firstName: true,
            lastName: true,
          },
        },
        ReviewedBy: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take,
    });

    return res.status(200).json({
      assessment,
      count,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log("error while getting un progress", { error });
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getUnSubmitedAssessmentById = async (req: Request, res: Response) => {
  try {
    const assessmentAttemptId =
      req.params.assessmentAttemptId && Number(req.params.assessmentAttemptId);

    if (!assessmentAttemptId) {
      return res
        .status(400)
        .json({ message: "assessmentAttemptId is required!" });
    }
    // console.log({ assessmentAttemptId });

    const assessment = await db.assessmentAttempt.findFirst({
      where: {
        deleted: false,
        status: "IN_PROGRESS",
        id: +assessmentAttemptId,
      },
      include: {
        Assessment: {
          select: {
            id: true,
            DemoCourse: { select: { id: true, title: true } },
            Questions: { where: { deleted: false } },
          },
        },

        Student: {
          select: {
            User: {
              select: {
                id: true,
                File: {
                  where: { deleted: false },
                  select: { id: true, url: true, mimeType: true },
                },
              },
            },
            id: true,
            firstName: true,
            lastName: true,
          },
        },
        ReviewedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    if (!assessment) {
      return res.status(400).json({ message: "assessment not found!" });
    }

    return res.status(200).json({
      assessment,
    });
  } catch (error) {
    console.log("error while getting ", { error });
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getAttemtedAssessmentById = async (req: Request, res: Response) => {
  try {
    const assessmentId = req.params.id && Number(req.params.id);
    const studentId = Number(req.query.studentId);
    const teacherId = Number(req.query.teacherId);
    if (!assessmentId) {
      return res
        .status(400)
        .json({ message: "assessment attempt Id is required!" });
    }
    const assessment = await db.assessmentAttempt.findFirst({
      where: {
        deleted: false,
        id: +assessmentId,
        status: "SUBMITTED",
        ...(teacherId && { ReviewedBy: { id: +teacherId } }),
        ...(studentId && { Student: { id: +studentId } }),
      },
      include: {
        Answers: {
          where: {
            deleted: false,
          },
          select: {
            id: true,
            ratingValue: true,
            textAnswer: true,
            AssessmentQuestion: {
              select: {
                id: true,
                title: true,
                rating: true,
                type: true,
                sequence: true,
              },
            },
          },
        },
        Student: {
          select: {
            User: {
              select: {
                id: true,
                File: {
                  where: { deleted: false },
                  select: { id: true, url: true, mimeType: true },
                },
              },
            },
            id: true,
            firstName: true,
            lastName: true,
          },
        },
        ReviewedBy: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            User: {
              select: {
                id: true,
                File: {
                  where: { deleted: false },
                  select: { id: true, url: true, mimeType: true },
                },
              },
            },
          },
        },
      },
    });

    return res.status(200).json({ assessment });
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

export {
  addDemoCourse,
  updateDemoCourse,
  deleteDemoCourse,
  getDemoCourses,
  getDemoCourseById,
  addDocDemoCourse,
  addDemoCourseAssessment,
  updateDemoCourseAssessment,
  deleteDemoCourseAssessment,
  getDemoCourseAssessments,
  getDemoCourseAssessmentById,
  AttemptAssessment,
  getSubmitedAssessments,
  getAttemtedAssessmentById,
  getUnSubmitedAssessments,
  getUnSubmitedAssessmentById,
};
