import { Request, Response } from "express";
import db from "../../db";

const courseSequence = async (req: Request, res: Response) => {
  try {
    const { sequences } = req.body;

    if (!Array.isArray(sequences)) {
      return res
        .status(400)
        .json({ message: "Invalid data format. Expected an array." });
    }

    // Get unique combinations of courseId and subjectId
    const uniquePairs = Array.from(
      new Set(sequences?.map((item) => `${item?.courseId}-${item?.subjectId}`)),
    )?.map((pair) => {
      const [courseId, subjectId] = pair?.split("-")?.map(Number);
      return { courseId, subjectId };
    });

    // Validate each pair: course must exist and belong to the subject
    const existingPairs = await db.course.findMany({
      where: {
        OR: uniquePairs?.map((pair) => ({
          id: pair?.courseId,
          subjectId: pair?.subjectId,
        })),
        deleted: false,
      },
      select: {
        id: true,
        subjectId: true,
      },
    });

    // Build a Set of valid pairs for fast lookup
    const validPairSet = new Set(
      existingPairs?.map((c) => `${c?.id}-${c?.subjectId}`),
    );

    // Find invalid pairs
    const invalidPairs = uniquePairs?.filter(
      (pair) => !validPairSet?.has(`${pair?.courseId}-${pair?.subjectId}`),
    );

    if (invalidPairs?.length > 0) {
      return res.status(400).json({
        message: `Invalid courseId-subjectId pair(s): ${invalidPairs
          .map((p) => `(${p?.courseId}, ${p?.subjectId})`)
          .join(", ")}`,
      });
    }

    for (const item of sequences) {
      await db.courseSequence.upsert({
        where: { courseId: +item?.courseId, deleted: false },
        update: {
          sequence: item?.sequenceNumber,
        },
        create: {
          Course: {
            connect: { id: +item?.courseId },
          },
          Subject: {
            connect: { id: +item?.subjectId },
          },
          sequence: item?.sequenceNumber,
        },
      });
    }

    return res.status(200).json({
      message: "Course sequences were applied successfully!",
    });
  } catch (error) {
    console.log({ error });
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const unitSequence = async (req: Request, res: Response) => {
  try {
    const { sequences } = req.body;

    if (!Array.isArray(sequences)) {
      return res
        .status(400)
        .json({ message: "Invalid data format. Expected an array." });
    }

    // Extract unique (courseId, unitId) pairs
    const uniquePairs = Array.from(
      new Set(sequences?.map((item) => `${item?.courseId}-${item?.unitId}`)),
    ).map((pair) => {
      const [courseId, unitId] = pair?.split("-")?.map(Number);
      return { courseId, unitId };
    });

    // Check if each course is linked to the given unit
    const existingCourseUnitPairs = await db.unit.findMany({
      where: {
        OR: uniquePairs?.map((pair) => ({
          id: pair?.unitId,
          Course: {
            some: {
              id: pair?.courseId,
            },
          },
        })),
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

    // Build a Set of valid courseId-unitId pairs
    const validPairSet = new Set<string>();
    for (const unit of existingCourseUnitPairs) {
      for (const course of unit?.Course) {
        validPairSet?.add(`${course?.id}-${unit?.id}`);
      }
    }

    // Identify invalid pairs
    const invalidPairs = uniquePairs?.filter(
      (pair) => !validPairSet?.has(`${pair?.courseId}-${pair?.unitId}`),
    );

    if (invalidPairs?.length > 0) {
      return res.status(400).json({
        message: `Invalid courseId-unitId pair(s): ${invalidPairs
          ?.map((p) => `(${p?.courseId}, ${p?.unitId})`)
          ?.join(", ")}`,
      });
    }

    // Perform upsert for each item
    for (const item of sequences) {
      const existing = await db.unitSequence.findFirst({
        where: {
          courseId: item?.courseId,
          unitId: item?.unitId,
          deleted: false,
        },
      });

      if (existing) {
        // Update existing UnitSequence
        await db.unitSequence.update({
          where: { id: existing?.id },
          data: {
            sequence: item?.sequenceNumber,
          },
        });
      } else {
        // Create new UnitSequence
        await db.unitSequence.create({
          data: {
            Course: {
              connect: { id: +item?.courseId },
            },
            Unit: {
              connect: { id: +item?.unitId },
            },
            sequence: item?.sequenceNumber,
          },
        });
      }
    }

    return res.status(200).json({
      message: "Unit sequences were applied successfully!",
    });
  } catch (error) {
    console.error({ error });
    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};

const lessonSequence = async (req: Request, res: Response) => {
  try {
    const { sequences } = req.body;

    if (!Array.isArray(sequences)) {
      return res
        .status(400)
        .json({ message: "Invalid data format. Expected an array." });
    }

    // Extract unique (unitId, lessonId) pairs
    const uniquePairs = Array.from(
      new Set(sequences?.map((item) => `${item?.unitId}-${item?.lessonId}`)),
    ).map((pair) => {
      const [unitId, lessonId] = pair.split("-")?.map(Number);
      return { unitId, lessonId };
    });

    // Check if each lesson is linked to the given unit
    const existingUnitLessonPairs = await db.lesson?.findMany({
      where: {
        OR: uniquePairs?.map((pair) => ({
          id: pair?.lessonId,
          Unit: {
            some: {
              // Use 'some' for filtering on a relation
              id: pair?.unitId,
            },
          },
        })),
      },
      select: {
        id: true,
        Unit: {
          select: {
            id: true,
            title: true,
          },
          where: {
            // Additional filter to only get the specific unit we're checking
            id: { in: uniquePairs?.map((p) => p?.unitId) },
          },
        },
      },
    });

    // Build valid pair set
    const validPairSet = new Set<string>(
      existingUnitLessonPairs?.flatMap((l) =>
        l?.Unit?.map((unit) => `${unit?.id}-${l?.id}`),
      ),
    );

    // Identify invalid pairs
    const invalidPairs = uniquePairs?.filter(
      (pair) => !validPairSet.has(`${pair?.unitId}-${pair?.lessonId}`),
    );

    if (invalidPairs?.length > 0) {
      return res.status(400).json({
        message: `Invalid unitId-lessonId pair(s): ${invalidPairs
          ?.map((p) => `(${p?.unitId}, ${p?.lessonId})`)
          ?.join(", ")}`,
      });
    }
    // Perform upsert
    for (const item of sequences) {
      const existing = await db.lessonSequence.findFirst({
        where: {
          unitId: +item?.unitId,
          lessonId: +item?.lessonId,
          deleted: false,
        },
      });

      if (existing) {
        await db.lessonSequence.update({
          where: { id: +existing?.id },
          data: {
            sequence: item?.sequenceNumber,
          },
        });
      } else {
        await db.lessonSequence.create({
          data: {
            Unit: {
              connect: { id: +item?.unitId },
            },
            Lesson: {
              connect: { id: +item?.lessonId },
            },
            sequence: item?.sequenceNumber,
          },
        });
      }
    }

    return res.status(200).json({
      message: "Lesson sequences were applied successfully!",
    });
  } catch (error) {
    console.error({ error });
    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};

const lessonQuizSequence = async (req: Request, res: Response) => {
  try {
    const { sequences } = req.body;

    if (!Array.isArray(sequences)) {
      return res
        .status(400)
        .json({ message: "Invalid data format. Expected an array." });
    }

    // Extract unique (lessonId, quizId) pairs
    const uniquePairs = sequences?.map((item) => ({
      lessonId: item?.lessonId,
      quizId: item?.quizId,
    }));

    // Check if each lesson-quiz pair exists
    const existingPairs = await db.quiz.findMany({
      where: {
        OR: uniquePairs?.map((pair) => ({
          Lesson: { some: { id: pair?.lessonId } },
          id: pair?.quizId,
        })),
        deleted: false,
      },
      select: {
        id: true,
        Lesson: {
          select: {
            id: true,
          },
        },
      },
    });

    // Build valid pair set - handles Quiz as array
    const validPairSet = new Set<string>(
      existingPairs?.flatMap((pair: any) =>
        pair?.Lesson?.map((le: any) => `${le?.id}-${pair?.id}`),
      ),
    );

    // Identify invalid pairs (if any validation needed)
    const invalidPairs = uniquePairs?.filter(
      (pair) => !validPairSet?.has(`${pair?.lessonId}-${pair?.quizId}`),
    );

    if (invalidPairs?.length > 0) {
      return res.status(400).json({
        message: `Invalid lesson-quiz pair(s): ${invalidPairs
          .map((p) => `(${p?.lessonId},${p?.quizId})`)
          .join(", ")}`,
      });
    }

    // Update or create sequences
    for (const item of sequences) {
      const existing = await db.lessonQuizSequence.findFirst({
        where: {
          lessonId: +item?.lessonId,
          quizId: +item?.quizId,
          deleted: false,
        },
      });
      if (existing) {
        await db.lessonQuizSequence.update({
          where: {
            id: +existing?.id,
          },
          data: {
            sequence: item?.sequenceNumber,
          },
        });
      } else {
        await db.lessonQuizSequence.create({
          data: {
            Lesson: {
              connect: {
                id: +item?.lessonId,
              },
            },
            Quiz: {
              connect: {
                id: +item?.quizId,
              },
            },
            sequence: item?.sequenceNumber,
          },
        });
      }
    }

    return res.status(200).json({
      message: "Lesson-Quiz sequences updated successfully!",
    });
  } catch (error: any) {
    console.error("Sequence update error:", error);
    return res.status(500).json({
      message: "Failed to update sequences",
      error: error?.message,
    });
  }
};

const unitQuizSequence = async (req: Request, res: Response) => {
  try {
    const { sequences } = req.body;

    if (!Array.isArray(sequences)) {
      return res
        .status(400)
        .json({ message: "Invalid data format. Expected an array." });
    }

    // Extract unique (unitId, quizId) pairs
    const uniquePairs = sequences?.map((item) => ({
      unitId: item?.unitId,
      quizId: item?.quizId,
    }));

    // Check if each unit-quiz pair exists
    const existingPairs = await db.quiz.findMany({
      where: {
        OR: uniquePairs.map((pair) => ({
          Unit: { some: { id: pair.unitId } },
          id: pair.quizId,
        })),
        deleted: false,
      },
      select: {
        id: true,
        Unit: {
          select: {
            id: true,
          },
        },
      },
    });

    // Build valid pair set
    const validPairSet = new Set<string>(
      existingPairs.flatMap((pair) =>
        pair?.Unit?.map((unit) => `${unit?.id}-${pair?.id}`),
      ),
    );

    // Identify invalid pairs
    const invalidPairs = uniquePairs?.filter(
      (pair) => !validPairSet?.has(`${pair?.unitId}-${pair?.quizId}`),
    );

    if (invalidPairs?.length > 0) {
      return res.status(400).json({
        message: `Invalid unit-quiz pair(s): ${invalidPairs
          ?.map((p) => `(${p?.unitId},${p?.quizId})`)
          .join(", ")}`,
      });
    }

    // Update or create sequences using for loop (sequential processing)
    for (const item of sequences) {
      const existing = await db.unitQuizSequence.findFirst({
        where: {
          unitId: +item?.unitId,
          quizId: +item?.quizId,
          deleted: false,
        },
      });

      if (existing) {
        await db.unitQuizSequence.update({
          where: {
            id: +existing?.id,
          },
          data: {
            sequence: item?.sequenceNumber,
          },
        });
      } else {
        await db.unitQuizSequence.create({
          data: {
            Unit: {
              connect: {
                id: item?.unitId,
              },
            },
            Quiz: {
              connect: {
                id: item?.quizId,
              },
            },
            sequence: item?.sequenceNumber,
          },
        });
      }
    }

    return res.status(200).json({
      message: "Unit-Quiz sequences updated successfully!",
    });
  } catch (error: any) {
    console.error("Sequence update error:", error);
    return res.status(500).json({
      message: "Failed to update sequences",
      error: error.message,
    });
  }
};

export {
  courseSequence,
  unitSequence,
  lessonSequence,
  lessonQuizSequence,
  unitQuizSequence,
};
