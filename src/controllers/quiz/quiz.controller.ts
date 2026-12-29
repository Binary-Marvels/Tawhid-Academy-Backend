import { Request, Response } from "express";
import db from "../../db";
import { teacherCanAccessQuizAttempt } from "../../utils/quiz/quiz-attempt-access";
import { QuestionType, UserRole } from "@prisma/client";
import { sumObtainedMarks } from "../../utils/quiz/answer-marks";

const createQuiz = async (req: Request, res: Response) => {
  try {
    // Ensure req.files is safely destructured
    const files = (req.files as { [key: string]: Express.Multer.File[] }) || {};
    const {
      questionImage = [],
      optionOneImg,
      optionTwoImg = [],
      optionThreeImg = [],
      correctOptionImg = [],
      quizImage = [],
    } = files;

    const {
      quizTitle,
      difficulty,
      questionTitle,
      optionOne,
      optionTwo,
      optionThree,
      correctOption,
      marks,
      quizType,
      questionType,
      optionOneSeq,
      optionTwoSeq,
      optionThreeSeq,
      correctOptionSeq,
      duration,
      description,
      unitIds: uIds = [],
      lessonIds: lIds = [],
    } = req.body;
    const unitIds = JSON.parse(uIds);
    const lessonIds = JSON.parse(lIds);
    const userId = (req as any)?.userId;

    // Validate required fields
    if (
      !quizTitle ||
      !questionTitle ||
      !quizType ||
      !questionType ||
      !difficulty
    ) {
      return res.status(400).json({ message: "Missing required fields" });
    }
    // if (!unitIds?.length) {
    //   return res.status(400).json({ message: "Unit id is required!" });
    // }
    if (!lessonIds?.length && !unitIds?.length) {
      return res
        .status(400)
        .json({ message: "Quiz must have a lesson or a unit attached!" });
    }
    if (lessonIds?.length > 0) {
      const lessons = await Promise.all(
        lessonIds?.map((id: any) =>
          db.lesson.findUnique({ where: { id: +id, deleted: false } }),
        ),
      );

      const missingLesson = lessons.find(
        (lesson, index) => !lesson && lessonIds[index],
      );
      if (missingLesson) {
        return res.status(400).json({
          message: `Lesson with ID ${missingLesson} does not exist`,
        });
      }
    }
    if (unitIds.length > 0) {
      const units = await Promise.all(
        unitIds?.map((id: any) =>
          db.unit.findUnique({ where: { id: +id, deleted: false } }),
        ),
      );

      const missingUnit = units.find((unit, index) => !unit && unitIds[index]);
      if (missingUnit) {
        return res
          .status(400)
          .json({ message: `Unit with ID ${missingUnit} does not exist` });
      }
    }

    if (
      optionOneImg?.length < 1 &&
      !optionOne &&
      (quizType == "HYBRID" || quizType == "MCQS") &&
      questionType === QuestionType.MCQ
    ) {
      return res.status(400).json({ message: "quizType is required!" });
    }
    // Convert marks to a valid number
    const parsedMarks = parseFloat(marks);
    if (isNaN(parsedMarks)) {
      return res.status(400).json({ message: "Invalid marks value" });
    }

    // Prepare Options Array (filtering out empty ones)
    const options = [
      {
        sequence: +optionOneSeq,
        title: optionOne,
        file: optionOneImg?.length > 0 && optionOneImg[0],
        correct: false,
      },
      {
        sequence: +optionTwoSeq,
        title: optionTwo,
        file: optionTwoImg?.length > 0 && optionTwoImg[0],
        correct: false,
      },
      {
        sequence: +optionThreeSeq,
        title: optionThree,
        file: optionThreeImg?.length > 0 && optionThreeImg[0],
        correct: false,
      },
      {
        sequence: +correctOptionSeq,
        title: correctOption,
        file: correctOptionImg?.length > 0 && correctOptionImg[0],
        correct: true,
      },
    ].filter((opt) => opt.title || opt.file);

    const formattedOptions = options?.map(
      ({ sequence, title, file, correct }) => ({
        sequence,
        isCorrect: correct,
        ...(title && { title }),
        ...(file && {
          Image: {
            create: { url: file.path, mimeType: file.mimetype },
          },
        }),
      }),
    );

    const existingLessons = await db.lesson.findMany({
      where: { id: { in: lessonIds } },
      select: { id: true },
    });

    const existingUnits = await db.unit.findMany({
      where: { id: { in: unitIds } },
      select: { id: true },
    });

    // Extract valid IDs
    const validLessonIds = existingLessons.map((lesson) => lesson.id);
    const validUnitIds = existingUnits.map((unit) => unit.id);

    // Check for missing IDs
    const missingLessonIds = lessonIds.filter(
      (id: any) => !validLessonIds.includes(id),
    );
    const missingUnitIds = unitIds.filter(
      (id: any) => !validUnitIds.includes(id),
    );

    // If any ID is missing, throw an error
    if (missingLessonIds.length > 0 || missingUnitIds.length > 0) {
      return res.status(400).json({
        message: `Invalid IDs: Missing Lessons - ${missingLessonIds.join(
          ", ",
        )}, Missing Units - ${missingUnitIds.join(", ")}`,
      });
    }
    // Create Quiz in Database
    const quizCreate = await db.quiz.create({
      data: {
        type: quizType,
        title: quizTitle,
        difficulty,
        duration,
        description,
        ...(quizImage?.length > 0 && {
          Image: {
            create: { url: quizImage[0].path, mimeType: quizImage[0].mimetype },
          },
        }),
        ...(lessonIds?.length > 0 && {
          Lesson: {
            connect: lessonIds?.map((id: any) => ({ id: +id })) || [],
          },
        }),
        ...(unitIds?.length > 0 && {
          Unit: {
            connect: unitIds?.map((id: any) => ({ id: +id })) || [],
          },
        }),
        Question: {
          create: {
            title: questionTitle,
            type: questionType,
            marks: parsedMarks,
            ...(questionImage?.length > 0 && {
              Image: {
                create: {
                  url: questionImage[0].path,
                  mimeType: questionImage[0].mimetype,
                },
              },
            }),
            ...(questionType === "MCQ" &&
              formattedOptions.length > 0 && {
                Options: { create: formattedOptions },
              }),
          },
        },
        CreatedBy: {
          connect: { id: userId },
        },
      },
      select: {
        id: true,
        type: true,
        title: true,
        Lesson: {
          select: {
            id: true,
          },
        },
        Unit: {
          select: {
            id: true,
          },
        },
        Question: {
          select: {
            id: true,
            type: true,
            title: true,
            marks: true,
            Image: { select: { id: true, url: true, mimeType: true } },
            Options: {
              where: { deleted: false },
              select: {
                id: true,
                title: true,
                isCorrect: true,
                Image: { select: { id: true, url: true, mimeType: true } },
              },
            },
          },
        },
      },
    });

    if (quizCreate && quizCreate?.Unit?.length > 0) {
      quizCreate?.Unit?.map(async (un: any) => {
        const getSequence = await db.unitQuizSequence.findMany({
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

        await db.unitQuizSequence.create({
          data: {
            sequence:
              getSequence?.length > 0 ? getSequence[0]?.sequence + 1 : 1,
            Unit: {
              connect: {
                id: un?.id,
              },
            },
            Quiz: {
              connect: {
                id: quizCreate?.id,
              },
            },
          },
        });
      });
    }

    if (quizCreate && quizCreate?.Lesson?.length > 0) {
      quizCreate?.Lesson?.map(async (le: any) => {
        const getSequence = await db.lessonQuizSequence.findMany({
          where: {
            lessonId: le?.id,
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

        await db.lessonQuizSequence.create({
          data: {
            sequence:
              getSequence?.length > 0 ? getSequence[0]?.sequence + 1 : 1,
            Lesson: {
              connect: {
                id: le?.id,
              },
            },
            Quiz: {
              connect: {
                id: quizCreate?.id,
              },
            },
          },
        });
      });
    }

    return res.status(200).json({ quiz: quizCreate });
  } catch (err: any) {
    console.error("Error creating quiz:", {
      message: err.message,
      stack: err.stack,
    });
    return res
      .status(500)
      .json({ message: "Internal server error", error: err.message });
  }
};

const updateQuiz = async (req: Request, res: Response) => {
  try {
    const { quizId } = req.params;

    const {
      quizTitle,
      quizType,
      difficulty,
      duration,
      description,
      unitIds: uIds = [],
      lessonIds: lIds = [],
    } = req.body;
    const unitIds = JSON.parse(uIds);
    const lessonIds = JSON.parse(lIds);
    // Validate required fields

    if (!quizId) {
      return res.status(400).json({ message: "quizId is required!" });
    }
    const quizExist = await db.quiz.findUnique({
      where: { deleted: false, id: +quizId },
    });

    if (!quizExist) {
      return res.status(400).json({ message: "Quiz not found!" });
    }

    if (!quizTitle || !quizType) {
      return res.status(400).json({ message: "Missing required fields" });
    }
    if (!unitIds?.length) {
      return res.status(400).json({ message: "Unit id is required!" });
    }
    if (!lessonIds?.length) {
      return res.status(400).json({ message: "Lesson id is required!" });
    }
    if (lessonIds?.length > 0) {
      const lessons = await Promise.all(
        lessonIds?.map((id: any) =>
          db.lesson.findUnique({ where: { id: +id, deleted: false } }),
        ),
      );

      const missingLesson = lessons.find(
        (lesson, index) => !lesson && lessonIds[index],
      );
      if (missingLesson) {
        return res
          .status(400)
          .json({ message: `Lesson with ID ${missingLesson} does not exist` });
      }
    }

    if (unitIds?.length > 0) {
      const units = await Promise.all(
        unitIds?.map((id: any) =>
          db.unit.findUnique({ where: { id: +id, deleted: false } }),
        ),
      );

      const missingUnit = units.find((unit, index) => !unit && unitIds[index]);
      if (missingUnit) {
        return res
          .status(400)
          .json({ message: `Unit with ID ${missingUnit} does not exist` });
      }
    }

    if (
      quizType !== "HYBRID" &&
      quizType !== "MCQS" &&
      quizType !== "SHORT_QUESTION"
    ) {
      return res.status(400).json({ message: "quizType must be valid!" });
    }

    const existingLessons = await db.lesson.findMany({
      where: { id: { in: lessonIds } },
      select: { id: true },
    });

    const existingUnits = await db.unit.findMany({
      where: { id: { in: unitIds } },
      select: { id: true },
    });

    // Extract valid IDs
    const validLessonIds = existingLessons.map((lesson) => lesson.id);
    const validUnitIds = existingUnits.map((unit) => unit.id);

    // Check for missing IDs
    const missingLessonIds = lessonIds.filter(
      (id: any) => !validLessonIds.includes(id),
    );
    const missingUnitIds = unitIds.filter(
      (id: any) => !validUnitIds.includes(id),
    );

    // If any ID is missing, throw an error
    if (missingLessonIds.length > 0 || missingUnitIds.length > 0) {
      return res.status(400).json({
        message: `Invalid IDs: Missing Lessons - ${missingLessonIds.join(
          ", ",
        )}, Missing Units - ${missingUnitIds.join(", ")}`,
      });
    }

    // updae Quiz in Database
    const quizUpdate = await db.quiz.update({
      where: { deleted: false, id: +quizId },
      data: {
        type: quizType,
        title: quizTitle,
        duration,
        difficulty,
        description,
        Lesson: {
          set: lessonIds?.map((id: any) => ({ id: +id })) || [],
        },
        Unit: {
          set: unitIds?.map((id: any) => ({ id: +id })) || [],
        },
      },
      select: {
        id: true,
        type: true,
        Unit: {
          select: {
            id: true,
          },
        },
        Lesson: {
          select: {
            id: true,
          },
        },
        Question: {
          select: {
            id: true,
            type: true,
            title: true,
            marks: true,
            Image: { select: { id: true, url: true, mimeType: true } },
            Options: {
              where: { deleted: false },
              select: {
                id: true,
                title: true,
                isCorrect: true,
                Image: { select: { id: true, url: true, mimeType: true } },
              },
            },
          },
        },
      },
    });

    return res
      .status(200)
      .json({ quiz: quizUpdate, message: "Quiz updated successfully!" });
  } catch (err: any) {
    console.error("Error updateing quiz:", {
      message: err.message,
      stack: err.stack,
    });
    return res
      .status(500)
      .json({ message: "Internal server error", error: err.message });
  }
};

const addQuestionQuiz = async (req: Request, res: Response) => {
  try {
    const { quizId } = req.params;

    if (!quizId) {
      return res.status(400).json({ message: "Quiz ID is required!" });
    }

    const findQuiz = await db.quiz.findUnique({
      where: {
        id: +quizId,
        deleted: false,
      },
    });

    if (!findQuiz) {
      return res.status(400).json({ message: "Quiz is not found!" });
    }
    const files = (req.files as { [key: string]: Express.Multer.File[] }) || {};
    const {
      questionImage = [],
      optionOneImg,
      optionTwoImg = [],
      optionThreeImg = [],
      correctOptionImg = [],
    } = files;

    const {
      questionTitle,
      optionOne,
      optionTwo,
      optionThree,
      correctOption,
      marks,
      questionType,
      optionOneSeq,
      optionTwoSeq,
      optionThreeSeq,
      correctOptionSeq,
    } = req.body;

    if (
      optionOneImg?.length < 1 &&
      !optionOne &&
      questionType === QuestionType.MCQ
    ) {
      return res.status(400).json({ message: "Options are required!" });
    }
    const options = [
      {
        sequence: +optionOneSeq,
        title: optionOne,
        file: optionOneImg?.length > 0 && optionOneImg[0],
        correct: false,
      },
      {
        sequence: +optionTwoSeq,
        title: optionTwo,
        file: optionTwoImg?.length > 0 && optionTwoImg[0],
        correct: false,
      },
      {
        sequence: +optionThreeSeq,
        title: optionThree,
        file: optionThreeImg?.length > 0 && optionThreeImg[0],
        correct: false,
      },
      {
        sequence: +correctOptionSeq,
        title: correctOption,
        file: correctOptionImg?.length > 0 && correctOptionImg[0],
        correct: true,
      },
    ].filter((opt) => opt.title || opt.file);

    const formattedOptions = options
      ?.map(({ sequence, title, file, correct }) => ({
        sequence,
        isCorrect: correct,
        ...(title && { title }),
        ...(file && {
          Image: {
            create: { url: file.path, mimeType: file.mimetype },
          },
        }),
      }))
      ?.sort((a, b) => a?.sequence - b?.sequence)
      ?.map(({ sequence, ...rest }) => rest);
    // console.log({ options });
    // console.log({ formattedOptions });
    await db.quiz.update({
      where: {
        id: findQuiz?.id,
      },
      data: {
        Question: {
          create: {
            title: questionTitle,
            type: questionType,
            marks: parseFloat(marks),
            ...(questionImage?.length > 0 && {
              Image: {
                create: {
                  url: questionImage[0]?.path,
                  mimeType: questionImage[0]?.mimetype,
                },
              },
            }),
            ...(questionType === "MCQ" &&
              formattedOptions.length > 0 && {
                Options: { create: formattedOptions },
              }),
          },
        },
      },
      select: {
        id: true,
        type: true,
        Question: {
          select: {
            id: true,
            type: true,
            title: true,
            marks: true,
            Image: {
              select: {
                id: true,
                url: true,
                mimeType: true,
              },
            },
            Options: {
              where: { deleted: false },
              select: {
                id: true,
                title: true,
                isCorrect: true,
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
      },
    });

    res.status(200).json({ message: "Question added successfully!" });
  } catch (err) {
    console.error(" error add more question quiz", err);
    res.status(500).json({ message: err });
  }
};

const updateQuestionById = async (req: Request, res: Response) => {
  try {
    const { questionId } = req.params;

    if (!questionId) {
      return res.status(400).json({ message: "questionId is required!" });
    }

    const findQuestion = await db.question.findUnique({
      where: {
        id: +questionId,
        deleted: false,
      },
    });

    if (!findQuestion) {
      return res.status(400).json({ message: "Question not found!" });
    }

    const files = (req.files as { [key: string]: Express.Multer.File[] }) || {};
    const {
      questionImage = [],
      optionOneImg,
      optionTwoImg = [],
      optionThreeImg = [],
      correctOptionImg = [],
    } = files;

    const {
      questionTitle,
      optionOneImgId,
      optionTwoImgId,
      optionThreeImgId,
      correctOptionImgId,
      optionOne,
      optionTwo,
      optionThree,
      correctOption,
      marks,
      questionType,
      optionOneSeq,
      optionTwoSeq,
      optionThreeSeq,
      correctOptionSeq,
    } = req.body;

    if (
      optionOneImg?.length < 1 &&
      !optionOne &&
      questionType === QuestionType.MCQ
    ) {
      return res.status(400).json({ message: "Options are required!" });
    }

    const rawOptions = [
      {
        sequence: +optionOneSeq,
        title: optionOne,
        file: optionOneImg?.[0],
        optionId: optionOneImgId && +optionOneImgId,
        correct: false,
      },
      {
        sequence: +optionTwoSeq,
        title: optionTwo,
        file: optionTwoImg?.[0],
        optionId: optionTwoImgId && +optionTwoImgId,
        correct: false,
      },
      {
        sequence: +optionThreeSeq,
        title: optionThree,
        file: optionThreeImg?.[0],
        optionId: optionThreeImgId && +optionThreeImgId,
        correct: false,
      },
      {
        sequence: +correctOptionSeq,
        title: correctOption,
        file: correctOptionImg?.[0],
        optionId: correctOptionImgId && +correctOptionImgId,
        correct: true,
      },
    ].filter((opt) => opt.title || opt.file || opt.optionId);

    // ✅ Enforce only one correct option
    const correctOptions = rawOptions.filter((opt) => opt.correct);
    if (correctOptions.length < 1 && correctOptions.length > 1) {
      return res
        .status(400)
        .json({ message: "Only one correct option is allowed." });
    }

    const operations: any[] = [];

    // Update the question
    operations.push(
      db.question.update({
        where: { id: findQuestion.id },
        data: {
          title: questionTitle,
          type: questionType,
          marks: marks && parseFloat(marks),
          ...(questionImage?.length > 0 && {
            Image: {
              upsert: {
                create: {
                  url: questionImage[0].path,
                  mimeType: questionImage[0].mimetype,
                },
                update: {
                  url: questionImage[0].path,
                  mimeType: questionImage[0].mimetype,
                },
              },
            },
          }),
        },
      }),
    );

    // Existing options are updated in place so their ids survive the edit.
    // Deleting and recreating them (the text-option form sends no option ids)
    // nulled every saved answer, which the result page shows as "Unanswered".
    const existingOptions = await db.option.findMany({
      where: { questionId: findQuestion.id, deleted: false },
    });
    const usedOptionIds = new Set<number>();

    // Pair each incoming option with the stored option it edits: by id, then
    // sequence, then identical text, then in order within the correct /
    // incorrect group (older questions have no sequence, and an edited title
    // must still keep its saved answers).
    const matchedExisting = new Map<any, (typeof existingOptions)[number]>();
    const take = (opt: any, found?: (typeof existingOptions)[number]) => {
      if (found && !usedOptionIds.has(found.id)) {
        usedOptionIds.add(found.id);
        matchedExisting.set(opt, found);
      }
    };
    const normalise = (v?: string | null) => (v ?? "").trim().toLowerCase();
    const free = () => existingOptions.filter((eo) => !usedOptionIds.has(eo.id));

    for (const opt of rawOptions) {
      if (opt.optionId && !isNaN(Number(opt.optionId))) {
        take(opt, free().find((eo) => eo.id === Number(opt.optionId)));
      }
    }
    for (const opt of rawOptions) {
      if (matchedExisting.has(opt) || !Number.isFinite(opt.sequence)) continue;
      take(opt, free().find((eo) => eo.sequence === opt.sequence));
    }
    for (const opt of rawOptions) {
      if (matchedExisting.has(opt) || !opt.title) continue;
      take(
        opt,
        free().find(
          (eo) =>
            normalise(eo.title) === normalise(opt.title) &&
            eo.isCorrect === opt.correct,
        ),
      );
    }
    for (const opt of rawOptions) {
      if (matchedExisting.has(opt)) continue;
      take(
        opt,
        free()
          .filter((eo) => eo.isCorrect === opt.correct)
          .sort(
            (x, y) =>
              (x.sequence ?? Number.MAX_SAFE_INTEGER) -
                (y.sequence ?? Number.MAX_SAFE_INTEGER) || x.id - y.id,
          )[0],
      );
    }

    const resolveExistingOption = (opt: any) => matchedExisting.get(opt);

    for (const opt of rawOptions) {
      let fileId;

      if (opt.file) {
        const createdFile = await db.file.create({
          data: {
            url: opt.file.path,
            mimeType: opt.file.mimetype,
          },
        });
        fileId = createdFile.id;
      }

      const existingOption = resolveExistingOption(opt);

      if (existingOption) {
        operations.push(
          db.option.update({
            where: { id: existingOption.id },
            data: {
              title: opt.title,
              isCorrect: opt.correct,
              ...(Number.isFinite(opt.sequence) && { sequence: opt.sequence }),
              ...(fileId && { fileId: +fileId }),
            },
          }),
        );
      } else if (opt.title || fileId) {
        operations.push(
          db.option.create({
            data: {
              sequence: opt.sequence,
              title: opt.title,
              isCorrect: opt.correct,
              questionId: findQuestion.id,
              ...(fileId && { fileId: +fileId }),
            },
          }),
        );
      }
    }

    // Options the admin actually removed. One that students already answered
    // with is soft-deleted so those answers keep pointing at it.
    for (const existing of existingOptions) {
      if (usedOptionIds.has(existing.id)) continue;

      const answered = await db.answerAttempt.count({
        where: { selectedAnswerId: existing.id },
      });

      operations.push(
        answered > 0
          ? db.option.update({
              where: { id: existing.id },
              data: { deleted: true },
            })
          : db.option.delete({ where: { id: existing.id } }),
      );
    }

    await db.$transaction(operations);

    res.status(200).json({ message: "Question updated successfully!" });
  } catch (err) {
    console.error("Error updating question:", err);
    res.status(500).json({ message: "Internal server error." });
  }
};

const deleteQuestionById = async (req: Request, res: Response) => {
  try {
    const { questionId } = req.params;

    if (!questionId) {
      return res.status(400).json({ message: "questionId is required!" });
    }

    const findQuestion = await db.question.findUnique({
      where: {
        id: +questionId,
        deleted: false,
      },
    });

    if (!findQuestion) {
      return res.status(400).json({ message: "Question not found!" });
    }

    await db.question.update({
      where: {
        id: findQuestion?.id,
      },
      data: {
        deleted: true,
        Options: {
          updateMany: { where: { deleted: false }, data: { deleted: true } },
        },
      },
    });

    res.status(200).json({ message: "Question deleted successfully!" });
  } catch (err) {
    console.error(" error add more question quiz", err);
    res.status(500).json({ message: err });
  }
};

const getQuizzes = async (req: Request, res: Response) => {
  try {
    const userId = (req as any)?.userId;
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const search = (req.query.search as string) || "";

    const { courseId, unitId, lessonId, pagination } = req?.query;

    // ✅ Safe parsing for unitIds
    let unitIds: number[] = [];
    try {
      const rawUnitIds = req?.query?.unitIds;
      if (rawUnitIds) {
        if (Array?.isArray(rawUnitIds)) {
          // e.g. ?unitIds=1&unitIds=2&unitIds=3
          unitIds = rawUnitIds?.map((id) => Number(id));
        } else if (typeof rawUnitIds === "string") {
          // e.g. ?unitIds=[1,2,3]
          unitIds = JSON?.parse(rawUnitIds);
        }
      }
    } catch (e) {
      console.warn("Invalid unitIds JSON:", req?.query?.unitIds);
      unitIds = [];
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
    if (pagination === "true") {
      count = await db.quiz.count({
        where: {
          ...(user?.role === UserRole.TEACHER
            ? {
                OR: [
                  // quizzes that come from units assigned to teacher's courses
                  {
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
                  },
                  // quizzes that come from lessons of units assigned to teacher's courses
                  {
                    Lesson: {
                      some: {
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
                      },
                    },
                  },
                ],
              }
            : {}),

          deleted: false,
          title: { contains: search, mode: "insensitive" },
          ...(unitId && {
            Unit: {
              some: {
                id: +unitId,
              },
            },
          }),
          ...(unitIds &&
            unitIds?.length && {
              Unit: {
                some: {
                  id: { in: unitIds },
                },
              },
            }),
          ...(courseId && {
            Unit: {
              some: {
                Course: { some: { id: +courseId } },
              },
            },
          }),
          ...(lessonId && {
            Lesson: {
              some: {
                id: +lessonId,
              },
            },
          }),
        },
      });
    }

    const quizzes = await db.quiz.findMany({
      where: {
        ...(user?.role === UserRole.TEACHER
          ? {
              OR: [
                // quizzes that come from units assigned to teacher's courses
                {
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
                },
                // quizzes that come from lessons of units assigned to teacher's courses
                {
                  Lesson: {
                    some: {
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
                    },
                  },
                },
              ],
            }
          : {}),
        deleted: false,
        title: { contains: search, mode: "insensitive" },
        ...(unitId && {
          Unit: {
            some: {
              id: +unitId,
            },
          },
        }),
        ...(courseId && {
          Unit: {
            some: {
              Course: { some: { id: +courseId } },
            },
          },
        }),
        ...(lessonId && {
          Lesson: {
            some: {
              id: +lessonId,
            },
          },
        }),
      },
      ...(pagination === "true" && { skip, take }),
      select: {
        id: true,
        type: true,
        title: true,
        description: true,
        createdAt: true,
        updatedAt: true,
        duration: true,
        difficulty: true,
        Image: { where: { deleted: false } },
        QuizAttempt: {
          select: {
            studentId: true,
            Student: {
              select: {
                id: true,
              },
            },
          },
        },
        Question: {
          skip: 0,
          take: 1,
          where: { deleted: false },
          orderBy: { createdAt: "asc" },
        },
        _count: {
          select: {
            Lesson: {
              where: {
                deleted: false,
              },
            },
            QuizAttempt: true,
            Question: { where: { deleted: false } },

            Unit: {
              where: {
                deleted: false,
              },
            },
          },
        },
        LessonQuizSequence: {
          where: {
            ...(lessonId && {
              Lesson: {
                id: +lessonId,
              },
            }),
            deleted: false,
          },
          select: { id: true, sequence: true },
        },
        UnitQuizSequence: {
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
        Unit: {
          select: {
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
        },
      },
    });

    const attemptQuizWithStudentCount = quizzes?.map((quiz) => ({
      ...quiz,
      _count: {
        ...quiz?._count,
        Student: new Set(
          quiz?.QuizAttempt?.map((attempt) => attempt?.studentId)?.filter(
            (id) => id !== null,
          ),
        )?.size,
      },
    }));

    const sortedQuizzes = unitId
      ? attemptQuizWithStudentCount?.sort(
          (a, b) =>
            a?.UnitQuizSequence[0]?.sequence - b?.UnitQuizSequence[0]?.sequence,
        )
      : lessonId
        ? attemptQuizWithStudentCount?.sort(
            (a, b) =>
              a?.LessonQuizSequence[0]?.sequence -
              b?.LessonQuizSequence[0]?.sequence,
          )
        : attemptQuizWithStudentCount;

    res.status(200).json({
      quizzes: sortedQuizzes,
      ...(pagination === "true" && {
        count,
        nextFrom: count && count >= take + skip ? take + skip : false,
      }),
    });
  } catch (err) {
    console.error("Error fetching quizzes:", err);
    res.status(500).json({ message: "Internal Server Error", error: err });
  }
};

const getQuizById = async (req: Request, res: Response) => {
  try {
    const { quizId } = req.params; // Extract quiz ID from URL params
    const userId = (req as any).userId;

    const isUser = await db.user.findUnique({
      where: { id: +userId, deleted: false },
      include: { Teacher: { where: { deleted: false } } },
    });

    if (!quizId) {
      return res.status(400).json({ message: "Invalid quiz ID" });
    }

    const quiz: any = await db.quiz.findUnique({
      where: {
        id: +quizId,
        deleted: false,
        ...(isUser?.role === UserRole.TEACHER
          ? {
              OR: [
                // quizzes that come from units assigned to teacher's courses
                {
                  Unit: {
                    some: {
                      Course: {
                        some: {
                          Teacher: {
                            some: { id: isUser?.Teacher?.id },
                          },
                        },
                      },
                    },
                  },
                },
                // quizzes that come from lessons of units assigned to teacher's courses
                {
                  Lesson: {
                    some: {
                      Unit: {
                        some: {
                          Course: {
                            some: {
                              Teacher: {
                                some: { id: isUser?.Teacher?.id },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        difficulty: true,
        duration: true,
        description: true,
        type: true,
        title: true,
        updatedAt: true,
        Image: { where: { deleted: false } },
        CreatedBy: {
          select: {
            Admin: { select: { id: true, firstName: true, lastName: true } },
            LmsManager: {
              select: { id: true, firstName: true, lastName: true },
            },
            id: true,
          },
        },
        Unit: { where: { deleted: false } },
        Lesson: { where: { deleted: false } },
        Question: {
          where: { deleted: false },
          orderBy: { createdAt: "asc" },
          include: {
            Image: {
              where: { deleted: false },
            },
            Options: {
              where: { deleted: false },
              orderBy: { sequence: "asc" },

              include: {
                Image: { select: { id: true, url: true, mimeType: true } },
              },
            },
          },
        },
        createdAt: true,
        _count: {
          select: {
            Lesson: { where: { deleted: false } },
            Question: { where: { deleted: false } },
            Unit: { where: { deleted: false } },
          },
        },
      },
    });

    if (isUser?.role === "TEACHER" && !quiz) {
      return res.status(403).json({ message: "Quiz not found" });
    }

    if (!quiz) {
      return res.status(404).json({ message: "Quiz not found" });
    }
    if (quiz?.CreatedBy) {
      quiz.CreatedBy.name = quiz?.CreatedBy?.Admin
        ? quiz?.CreatedBy?.Admin?.firstName +
          " " +
          quiz?.CreatedBy?.Admin?.lastName
        : quiz?.CreatedBy?.LmsManager
          ? quiz?.CreatedBy?.LmsManager?.firstName +
            " " +
            quiz?.CreatedBy?.LmsManager?.lastName
          : "";
    }
    res.status(200).json({ data: quiz });
  } catch (err) {
    console.error("Error fetching quiz:", err);
    res.status(500).json({ message: "Internal Server Error", error: err });
  }
};

const getQuizByAttemptId = async (req: Request, res: Response) => {
  try {
    const { quizAttemptId } = req.params; // Extract quiz ID from URL params
    const userId = (req as any).userId;

    const isUser = await db.user.findUnique({
      where: { id: +userId, deleted: false },
      include: { Teacher: { where: { deleted: false } } },
    });

    if (!quizAttemptId) {
      return res.status(400).json({ message: "Invalid quiz ID" });
    }

    const quizAttempt: any = await db.quizAttempt.findUnique({
      where: {
        id: +quizAttemptId,
      },
      select: {
        Student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
        LessonAttempt: {
          select: {
            lessonId: true,
            unitId: true,
          },
        },
        Quiz: {
          select: {
            id: true,
          },
        },
      },
    });

    if (!quizAttempt) {
      console.warn(`[quiz-by-attempt] attempt ${quizAttemptId} does not exist`);
      return res.status(404).json({ message: "Quiz Attempt not found" });
    }

    // A teacher who is part of this attempt (the one it was started for, a cover-up
    // or transferred teacher, or a participant of its class) may open it even when
    // the quiz is not under one of the courses they are assigned to.
    const teacherIsPartOfAttempt =
      isUser?.role === UserRole.TEACHER
        ? await teacherCanAccessQuizAttempt({
            quizAttemptId: +quizAttemptId,
            teacherId: isUser?.Teacher?.id,
            userId: isUser?.id,
          })
        : false;

    const quiz: any = await db.quiz.findUnique({
      where: {
        id: +quizAttempt?.Quiz?.id,
        deleted: false,
        ...(isUser?.role === UserRole.TEACHER && !teacherIsPartOfAttempt
          ? {
              OR: [
                // quizzes that come from units assigned to teacher's courses
                {
                  Unit: {
                    some: {
                      Course: {
                        some: {
                          Teacher: {
                            some: { id: isUser?.Teacher?.id },
                          },
                        },
                      },
                    },
                  },
                },
                // quizzes that come from lessons of units assigned to teacher's courses
                {
                  Lesson: {
                    some: {
                      Unit: {
                        some: {
                          Course: {
                            some: {
                              Teacher: {
                                some: { id: isUser?.Teacher?.id },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        difficulty: true,
        duration: true,
        description: true,
        type: true,
        title: true,
        updatedAt: true,
        Image: { where: { deleted: false } },
        CreatedBy: {
          select: {
            Admin: { select: { id: true, firstName: true, lastName: true } },
            LmsManager: {
              select: { id: true, firstName: true, lastName: true },
            },
            id: true,
          },
        },
        Unit: { where: { deleted: false } },
        Lesson: { where: { deleted: false } },
        Question: {
          where: { deleted: false },
          orderBy: { createdAt: "asc" },
          include: {
            Image: {
              where: { deleted: false },
            },
            Options: {
              where: { deleted: false },
              orderBy: { sequence: "asc" },
              include: {
                Image: { select: { id: true, url: true, mimeType: true } },
              },
            },
          },
        },
        createdAt: true,
        _count: {
          select: {
            Lesson: { where: { deleted: false } },
            Question: { where: { deleted: false } },
            Unit: { where: { deleted: false } },
          },
        },
      },
    });

    if (!quiz) {
      return res.status(404).json({ message: "Quiz not found" });
    }

    const lesson = await db.lesson.findUnique({
      where: {
        id: quizAttempt?.LessonAttempt?.lessonId,
        deleted: false,
      },
      select: {
        id: true,
        title: true,
      },
    });

    if (isUser?.role === "TEACHER" && !quizAttempt) {
      return res.status(403).json({ message: "Quiz Attempt not found" });
    }

    res.status(200).json({ data: { quizAttempt, lesson, quiz } });
  } catch (err) {
    console.error("Error fetching quiz by attempt Id:", err);
    res.status(500).json({ message: "Internal Server Error", error: err });
  }
};

const getQuestionById = async (req: Request, res: Response) => {
  try {
    const { questionId } = req.params; // Extract quiz ID from URL params

    if (!questionId) {
      return res.status(400).json({ message: "Invalid question ID" });
    }

    const question = await db.question.findUnique({
      where: { id: +questionId, deleted: false },
      select: {
        id: true,
        type: true,
        title: true,
        marks: true,
        Image: {
          select: {
            id: true,
            url: true,
            mimeType: true,
          },
        },
        Options: {
          where: { deleted: false },
          orderBy: { sequence: "asc" },
          select: {
            id: true,
            title: true,
            isCorrect: true,
            sequence: true,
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

    if (!question) {
      return res.status(404).json({ message: "Question not found" });
    }

    res.status(200).json({ data: question });
  } catch (err) {
    console.error("Error fetching quiz:", err);
    res.status(500).json({ message: "Internal Server Error", error: err });
  }
};

const deleteQuiz = async (req: Request, res: Response) => {
  try {
    const { quizId } = req.params;

    if (!quizId) {
      return res.status(400).json({ message: "Invalid quiz ID" });
    }

    const findQuiz = await db.quiz.findUnique({
      where: {
        id: +quizId,
        deleted: false,
      },
      select: {
        QuizAttempt: {
          select: {
            id: true,
          },
        },
      },
    });

    if (!findQuiz) {
      return res.status(404).json({ message: "Quiz not found" });
    }

    if (findQuiz?.QuizAttempt?.length > 0) {
      return res.status(404).json({
        message: "This quiz cannot be deleted because it already has attempts!",
      });
    }

    const deleteQuiz = await db.quiz.update({
      where: { id: +quizId, deleted: false },
      data: {
        deleted: true,
      },
      select: {
        LessonQuizSequence: {
          select: {
            id: true,
          },
        },
        UnitQuizSequence: {
          select: {
            id: true,
          },
        },
      },
    });

    if (deleteQuiz && deleteQuiz?.UnitQuizSequence?.length > 0) {
      deleteQuiz?.UnitQuizSequence?.map(async (se: any) => {
        await db.unitQuizSequence.update({
          where: { id: se?.id },
          data: {
            deleted: true,
          },
        });
      });
    }

    if (deleteQuiz && deleteQuiz?.LessonQuizSequence?.length > 0) {
      deleteQuiz?.LessonQuizSequence?.map(async (se: any) => {
        await db.lessonQuizSequence.update({
          where: { id: se?.id },
          data: {
            deleted: true,
          },
        });
      });
    }

    res.status(200).json({ message: "The quiz has been successfully deleted" });
  } catch (err) {
    console.error("Error delete quiz:", err);
    res.status(500).json({ message: "Internal Server Error", error: err });
  }
};

const getQuizAttemp = async (req: Request, res: Response) => {
  try {
    const userId = (req as any)?.userId;
    const skip = Number(req?.query?.skip) || 0;
    const take = Number(req?.query?.take) || 10;
    const quizId = Number(req?.query?.quizId);
    const search = (req?.query?.search as string)?.trim();

    if (!quizId) {
      return res.status(400).json({ message: "quizId is required" });
    }

    if (!userId) {
      return res.status(400).json({ message: "userId is required" });
    }

    // fetch user to check role
    const user = await db.user.findFirst({
      where: { id: userId, deleted: false },
      select: {
        id: true,
        role: true,
        Teacher: { select: { id: true } },
      },
    });

    // base condition
    let whereCondition: any = { quizId };

    // if teacher → filter attempts by their students
    if (user && user?.role === "TEACHER" && user?.Teacher) {
      whereCondition = {
        ...whereCondition,
        Teacher: {
          id: user?.Teacher?.id,
        },
      };
    }

    // ✅ apply search filter
    if (search) {
      whereCondition = {
        ...whereCondition,
        Student: {
          OR: [
            { firstName: { contains: search, mode: "insensitive" } },
            { lastName: { contains: search, mode: "insensitive" } },
          ],
        },
      };
    }

    // ✅ Step 1: get distinct studentIds (for pagination)
    const distinctStudents = await db.quizAttempt.findMany({
      where: whereCondition,
      distinct: ["studentId", "quizId"],
      select: { studentId: true, quizId: true },
    });

    const count = distinctStudents?.length; // total unique records

    // ✅ Step 2: apply pagination manually
    const paginatedStudentIds = distinctStudents
      ?.slice(skip, skip + take)
      ?.map((d) => ({
        studentId: d?.studentId,
        quizId: d?.quizId,
      }));

    // ✅ Step 3: fetch latest attempts for these students
    const quizAttempts = await db.quizAttempt.findMany({
      where: {
        OR: paginatedStudentIds?.map((d) => ({
          studentId: d?.studentId,
          quizId: d?.quizId,
        })),
      },
      orderBy: { createdAt: "desc" },
      distinct: ["studentId", "quizId"],
      select: {
        id: true,
        status: true,
        Student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            User: {
              select: {
                id: true,
                File: {
                  where: { deleted: false },
                  select: {
                    id: true,
                    url: true,
                  },
                },
              },
            },
          },
        },
        AnswerAttempts: {
          select: {
            id: true,
            questionId: true,
            obtainedMarks: true,
          },
        },
        Quiz: {
          select: {
            id: true,
            title: true,
            Unit: {
              where: { deleted: false },
              select: {
                id: true,
                title: true,
              },
            },
            Lesson: {
              where: { deleted: false },
              select: {
                id: true,
                title: true,
              },
            },
            Question: {
              where: { deleted: false },
              select: {
                id: true,
                marks: true,
              },
            },
          },
        },
      },
    });

    // compute quizMarks, totalMarks, percentage
    const attemptsWithMarks = quizAttempts?.map((attempt) => {
      const obtainMarks = sumObtainedMarks(attempt?.AnswerAttempts);

      // ✅ total marks from Quiz.Questions (not AnswerAttempts)
      const totalMarks = attempt?.Quiz?.Question?.reduce(
        (sum, q) => sum + (q?.marks || 0),
        0,
      );

      // 👇 true if status is not ASSIGNED
      const retake = attempt?.status !== "ASSIGNED";

      return {
        ...attempt,
        obtainMarks,
        totalMarks,
        retake,
      };
    });

    return res.status(200).json({
      quizAttempts: attemptsWithMarks,
      count,
      nextFrom: count > skip + take ? skip + take : false,
    });
  } catch (err: any) {
    console.error("Error fetching quizzes attempt:", err);
    return res
      .status(500)
      .json({ message: "Internal Server Error", error: err.message });
  }
};

export {
  createQuiz,
  addQuestionQuiz,
  getQuizzes,
  getQuizById,
  getQuizByAttemptId,
  deleteQuiz,
  updateQuestionById,
  getQuestionById,
  deleteQuestionById,
  updateQuiz,
  getQuizAttemp,
};
