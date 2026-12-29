import { Request, Response } from 'express';
import db from '../../db';

const createSessionNote = async (req: Request, res: Response) => {
  try {
    const { title, description, tag, lessonAttemptId } = req.body;

    if (!title || !description || !tag || !lessonAttemptId) {
      return res.status(400).json({
        message: 'title, description, tag and lessonAttemptId are required.',
      });
    }
    await db.sessionNote.create({
      data: {
        title,
        description,
        tag,
        LessonAttempt: { connect: { id: +lessonAttemptId } },
      },
    });

    return res
      .status(201)
      .json({ message: 'SessionNote created successfully.' });
  } catch (error) {
    console.error('createSessionNote error:', error);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
};

const editSessionNote = async (req: Request, res: Response) => {
  try {
    const idParam = req.params.id;
    if (typeof idParam !== "string")
      return res.status(400).json({ message: 'Invalid id parameter.' });

    const id = parseInt(idParam, 10);
    if (Number.isNaN(id))
      return res.status(400).json({ message: 'Invalid id parameter.' });

    const { title, description, tag } = req.body;

    if (!title || !description || !tag) {
      return res
        .status(400)
        .json({ message: 'title, description and tag are required.' });
    }

    const existing = await db.sessionNote.findUnique({
      where: { id, deleted: false },
    });
    if (!existing)
      return res.status(404).json({ message: 'SessionNote not found.' });

    await db.sessionNote.update({
      where: { id },
      data: {
        title,
        description,
        tag,
      },
    });

    return res
      .status(200)
      .json({ message: 'SessionNote updated successfully.' });
  } catch (error) {
    console.error('editSessionNote error:', error);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
};

const getSessionNotes = async (req: Request, res: Response) => {
  try {
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 10;

    const lessonAttemptId = Number(req.query.lessonAttemptId);
    if (Number.isNaN(lessonAttemptId)) {
      return res
        .status(400)
        .json({
          message:
            'lessonAttemptId query parameter is required and must be a number.',
        });
    }

    const count = await db.sessionNote.count({
      where: {
        deleted: false,
        lessonAttemptId,
      },
    });
    const sessionNotes = await db.sessionNote.findMany({
      where: {
        deleted: false,
        lessonAttemptId,
      },
      select: {
        id: true,
        title: true,
        description: true,
        tag: true,
        createdAt: true,
      },
      skip,
      take,
    });

    return res.status(200).json({
      sessionNotes,
      count,
      nextFrom: count >= take + skip ? take + skip : false,
    });
  } catch (error) {
    console.error('getSessionNotes error:', error);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
};

const getSessionNoteById = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) {
      return res.status(400).json({ message: 'Invalid id parameter.' });
    }

    const sessionNote = await db.sessionNote.findUnique({
      where: { id, deleted: false },
      select: {
        id: true,
        title: true,
        description: true,
        tag: true,
      },
    });

    if (!sessionNote)
      return res.status(404).json({ message: 'SessionNote not found.' });

    return res.status(200).json({ sessionNote });
  } catch (error) {
    console.error('getSessionNoteById error:', error);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
};
const deleteSessionNote = async (req: Request, res: Response) => {
  try {
    if (!req.params.noteId) {
      return res.status(400).json({ message: 'noteId parameter is required!' });
    }
    const noteId = Number(req.params.noteId);
    if (Number.isNaN(noteId)) {
      return res.status(400).json({ message: 'Invalid noteId parameter!' });
    }

    const isSessionNote = await db.sessionNote.findUnique({
      where: { id:noteId,deleted:false },
    });

    if (!isSessionNote) {
      return res.status(404).json({ message: 'Session Note not found!' });
    }

    await db.sessionNote.update({
      where: { id:noteId },
      data: { deleted: true },
    });

    return res.status(200).json({ message: 'Session Note deleted successfully!' });
  } catch (error) {
    console.error('deleteSessionNote error:', error);
    return res.status(500).json({ message: 'Internal Server Error!' });
  }
};

export {
  createSessionNote,
  editSessionNote,
  getSessionNotes,
  getSessionNoteById,
  deleteSessionNote
};
