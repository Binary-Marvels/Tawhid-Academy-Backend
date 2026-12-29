import { Request, Response } from "express";
import db from "../../db";
import { File } from "../../common-interface-types/file.interface";
import { SubjectType, UserRole } from "@prisma/client";

const createSubject = async (req: Request, res: Response) => {
  try {
    const illustration: File = req.file as unknown as File;
    const { title, type, description } = req?.body;
    const userId = (req as any).userId;

    if (!title || !type || !description || !illustration) {
      return res.status(400).json({ message: "All fields are required." });
    }

    const subjects = await db.subject?.findMany({
      where: {
        deleted: false,
      },
    });

    const findSubject = subjects.find(
      (item) =>
        item?.title?.toLowerCase().replace(/\s+/g, "") ===
        title.toLowerCase().replace(/\s+/g, ""),
    );

    if (findSubject) {
      return res
        .status(400)
        .json({ message: `This subject already exists with this ${title}.` });
    }

    const createdSubject = await db.subject?.create({
      data: {
        title,
        type,
        descriptions: description,
        Illustration: {
          create: {
            mimeType: illustration?.mimetype,
            url: illustration?.path,
          },
        },
        CreatedBy: {
          connect: {
            id: +userId,
          },
        },
      },
    });

    res.status(200).json({
      message: "subject created successfully ",
      subject: { id: createdSubject?.id, title: createdSubject?.title },
    });
  } catch (err) {
    console.log(" error creating subject", err);
    res.status(500).json({ message: err });
  }
};

const getSubjects = async (req: Request, res: Response) => {
  try {
    const userId = (req as any)?.userId;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const search = req?.query?.search as string | undefined;
    const type = req?.query?.type as SubjectType;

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

    const count = await db.subject?.count({
      where: {
        ...(user?.role === UserRole.TEACHER
          ? {
              Course: {
                some: {
                  deleted: false,
                  Teacher: {
                    some: { deleted: false, id: user?.Teacher?.id },
                  },
                },
              },
            }
          : {}),
        ...(user?.role === UserRole.STUDENT
          ? {
              Course: {
                some: {
                  deleted: false,
                  Enrollment: {
                    some: {
                      deleted: false,
                      studentId: user?.Student?.id,
                    },
                  },
                },
              },
            }
          : {}),
        ...(type && { type }),
        ...(search && {
          title: {
            contains: search,
            mode: "insensitive",
          },
        }),
        deleted: false,
      },
    });

    const subjects = await db.subject?.findMany({
      where: {
        ...(user?.role === UserRole.TEACHER
          ? {
              Course: {
                some: {
                  deleted: false,
                  Teacher: {
                    some: { deleted: false, id: user?.Teacher?.id },
                  },
                },
              },
            }
          : {}),
        ...(user?.role === UserRole.STUDENT
          ? {
              Course: {
                some: {
                  deleted: false,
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
        ...(type && { type }),
        ...(search && {
          title: {
            contains: search,
            mode: "insensitive",
          },
        }),
        deleted: false,
      },
      orderBy: {
        createdAt: "desc",
      },
      skip,
      take,
      select: {
        id: true,
        title: true,
        type: true,
        descriptions: true,
        updatedAt: true,
        createdAt: true,
        Illustration: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        // _count: {
        //   select: {
        //     Course: {
        //       where: {
        //         deleted: false,
        //       },
        //     }, // Count of courses for this subject
        //   },
        // },
        _count: {
          select: {
            Course: {
              where: {
                deleted: false,
                ...(user?.role === UserRole.TEACHER && {
                  Teacher: { some: { deleted: false, id: user?.Teacher?.id } },
                }),
                ...(user?.role === UserRole.STUDENT
                  ? {
                      Enrollment: {
                        some: {
                          studentId: user?.Student?.id,
                          deleted: false,
                        },
                      },
                    }
                  : {}),
              },
            },
          },
        },
        Course: {
          select: {
            _count: {
              select: {
                Unit: { where: { deleted: false } }, // Count of units for each course
              },
            },
            Unit: {
              select: {
                _count: {
                  select: {
                    Lesson: { where: { deleted: false } }, // Count of lessons for each unit
                  },
                },
              },
            },
          },
        },
      },
    });
    // Process the data to calculate total units and lessons for each subject
    const processedSubjects = subjects.map((subject) => {
      // Calculate total units across all courses
      const totalUnits = subject?.Course?.reduce(
        (sum, course) => sum + course?._count?.Unit,
        0,
      );

      // Calculate total lessons across all units of all courses
      const totalLessons = subject?.Course?.reduce(
        (sum, course) =>
          sum +
          course?.Unit?.reduce(
            (unitSum, unit) => unitSum + unit?._count?.Lesson,
            0,
          ),
        0,
      );

      return {
        id: subject?.id,
        title: subject?.title,
        type: subject?.type,
        descriptions: subject?.descriptions,
        Illustration: subject?.Illustration,
        updatedAt: subject?.updatedAt,
        createdAt: subject?.createdAt,
        counts: {
          courses: subject?._count.Course,
          units: totalUnits,
          lessons: totalLessons,
        },
      };
    });
    res.status(200).json({
      subjects: processedSubjects,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (err) {
    console.log(" error get subjects", err);
    res.status(500).json({ message: err });
  }
};

const getSubjectbyId = async (req: Request, res: Response) => {
  try {
    const { subjectId } = req.params;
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
        Student: {
          select: {
            id: true,
          },
        },
      },
    });

    const subject: any = await db.subject?.findUnique({
      where: {
        id: +subjectId,
        deleted: false,
        ...(user?.role === UserRole.TEACHER && {
          Course: {
            some: {
              deleted: false,
              Teacher: { some: { id: user?.Teacher?.id } },
            },
          },
        }),
      },
      select: {
        id: true,
        title: true,
        type: true,
        descriptions: true,
        _count: {
          select: {
            Course: {
              where: {
                deleted: false,
                ...(user?.role === UserRole.TEACHER && {
                  Teacher: { some: { id: user?.Teacher?.id } },
                }),
                ...(user?.role === UserRole.STUDENT
                  ? {
                      Enrollment: {
                        some: {
                          studentId: user?.Student?.id,
                          deleted: false,
                        },
                      },
                    }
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
        Course: {
          select: {
            _count: {
              select: {
                Unit: { where: { deleted: false } },
                Teacher: { where: { deleted: false } },
              },
            },
          },
        },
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
      },
    });
    if (!subject && user?.role === UserRole.TEACHER) {
      return res.status(403).json({ message: `Subject not found.` });
    } else if (!subject) {
      return res.status(400).json({ message: `Subject not found.` });
    }
    if (subject?.CreatedBy) {
      subject.CreatedBy.name = subject?.CreatedBy?.Admin
        ? subject?.CreatedBy?.Admin?.firstName +
          " " +
          subject?.CreatedBy?.Admin?.lastName
        : subject?.CreatedBy?.LmsManager
          ? subject?.CreatedBy?.LmsManager?.firstName +
            " " +
            subject?.CreatedBy?.LmsManager?.lastName
          : "";
    }

    const enrollmentsForStudents = await db.courseEnrollment.findMany({
      where: {
        deleted: false,
        Course: {
          subjectId: +subjectId,
          deleted: false,
        },
        ...(user?.role === UserRole.TEACHER && {
          teacherId: user?.Teacher?.id,
        }),
      },
      select: {
        studentId: true,
      },
      distinct: ["studentId"], // ✅ distinct students
    });

    const studentCount = enrollmentsForStudents?.length; // 👈 count directly

    let teacherCount = 0;
    if (user?.role !== UserRole.TEACHER) {
      const enrollmentsForTeachers = await db.courseEnrollment.findMany({
        where: {
          deleted: false,
          Course: {
            subjectId: +subjectId,
            deleted: false,
          },
        },
        select: {
          teacherId: true,
        },
        distinct: ["teacherId"],
      });

      teacherCount = enrollmentsForTeachers?.length;
    }

    // Inject counts
    if (user?.role !== UserRole.STUDENT) {
      subject._count.Student = studentCount;

      if (user?.role !== UserRole.TEACHER) {
        subject._count.Teacher = teacherCount;
      } else {
        delete subject._count.Teacher;
      }
    } else {
      // ❌ Remove counts completely for student
      delete subject._count.Student;
      delete subject._count.Teacher;
    }

    if (!subject) {
      return res.status(400).json({ message: `Subject not found.` });
    }

    res.status(200).json({
      subject,
    });
  } catch (err) {
    console.log(" error get subjects", err);
    res.status(500).json({ message: err });
  }
};

const updateSubjectById = async (req: Request, res: Response) => {
  try {
    const { subjectId } = req.params;
    const { title, type, description } = req.body;

    if (!subjectId) {
      return res.status(400).json({ message: "SubjectId is required." });
    }

    // Check if the subject exists
    const existingSubject = await db.subject?.findUnique({
      where: { id: +subjectId, deleted: false },
      select: {
        type: true,
        _count: {
          select: {
            Course: {
              where: {
                deleted: false,
              },
            },
          },
        },
      },
    });

    if (!existingSubject) {
      return res.status(400).json({ message: "Subject not found." });
    }

    if (
      type !== existingSubject?.type &&
      existingSubject?._count?.Course !== 0
    ) {
      return res.status(400).json({
        message:
          "This subject type cannot be updated because it has associated courses.",
      });
    }
    // Update the subject
    await db.subject?.update({
      where: { id: +subjectId },
      data: {
        title,
        type,
        descriptions: description,
      },
    });

    return res.status(200).json({ message: "Subject updated successfully." });
  } catch (err) {
    console.error("Error updating subject:", err);
    return res.status(500).json({ message: "Internal server error." });
  }
};

const deleteSubjectById = async (req: Request, res: Response) => {
  try {
    const { subjectId } = req.params;

    if (!subjectId) {
      return res.status(400).json({ message: "SubjectId is required." });
    }

    // Check if the subject exists
    const existingSubject = await db.subject?.findFirst({
      where: {
        id: +subjectId,
        deleted: false,
      },
      select: {
        id: true,
        Course: {
          where: { deleted: false },
          select: {
            id: true,
          },
        },
      },
    });

    if (!existingSubject) {
      return res.status(400).json({ message: "Subject not found." });
    }

    if (existingSubject?.Course?.length > 0) {
      return res.status(400).json({
        message:
          "This subject has some courses that are not deleted. Please remove all courses associated with this subject first.",
      });
    }
    // Update the subject
    await db.subject?.update({
      where: { id: +subjectId, deleted: false },
      data: {
        deleted: true,
      },
    });

    return res.status(200).json({ message: "Subject delete successfully." });
  } catch (err) {
    console.error("Error delete subject:", err);
    return res.status(500).json({ message: "Internal server error." });
  }
};

export {
  createSubject,
  getSubjects,
  getSubjectbyId,
  updateSubjectById,
  deleteSubjectById,
};
