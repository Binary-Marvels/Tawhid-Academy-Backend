import { Request, Response } from "express";
import db from "../../db";
import {
  QuestionType,
  QuizAttemptStage,
  QuizType,
  UserRole,
} from "@prisma/client";
import { validateRequiredFields } from "../../utils/validateRequiredFields";
import { generateNotificationForUser } from "../../sockets/notification.socket";
import moment from "moment-timezone";
import { acquireLock, releaseLock } from "../../utils/redis/lock";
import { teacherCanAccessQuizAttempt } from "../../utils/quiz/quiz-attempt-access";

const quizAttempt = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const { answers, quizId, studentId, quizAttemptId, startedAt, endedAt } =
      req.body;

    if (!quizId || !studentId) {
      return res.status(400).json({
        message: " quizId ,studentId are required!",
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
    });

    if (!findStudent) {
      return res.status(400).json({ message: "student is not found!" });
    }

    let courseEnrollment = await db.courseEnrollment.findFirst({
      where: {
        deleted: false,
        teacherId: findTeacher.id,
        studentId: findStudent?.id,
      },
    });

    // A teacher who is part of the attempt (cover-up, transferred, lesson started in
    // an earlier class) has no enrolment of their own with this student, but is
    // still allowed to submit it.
    const involvedInAttempt =
      !courseEnrollment && quizAttemptId
        ? await teacherCanAccessQuizAttempt({
            quizAttemptId: +quizAttemptId,
            teacherId: findTeacher.id,
            userId,
          })
        : false;

    if (!courseEnrollment && !involvedInAttempt) {
      console.warn(
        `[quiz-submit] teacher ${findTeacher.id} has no enrolment with student ${findStudent.id} and is not part of attempt ${quizAttemptId}`,
      );
      if (!quizAttemptId) {
        return res
          .status(403)
          .json({ message: "Course enrollment not found!" });
      }
      const quizAttempt = await db.quizAttempt.findUnique({
        where: {
          id: +quizAttemptId,
        },
        include: {
          LessonAttempt: {
            where: {
              deleted: false,
              CoverUpTeacher: { deleted: false, id: findTeacher.id },
            },

            select: {
              Slot: {
                where: { deleted: false },
                select: {
                  id: true,
                  slotType: true,
                  User: { select: { id: true } },
                },
              },
              CourseEnrollment: { select: { id: true, courseId: true } },
              CoverUpTeacher: true,
            },
          },
        },
      });

      if ((quizAttempt && !quizAttempt?.LessonAttempt) || !quizAttempt) {
        return res.status(400).json({ message: "QuizAttempt is not found!" });
      }

      const isCoverUpSlot = quizAttempt?.LessonAttempt?.Slot.filter(
        (slot) => slot.User.filter((user) => user.id === userId).length > 0,
      );

      if (!isCoverUpSlot || isCoverUpSlot.length === 0) {
        return res
          .status(403)
          .json({ message: "Course enrollment not found!" });
      } else {
        courseEnrollment = await db.courseEnrollment.findFirst({
          where: {
            deleted: false,
            courseId: quizAttempt.LessonAttempt?.CourseEnrollment.courseId,
            studentId: findStudent?.id,
          },
        });
        if (!courseEnrollment) {
          return res
            .status(403)
            .json({ message: "Course enrollment not found!" });
        }
      }
    }

    const findQuiz = await db.quiz.findFirst({
      where: {
        id: +quizId,
        deleted: false,
      },
    });

    if (!findQuiz) {
      return res.status(400).json({ message: "Quiz is not found!" });
    }

    if (!Array.isArray(answers)) {
      return res.status(400).json({ message: "answers must be an array!" });
    }

    // All active questions of this quiz
    const quizQuestions = await db.question.findMany({
      where: { quizId: findQuiz.id, deleted: false },
      select: { id: true, type: true },
    });

    // Map submitted answers by questionId
    const answersByQuestionId = new Map<number, any>();
    for (const a of answers) {
      answersByQuestionId.set(+a?.questionId, a);
    }

    const isEmpty = (v: unknown) =>
      v === undefined ||
      v === null ||
      (typeof v === "string" && v.trim() === "");

    const unansweredQuestions = quizQuestions.filter((q) => {
      const a = answersByQuestionId.get(q.id);
      if (!a) return true;

      if (q.type === QuestionType.MCQ) return isEmpty(a.optionId);
      if (q.type === QuestionType.SHORT_QUESTION) return isEmpty(a.shortAnswer);

      return false;
    });

    if (unansweredQuestions.length > 0) {
      return res.status(400).json({
        message: "Please answer all questions before submitting.",
        unansweredQuestionIds: unansweredQuestions.map((q) => q.id),
      });
    }

    const verifiedAnswers = [];

    for (const answer of answers) {
      const { questionId, optionId, shortAnswer, startedAt, endedAt } = answer;

      const findQuestion = await db.question.findFirst({
        where: {
          id: +questionId,
          quizId: findQuiz?.id,
          deleted: false,
        },
      });

      if (!findQuestion) {
        return res
          .status(400)
          .json({ message: `Question with ID ${questionId} not found.` });
      }

      if (findQuestion?.type === QuestionType.MCQ) {
        const findOption = await db.option.findFirst({
          where: {
            id: +optionId,
            questionId: findQuestion.id,
            deleted: false,
          },
        });

        if (!findOption) {
          return res
            .status(400)
            .json(
              `Option with ID ${optionId} for question ID ${questionId} not found.`,
            );
        }

        verifiedAnswers.push({
          findQuestionId: findQuestion.id,
          findOptionId: findOption.id,
          questionType: findQuestion?.type,
          questionNumber: findQuestion?.marks,
          isCorrect: findOption?.isCorrect,
          startedAt,
          endedAt,
        });
      }

      if (findQuestion?.type === QuestionType.SHORT_QUESTION) {
        verifiedAnswers.push({
          findQuestionId: findQuestion.id,
          shortAnswer: shortAnswer,
          questionNumber: findQuestion?.marks,
          questionType: findQuestion?.type,
          startedAt,
          endedAt,
        });
      }
    }

    let attemptQuiz: any;
    let status;

    if (findQuiz.type === "MCQS") {
      status = QuizAttemptStage.RESULT_ANNOUNCED;
    } else {
      status = QuizAttemptStage.ATTEMPTED;
    }

    // The attempt the page sent must exist and belong to this quiz and student. If
    // it does not (stale page, attempt replaced), use the student's open attempt
    // for this quiz instead of failing the whole submit, and only when there is
    // none start a fresh one. The old code returned "QuizAttempt is not found!"
    // and the teacher lost the answers, or silently re-pointed the attempt at a
    // different quiz or student.
    let resolvedAttemptId: number | null =
      quizAttemptId && !Number.isNaN(+quizAttemptId) ? +quizAttemptId : null;

    if (resolvedAttemptId) {
      const sent = await db.quizAttempt.findUnique({
        where: { id: resolvedAttemptId },
        select: { id: true, quizId: true, studentId: true },
      });

      if (!sent || sent.quizId !== findQuiz.id || sent.studentId !== findStudent.id) {
        console.warn(
          `[quiz-submit] attempt ${quizAttemptId} ${
            sent ? "does not match" : "not found for"
          } quiz ${findQuiz.id} / student ${findStudent.id}; looking for the open attempt`,
        );
        const open = await db.quizAttempt.findFirst({
          where: {
            quizId: findQuiz.id,
            studentId: findStudent.id,
            status: QuizAttemptStage.ASSIGNED,
            isSkipped: false,
            AnswerAttempts: { none: {} },
          },
          orderBy: { createdAt: "desc" },
          select: { id: true },
        });
        resolvedAttemptId = open?.id ?? null;
      }
    }

    if (resolvedAttemptId) {
      // One submit per attempt. A second submit for the same attempt (double
      // click, retry, two tabs) used to add a second full set of answers, which
      // pushed scores above the quiz total (51 / 30). The lock makes two
      // simultaneous submits take turns, and the answer check turns the second
      // one into a no-op.
      //
      // The lock is a nice-to-have, never a requirement: if the lock service
      // is down or slow the submit carries on without it (the answer check
      // below still stops a repeat), so a quiz can never hang on it.
      //   string    -> lock taken
      //   null      -> someone else is submitting this attempt right now
      //   undefined -> lock service unavailable, continue without a lock
      const submitLockKey = `quiz-submit:${resolvedAttemptId}`;
      const submitLock = await Promise.race([
        acquireLock(submitLockKey).catch(() => undefined),
        new Promise<undefined>((resolve) => {
          setTimeout(() => resolve(undefined), 2500);
        }),
      ]);

      if (submitLock === null) {
        return res.status(409).json({
          message: "This quiz is being submitted. Please wait a moment.",
        });
      }

      try {
        const quizAttempt = await db.quizAttempt.findUnique({
          where: {
            id: resolvedAttemptId,
          },
          select: {
            id: true,
            _count: { select: { AnswerAttempts: true } },
          },
        });

        if (!quizAttempt) {
          return res.status(400).json({ message: "QuizAttempt is not found!" });
        }

        if (quizAttempt._count.AnswerAttempts > 0) {
          return res
            .status(200)
            .json({ message: "Quiz was already submitted." });
        }

        attemptQuiz = await db.quizAttempt.update({
          where: { id: resolvedAttemptId },
          data: {
            Quiz: {
              connect: { id: findQuiz?.id },
            },
            Student: {
              connect: { id: findStudent?.id },
            },
            status,
            startedAt,
            endedAt,
            attemptedAt: moment().toDate(),
            Teacher: {
              connect: { id: findTeacher?.id },
            },
            ...(verifiedAnswers?.length > 0 && {
              AnswerAttempts: {
                create: verifiedAnswers?.map((answer) => {
                  return {
                    startedAt: answer?.startedAt,
                    endedAt: answer?.endedAt,
                    Question: {
                      connect: {
                        id: answer?.findQuestionId,
                      },
                    },
                    ...(answer?.questionType === QuestionType.MCQ && {
                      selectedAnswer: {
                        connect: {
                          id: answer?.findOptionId,
                        },
                      },
                    }),
                    ...(answer?.questionType ===
                      QuestionType.SHORT_QUESTION && {
                      answer: answer?.shortAnswer,
                    }),
                    ...(answer?.questionType === QuestionType.MCQ && {
                      obtainedMarks: answer?.isCorrect
                        ? answer?.questionNumber // optional: calculate marks later or via middleware
                        : 0,
                    }),
                  };
                }),
              },
            }),
          },
        });
      } finally {
        if (submitLock) await releaseLock(submitLockKey, submitLock);
      }
    } else {
      attemptQuiz = await db.quizAttempt.create({
        data: {
          Quiz: {
            connect: { id: findQuiz?.id },
          },
          Student: {
            connect: { id: findStudent?.id },
          },
          status,
          attemptedAt: moment().toDate(),
          Teacher: {
            connect: { id: findTeacher?.id },
          },
          ...(verifiedAnswers?.length > 0 && {
            AnswerAttempts: {
              create: verifiedAnswers?.map((answer) => {
                return {
                  Question: {
                    connect: {
                      id: answer?.findQuestionId,
                    },
                  },
                  ...(answer?.questionType === QuestionType.MCQ && {
                    selectedAnswer: {
                      connect: {
                        id: answer?.findOptionId,
                      },
                    },
                  }),
                  ...(answer?.questionType === QuestionType.SHORT_QUESTION && {
                    answer: answer?.shortAnswer,
                  }),
                  ...(answer?.questionType === QuestionType.MCQ && {
                    obtainedMarks: answer?.isCorrect
                      ? answer?.questionNumber // optional: calculate marks later or via middleware
                      : 0,
                  }),
                };
              }),
            },
          }),
        },
      });
    }

    if (
      findQuiz?.type === QuizType.SHORT_QUESTION ||
      findQuiz?.type === QuizType.HYBRID
    ) {
      await db.checkQuizRequest.create({
        data: {
          QuizAttempt: {
            connect: {
              id: attemptQuiz?.id,
            },
          },
          Teacher: {
            connect: {
              id: findTeacher?.id,
            },
          },
        },
      });

      // 🔔 Get ADMIN + HR
      const adminsHr = await db.user.findMany({
        where: {
          deleted: false,
          role: { in: [UserRole.ADMIN, UserRole.HR] },
        },
        select: { id: true },
      });

      // 🔔 Get Teacher User ID
      const teacherUser = await db.user.findFirst({
        where: { Teacher: { id: findTeacher?.id } },
        select: { id: true },
      });

      const notifyUserIds = [
        ...adminsHr?.map((u) => u?.id),
        teacherUser?.id,
      ].filter(Boolean) as number[];

      if (notifyUserIds?.length > 0) {
        generateNotificationForUser({ userIds: notifyUserIds });
      }
    }

    return res.status(200).json({ message: "Quiz submitted successfully." });
  } catch (err) {
    console.log(err);
    return res.status(500).json({ message: "Internal server error" });
  }
};

const getQuizAttemptById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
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
    if (!id) {
      return res.status(400).json({ message: "quizAttemptId is required!" });
    }
    // A teacher may open the attempt if they are part of it (see
    // teacherCanAccessQuizAttempt), not only when they are the one saved on it.
    const teacherAllowed =
      user?.role === UserRole.TEACHER
        ? await teacherCanAccessQuizAttempt({
            quizAttemptId: +id,
            teacherId: user?.Teacher?.id,
            userId: user?.id,
          })
        : true;

    const quizAttempt = await db.quizAttempt.findUnique({
      where: {
        id: +id,
      },
      include: {
        Student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            User: {
              select: {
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
            User: {
              select: {
                ReceivedRatings: {
                  where: { deleted: false, status: "APPROVED" },
                  select: {
                    id: true,
                    RatingAnswers: {
                      select: {
                        id: true,
                        value: true,
                      },
                    },
                  },
                },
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
        AnswerAttempts: {
          orderBy: { startedAt: "asc" },
          select: {
            id: true,
            answer: true,
            questionId: true,
            obtainedMarks: true,
            startedAt: true,
            endedAt: true,
            Question: {
              select: {
                id: true,
                title: true,
                Image: { select: { id: true, url: true } },
                Options: {
                  include: { Image: { select: { id: true, url: true } } },
                },
                type: true,
                marks: true,
              },
            },
            selectedAnswerId: true,
            selectedAnswer: {
              select: {
                id: true,
                title: true,
                sequence: true,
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

    if (!quizAttempt) {
      console.warn(`[quiz-attempt] attempt ${id} does not exist`);
      return res.status(400).json({ message: "Quiz attempt not found." });
    }

    if (!teacherAllowed) {
      console.warn(
        `[quiz-attempt] teacher ${user?.Teacher?.id} is not part of attempt ${id}`,
      );
      return res.status(403).json({ message: "Quiz attempt not found." });
    }

    return res.status(200).json({ data: quizAttempt });
  } catch (error) {
    console.log("Error fetching quiz attempt by ID:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

const updateQuizAttemptById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { quizMarks } = req.body;
    if (!id) {
      return res.status(400).json({ message: "quizAttemptId is required!" });
    }
    const quizAttempt = await db.quizAttempt.findUnique({
      where: { id: +id },
    });

    // Marking only applies to an attempt that was submitted and not yet marked.
    // Anything else used to be reported as "Quiz attempt not found.", which is what
    // a teacher saw when they marked twice (double click, second tab, stale page),
    // so say what actually happened.
    if (!quizAttempt) {
      console.warn(`[quiz-mark] attempt ${id} does not exist`);
      return res.status(400).json({ message: "Quiz attempt not found." });
    }

    if (quizAttempt.status === QuizAttemptStage.RESULT_ANNOUNCED) {
      return res
        .status(200)
        .json({ message: "Marks were already submitted for this quiz." });
    }

    if (
      quizAttempt.status !== QuizAttemptStage.ATTEMPTED &&
      quizAttempt.status !== QuizAttemptStage.UNDER_REVIEW
    ) {
      return res.status(400).json({
        message: "This quiz has not been submitted yet, so it cannot be marked.",
      });
    }

    const updateQuizAttempt = db.quizAttempt.update({
      where: { id: +id },
      data: {
        status: QuizAttemptStage.RESULT_ANNOUNCED,
      },
    });

    const process = [];
    for (const marks of quizMarks) {
      const { answerAttemptId, obtainedMarks } = marks;
      const requiredFields = ["answerAttemptId", "obtainedMarks"];

      const missingFields = validateRequiredFields(
        { answerAttemptId, obtainedMarks },
        requiredFields,
      );

      if (missingFields?.length > 0) {
        return res.status(400).json({
          message: "These fields are required!",
          missingFields,
        });
      }

      const answerAttempt = await db.answerAttempt.findUnique({
        where: { id: +answerAttemptId },
      });

      if (!answerAttempt) {
        return res.status(400).json({ message: "Answer attempt not found!" });
      }
      const updateAnswer = db.answerAttempt.update({
        where: { id: +answerAttemptId },
        data: {
          obtainedMarks,
        },
      });
      process.push(updateAnswer);
    }
    const lastUpdatingQury = [...process, updateQuizAttempt];
    await db.$transaction(lastUpdatingQury);
    return res.status(200).json({ message: "Marks updated successfull!" });
  } catch (error) {
    console.log("Error while marking quiz:", error);
    return res.status(500).json({ message: "Internal Server Error!", error });
  }
};

export { quizAttempt, getQuizAttemptById, updateQuizAttemptById };
