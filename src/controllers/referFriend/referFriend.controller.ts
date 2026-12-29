import { Request, Response } from "express";
import db from "../../db";
import moment from "moment-timezone";

const addReferFriend = async (req: Request, res: Response) => {
  try {
    const {
      referrerId,
      RefralGuardianName,
      RefralGuardianNumber,
      RefralGuardianEmail,
      RefralStudentsNumber,
      comment,
      ReferredStudents,
    } = req.body;

    if (
      !referrerId ||
      !RefralGuardianName ||
      !RefralGuardianNumber ||
      !RefralGuardianEmail ||
      !RefralStudentsNumber ||
      !Array.isArray(ReferredStudents) ||
      ReferredStudents?.length === 0
    ) {
      return res.status(400).json({ message: "Missing required fields!" });
    }

    const isReferrer = await db.student.findFirst({
      where: {
        userId: +referrerId,
        deleted: false,
      },
      select: {
        id: true,
      },
    });

    if (!isReferrer) {
      return res.status(400).json({ message: "Referrer not found!" });
    }

    for (const student of ReferredStudents) {
      if (!student.StudentName || student.age === undefined) {
        return res.status(400).json({
          message: "Each referred student needs StudentName and age!",
        });
      }
    }

    const refer = await db.$transaction(async (tx) => {
      const created = await tx.referAFriend.create({
        data: {
          referrerId: isReferrer?.id ?? null,
          RefralGuardianName,
          RefralGuardianNumber,
          RefralGuardianEmail,
          RefralStudentsNumber,
          comment: comment ?? null,
        },
      });

      await tx.referredStudent.createMany({
        data: ReferredStudents?.map(
          (s: { StudentName: string; age: number }) => ({
            StudentName: s?.StudentName,
            age: s?.age,
            refralId: created?.id,
          }),
        ),
      });

      return tx.referAFriend.findUnique({
        where: { id: created?.id, deleted: false },
        include: { ReferredStudents: true },
      });
    });

    return res.status(200).json({
      message: "Refer Student created successfully!",
      data: refer,
    });
  } catch (error) {
    console.log("Error create Refer", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const updateReferFriend = async (req: Request, res: Response) => {
  try {
    const { referId } = req.params;

    const {
      RefralGuardianName,
      RefralGuardianNumber,
      RefralGuardianEmail,
      RefralStudentsNumber,
      comment,
    } = req.body;

    if (
      !RefralGuardianName ||
      !RefralGuardianNumber ||
      !RefralGuardianEmail ||
      !RefralStudentsNumber
    ) {
      return res.status(400).json({
        message: "Missing required fields!",
      });
    }

    const refer = await db.referAFriend.update({
      where: {
        id: +referId,
        deleted: false,
      },
      data: {
        ...(RefralGuardianName && { RefralGuardianName }),
        ...(RefralGuardianNumber && { RefralGuardianNumber }),
        ...(RefralGuardianEmail && { RefralGuardianEmail }),
        ...(RefralStudentsNumber && { RefralStudentsNumber }),
        ...(comment && { comment }),
      },
    });

    return res.status(200).json({
      message: "Refer updated successfully!",
      data: refer,
    });
  } catch (error) {
    console.log("Error update Refer", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const deletedReferFriend = async (req: Request, res: Response) => {
  try {
    const { referId } = req.params;

    if (!referId || isNaN(Number(referId))) {
      return res.status(400).json({
        message: "Valid Refer Id is required!",
      });
    }

    const refer = await db.referAFriend.findFirst({
      where: {
        id: Number(referId),
        deleted: false,
      },
      select: {
        id: true,
        ReferredStudents: {
          select: {
            id: true,
            studentId: true,
            status: true,
          },
        },
      },
    });

    if (!refer) {
      return res.status(404).json({
        message: "Refer not found!",
      });
    }

    const isEnrolled = refer?.ReferredStudents?.find((s) => s?.studentId);

    if (isEnrolled) {
      return res.status(200).json({
        message:
          "Cannot delete this Refer — one or more referred students are already linked to a Student record!",
      });
    }

    await db.referAFriend.update({
      where: { id: +referId },
      data: {
        deleted: true,
        ReferredStudents: {
          updateMany: {
            where: {
              refralId: +referId,
              deleted: false,
            },
            data: {
              deleted: true,
            },
          },
        },
      },
    });

    return res.status(200).json({
      message: "Refer deleted successfully!",
    });
  } catch (error) {
    console.log("Error delete Refer", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getReferFriend = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const skip = Number(req?.query?.skip) || 0;
    const take = Number(req?.query?.take) || 10;
    const viewed = req?.query?.viewed as string | undefined;
    const studentId = req?.query?.studentId as number | undefined;
    const startDate = req?.query?.startDate as string | undefined;
    const endDate = req?.query?.endDate as string | undefined;
    const searchStudent = req?.query?.searchStudent as string | undefined;
    const searchParent = req?.query?.searchParent as string | undefined;

    const reqUser = await db.user.findFirst({
      where: {
        id: Number(userId),
        deleted: false,
      },
      select: {
        id: true,
        role: true,
      },
    });

    const isStudent = reqUser?.role === "STUDENT";

    let reqStudent;
    if (!isStudent && studentId) {
      reqStudent = await db.user.findFirst({
        where: {
          id: Number(studentId),
          deleted: false,
        },
        select: {
          id: true,
          Student: {
            select: { id: true },
          },
          role: true,
        },
      });

      if (!reqStudent) {
        return res.status(404).json({
          message: "Student not found!",
        });
      }
    }

    let viewedBool: boolean | undefined = undefined;

    if (viewed === "true") {
      viewedBool = true;
    } else if (viewed === "false") {
      viewedBool = false;
    }

    const where: any = {
      deleted: false,
      ...(viewedBool !== undefined && {
        viewed: viewedBool,
      }),
      ...(isStudent
        ? {
            Referrer: {
              User: {
                id: Number(userId),
              },
            },
          }
        : studentId
          ? {
              Referrer: {
                User: {
                  id: Number(studentId),
                },
              },
            }
          : {}),
      AND: [
        ...(startDate && endDate
          ? [
              {
                createdAt: {
                  gte: moment(startDate as string)
                    .startOf("day")
                    .toDate(),
                  lte: moment(endDate as string)
                    .endOf("day")
                    .toDate(),
                },
              },
            ]
          : []),
        ...(searchParent
          ? [
              {
                OR: [
                  {
                    Referrer: {
                      guardianName: {
                        contains: searchParent,
                        mode: "insensitive" as const,
                      },
                    },
                  },
                  {
                    RefralGuardianName: {
                      contains: searchParent,
                      mode: "insensitive" as const,
                    },
                  },
                ],
              },
            ]
          : []),
        ...(searchStudent
          ? [
              {
                OR: [
                  {
                    Referrer: {
                      OR: [
                        {
                          firstName: {
                            contains: searchStudent,
                            mode: "insensitive" as const,
                          },
                        },
                        {
                          lastName: {
                            contains: searchStudent,
                            mode: "insensitive" as const,
                          },
                        },
                      ],
                    },
                  },
                  {
                    ReferredStudents: {
                      some: {
                        StudentName: {
                          contains: searchStudent,
                          mode: "insensitive" as const,
                        },
                        deleted: false,
                      },
                    },
                  },
                ],
              },
            ]
          : []),
      ],
    };

    const count = await db.referAFriend.count({
      where,
    });

    const refers = await db.referAFriend.findMany({
      where,
      skip,
      take,
      select: {
        id: true,
        Referrer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            guardianName: true,
          },
        },
        RefralGuardianName: true,
        RefralGuardianEmail: true,
        RefralGuardianNumber: true,
        RefralStudentsNumber: true,
        _count: {
          select: {
            ReferredStudents: {
              where: {
                deleted: false,
                status: "ENROLLED",
              },
            },
          },
        },
        createdAt: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return res.status(200).json({
      refers,
      count,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log("Error getting Refers", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getReferFriendById = async (req: Request, res: Response) => {
  try {
    const { referId } = req.params;

    if (!referId || isNaN(Number(referId))) {
      return res.status(400).json({
        message: "Valid referId is required!",
      });
    }

    const refer = await db.referAFriend.findFirst({
      where: {
        id: +referId,
        deleted: false,
      },
      select: {
        id: true,
        Referrer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            guardianName: true,
          },
        },
        comment: true,
        RefralGuardianName: true,
        RefralGuardianEmail: true,
        RefralGuardianNumber: true,
        RefralStudentsNumber: true,
        ReferredStudents: {
          where: {
            deleted: false,
          },
          select: {
            id: true,
            StudentName: true,
            age: true,
            refralId: true,
            studentId: true,
            status: true,
          },
        },
      },
    });

    if (!refer) {
      return res.status(404).json({
        message: "Refer not found!",
      });
    }

    return res.status(200).json({ refer });
  } catch (error) {
    console.log("Error get Refer by ID", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getReferedStudents = async (req: Request, res: Response) => {
  try {
    const skip = Number(req?.query?.skip) || 0;
    const take = Number(req?.query?.take) || 10;
    const search = req?.query?.search as string | undefined;

    const where: any = {
      studentId: null,
      deleted: false,
      ...(search && {
        OR: [
          { StudentName: { contains: search, mode: "insensitive" } },
          {
            Refral: {
              RefralGuardianEmail: { contains: search, mode: "insensitive" },
            },
          },
        ],
      }),
    };

    const count = await db.referredStudent.count({
      where,
    });

    const refers = await db.referredStudent.findMany({
      where,
      skip,
      take,
      select: {
        id: true,
        StudentName: true,
        age: true,
        refralId: true,
        studentId: true,
        status: true,
        Refral: { select: { id: true, RefralGuardianEmail: true } },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return res.status(200).json({
      refers,
      count,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.log("Error get Refered Students", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const getReferedStudent = async (req: Request, res: Response) => {
  try {
    const { studentId } = req.params;

    if (!studentId || isNaN(Number(studentId))) {
      return res.status(400).json({
        message: "Valid studentId is required!",
      });
    }

    const referedStudent = await db.referredStudent.findUnique({
      where: {
        id: +studentId,
        deleted: false,
      },
      select: {
        id: true,
        StudentName: true,
        age: true,
        refralId: true,
        Refral: {
          select: {
            id: true,
            RefralGuardianName: true,
            RefralGuardianEmail: true,
            RefralGuardianNumber: true,
          },
        },
        studentId: true,
        status: true,
      },
    });

    if (!referedStudent) {
      return res.status(404).json({
        message: "Refered Student not found!",
      });
    }

    return res.status(200).json({
      referedStudent,
    });
  } catch (error) {
    console.log("Error get Refered Student", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const contactedStudent = async (req: Request, res: Response) => {
  try {
    const { studentId } = req.params;

    if (!studentId || isNaN(Number(studentId))) {
      return res.status(400).json({
        message: "Valid Student Id is required!",
      });
    }

    const referredStudent = await db.referredStudent.findFirst({
      where: {
        id: Number(studentId),
        deleted: false,
        status: { not: "CONTACTED" },
      },
      select: {
        id: true,
      },
    });

    if (!referredStudent) {
      return res.status(404).json({
        message: "Referred Student not found!",
      });
    }

    await db.referredStudent.update({
      where: {
        id: Number(studentId),
        deleted: false,
        status: { not: "CONTACTED" },
      },
      data: {
        status: "CONTACTED",
      },
    });

    return res.status(200).json({
      message: "Student Contacted successfully!",
    });
  } catch (error) {
    console.log("Error Student Contacted", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const rejectStudent = async (req: Request, res: Response) => {
  try {
    const { studentId } = req.params;

    if (!studentId || isNaN(Number(studentId))) {
      return res.status(400).json({
        message: "Valid Student Id is required!",
      });
    }

    const referredStudent = await db.referredStudent.findFirst({
      where: {
        id: Number(studentId),
        deleted: false,
        status: { not: "REJECTED" },
      },
      select: {
        id: true,
      },
    });

    if (!referredStudent) {
      return res.status(404).json({
        message: "Referred Student not found!",
      });
    }

    await db.referredStudent.update({
      where: {
        id: Number(studentId),
        deleted: false,
        status: { not: "REJECTED" },
      },
      data: {
        status: "REJECTED",
      },
    });

    return res.status(200).json({
      message: "Student Rejected successfully!",
    });
  } catch (error) {
    console.log("Error Student Rejected", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const viewedAllReferals = async (req: Request, res: Response) => {
  try {
    await db.referAFriend.updateMany({
      where: {
        deleted: false,
        viewed: false,
      },
      data: {
        viewed: true,
      },
    });

    return res.status(200).json({
      message: "Refers Viewed successfully!",
    });
  } catch (error) {
    console.log("Error Refers Viewed", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const rejectReferredStudentasync = async (req: Request, res: Response) => {
  try {
    const { referId } = req.params;

    if (!referId || isNaN(Number(referId))) {
      return res.status(400).json({
        message: "Valid referId is required!",
      });
    }

    const referredStudent = await db.referredStudent.findUnique({
      where: {
        id: Number(referId),
        deleted: false,
      },
    });

    if (!referredStudent) {
      return res.status(404).json({
        message: "Referred Student not found!",
      });
    }

    await db.referredStudent.update({
      where: {
        id: Number(referId),
        deleted: false,
      },
      data: {
        status: "REJECTED",
      },
    });

    return res.status(200).json({
      message: "Referred Student rejected successfully!",
    });
  } catch (error) {
    console.log("Error rejecting Referred Student", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const convertReferredStudent = async (req: Request, res: Response) => {
  try {
    const { referId } = req.params;

    if (!referId || isNaN(Number(referId))) {
      return res.status(400).json({
        message: "Valid referId is required!",
      });
    }

    const referredStudent = await db.referredStudent.findUnique({
      where: {
        id: Number(referId),
        deleted: false,
      },
    });

    if (!referredStudent) {
      return res.status(404).json({
        message: "Referred Student not found!",
      });
    }

    await db.referredStudent.update({
      where: {
        id: Number(referId),
        deleted: false,
      },
      data: {
        status: "ENROLLED",
      },
    });

    return res.status(200).json({
      message: "Referred Student converted successfully!",
    });
  } catch (error) {
    console.log("Error converting Referred Student", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

export {
  addReferFriend,
  updateReferFriend,
  deletedReferFriend,
  getReferFriend,
  getReferFriendById,
  getReferedStudents,
  contactedStudent,
  rejectStudent,
  viewedAllReferals,
  getReferedStudent,
  rejectReferredStudentasync,
  convertReferredStudent,
};
