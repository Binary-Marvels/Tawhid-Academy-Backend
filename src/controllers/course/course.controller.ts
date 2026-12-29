import { Request, Response } from "express";
import db from "../../db";
import { DurationType, UserRole } from "@prisma/client";
import { stat } from "fs/promises";
import path from "path";
import { formatFileSize } from "../../utils/file/file.utils";
import { calculateCourseProgress } from "../../utils/course/Progress";
interface TopCourse {
  id: number;
  title: string;
  rating: number | null;
  studentCount: number;
}

const getCourse = async (req: Request, res: Response) => {
  try {
    const userId = (req as any)?.userId;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const subjectId = req.query.subjectId;
    const studentUserId = req.query.studentUserId;
    const search = req?.query?.search as string | undefined;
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

    let filterStudentId: number | undefined;

    if (user?.role === UserRole.STUDENT) {
      filterStudentId = user?.Student?.id;
    }

    // If studentUserId is provided (Admin/Teacher)
    if (studentUserId) {
      const student = await db.student.findFirst({
        where: {
          deleted: false,
          User: {
            deleted: false,
            archived: false,
            id: Number(studentUserId),
          },
        },
        select: {
          id: true,
        },
      });

      filterStudentId = student?.id;
    }

    let count;
    if (pagination === "true") {
      count = await db.course.count({
        where: {
          ...(user?.role === UserRole.TEACHER
            ? { Teacher: { some: { id: user?.Teacher?.id } } }
            : {}),
          ...(filterStudentId && {
            Enrollment: {
              some: {
                studentId: filterStudentId,
                deleted: false,
              },
            },
          }),
          ...(subjectId && { subjectId: +subjectId }),
          ...(search && {
            title: {
              contains: search,
              mode: "insensitive",
            },
          }),
          deleted: false,
        },
      });
    }

    const courses = await db.course.findMany({
      where: {
        ...(user?.role === UserRole.TEACHER
          ? { Teacher: { some: { id: user?.Teacher?.id } } }
          : {}),
        ...(filterStudentId && {
          Enrollment: {
            some: {
              studentId: filterStudentId,
              deleted: false,
            },
          },
        }),
        ...(subjectId && { subjectId: +subjectId }),
        ...(search && {
          title: {
            contains: search,
            mode: "insensitive",
          },
        }),

        deleted: false,
      },
      ...(pagination === "true" && { skip, take }),
      orderBy: {
        CourseSequence: {
          sequence: "asc",
        },
      },
      select: {
        id: true,
        title: true,
        level: true,
        durationType: true,
        description: true,
        difficultyRate: true,
        duration: true,
        difficulty: true,
        updatedAt: true,
        createdAt: true,
        recAge: true,
        Subject: { select: { id: true, title: true, type: true } },
        CourseSequence: {
          select: {
            id: true,
            sequence: true,
          },
        },
        _count: {
          select: {
            Enrollment: {
              where: {
                deleted: false,
                ...(user?.role === UserRole.TEACHER
                  ? { Teacher: { id: user?.Teacher?.id } }
                  : user?.role === UserRole.STUDENT
                    ? {
                        Student: {
                          deleted: false,
                          User: {
                            deleted: false,
                            archived: false,
                            id: user?.id,
                          },
                        },
                      }
                    : {}),
              },
            },
            Unit: {
              where: {
                deleted: false,
              },
            },
          },
        },

        // ✅ Only include Enrollment if NOT student
        ...(user?.role !== UserRole.STUDENT && {
          Enrollment: {
            where: {
              deleted: false,
              ...(user?.role === UserRole.TEACHER
                ? { Teacher: { id: user?.Teacher?.id } }
                : {}),
            },
            select: {
              Student: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  User: {
                    select: {
                      id: true,
                      File: { select: { url: true, id: true, mimeType: true } },
                    },
                  },
                },
              },
            },
          },
        }),

        Unit: {
          where: { deleted: false },
          select: {
            Quiz: { select: { id: true } },
            Lesson: {
              where: { deleted: false },
              select: { id: true, Quiz: { select: { id: true } } },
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

    const coursesWithCounts = courses?.map((course) => {
      // Count lessons
      const lessonCount = course?.Unit?.reduce(
        (count: number, unit: any) => count + (unit?.Lesson?.length || 0),
        0,
      );

      // Track unique quiz IDs
      const uniqueQuizIds = new Set<string>();

      course?.Unit?.forEach((unit: any) => {
        // Add quizzes directly attached to Unit
        unit?.Quiz?.forEach((quiz: { id: string }) => {
          if (quiz.id) uniqueQuizIds.add(quiz.id);
        });

        // Add quizzes attached to Unit's Lessons
        unit?.Lesson?.forEach((lesson: any) => {
          lesson?.Quiz?.forEach((quiz: { id: string }) => {
            if (quiz.id) uniqueQuizIds.add(quiz.id);
          });
        });
      });

      return {
        ...course,
        _count: {
          ...course._count,
          Lesson: lessonCount,
          Quiz: uniqueQuizIds.size,
        },
      };
    });

    return res.status(200).json({
      courses: coursesWithCounts,
      ...(pagination === "true" && {
        count,
        nextFrom: count && count >= take + skip ? take + skip : false,
      }),
    });
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getSlotCourse = async (req: Request, res: Response) => {
  try {
    const teacherId = Number(req.query.teacherId);
    const studentId = Number(req.query.studentId);
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const slotType = req?.query?.slotType;
    const isMushaf = req?.query?.isMushaf === "true";
    const search = req?.query?.search as string | undefined;

    if (!studentId || !teacherId) {
      return res
        .status(400)
        .json({ message: "Teacher and Student id's are required!" });
    }
    if (!slotType) {
      return res.status(400).json({ message: "Slot type is required!" });
    }

    const isTeacher = await db.user.findUnique({
      where: {
        id: teacherId,
        deleted: false,
      },
      select: {
        id: true,
        Teacher: { select: { firstName: true, lastName: true } },
      },
    });

    if (!isTeacher) {
      return res.status(400).json({ message: "Teacher not found!" });
    }

    const isStudent = await db.user.findUnique({
      where: {
        id: studentId,
        deleted: false,
        Student: { deleted: false },
      },
      select: {
        id: true,
        Student: { include: { CourseEnrollment: true } },
      },
    });

    if (!isStudent) {
      return res.status(400).json({ message: "Student not found!" });
    }

    if (slotType === "DEMO") {
      const count = await db.demoCourse.count({
        where: {
          deleted: false,
          Enrollment: {
            some: {
              Student: {
                deleted: false,
                User: { deleted: false, archived: false, id: studentId },
              },
              Teacher: {
                deleted: false,
                User: { id: teacherId, deleted: false, archived: false },
              },
            },
          },
          ...(search && {
            title: { contains: search, mode: "insensitive" },
          }),
        },
      });

      const demoCourses = await db.demoCourse.findMany({
        where: {
          deleted: false,
          Enrollment: {
            some: {
              Student: {
                deleted: false,
                User: { deleted: false, archived: false, id: studentId },
              },
              Teacher: {
                deleted: false,
                User: { id: teacherId, deleted: false, archived: false },
              },
            },
          },
          ...(search && {
            title: { contains: search, mode: "insensitive" },
          }),
        },
        select: { id: true, title: true },
        skip,
        take,
      });

      const formatted = demoCourses.map((x) => ({
        demoCourseId: x.id,
        title: x.title,
      }));

      return res.status(200).json({
        courses: formatted,
        count,
        nextFrom: count >= skip + take ? skip + take : false,
      });
    }

    const mushaf = await db.mushaf.findMany({
      where: { deleted: false },
    });

    const count = await db.course.count({
      where: {
        ...(slotType === "COVER_UP"
          ? {
              AND: [
                {
                  Teacher: {
                    some: {
                      deleted: false,
                      User: { id: teacherId, deleted: false },
                    },
                  },
                },
                {
                  Enrollment: {
                    some: {
                      Student: {
                        deleted: false,
                        User: {
                          deleted: false,
                          archived: false,
                          id: studentId,
                        },
                      },
                    },
                  },
                },
              ],
            }
          : {
              Enrollment: {
                some: {
                  Student: {
                    deleted: false,
                    User: { deleted: false, archived: false, id: studentId },
                  },
                  Teacher: {
                    deleted: false,
                    User: { id: teacherId, deleted: false, archived: false },
                  },
                },
              },
            }),

        ...(search && {
          title: {
            contains: search,
            mode: "insensitive",
          },
        }),
        deleted: false,
      },
    });

    const courses = await db.course.findMany({
      where: {
        // Teacher: {
        //   some: { deleted: false, User: { id: teacherId, deleted: false } },
        // },
        ...(slotType === "COVER_UP"
          ? {
              AND: [
                {
                  Teacher: {
                    some: {
                      deleted: false,
                      User: { id: teacherId, deleted: false },
                    },
                  },
                },
                {
                  Enrollment: {
                    some: {
                      Student: {
                        deleted: false,
                        User: {
                          deleted: false,
                          archived: false,
                          id: studentId,
                        },
                      },
                    },
                  },
                },
              ],
            }
          : {
              Enrollment: {
                some: {
                  Student: {
                    deleted: false,
                    User: { deleted: false, archived: false, id: studentId },
                  },
                  Teacher: {
                    deleted: false,
                    User: { id: teacherId, deleted: false, archived: false },
                  },
                },
              },
            }),
        ...(search && {
          title: {
            contains: search,
            mode: "insensitive",
          },
        }),
        deleted: false,
      },
      select: { id: true, title: true },
      skip,
      take,
    });

    const formattedMushaf = mushaf?.map((m) => ({
      mushafId: m.id,
      title: m.title,
    }));

    const formatted = courses?.map((x) => ({
      courseId: x.id,
      title: x.title,
    }));

    const coursesList = isMushaf
      ? [...formattedMushaf, ...formatted]
      : formatted;

    return res.status(200).json({
      courses: coursesList,
      count,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log("error feching  course", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const addCourse = async (req: Request, res: Response) => {
  try {
    const {
      title,
      recAge,
      durationType,
      costPerMonth,
      preReqCourseId,
      difficulty,
      diffRating,
      description,
      subjectId,
      level,
      duration,
    } = req.body;
    const userId = (req as any)?.userId;

    const { illustration, document } = req.files as any;

    if (durationType === DurationType.FINITE && !duration) {
      return res
        .status(400)
        .json({ message: "Duration for FINITE is required!" });
    }

    if (durationType === DurationType.FINITE && !costPerMonth) {
      return res
        .status(400)
        .json({ message: "Cost per month for FINITE Course is required!" });
    }
    if (
      !title ||
      !recAge ||
      !difficulty ||
      !description ||
      !illustration ||
      !subjectId
    ) {
      return res.status(400).json({ message: "All fields are required!" });
    }

    const subject = await db.subject.findUnique({
      where: {
        id: +subjectId,
        deleted: false,
      },
      select: {
        id: true,
        type: true,
        title: true,
      },
    });

    if (subject?.type === "FLOWISE" && !level) {
      return res.status(400).json({
        message: `The subject "${subject.title}" is Flowise, and the level is required!`,
      });
    }

    const courses = await db.course.findMany({
      where: {
        subjectId: +subjectId,
        deleted: false,
        ...(level && { level: +level }),
      },
    });

    const course = courses?.find(
      (item) =>
        item?.title?.toLowerCase().replace(/\s/g, "") ===
        title.toLowerCase().replace(/\s/g, ""),
    );
    const findlevel = courses?.find((item) => item.level === +level);

    if (course) {
      return res.status(400).json({
        message: `This course, "${title}", is already linked to the subject "${subject?.title}".`,
      });
    }

    if (findlevel) {
      return res.status(400).json({
        message: `This subject, "${subject?.title}", is already at level ${level}.`,
      });
    }

    if (!subject) {
      return res.status(400).json({ message: "Subject not found!" });
    }
    let findCourse;

    if (preReqCourseId && preReqCourseId !== "undefined") {
      findCourse = await db.course.findUnique({
        where: {
          ...(preReqCourseId && { id: +preReqCourseId }),
          deleted: false,
        },
      });

      if (!findCourse) {
        return res.status(400).json({ message: "Pre Req Course not found!" });
      }
    }

    const createdCourse = await db.course.create({
      data: {
        title,
        recAge,
        durationType: durationType,
        ...(durationType === DurationType.FINITE && {
          costPerMonth: parseFloat(costPerMonth),
        }),
        duration,
        difficulty,
        ...(subject?.type === "FLOWISE" && { level: +level }),
        difficultyRate: parseFloat(diffRating),
        description,
        Subject: {
          connect: {
            id: subject?.id,
          },
        },
        ...(findCourse && {
          PreReqCourse: {
            connect: {
              id: findCourse?.id,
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
        Subject: {
          select: {
            id: true,
          },
        },
      },
    });

    if (createdCourse) {
      const getSequence = await db.courseSequence.findMany({
        where: {
          deleted: false,
          subjectId: createdCourse.Subject?.id,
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

      await db.courseSequence.create({
        data: {
          Course: {
            connect: { id: createdCourse?.id },
          },
          Subject: {
            connect: { id: createdCourse.Subject?.id },
          },
          sequence: getSequence?.length > 0 ? getSequence[0]?.sequence + 1 : 1,
        },
      });
    }

    return res.status(200).json({
      message: "Course created successfully!",
      course: { id: createdCourse?.id, title: createdCourse?.title },
    });
  } catch (error) {
    console.log(" error create course", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getCourseById = async (req: Request, res: Response) => {
  try {
    const { courseId } = req.params; // Get course ID from URL params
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

    if (!courseId) {
      return res.status(400).json({ message: "Course ID is required!" });
    }

    const course: any = await db.course.findUnique({
      where: {
        id: +courseId,
        deleted: false,
        ...(user?.role === UserRole.TEACHER && {
          Teacher: { some: { id: user?.Teacher?.id } },
        }),
      },
      select: {
        id: true,
        title: true,
        level: true,
        description: true,
        difficultyRate: true,
        recAge: true,
        costPerMonth: true,
        duration: true,
        difficulty: true,
        durationType: true,
        type: true,
        createdAt: true,
        updatedAt: true,
        CreatedBy: {
          select: {
            Admin: { select: { id: true, firstName: true, lastName: true } },
            LmsManager: {
              select: { id: true, firstName: true, lastName: true },
            },
            id: true,
          },
        },
        PreReqCourse: {
          where: { deleted: false },
          select: {
            title: true,
            id: true,
          },
        },
        Subject: {
          where: { deleted: false },
          select: {
            title: true,
            id: true,
            type: true,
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
            Unit: { where: { deleted: false } },
            Teacher: { where: { deleted: false } },
            Enrollment: { where: { deleted: false } },
          },
        },
      },
    });

    if (!course && user?.role === UserRole.TEACHER) {
      return res.status(403).json({ message: "Course not found!" });
    } else if (!course) {
      return res.status(404).json({ message: "Course not found!" });
    }

    const quizzesCount = await db.quiz.count({
      where: {
        deleted: false,
        Unit: {
          some: {
            deleted: false,
            Course: {
              some: {
                id: +courseId,
                deleted: false,
              },
            },
          },
        },
      },
    });

    if (course?.Document?.length > 0) {
      for (const document of course.Document) {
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

    if (course?.CreatedBy) {
      course.CreatedBy.name = course?.CreatedBy?.Admin
        ? course?.CreatedBy?.Admin?.firstName +
          " " +
          course?.CreatedBy?.Admin?.lastName
        : course?.CreatedBy?.LmsManager
          ? course?.CreatedBy?.LmsManager?.firstName +
            " " +
            course?.CreatedBy?.LmsManager?.lastName
          : "";
    }
    return res.status(200).json({ course: { ...course, quizzesCount } });
  } catch (error) {
    console.log({ error });
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const updateCourse = async (req: Request, res: Response) => {
  try {
    const { courseId } = req.params; // Course ID to update

    if (!courseId) {
      return res.status(400).json({ message: "Course ID is required!" });
    }

    const {
      title,
      recAge,
      durationType,
      difficulty,
      costPerMonth,
      preReqCourseId,
      diffRating,
      description,
      subjectId,
      level,
      duration,
    } = req.body;

    // Check if the course exists
    const existingCourse = await db.course.findUnique({
      where: {
        id: +courseId,
        deleted: false,
      },
    });

    if (!existingCourse) {
      return res.status(404).json({ message: "Course not found!" });
    }
    if (durationType === DurationType.FINITE && !duration) {
      return res
        .status(400)
        .json({ message: "Duration for FINITE is required!" });
    }
    let subject;
    if (subjectId) {
      // Check if the subject exist
      subject = await db.subject.findUnique({
        where: {
          id: +subjectId,
          deleted: false,
        },
        select: {
          id: true,
          type: true,
          title: true,
        },
      });

      if (!subject) {
        return res.status(400).json({ message: "Subject not found!" });
      }
    }

    // Check if the pre-requisite course exists
    let findCourse;
    if (preReqCourseId) {
      findCourse = await db.course.findUnique({
        where: {
          ...(preReqCourseId && { id: +preReqCourseId }),
          deleted: false,
        },
      });

      if (!findCourse) {
        return res.status(400).json({ message: "Pre Req Course not found!" });
      }
    }

    // Check for duplicate course title within the same subject
    const courses = await db.course.findMany({
      where: {
        subjectId: +subjectId,
        deleted: false,
        ...(level && { level: +level }),
      },
    });

    const duplicateCourse = courses.find(
      (item) =>
        item.id !== +courseId && // Exclude the current course
        item.title.toLowerCase().replace(/\s/g, "") ===
          title.toLowerCase().replace(/\s/g, ""),
    );

    if (duplicateCourse) {
      return res.status(400).json({
        message: `This course, "${title}", is already linked to the subject "${subject?.title}".`,
      });
    }

    // Check for duplicate level within the same subject
    const duplicateLevel = courses.find(
      (item) => item?.id !== +courseId && item?.level === +level,
    );

    if (duplicateLevel) {
      return res.status(400).json({
        message: `This subject, "${subject?.title}", is already at level ${level}.`,
      });
    }

    // Update the course
    await db.course.update({
      where: {
        id: +courseId,
        deleted: false,
      },
      data: {
        title,
        recAge,
        durationType,
        duration,
        ...(subject?.type === "FLOWISE" && { level: +level }),
        difficultyRate: parseFloat(diffRating),
        description,
        difficulty,
        Subject: {
          connect: {
            id: subject?.id,
          },
        },
        ...(preReqCourseId && {
          PreReqCourse: {
            connect: {
              id: findCourse?.id,
            },
          },
        }),
        costPerMonth: parseFloat(costPerMonth),
      },
    });

    return res.status(200).json({ message: "Course updated successfully!" });
  } catch (error) {
    console.log("Error updating course:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const deletedCourse = async (req: Request, res: Response) => {
  try {
    const { courseId } = req.params; // Course ID to update

    if (!courseId) {
      return res.status(400).json({ message: "Course ID is required!" });
    }

    // Check if the course exists
    const existingCourse = await db.course.findUnique({
      where: {
        id: +courseId,
        deleted: false,
      },
      select: {
        Unit: {
          where: { deleted: false },
          select: {
            id: true,
          },
        },
        Enrollment: { where: { deleted: false } },
      },
    });

    if (!existingCourse) {
      return res.status(400).json({ message: "Course not found!" });
    }

    if (existingCourse?.Enrollment?.length > 0) {
      return res.status(400).json({
        message:
          "This course cannot be deleted because students are enrolled in it!",
      });
    }
    if (existingCourse?.Unit?.length > 0) {
      return res.status(400).json({
        message:
          "This course cannot be deleted because it has associated units. You must remove the units from this course first.",
      });
    }

    // Update the course
    const deleteCourse = await db.course.update({
      where: {
        id: +courseId,
        deleted: false,
      },
      data: {
        deleted: true,
      },
      select: {
        CourseSequence: {
          select: {
            id: true,
          },
        },
      },
    });

    if (deleteCourse) {
      await db.courseSequence.update({
        where: {
          id: deleteCourse?.CourseSequence?.id,
        },
        data: {
          deleted: true,
        },
      });
    }
    return res.status(200).json({ message: "Course delete successfully!" });
  } catch (error) {
    console.log("Error updating course:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const addDocCourse = async (req: Request, res: Response) => {
  try {
    const { courseId } = req.params;

    if (!courseId) {
      return res.status(400).json({ message: "Course ID is required!" });
    }

    const { document } = req.files as any;

    if (document?.length === 0) {
      return res.status(400).json({ message: "Document files is required!" });
    }

    // Check if the course exists
    const existingCourse = await db.course.findUnique({
      where: {
        id: +courseId,
        deleted: false,
      },
    });

    if (!existingCourse) {
      return res.status(404).json({ message: "Course not found!" });
    }

    // Update the course
    await db.course.update({
      where: {
        id: +courseId,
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

const getTopCourses = async (req: Request, res: Response) => {
  try {
    // Ranked by enrolled students. Courses have no rating of their own (and the old
    // query required "difficultyRate", which no course has, so the dashboard card was
    // empty): the rating is the average of the approved ratings that the course's
    // students gave the teachers teaching them that course (null when there are none).
    const topCourses = await db.$queryRaw<TopCourse[]>`
      SELECT
        c.id,
        c.title,
        (
          SELECT AVG(x.value)::float
          FROM (
            SELECT DISTINCT ra.id, ra.value
            FROM "CourseEnrollment" ce2
            JOIN "Student" s ON s.id = ce2."studentId"
            JOIN "Teacher" t ON t.id = ce2."teacherId"
            JOIN "Rating" r ON r."fromUserId" = s."userId" AND r."toUserId" = t."userId"
            JOIN "RatingAnswer" ra ON ra."ratingId" = r.id
            WHERE ce2."courseId" = c.id
              AND ce2.deleted = false
              AND r.deleted = false
              AND r.status = 'APPROVED'
          ) x
        ) as rating,
        COUNT(DISTINCT ce."studentId")::int as "studentCount"
      FROM "Course" c
      LEFT JOIN "CourseEnrollment" ce ON c.id = ce."courseId" AND ce.deleted = false
      WHERE c.deleted = false
      GROUP BY c.id, c.title
      ORDER BY "studentCount" DESC, rating DESC NULLS LAST
      LIMIT 4
    `;

    const formattedCourses = topCourses?.map((course) => ({
      id: course?.id,
      title: course?.title,
      rating: course?.rating === null || course?.rating === undefined ? null : Number(course.rating),
      studentCount: Number(course?.studentCount),
    }));
    res.json({ topCourses: formattedCourses });
  } catch (error) {
    console.error("Error fetching top courses:", error);
    res.status(500).json({ error: "Failed to fetch top courses" });
  }
};

const getStudentCourse = async (req: Request, res: Response) => {
  try {
    const userId = (req as any)?.userId;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const search = req?.query?.search as string | undefined;

    const courseId = req.query.courseId;
    if (
      !courseId ||
      courseId === "undefined" ||
      courseId === "null" ||
      courseId === "NaN"
    ) {
      return res.status(400).json({ message: "courseId is required" });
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
        CourseEnrollment: { some: { Course: { id: +courseId } } },
        deleted: false,
        ...(user?.role === UserRole.TEACHER
          ? {
              CourseEnrollment: {
                some: {
                  Teacher: { id: user?.Teacher?.id },
                  Course: { id: +courseId },
                },
              },
            }
          : {}),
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
      },
    });

    const students = await db.student.findMany({
      where: {
        CourseEnrollment: {
          some: { deleted: false, Course: { id: +courseId } },
        },
        deleted: false,
        ...(user?.role === UserRole.TEACHER
          ? {
              CourseEnrollment: {
                some: {
                  deleted: false,
                  Teacher: { id: user?.Teacher?.id },
                  Course: { id: +courseId },
                },
              },
            }
          : {}),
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
          where: { courseId: +courseId, deleted: false },
          select: {
            id: true,
            LessonAttempt: {
              where: { deleted: false },
              select: {
                id: true,
                isCompleted: true,
                unitId: true,
                lessonId: true,
              },
            },
            Course: {
              select: {
                id: true,
                Unit: {
                  where: { deleted: false },
                  select: {
                    id: true,
                    Lesson: {
                      where: { deleted: false },
                      select: {
                        id: true,
                        title: true,
                        LessonSequence: {
                          select: { id: true, sequence: true },
                        },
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

    // Format results
    const formatted = students?.map((student) => {
      const enrollment = student?.CourseEnrollment?.[0];

      const units = enrollment?.Course?.Unit || [];
      const lessonAttempts = enrollment?.LessonAttempt || [];

      const totalUnits = units?.length;

      // ✅ Calculate completed units (using unique lesson completion)
      let completedUnits = 0;

      units.forEach((unit) => {
        const unitLessonIds = unit?.Lesson?.map((l) => l?.id) || [];
        if (unitLessonIds?.length === 0) return;

        // Get unique completed lesson IDs for this unit
        const completedLessonIds = new Set(
          lessonAttempts
            ?.filter(
              (la) => la?.isCompleted && unitLessonIds?.includes(la?.lessonId),
            )
            .map((la) => la?.lessonId),
        );

        if (completedLessonIds?.size === unitLessonIds?.length) {
          completedUnits++;
        }
      });

      const progress =
        totalUnits > 0 ? Math.round((completedUnits / totalUnits) * 100) : 0;

      // ✅ Get all lessons with sequence
      const allLessons =
        units?.flatMap((u) =>
          (u?.Lesson || [])?.map((l) => ({
            id: l?.id,
            title: l?.title,
            sequence: l?.LessonSequence?.[0]?.sequence || 0,
          })),
        ) || [];

      // Sort lessons by sequence (ascending)
      allLessons?.sort((a, b) => a?.sequence - b?.sequence);

      // ✅ Get unique completed lesson IDs (FIXED: use lessonId not id)
      const completedLessonIds = new Set(
        lessonAttempts
          ?.filter((la) => la?.isCompleted)
          ?.map((la) => la?.lessonId),
      );

      // Find last completed lesson by sequence
      const lastCompleted = [...allLessons]
        ?.filter((lesson) => completedLessonIds?.has(lesson?.id))
        ?.sort((a, b) => b?.sequence - a?.sequence)[0];

      let currentLesson: { id: number; title: string } | null = null;

      if (lastCompleted) {
        currentLesson =
          allLessons?.find(
            (l) => l?.sequence === lastCompleted?.sequence + 1,
          ) || null;
      } else {
        // No lesson completed → first lesson is current
        currentLesson = allLessons[0] || null;
      }

      return {
        id: student?.id,
        name: `${student?.firstName} ${student?.lastName}`,
        avatar: student?.User?.File?.url,
        totalUnits,
        completedUnits,
        progress,
        currentLesson: currentLesson
          ? {
              id: currentLesson?.id,
              title: currentLesson?.title,
            }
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

const getNextCourse = async (req: Request, res: Response) => {
  try {
    const { courseId } = req.params; // Get course ID from URL params

    if (!courseId) {
      return res.status(400).json({ message: "Course ID is required!" });
    }

    const course: any = await db.course.findUnique({
      where: { id: +courseId, deleted: false },
      select: {
        id: true,
        title: true,
        level: true,
        Subject: {
          where: { deleted: false },
          select: {
            title: true,
            id: true,
            type: true,
          },
        },
        CourseSequence: {
          where: { deleted: false },
          select: { id: true, sequence: true },
        },
      },
    });

    if (!course) {
      return res.status(404).json({ message: "Course not found!" });
    }
    if (course?.Subject?.type === "MANUAL") {
      const courses = await db.course.findMany({
        where: {
          deleted: false,
          id: { not: +courseId },
          Subject: { deleted: false, id: course?.Subject?.id },
        },
      });
      return res.status(200).json({ nextFlowCourse: courses });
    } else {
      const nextCourse = await db.course.findFirst({
        where: {
          deleted: false,
          Subject: { deleted: false, id: course?.Subject?.id },
          CourseSequence: {
            sequence: { gt: course?.CourseSequence?.sequence },
          },
        },
        select: {
          id: true,
          title: true,
        },
        orderBy: { CourseSequence: { sequence: "asc" } },
      });
      if (!nextCourse) {
        return res.status(404).json({ message: "Next Course not found!" });
      }
      return res.status(200).json({ nextFlowCourse: [nextCourse] });
    }
  } catch (error) {
    console.log({ error });
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getFilteredCourses = async (req: Request, res: Response) => {
  try {
    const courseId = req.query.courseId as string | undefined;
    const studentId = req.query.studentId as string | undefined;
    const search = req.query.search as string | undefined;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;

    let baseFilter: any = {
      deleted: false,
    };

    let currentCourse: any = null;

    if (!courseId) {
      return res.status(400).json({ message: "courseId is required" });
    }

    currentCourse = await db.course.findUnique({
      where: { id: +courseId },
      select: {
        id: true,
        level: true,
        subjectId: true,
        deleted: true,
      },
    });

    if (!currentCourse || currentCourse.deleted) {
      return res.status(404).json({ message: "Course not found" });
    }

    baseFilter.subjectId = currentCourse.subjectId;

    if (search) {
      baseFilter.title = {
        contains: search,
        mode: "insensitive",
      };
    }

    if (!studentId) {
      baseFilter.level = { lt: currentCourse.level };
    }

    if (studentId) {
      const previousCourses = await db.course.findMany({
        where: {
          subjectId: currentCourse.subjectId,
          level: { lt: currentCourse.level },
          deleted: false,
        },
        select: {
          id: true,
          level: true,
        },
        orderBy: { level: "asc" },
      });

      if (previousCourses.length === 0) {
        return res.status(200).json({
          courses: [],
          count: 0,
          nextFrom: null,
        });
      }

      const enrollments = await db.courseEnrollment.findMany({
        where: {
          studentId: +studentId,
          deleted: false,
        },
        select: {
          courseId: true,
          isCompleted: true,
          isSkipped: true,
        },
      });

      console.log("enrollments===>>>", enrollments);

      const enrollmentMap = new Map(enrollments.map((e) => [e.courseId, e]));

      const allowedLevels: number[] = [];

      for (const course of previousCourses) {
        const enrollment = enrollmentMap.get(course.id);
        if (course.level === null) continue;

        if (!enrollment) {
          allowedLevels.push(course.level);
          continue;
        }

        if (!enrollment.isCompleted && !enrollment.isSkipped) {
          allowedLevels.push(course?.level);
        }
      }

      if (allowedLevels.length === 0) {
        return res.status(200).json({
          courses: [],
          count: 0,
          nextFrom: null,
        });
      }

      baseFilter.level = { in: allowedLevels };
    }

    const count = await db.course.count({
      where: baseFilter,
    });

    const courses = await db.course.findMany({
      where: baseFilter,
      skip,
      take,
      orderBy: { level: "asc" },
      include: {
        Subject: true,
        CourseSequence: true,
      },
    });

    return res.status(200).json({
      courses,
      count,
      nextFrom: skip + take < count ? skip + take : null,
    });
  } catch (error) {
    console.log("error getFilteredCourses", error);
    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};

const getCourseUnitsWithLessons = async (req: Request, res: Response) => {
  try {
    const courseId = Number(req?.query?.courseId);
    const studentId = req?.query?.studentId
      ? Number(req?.query?.studentId)
      : null;

    if (!courseId) {
      return res.status(400).json({ message: "courseId is required" });
    }

    // 1️⃣ Get Units + Lessons
    const units = await db.unitSequence.findMany({
      where: {
        courseId,
        deleted: false,
        Unit: { deleted: false, Course: { some: { id: courseId } } },
      },
      orderBy: { sequence: "asc" },
      include: {
        Unit: {
          include: {
            LessonSequence: {
              where: { deleted: false },
              orderBy: { sequence: "asc" },
              include: {
                Lesson: true,
              },
            },
          },
        },
      },
    });

    let lessonProgressMap: Record<
      number,
      {
        isCompleted: boolean;
        isSkipped: boolean;
        reason: string | null;
        Teacher?: {
          id: number;
          firstName: string;
          lastName: string;
        } | null;
      }
    > = {};

    if (studentId) {
      const enrollment = await db.courseEnrollment.findFirst({
        where: {
          courseId,
          studentId,
          deleted: false,
        },
      });

      if (enrollment) {
        const attempts = await db.lessonAttempt.findMany({
          where: {
            courseEnrollmentId: enrollment?.id,
            deleted: false,
          },
          select: {
            lessonId: true,
            isCompleted: true,
            isSkipped: true,
            reason: true,
            Teacher: {
              select: { id: true, firstName: true, lastName: true },
            },
          },
        });

        const grouped: Record<
          number,
          {
            isCompleted: boolean;
            isSkipped: boolean;
            Teacher?: any;
            reason: string | null;
          }
        > = {};

        for (const item of attempts) {
          if (!grouped[item.lessonId]) {
            grouped[item?.lessonId] = {
              isCompleted: item?.isCompleted,
              isSkipped: item?.isSkipped,
              Teacher: item?.Teacher || null,
              reason: item?.reason,
            };
          }

          // // ✅ Completed has highest priority
          // if (item.isCompleted && !item.isSkipped) {
          //   grouped[item.lessonId].isCompleted = true;
          //   grouped[item.lessonId].isSkipped = false;
          // }
          // // ✅ Only mark skipped if NOT completed
          // else if (item.isSkipped && grouped[item.lessonId].isCompleted) {
          // }

          // grouped[item.lessonId].isCompleted = item?.isCompleted;
          // grouped[item.lessonId].isSkipped = item?.isSkipped;
        }
        lessonProgressMap = grouped;
      }
    }

    // 3️⃣ Format Response + Unit Logic
    const formatted = units.map((u: any) => {
      const lessons = u.Unit.LessonSequence.map((ls: any) => {
        const progress = lessonProgressMap[ls?.Lesson?.id] || {};

        return {
          lessonId: ls?.Lesson?.id,
          title: ls?.Lesson?.title,
          isCompleted: progress?.isCompleted,
          isSkipped: progress?.isSkipped,
          Teacher: progress?.Teacher || null,
          reason: progress?.reason,
        };
      });

      // ✅ Unit-level logic
      const allLessonsCompleted = lessons.every(
        (l: any) => l.isCompleted || l?.isSkipped,
      );

      const allLessonsSkipped = lessons.every(
        (l: any) => l?.isSkipped && !l?.isCompleted,
      );

      return {
        unitId: u?.Unit?.id,
        title: u?.Unit?.title,
        isCompleted: allLessonsCompleted,
        isSkipped: allLessonsSkipped,
        lessons,
      };
    });

    return res.status(200).json({
      data: formatted,
    });
  } catch (error) {
    console.log({ error });
    return res.status(500).json({
      message: "Internal Server Error",
      error,
    });
  }
};

const getCourseEnrollments = async (req: Request, res: Response) => {
  try {
    const courseId = Number(req?.params?.courseId);

    if (!courseId || isNaN(courseId)) {
      return res.status(400).json({
        message: "Valid courseId is required",
      });
    }

    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const search = req.query.search as string | undefined;

    const where: any = {
      courseId,
      deleted: false,
      isSkipped: false,
      Student: {
        deleted: false,
        User: { deleted: false, archived: false }, // always enforced now
        ...(search && {
          OR: [
            { firstName: { contains: search, mode: "insensitive" } },
            { lastName: { contains: search, mode: "insensitive" } },
            { User: { email: { contains: search, mode: "insensitive" } } },
          ],
        }),
      },
      Teacher: { deleted: false, User: { deleted: false, archived: false } },
    };

    const count = await db.courseEnrollment.count({
      where,
    });

    const enrollments = await db.courseEnrollment.findMany({
      where,
      select: {
        id: true,
        isCompleted: true,
        isSkipped: true,
        completeAt: true,
        createdAt: true,
        Student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            User: {
              select: {
                id: true,
                email: true,
                archived: true,
                deleted: true,
                File: {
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

        Teacher: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },

        Course: {
          select: {
            id: true,
            title: true,
          },
        },
      },
      skip,
      take,
      orderBy: {
        createdAt: "desc",
      },
    });

    const enrollmentsWithProgress = await Promise.all(
      enrollments?.map(async (enrollment) => {
        let progress;
        progress = await calculateCourseProgress(enrollment?.id);
        return {
          ...enrollment,
          progress,
        };
      }),
    );

    return res.status(200).json({
      count,
      data: enrollmentsWithProgress,
      nextFrom: count >= skip + take ? skip + take : false,
    });
  } catch (error: any) {
    console.error("Get Course Enrollments Error:", error);

    return res.status(500).json({
      message: "Internal Server Error",
      error: error.message,
    });
  }
};
export {
  getCourseEnrollments,
  addCourse,
  getCourse,
  getCourseById,
  updateCourse,
  deletedCourse,
  addDocCourse,
  getTopCourses,
  getSlotCourse,
  getStudentCourse,
  getNextCourse,
  getFilteredCourses,
  getCourseUnitsWithLessons,
};
