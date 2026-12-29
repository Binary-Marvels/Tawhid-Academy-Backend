import { Request, Response } from "express";
import db from "../../db";
import { UserRole } from "@prisma/client";
import { removeFiles } from "../../utils/file/file.utils";

const addBook = async (req: Request, res: Response) => {
  try {
    const { title, description, totalPages } = req.body;
    const userId = (req as any).userId;

    const files = req?.files as {
      image?: Express.Multer.File[];
      file?: Express.Multer.File[];
    };

    if (!files?.image || !files?.file) {
      return res.status(400).json({ message: "Image and file are required!" });
    }

    const imageFile = files?.image[0];
    const bookFile = files?.file[0];

    const book = await db.book.create({
      data: {
        title,
        description,
        CreatedBy: { connect: { id: userId } },
        totalPages: totalPages ? Number(totalPages) : null,
        Image: {
          create: { url: imageFile?.path, mimeType: imageFile.mimetype },
        },
        File: {
          create: { url: bookFile?.path, mimeType: bookFile?.mimetype },
        },
        userId: (req as any).user?.id,
      },
    });

    return res.status(200).json({
      message: "Book created successfully!",
      data: book,
    });
  } catch (error) {
    console.log("Error creating book:", error);
    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};

const getAllBooks = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;

    const user = await db.user.findUnique({
      where: { id: userId, deleted: false },
      select: { role: true },
    });

    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const search = req.query.search as string;

    const where: any = {};

    if (search) {
      where.title = {
        contains: search,
        mode: "insensitive",
      };
    }

    const books = await db.book.findMany({
      where,
      skip,
      take,
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        title: true,
        description: true,
        totalPages: true,
        Image: { select: { id: true, mimeType: true, url: true } },
        File: { select: { id: true, mimeType: true, url: true } },

        ...(user?.role === UserRole.STUDENT && {
          StudentBooks: {
            where: {
              Student: { userId: userId },
            },
            select: {
              isSaved: true,
              isCurrent: true,
              isCompleted: true,
              lastReadPage: true,
            },
          },
        }),
      },
    });

    let formattedBooks: any = books;

    if (user?.role === UserRole.STUDENT) {
      formattedBooks = books?.map((book: any) => {
        const studentBook = book.StudentBooks?.[0];

        return {
          id: book.id,
          title: book.title,
          description: book.description,
          totalPages: book.totalPages,
          Image: book?.Image,
          File: book?.File,
          isSaved: studentBook?.isSaved || false,
          isCurrent: studentBook?.isCurrent || false,
          isCompleted: studentBook?.isCompleted || false,
          lastReadPage: studentBook?.lastReadPage || 0,
        };
      });
    }

    const count = await db.book.count({ where });

    return res.status(200).json({
      data: formattedBooks,
      count,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.error("Get Books Error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

const getPopularAllBooks = async (req: Request, res: Response) => {
  try {
    const take = 5;

    const books: any = await db.$queryRawUnsafe(`
  SELECT
    b.*,
    sb."completedCount"::int as "completedCount",

    json_build_object(
      'id', img.id,
      'url', img.url,
      'mimeType', img."mimeType"
    ) as "Image",

    json_build_object(
      'id', f.id,
      'url', f.url,
      'mimeType', f."mimeType"
    ) as "File"

  FROM "Book" b

  INNER JOIN (
    SELECT
      "bookId",
      COUNT(*)::int as "completedCount"
    FROM "StudentBook"
    WHERE "isCompleted" = true
    GROUP BY "bookId"
  ) sb ON sb."bookId" = b.id

  LEFT JOIN "File" img
    ON img.id = b."imageId"

  LEFT JOIN "File" f
    ON f.id = b."fileId"

  WHERE b.deleted = false
  ORDER BY sb."completedCount" DESC
  LIMIT ${take}
`);

    const totalBooks: any = await db.$queryRaw`
      SELECT COUNT(*)::int as "count"
      FROM "Book" b
      WHERE b.deleted = false
      AND EXISTS (
        SELECT 1
        FROM "StudentBook" sb
        WHERE sb."bookId" = b.id
        AND sb."isCompleted" = true
      )
    `;

    const count = totalBooks[0]?.count || 0;

    return res.status(200).json({
      data: books,
      count,
    });
  } catch (error) {
    console.error("Get Books Error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

const getStudentBooks = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;

    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;
    const search = req.query.search as string;

    const isCurrent = req.query.isCurrent === "true";
    const isSaved = req.query.isSaved === "true";

    const where: any = {
      Student: {
        userId: userId,
      },
    };

    if (isCurrent) {
      where.OR = [{ isCurrent: true }, { isCompleted: true }];
    }

    if (isSaved) {
      where.isSaved = true;
    }

    if (search) {
      where.Book = {
        title: {
          contains: search,
          mode: "insensitive",
        },
      };
    }

    const studentBooks = await db.studentBook.findMany({
      where,
      skip,
      take,
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        isCurrent: true,
        isSaved: true,
        lastReadPage: true,
        isCompleted: true,
        Book: {
          select: {
            id: true,
            title: true,
            description: true,
            totalPages: true,
            Image: { select: { id: true, mimeType: true, url: true } },
            File: { select: { id: true, mimeType: true, url: true } },
          },
        },
      },
    });

    const count = await db.studentBook.count({ where });

    return res.status(200).json({
      data: studentBooks,
      count,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.error("Get Student Books Error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

const getBookById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const book = await db.book.findUnique({
      where: { id: +id, deleted: false },
      select: {
        id: true,
        title: true,
        description: true,
        totalPages: true,
        Image: { select: { id: true, mimeType: true, url: true } },
        File: { select: { id: true, mimeType: true, url: true } },
      },
    });

    if (!book) {
      return res.status(404).json({
        message: "Book not found",
      });
    }

    return res.status(200).json({
      data: book,
    });
  } catch (error) {
    console.error("Get Book Error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

const updateBook = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { title, description, totalPages } = req.body;

    const files = req.files as {
      image?: Express.Multer.File[];
      file?: Express.Multer.File[];
    };

    const book = await db.book.findUnique({
      where: { id: +id },
      include: {
        Image: true,
        File: true,
      },
    });

    if (!book) {
      return res.status(404).json({
        message: "Book not found",
      });
    }

    const imageFile = files?.image?.[0];
    const bookFile = files?.file?.[0];

    if (imageFile) {
      removeFiles(book?.Image);
    }

    if (book?.File) {
      removeFiles(book?.File);
    }

    await db.book.update({
      where: { id: +id },
      data: {
        ...(title && { title }),
        ...(description && { description }),
        totalPages: totalPages ? Number(totalPages) : undefined,
        Image: imageFile
          ? {
              update: {
                url: imageFile?.path,
                mimeType: imageFile?.mimetype,
              },
            }
          : undefined,
        File: bookFile
          ? {
              update: {
                url: bookFile?.path,
                mimeType: bookFile?.mimetype,
              },
            }
          : undefined,
      },
    });

    return res.status(200).json({
      message: "Book updated successfully",
    });
  } catch (error) {
    console.log("Update Book Error:", error);

    return res.status(500).json({
      message: "Internal Server Error",
    });
  }
};

const deleteBook = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const book = await db.book.findUnique({
      where: { id: +id, deleted: false },
      select: {
        id: true,
        StudentBooks: { select: { id: true } },
      },
    });

    if (!book) {
      return res.status(404).json({
        message: "Book not found",
      });
    }

    if (book.StudentBooks && book.StudentBooks.length > 0) {
      return res.status(400).json({
        message:
          "This book is being read by some students and cannot be deleted.",
      });
    }

    await db.book.update({
      where: { id: +id, deleted: false },
      data: {
        deleted: true,
      },
    });

    return res.status(200).json({
      message: "Book deleted successfully",
    });
  } catch (error) {
    console.log("Delete Book Error:", error);

    return res.status(500).json({
      message: "Internal Server Error",
    });
  }
};

const saveBook = async (req: Request, res: Response) => {
  try {
    const { bookId } = req.params;
    const userId = (req as any).userId;

    if (!bookId) {
      return res.status(400).json({
        message: "Book id is required!",
      });
    }

    const alreadySaved = await db.studentBook.findFirst({
      where: {
        Student: { userId: userId },
        bookId: +bookId,
      },
    });

    if (alreadySaved && alreadySaved?.isSaved) {
      return res.status(400).json({
        message: "Book already saved!",
      });
    } else if (alreadySaved && alreadySaved?.isSaved == false) {
      await db.studentBook.update({
        where: { id: alreadySaved?.id },
        data: {
          isSaved: true,
        },
      });
    } else {
      await db.studentBook.create({
        data: {
          Student: { connect: { userId: userId } },
          Book: { connect: { id: +bookId } },
          isSaved: true,
        },
      });
    }

    return res.status(200).json({
      message: "Book saved successfully!",
    });
  } catch (error) {
    console.log("Error saving book:", error);
    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};

const unSaveBook = async (req: Request, res: Response) => {
  try {
    const { bookId } = req.params;
    const userId = (req as any).userId;

    if (!bookId) {
      return res.status(400).json({
        message: "Book id is required!",
      });
    }

    const savedBook = await db.studentBook.findFirst({
      where: {
        Student: { userId: userId },
        bookId: +bookId,
      },
    });

    if (!savedBook) {
      return res.status(400).json({
        message: "Book not found in student's books!",
      });
    }
    if ((savedBook.isCompleted || savedBook.isCurrent) && savedBook.isSaved) {
      await db.studentBook.update({
        where: { id: savedBook?.id },
        data: { isSaved: false },
      });
    } else {
      await db.studentBook.delete({
        where: { id: savedBook?.id },
      });
    }
    return res.status(200).json({
      message: "Book removed from saved books successfully!",
    });
  } catch (error) {
    console.log("Error removing saved book:", error);
    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};

const startReadingBook = async (req: Request, res: Response) => {
  try {
    const { bookId } = req.params;
    const userId = (req as any).userId;

    if (!bookId) {
      return res.status(400).json({
        message: "Book id is required!",
      });
    }
    let studentBook = null;
    studentBook = await db.studentBook.findFirst({
      where: {
        Student: { userId: userId },
        bookId: +bookId,
      },
      select: {
        id: true,
        lastReadPage: true,
        isCompleted: true,
        isCurrent: true,
        isSaved: true,
        Book: {
          select: {
            id: true,
            title: true,

            totalPages: true,
            File: { select: { id: true, url: true } },
          },
        },
      },
    });

    if (studentBook) {
      studentBook = await db.studentBook.update({
        where: { id: studentBook?.id },
        data: {
          isCurrent: true,
        },
        select: {
          id: true,
          lastReadPage: true,
          isCompleted: true,
          isCurrent: true,
          isSaved: true,
          Book: {
            select: {
              id: true,
              title: true,

              totalPages: true,
              File: { select: { id: true, url: true } },
            },
          },
        },
      });
    } else {
      studentBook = await db.studentBook.create({
        data: {
          Student: { connect: { userId: userId } },
          Book: { connect: { id: +bookId } },
          isCurrent: true,
        },
        select: {
          id: true,
          lastReadPage: true,
          isCompleted: true,
          isCurrent: true,
          isSaved: true,
          Book: {
            select: {
              id: true,
              title: true,

              totalPages: true,
              File: { select: { id: true, url: true } },
            },
          },
        },
      });
    }

    return res.status(200).json({
      message: "Reading started successfully!",
      file: studentBook?.Book?.File,
      book: studentBook,
      lastReadPage: studentBook?.lastReadPage || 0,
      totalPages: studentBook?.Book.totalPages || 0,
    });
  } catch (error) {
    console.log("Error starting book reading:", error);
    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};

const completeReadingBook = async (req: Request, res: Response) => {
  try {
    const { bookId } = req.params;
    const userId = (req as any).userId;

    if (!bookId) {
      return res.status(400).json({
        message: "Book id is required!",
      });
    }

    const studentBook = await db.studentBook.findFirst({
      where: {
        Student: { userId: userId },
        bookId: +bookId,
      },
    });

    if (!studentBook) {
      return res.status(400).json({
        message: "Reading record not found!",
      });
    }

    await db.studentBook.update({
      where: { id: studentBook?.id },
      data: {
        isCompleted: true,
        isCurrent: false,
        completedAt: new Date(),
      },
    });

    return res.status(200).json({
      message: "Book reading completed successfully!",
    });
  } catch (error) {
    console.log("Error completing book:", error);
    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};

const updateReadingProgress = async (req: Request, res: Response) => {
  try {
    const { bookId } = req.params;
    const { lastPage } = req.body;
    const userId = (req as any).userId;

    if (!bookId || !lastPage) {
      return res.status(400).json({
        message: "BookId and lastPage are required!",
      });
    }

    const studentBook = await db.studentBook.findFirst({
      where: {
        Student: { userId: userId },
        bookId: +bookId,
      },
    });

    if (!studentBook) {
      return res.status(404).json({
        message: "Reading record not found!",
      });
    }

    await db.studentBook.update({
      where: { id: studentBook?.id },
      data: {
        lastReadPage: +lastPage,
      },
    });

    return res.status(200).json({
      message: "Reading progress updated successfully!",
    });
  } catch (error) {
    console.log("Error updating reading progress:", error);
    return res.status(500).json({
      message: "Internal Server Error!",
      error,
    });
  }
};

export {
  addBook,
  getAllBooks,
  getBookById,
  updateBook,
  deleteBook,
  startReadingBook,
  saveBook,
  unSaveBook,
  completeReadingBook,
  updateReadingProgress,
  getStudentBooks,
  getPopularAllBooks,
};
