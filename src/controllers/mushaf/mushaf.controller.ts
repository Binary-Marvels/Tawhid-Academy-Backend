import { Request, Response } from "express";
import { qfGet, QuranApiError } from "../../services/mushaf/mushaf.service";
import db from "../../db";
import { LmsLogAction, LmsLogEntityType, Prisma } from "@prisma/client";
import { createLmsLog } from "../../services/lmsLog.service";

// Students may read only their own mushaf data (progress, bookmarks); staff may read any.
// Returns true when the requester may see this student's / enrollment's data.
const canReadStudentMushaf = async (
  req: Request,
  { studentId, enrollmentId }: { studentId?: number; enrollmentId?: number },
) => {
  const userId = Number((req as any).userId);
  const user = await db.user.findFirst({
    where: { id: userId, deleted: false },
    select: { role: true, Student: { select: { id: true } } },
  });
  if (!user) return false;
  if (user.role !== "STUDENT") return true;
  const ownStudentId = user.Student?.id;
  if (!ownStudentId) return false;
  if (studentId !== undefined && studentId !== ownStudentId) return false;
  if (enrollmentId !== undefined) {
    const enrollment = await db.courseEnrollment.findFirst({
      where: { id: enrollmentId, studentId: ownStudentId, deleted: false },
      select: { id: true },
    });
    if (!enrollment) return false;
  }
  return true;
};

const DAY = 24 * 60 * 60 * 1000;
const AUDIO_BASE = "https://verses.quran.com/";
const toAbsolute = (u: string) =>
  u.startsWith("http") ? u : u.startsWith("//") ? `https:${u}` : AUDIO_BASE + u;

interface ApiVerse {
  id: number; // global verse id (1..6236), same ids your Juz/Hizb/Page ranges use
  verse_key: string; // e.g. "1:1"
  page_number?: number;
  juz_number?: number;
  hizb_number?: number;
  translations?: { resource_id: number }[];
  [key: string]: unknown;
}

interface ApiTranslation {
  id: number;
  name: string;
  author_name?: string;
  language_name?: string;
}

const inMapping = (mapping: unknown, verseKey: string) => {
  if (!mapping || typeof mapping !== "object") return true; // nothing to check against
  const [chapterPart, versePart] = verseKey.split(":");
  const range = (mapping as Record<string, unknown>)[chapterPart];
  if (typeof range !== "string") return false;
  const [from, to] = range.split("-").map(Number);
  const verse = Number(versePart);
  return verse >= from && verse <= (to ?? from);
};

const getMushaf = async (_req: Request, res: Response) => {
  try {
    const mushaf = await db.mushaf.findMany({
      where: {
        deleted: false,
      },
      select: {
        id: true,
        title: true,
      },
    });
    res.status(200).json({ mushaf });
  } catch (err) {
    console.error("Error getting Mushaf", err);
    res.status(500).json({
      message: "Error getting Mushaf",
      upstream: err instanceof QuranApiError ? err.status : undefined,
    });
  }
};

// ---------------------------------------------------------------- Chapters
// each surah's english meaning ("The Opener"), as quran.com shows under the name in its
// surah list. Not stored in the db, so it comes from the Quran API (cached for a day);
// the list still loads without it if the API is down
const getChapterTranslatedNames = async (): Promise<Map<number, string>> => {
  try {
    const data = await qfGet<{
      chapters?: { id: number; translated_name?: { name?: string } }[];
    }>("/chapters", { language: "en" }, DAY);
    return new Map(
      (data.chapters ?? [])
        .filter((chapter) => chapter.translated_name?.name)
        .map((chapter) => [chapter.id, chapter.translated_name!.name!]),
    );
  } catch (err) {
    console.error("Quran API error (chapter translated names):", err);
    return new Map();
  }
};

const getChapters = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const search =
      typeof req.query.search === "string"
        ? req.query.search.trim()
        : undefined;

    const student = await db.student.findUnique({
      where: {
        userId,
        deleted: false,
      },
    });

    const chapters = await db.chapter.findMany({
      where: {
        deleted: false,
        ...(student && {
          VerseAttempt: {
            some: {
              deleted: false,
              CourseEnrollment: { studentId: student.id, deleted: false },
            },
          },
        }),
        ...(search
          ? {
              OR: [
                { nameSimple: { contains: search, mode: "insensitive" } },
                { nameComplex: { contains: search, mode: "insensitive" } },
                { nameArabic: { contains: search } },
              ],
            }
          : {}),
      },
      orderBy: { id: "asc" },
      select: {
        id: true,
        bismillahPre: true,
        revelationPlace: true,
        revelationOrder: true,
        resourceId: true,
        language: true,
        nameArabic: true,
        nameComplex: true,
        nameSimple: true,
        versesCount: true,
        verseMapping: true,
      },
    });
    const translatedNames = await getChapterTranslatedNames();
    res.status(200).json({
      chapters: chapters.map((chapter) => ({
        ...chapter,
        translatedName: translatedNames.get(chapter.id) ?? null,
      })),
    });
  } catch (err) {
    console.error("Quran API error (chapters):", err);
    res.status(500).json({
      message: "Failed to fetch chapters",
      upstream: err instanceof QuranApiError ? err.status : undefined,
    });
  }
};

// ------------------------------------------------------------------- Juzs
const getJuzs = async (_req: Request, res: Response) => {
  try {
    const juzs = await db.juz.findMany({
      where: {
        deleted: false,
      },
      orderBy: { juzNumber: "asc" },
      select: {
        id: true,
        firstVerseId: true,
        lastVerseId: true,
        Hizbs: true,
        juzNumber: true,
        verseMapping: true,
        versesCount: true,
      },
    });
    res.status(200).json({ juzs });
  } catch (err) {
    console.error("Quran API error (juzs):", err);
    res.status(500).json({
      message: "Failed to fetch juzs",
      upstream: err instanceof QuranApiError ? err.status : undefined,
    });
  }
};

// ------------------------------------------------------------------ Pages
const getPages = async (req: Request, res: Response) => {
  try {
    const skip = Number(req.query.skip) || 0;
    const take = Number(req.query.take) || 50;
    const count = await db.mushafPage.count({
      where: {
        deleted: false,
      },
    });
    const pages = await db.mushafPage.findMany({
      where: {
        deleted: false,
      },
      skip,
      take,
      orderBy: { pageNumber: "asc" },
      select: {
        id: true,
        firstVerseId: true,
        lastVerseId: true,
        pageNumber: true,
        verseMapping: true,
        versesCount: true,
      },
    });
    res.status(200).json({
      pages,
      count,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (err) {
    console.error("Quran API error (pages):", err);
    res.status(500).json({
      message: "Failed to fetch pages",
      upstream: err instanceof QuranApiError ? err.status : undefined,
    });
  }
};

// ------------------------------------------------------------------ Verses
const getVerses = async (req: Request, res: Response) => {
  // ---- 1. Validate: exactly one of chapterId / juzId / pageId
  const toNum = (v: unknown) => (v === undefined ? undefined : Number(v));
  const chapterId = toNum(req.query.chapterId);
  const juzId = toNum(req.query.juzId);
  const pageId = toNum(req.query.pageId);

  if ([chapterId, juzId, pageId].filter((v) => v !== undefined).length !== 1) {
    return res
      .status(400)
      .json({ message: "Provide exactly one of chapterId, juzId or pageId" });
  }

  const target =
    chapterId !== undefined
      ? { kind: "chapter" as const, id: chapterId, max: 114 }
      : juzId !== undefined
        ? { kind: "juz" as const, id: juzId, max: 30 }
        : { kind: "page" as const, id: pageId as number, max: 604 };

  if (!Number.isInteger(target.id) || target.id < 1 || target.id > target.max) {
    return res.status(400).json({
      message: `${target.kind}Id must be between 1 and ${target.max}`,
    });
  }

  // ---- 2. Sanitize query values before forwarding them upstream
  const idList = (v: unknown) =>
    typeof v === "string" && /^\d+(,\d+)*$/.test(v) ? v : undefined;
  const language =
    typeof req.query.language === "string" &&
    /^[a-z]{2}$/.test(req.query.language)
      ? req.query.language
      : "english";
  // translation language, e.g. "english", "urdu"
  const languageName =
    typeof req.query.languageName === "string" &&
    /^[a-z ]{2,30}$/i.test(req.query.languageName)
      ? req.query.languageName.toLowerCase()
      : undefined;
  // translator ids, e.g. "131" or "131,97"
  const requestedIds = [
    ...new Set(
      (idList(req.query.translations) ?? "")
        .split(",")
        .filter(Boolean)
        .map(Number),
    ),
  ];
  if (requestedIds.length > 5) {
    return res
      .status(400)
      .json({ message: "You can request at most 5 translations at a time" });
  }
  const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
  const perPage = Math.min(
    50,
    Math.max(
      1,
      Math.floor(Number(req.query.per_page)) ||
        (target.kind === "page" ? 50 : 10),
    ),
  );

  try {
    // ---- 3. Which layout do we serve? (the one you seeded)
    const mushaf = await db.mushaf.findFirst({
      where: { deleted: false },
      orderBy: { id: "asc" },
      select: { id: true, sourceMushafId: true },
    });

    // ---- 4. Work out which translators to use (list cached for a day)
    const translationList = await qfGet<{ translations: ApiTranslation[] }>(
      "/resources/translations",
      { language },
      DAY,
    );

    console.log({ translationList });

    const available = new Map(
      translationList.translations.map((t) => [t.id, t]),
    );

    // console.log({ available });

    let translationIds: number[];
    if (requestedIds.length > 0) {
      const unknown = requestedIds.filter((id) => !available.has(id));
      if (unknown.length > 0) {
        return res.status(400).json({
          message: `Unknown translation id(s): ${unknown.join(", ")}`,
        });
      }
      if (languageName) {
        const wrongLanguage = requestedIds.filter(
          (id) =>
            available.get(id)?.language_name?.toLowerCase() !== languageName,
        );
        if (wrongLanguage.length > 0) {
          return res.status(400).json({
            message: `Translation id(s) ${wrongLanguage.join(", ")} are not in language "${languageName}"`,
          });
        }
      }
      translationIds = requestedIds;
    } else if (languageName) {
      const firstMatch = translationList.translations
        .filter((t) => t.language_name?.toLowerCase() === languageName)
        .sort((a, b) => a.id - b.id)[0];
      if (!firstMatch) {
        return res.status(400).json({
          message: `No translations found for language "${languageName}"`,
        });
      }
      translationIds = [firstMatch.id];
    } else {
      translationIds = [84]; // Mufti Taqi Usmani
    }

    const selected = translationIds.map((id) => {
      const t = available.get(id);
      return {
        id,
        name: t?.name ?? null,
        authorName: t?.author_name ?? null,
        languageName: t?.language_name ?? null,
      };
    });

    // console.log({ selected });

    // ---- 5. Header data from your DB + verses from the API, in parallel
    const contextQuery =
      target.kind === "chapter"
        ? db.chapter.findFirst({
            where: { id: target.id, deleted: false },
            select: {
              id: true,
              nameSimple: true,
              nameArabic: true,
              nameComplex: true,
              revelationPlace: true,
              revelationOrder: true,
              bismillahPre: true,
              versesCount: true,
            },
          })
        : target.kind === "juz"
          ? db.juz.findFirst({
              where: { id: target.id, deleted: false },
              select: {
                id: true,
                juzNumber: true,
                versesCount: true,
                firstVerseId: true,
                lastVerseId: true,
                verseMapping: true,
              },
            })
          : mushaf
            ? db.mushafPage.findFirst({
                where: {
                  mushafId: mushaf.id,
                  pageNumber: target.id,
                  deleted: false,
                },
                select: {
                  id: true,
                  pageNumber: true,
                  versesCount: true,
                  firstVerseId: true,
                  lastVerseId: true,
                  verseMapping: true,
                },
              })
            : Promise.resolve(null);

    const [verseData, context] = await Promise.all([
      qfGet<{ verses: ApiVerse[]; pagination: unknown }>(
        `/verses/by_${target.kind}/${target.id}`,
        {
          mushaf: mushaf?.sourceMushafId ?? undefined,
          words: true,
          fields:
            "text_uthmani,text_uthmani_simple,text_uthmani_tajweed,text_imlaei,text_imlaei_simple,text_indopak,text_qpc_hafs,code_v1,code_v2,v1_page,v2_page,image_url,image_width,verse_key",
          word_fields:
            "verse_key,location,page_number,line_number,text_uthmani,text_indopak,text_indopak_nastaleeq,text_imlaei,qpc_uthmani_hafs,code_v1,code_v2,v1_page,v2_page",
          translations: translationIds.join(","),
          tafsirs: idList(req.query.tafsirs),
          audio: idList(req.query.audio),
          language,
          page,
          per_page: perPage,
        },
      ),
      contextQuery,
    ]);

    if (!context) {
      return res.status(404).json({
        message: `${target.kind} ${target.id} not found. Has the Quran data been seeded?`,
      });
    }

    const verses = verseData.verses ?? [];
    if (verses.length === 0) {
      return res.json({
        context: { type: target.kind, [target.kind]: context },
        selectedTranslations: selected,
        start: null,
        verses: [],
        pagination: verseData.pagination,
      });
    }

    // ---- 6. Look up page / juz / hizb / chapter for the verses on this page
    const ids = verses.map((v) => v.id);
    const minId = Math.min(...ids);
    const maxId = Math.max(...ids);
    const chapterIds = [
      ...new Set(verses.map((v) => Number(v.verse_key.split(":")[0]))),
    ];
    const overlaps = {
      firstVerseId: { lte: maxId },
      lastVerseId: { gte: minId },
    };

    const [pages, juzs, hizbs, chapters] = await Promise.all([
      mushaf
        ? db.mushafPage.findMany({
            where: { mushafId: mushaf.id, deleted: false, ...overlaps },
            select: {
              id: true,
              pageNumber: true,
              firstVerseId: true,
              lastVerseId: true,
            },
          })
        : Promise.resolve([]),
      db.juz.findMany({
        where: { deleted: false, ...overlaps },
        select: { juzNumber: true, firstVerseId: true, lastVerseId: true },
      }),
      db.hizb.findMany({
        where: { deleted: false, ...overlaps },
        select: { hizbNumber: true, firstVerseId: true, lastVerseId: true },
      }),
      db.chapter.findMany({
        where: { id: { in: chapterIds }, deleted: false },
        select: {
          id: true,
          nameSimple: true,
          nameArabic: true,
          nameComplex: true,
        },
      }),
    ]);

    const inRange = (
      r: { firstVerseId: number; lastVerseId: number },
      id: number,
    ) => r.firstVerseId <= id && id <= r.lastVerseId;
    const chapterById = new Map(chapters.map((c) => [c.id, c]));

    // ---- 7. Enrich every verse
    const enriched = verses.map((v) => {
      const page = pages.find((p) => inRange(p, v.id));
      return {
        ...v,
        pageId: page?.id ?? null,
        pageNumber:
          pages.find((p) => inRange(p, v.id))?.pageNumber ??
          v.page_number ??
          null,
        juzNumber:
          juzs.find((j) => inRange(j, v.id))?.juzNumber ?? v.juz_number ?? null,
        hizbNumber:
          hizbs.find((h) => inRange(h, v.id))?.hizbNumber ??
          v.hizb_number ??
          null,
        chapter: chapterById.get(Number(v.verse_key.split(":")[0])) ?? null,
        translations: (v.translations ?? []).map((t) => {
          const info = available.get(t.resource_id);
          return {
            ...t,
            resource_name: info?.name ?? null,
            author_name: info?.author_name ?? null,
            language_name: info?.language_name ?? null,
          };
        }),
      };
    });

    const first = enriched[0];
    res.json({
      context: { type: target.kind, [target.kind]: context },
      selectedTranslations: selected,
      start: {
        verseKey: first.verse_key,
        pageNumber: first.pageNumber,
        juzNumber: first.juzNumber,
        hizbNumber: first.hizbNumber,
      },
      verses: enriched,
      pagination: verseData.pagination,
    });
  } catch (err) {
    console.error("Verses error:", err);
    res.status(502).json({
      message: "Failed to fetch verses",
      upstream: err instanceof QuranApiError ? err.status : undefined,
    });
  }
};

const getStudentProgress = async (req: Request, res: Response) => {
  try {
    const studentId = req?.params?.studentId;

    if (!studentId) {
      return res.status(403).json({ message: "Student ID is required!" });
    }
    if (!(await canReadStudentMushaf(req, { studentId: +studentId }))) {
      return res.status(403).json({ message: "Access denied!" });
    }

    const student = await db.student.findUnique({
      where: {
        id: +studentId,
        deleted: false,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
      },
    });

    if (!student) {
      return res.status(403).json({ message: "Student not found!" });
    }

    const mushaf = await db.mushaf.findFirst({
      where: {
        deleted: false,
      },
      select: {
        id: true,
        title: true,
      },
    });

    if (!mushaf) {
      return res.status(403).json({ message: "Mushaf not found!" });
    }

    const enrollment = await db.courseEnrollment.findFirst({
      where: {
        studentId: +studentId,
        mushafId: mushaf?.id,
        deleted: false,
      },
      select: {
        id: true,
        // removed bookmarks are soft deleted: count only the live ones
        BookMarkedVerses: { where: { deleted: false }, select: { id: true } },
        MushafProgress: {
          select: {
            id: true,
            CompletedVerses: true,
            CompletedChapters: true,
            _count: {
              select: { CompletedChapters: true },
            },
          },
        },
      },
    });

    if (!enrollment) {
      return res.status(403).json({ message: "Enrollment not found!" });
    }

    const totalVerses = 6236; // Total verses in quran
    // no MushafProgress yet (nothing read) means 0, not undefined
    const completedVerses =
      enrollment?.MushafProgress?.CompletedVerses?.length ?? 0;
    const verseProgress = completedVerses
      ? (completedVerses / totalVerses) * 100
      : 0;

    const bookMarkedVerses = enrollment?.BookMarkedVerses?.length ?? 0;
    const completedChapters =
      enrollment?.MushafProgress?._count?.CompletedChapters ?? 0;

    // ── Recent progress: one entry per surah, most recently read first ──
    let recentProgress: {
      chapterId: number;
      name: string;
      nameArabic: string;
      completedAyahs: number;
      totalAyahs: number;
      progress: number;
      lastReadAt: Date;
    }[] = [];

    if (enrollment) {
      const attempts = await db.verseAttempt.findMany({
        where: {
          courseEnrollmentId: enrollment.id,
          deleted: false,
          chapterId: { not: null },
        },
        orderBy: { completedAt: "desc" },
        select: { chapterId: true, VerseKey: true, completedAt: true },
      });

      const byChapter = new Map<
        number,
        { verseKeys: Set<string>; lastReadAt: Date }
      >();

      for (const attempt of attempts) {
        const entry = byChapter.get(attempt.chapterId!);
        if (!entry) {
          byChapter.set(attempt.chapterId!, {
            verseKeys: new Set([attempt.VerseKey]),
            lastReadAt: attempt.completedAt,
          });
        } else {
          entry.verseKeys.add(attempt.VerseKey);
        }
      }

      const recentChapterIds = [...byChapter.keys()].slice(0, 6);

      const chapters = recentChapterIds.length
        ? await db.chapter.findMany({
            where: { id: { in: recentChapterIds }, deleted: false },
            select: {
              id: true,
              nameSimple: true,
              nameArabic: true,
              versesCount: true,
            },
          })
        : [];

      const chapterMap = new Map(chapters.map((c) => [c.id, c]));

      recentProgress = recentChapterIds.flatMap((id) => {
        const chapter = chapterMap.get(id);
        const entry = byChapter.get(id);
        if (!chapter || !entry) return [];

        const completedAyahs = entry.verseKeys.size;
        return [
          {
            chapterId: id,
            name: chapter.nameSimple,
            nameArabic: chapter.nameArabic,
            completedAyahs,
            totalAyahs: chapter.versesCount,
            progress: Number(
              ((completedAyahs / chapter.versesCount) * 100).toFixed(1),
            ),
            lastReadAt: entry.lastReadAt,
          },
        ];
      });
    }

    res.status(200).json({
      // the mushaf enrollment, e.g. for its bookmarks on the student dashboard
      enrollmentId: enrollment.id,
      verseProgress: verseProgress?.toFixed(2),
      completedVerses,
      completedSurahs: completedChapters,
      bookMarkedVerses,
      recentProgress,
    });
  } catch (err) {
    console.error("Error fetching Student Mushaf progress:", err);
    res.status(500).json({
      message: "Error fetching Student Mushaf progress",
    });
  }
};

const getChapterProgress = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const chapterId = Number(req.params.chapterId);
    const studentId = Number(req.query.studentId);

    if (!Number.isInteger(chapterId) || chapterId < 1 || chapterId > 114) {
      return res.status(400).json({ message: "Valid chapter ID is required!" });
    }
    if (!Number.isInteger(studentId) || studentId < 1) {
      return res.status(400).json({ message: "Valid student ID is required!" });
    }
    if (!(await canReadStudentMushaf(req, { studentId }))) {
      return res.status(403).json({ message: "Access denied!" });
    }

    const reqStudent = await db.student.findUnique({
      where: {
        userId,
        deleted: false,
      },
      select: { id: true },
    });
    // Students only see the verses they have completed
    const completedOnly = Boolean(reqStudent);

    // Pagination, same skip / take / nextFrom style as the rest of your API
    const skip = Math.max(0, Number(req.query.skip) || 0);
    const take = Math.min(50, Math.max(1, Number(req.query.take) || 50));

    // Translator for the translation column (default 84, T. Usmani)
    const translationId =
      typeof req.query.translationId === "string" &&
      /^\d+$/.test(req.query.translationId)
        ? req.query.translationId
        : "84";

    const [chapter, student] = await Promise.all([
      db.chapter.findFirst({
        where: { id: chapterId, deleted: false },
        select: {
          id: true,
          nameArabic: true,
          nameSimple: true,
          nameComplex: true,
          versesCount: true,
        },
      }),
      db.student.findFirst({
        where: { id: studentId, deleted: false },
        select: { id: true },
      }),
    ]);

    if (!chapter) {
      return res.status(404).json({ message: "Chapter not found!" });
    }
    if (!student) {
      return res.status(404).json({ message: "Student not found!" });
    }

    // All attempts for this surah (needed for the summary, not just this page)
    const attempts = await db.verseAttempt.findMany({
      where: {
        deleted: false,
        VerseKey: { startsWith: `${chapter.id}:` },
        CourseEnrollment: { studentId },
      },
      orderBy: { completedAt: "asc" },
      select: { VerseKey: true, completedAt: true },
    });

    // First completion date per ayah (ignoring malformed keys)
    const completedMap = new Map<string, Date>();
    for (const attempt of attempts) {
      const verseNumber = Number(attempt.VerseKey.split(":")[1]);
      if (
        !Number.isInteger(verseNumber) ||
        verseNumber < 1 ||
        verseNumber > chapter.versesCount
      ) {
        continue;
      }
      if (!completedMap.has(attempt.VerseKey)) {
        completedMap.set(attempt.VerseKey, attempt.completedAt);
      }
    }

    const completedVerses = completedMap.size;
    const totalVerses = chapter.versesCount;
    const progressPercentage =
      totalVerses > 0
        ? Math.round((completedVerses / totalVerses) * 1000) / 10 // 3/7 -> 42.9
        : 0;

    // ---- Which verse numbers belong in the list, and how many in total
    let verseNumbers: number[];
    let listTotal: number;

    if (completedOnly) {
      const completedNumbers = [...completedMap.keys()]
        .map((key) => Number(key.split(":")[1]))
        .sort((a, b) => a - b);
      listTotal = completedNumbers.length;
      verseNumbers = completedNumbers.slice(skip, skip + take);
    } else {
      listTotal = totalVerses;
      const firstNumber = skip + 1;
      const lastNumber = Math.min(skip + take, totalVerses);
      verseNumbers =
        firstNumber <= lastNumber
          ? Array.from(
              { length: lastNumber - firstNumber + 1 },
              (_, i) => firstNumber + i,
            )
          : [];
    }

    // ---- Arabic text + translation from quran.com for just those verses.
    // quran.com pages are contiguous, so fetch the 50-verse pages that contain
    // the verses we need (usually 1, sometimes 2). If quran.com fails, progress
    // is still returned (text fields are null).
    const textByKey = new Map<
      string,
      {
        arabic: string | null;
        translation: {
          id: number;
          name: string | null;
          text: string;
        } | null;
      }
    >();

    // plain text for a table cell: drop footnotes and any other HTML
    const toPlainText = (html: string) =>
      html
        .replace(/<sup[^>]*>.*?<\/sup>/gi, "")
        .replace(/<[^>]+>/g, "")
        .trim();

    const API_PAGE_SIZE = 50;
    const apiPages = [
      ...new Set(verseNumbers.map((n) => Math.ceil(n / API_PAGE_SIZE))),
    ];

    await Promise.all(
      apiPages.map(async (apiPage) => {
        try {
          const data = await qfGet<{
            verses: {
              verse_key: string;
              text_uthmani?: string;
              translations?: {
                resource_id: number;
                resource_name?: string;
                text: string;
              }[];
            }[];
          }>(
            `/verses/by_chapter/${chapter.id}`,
            {
              words: false,
              fields: "text_uthmani",
              translations: translationId,
              translation_fields: "resource_name",
              page: apiPage,
              per_page: API_PAGE_SIZE,
            },
            DAY,
          );

          for (const v of data.verses ?? []) {
            const t = v.translations?.[0];
            textByKey.set(v.verse_key, {
              arabic: v.text_uthmani ?? null,
              translation: t
                ? {
                    id: t.resource_id,
                    name: t.resource_name ?? null,
                    text: toPlainText(t.text),
                  }
                : null,
            });
          }
        } catch (err) {
          console.error(
            `Failed to fetch verse text from quran.com (page ${apiPage}):`,
            err,
          );
        }
      }),
    );

    const verses = verseNumbers.map((verseNumber) => {
      const verseKey = `${chapter.id}:${verseNumber}`;
      const completedAt = completedMap.get(verseKey) ?? null;
      const text = textByKey.get(verseKey);

      return {
        verseKey,
        verseNumber,
        arabicText: text?.arabic ?? null,
        translation: text?.translation ?? null,
        status: completedAt ? "completed" : "not_started",
        completedAt,
      };
    });

    res.status(200).json({
      chapter: {
        id: chapter.id,
        nameSimple: chapter.nameSimple,
        nameArabic: chapter.nameArabic,
        nameComplex: chapter.nameComplex,
      },
      summary: {
        completedVerses, // 3
        totalVerses, // 7
        progressPercentage, // 42.9
      },
      completedOnly, // true when only completed verses are listed
      verses,
      nextFrom: skip + take < listTotal ? skip + take : false,
    });
  } catch (err) {
    console.error("Error fetching Mushaf Chapter progress:", err);
    res.status(500).json({
      message: "Error fetching Mushaf Chapter progress",
    });
  }
};

const bookmarkVerse = async (req: Request, res: Response) => {
  try {
    const enrollmentId = req.params.enrollmentId
      ? Number(req.params.enrollmentId)
      : null;
    const verseKey = String(req.query.verseKey);
    const chapterId = req.query.chapterId;
    const juzId = req.query.juzId;
    const hizbId = req.query.hizbId;
    const pageId = req.query.pageId;

    if (!enrollmentId) {
      return res.status(400).json({ message: "Invalid enrollment id!" });
    }
    if (!verseKey) {
      return res.status(400).json({ message: "Verse key is required!" });
    }
    if (!chapterId) {
      return res.status(400).json({ message: "Chapter Id is required!" });
    }
    if (!juzId) {
      return res.status(400).json({ message: "Juz Id is required!" });
    }
    if (!hizbId) {
      return res.status(400).json({ message: "Hizb Id is required!" });
    }
    if (!pageId) {
      return res.status(400).json({ message: "Page Id is required!" });
    }

    const enrollment = await db.courseEnrollment.findUnique({
      where: {
        id: +enrollmentId,
        deleted: false,
      },
    });

    if (!enrollment) {
      return res.status(400).json({ message: "Enrollment not found!" });
    }

    const chapter = await db.chapter.findUnique({
      where: {
        id: +chapterId,
        deleted: false,
      },
    });

    if (!chapter) {
      return res.status(400).json({ message: "Chapter not found!" });
    }

    const juz = await db.juz.findUnique({
      where: {
        id: +juzId,
        deleted: false,
      },
    });

    if (!juz) {
      return res.status(400).json({ message: "Juz not found!" });
    }

    const hizb = await db.hizb.findUnique({
      where: {
        id: +hizbId,
        deleted: false,
      },
    });

    if (!hizb) {
      return res.status(400).json({ message: "Hizb not found!" });
    }

    const page = await db.mushafPage.findUnique({
      where: {
        id: String(pageId),
        deleted: false,
      },
    });

    if (!page) {
      return res.status(400).json({ message: "Page not found!" });
    }

    const existingBookmark = await db.bookMarkedVerses.findFirst({
      where: {
        VerseKey: verseKey,
        courseEnrollmentId: enrollment?.id,
        deleted: false,
      },
    });

    if (existingBookmark) {
      return res
        .status(400)
        .json({ message: "This verse is already bookmarked!" });
    }

    const bookMarkedVerse = await db.bookMarkedVerses.create({
      data: {
        VerseKey: verseKey,
        courseEnrollmentId: enrollment?.id,
        chapterId: +chapterId,
        juzId: +juzId,
        hizbId: +hizbId,
        pageId: String(pageId),
      },
    });

    res
      .status(200)
      .json({ message: "Verse Bookmarked successfully!", bookMarkedVerse });
  } catch (err) {
    console.error("Error adding bookmark", err);
    res.status(500).json({
      message: "Error adding bookmark",
      upstream: err instanceof QuranApiError ? err.status : undefined,
    });
  }
};

const deleteBookmarkVerse = async (req: Request, res: Response) => {
  try {
    const bookmarkId = Number(req.params.bookmarkId);
    if (!bookmarkId) {
      return res.status(400).json({ message: "Bookmark Id is required!" });
    }

    const bookmarkVerse = await db.bookMarkedVerses.findFirst({
      where: {
        id: bookmarkId,
        deleted: false,
      },
      select: {
        id: true,
      },
    });

    if (!bookmarkVerse) {
      return res.status(400).json({ message: "Bookmark Not found!" });
    }

    await db.bookMarkedVerses.update({
      where: {
        id: bookmarkVerse?.id,
        deleted: false,
      },
      data: {
        deleted: true,
      },
    });

    res.status(200).json({ message: "Bookmarked removed!" });
  } catch (err) {
    console.error("Error adding bookmark", err);
    res.status(500).json({
      message: "Error adding bookmark",
      upstream: err instanceof QuranApiError ? err.status : undefined,
    });
  }
};

const getBookmarkVerses = async (req: Request, res: Response) => {
  try {
    const enrollmentId = Number(req.params.enrollmentId);
    if (!Number.isInteger(enrollmentId)) {
      return res.status(400).json({ message: "Invalid enrollment id" });
    }
    if (!(await canReadStudentMushaf(req, { enrollmentId }))) {
      return res.status(403).json({ message: "Access denied!" });
    }
    const skip = Number(req?.query?.skip) || 0;
    const take = Number(req?.query?.take) || 50;

    // ---- Translator ids, e.g. "84" or "84,54". Default 84 (T. Usmani): 131
    // (Dr. Mustafa Khattab) is not offered by the Quran API.
    const translations =
      typeof req.query.translations === "string" &&
      /^\d+(,\d+){0,4}$/.test(req.query.translations)
        ? req.query.translations
        : "84";
    // word by word language: "ur" gives urdu word translations, "en" english
    const wordLanguage =
      typeof req.query.language === "string" &&
      /^[a-z]{2}$/.test(req.query.language)
        ? req.query.language
        : "en";

    const where = {
      courseEnrollmentId: enrollmentId,
      deleted: false,
      CourseEnrollment: { deleted: false },
    };

    const [count, bookmarks] = await Promise.all([
      db.bookMarkedVerses.count({ where }),
      db.bookMarkedVerses.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip,
        take,
        select: {
          id: true,
          VerseKey: true,
          createdAt: true,
          Chapter: {
            select: {
              id: true,
              nameSimple: true,
              nameArabic: true,
              nameComplex: true,
            },
          },
          Juz: { select: { id: true, juzNumber: true } },
          Hizb: { select: { id: true, hizbNumber: true } },
          Page: { select: { id: true, pageNumber: true } },
        },
      }),
    ]);

    // ---- Fetch each distinct verse from quran.com, 5 at a time
    const uniqueKeys = [
      ...new Set(
        bookmarks
          .map((b) => b.VerseKey)
          // only well-formed keys like "2:255" are put into an upstream URL
          .filter((key) => /^\d{1,3}:\d{1,3}$/.test(key)),
      ),
    ];

    // same layout as the verse lists, so word glyphs / pages match
    const mushaf = await db.mushaf.findFirst({
      where: { deleted: false },
      orderBy: { id: "asc" },
      select: { sourceMushafId: true },
    });

    // when each bookmarked verse was first read (its verse attempt), if it was
    const attempts = uniqueKeys.length
      ? await db.verseAttempt.findMany({
          where: {
            courseEnrollmentId: enrollmentId,
            deleted: false,
            VerseKey: { in: uniqueKeys },
          },
          orderBy: { completedAt: "asc" },
          select: { VerseKey: true, completedAt: true },
        })
      : [];
    const completedAtByKey = new Map<string, Date>();
    attempts.forEach((a) => {
      if (!completedAtByKey.has(a.VerseKey)) {
        completedAtByKey.set(a.VerseKey, a.completedAt);
      }
    });

    const verseByKey = new Map<string, unknown>();
    for (let i = 0; i < uniqueKeys.length; i += 5) {
      await Promise.all(
        uniqueKeys.slice(i, i + 5).map(async (key) => {
          try {
            const data = await qfGet<{ verse: unknown }>(
              `/verses/by_key/${key}`,
              {
                // words too, so the card can highlight the recited word
                mushaf: mushaf?.sourceMushafId ?? undefined,
                words: true,
                fields:
                  "text_uthmani,text_uthmani_simple,text_uthmani_tajweed,text_imlaei,text_indopak,text_qpc_hafs,code_v1,code_v2,v1_page,v2_page",
                word_fields:
                  "verse_key,location,page_number,line_number,text_uthmani,text_indopak,text_indopak_nastaleeq,text_imlaei,qpc_uthmani_hafs,code_v1,code_v2,v1_page,v2_page",
                translations,
                translation_fields: "resource_name",
                language: wordLanguage,
              },
              DAY,
            );
            verseByKey.set(key, data.verse);
          } catch (err) {
            // one failed verse must not break the whole list
            console.error(`Failed to fetch verse ${key}:`, err);
          }
        }),
      );
    }

    res.status(200).json({
      verses: bookmarks.map((b) => ({
        ...b,
        verse: verseByKey.get(b.VerseKey) ?? null, // null if quran.com failed for this one
        // first time the student read this verse; null = not read yet
        completedAt: completedAtByKey.get(b.VerseKey) ?? null,
      })),
      count,
      nextFrom: count && count >= take + skip ? take + skip : false,
    });
  } catch (err) {
    console.error("Error fetching bookmark verses:", err);
    res.status(500).json({ message: "Error fetching bookmark verses" });
  }
};

// ---------------------------------------------------------------- Reciters
const getReciters = async (req: Request, res: Response) => {
  try {
    const data = await qfGet<{ reciters: { id: number }[] }>(
      "/resources/chapter_reciters",
      {},
      DAY,
    );

    if (!Array.isArray(data.reciters)) {
      throw new Error("Unexpected reciters response shape");
    }

    const search = String(req.query.search || "")
      .trim()
      .toLowerCase();

    // Sort so pages stay stable between requests
    const all = [...data.reciters].sort((a, b) => a.id - b.id);

    // search by id, name ("husary") or style ("murattal")
    const filtered = search
      ? all.filter((reciter: any) =>
          [
            String(reciter.id),
            reciter.name,
            reciter.translated_name?.name,
            reciter.style?.name,
          ].some((value) => value?.toLowerCase().includes(search)),
        )
      : all;

    res.json({
      reciters: filtered,
      count: filtered.length,
    });
  } catch (err) {
    console.error("Quran API error (reciters):", err);
    res.status(502).json({
      message: "Failed to fetch reciters",
      upstream: err instanceof QuranApiError ? err.status : undefined,
    });
  }
};

// ------------------------------------------------------------ Translations
const getTranslations = async (req: Request, res: Response) => {
  // e.g. "english", "urdu"
  const languageName =
    typeof req.query.languageName === "string"
      ? req.query.languageName.toLowerCase()
      : undefined;

  // Search by translation ID or language name
  const search =
    typeof req.query.search === "string"
      ? req.query.search.toLowerCase().trim()
      : undefined;

  try {
    const data = await qfGet<{
      translations: { id: number; language_name?: string }[];
    }>(
      "/resources/translations",
      { language: (req.query.language as string) || "english" },
      DAY,
    );

    // for the language dropdown
    const languages = [
      ...new Set(data.translations.map((t) => t.language_name).filter(Boolean)),
    ].sort();

    // Sort so pages stay stable between requests
    const all = [...data.translations].sort((a, b) => a.id - b.id);

    const filtered = all.filter((t) => {
      const matchesLanguage =
        !languageName || t.language_name?.toLowerCase() === languageName;

      // by id, language, translation name ("usmani") or author
      const matchesSearch =
        !search ||
        String(t.id).includes(search) ||
        t.language_name?.toLowerCase().includes(search) ||
        (t as any).name?.toLowerCase().includes(search) ||
        (t as any).author_name?.toLowerCase().includes(search);

      return matchesLanguage && matchesSearch;
    });

    res.json({
      languages,
      translations: filtered,
      count: filtered.length,
    });
  } catch (err) {
    console.error("Quran API error (translations):", err);
    res.status(502).json({
      message: "Failed to fetch translations",
      upstream: err instanceof QuranApiError ? err.status : undefined,
    });
  }
};

// ------------------------------------------------------------ Chapter audio
const getChapterAudio = async (req: Request, res: Response) => {
  const chapterId = Number(req.params.id);

  if (!Number.isInteger(chapterId) || chapterId < 1 || chapterId > 114) {
    return res
      .status(400)
      .json({ message: "chapterId must be between 1 and 114" });
  }

  const reciterId =
    req.query.reciterId === undefined ? 7 : Number(req.query.reciterId);
  if (!Number.isInteger(reciterId) || reciterId < 1) {
    return res
      .status(400)
      .json({ message: "reciterId must be a positive integer" });
  }

  try {
    const data = await qfGet<{ audio_file?: any }>(
      `/chapter_recitations/${reciterId}/${chapterId}`,
      { segments: true }, // always request word timings
      DAY, // static data, safe to cache
    );

    const file = data.audio_file;
    if (!file?.audio_url) {
      return res
        .status(404)
        .json({ message: "Audio not found for this reciter/chapter" });
    }

    const timestamps = (file.timestamps ?? []).map((t: any) => ({
      verse_key: t.verse_key,
      timestamp_from: t.timestamp_from,
      timestamp_to: t.timestamp_to,
      segments: t.segments ?? [], // [wordPosition, startMs, endMs]
    }));

    res.json({
      reciterId,
      chapterId,
      audio_file: {
        audio_url: file.audio_url,
        duration: file.duration ?? null,
        timestamps,
      },
    });
  } catch (err) {
    console.error("Quran API error (chapter audio):", err);
    res.status(502).json({
      message: "Failed to fetch chapter audio",
      upstream: err instanceof QuranApiError ? err.status : undefined,
    });
  }
};

// ------------------------------------------------------------- Recitations
// Reciters for verse-by-verse audio (a different id list from /reciters)
const getVerseRecitations = async (_req: Request, res: Response) => {
  try {
    const data = await qfGet<{ recitations: { id: number }[] }>(
      "/resources/recitations",
      {},
      DAY,
    );

    if (!Array.isArray(data.recitations)) {
      throw new Error("Unexpected recitations response shape");
    }

    const all = [...data.recitations].sort((a, b) => a.id - b.id);
    const count = all.length;

    res.json({
      recitations: all,
      count,
    });
  } catch (err) {
    console.error("Quran API error (recitations):", err);
    res.status(502).json({
      message: "Failed to fetch recitations",
      upstream: err instanceof QuranApiError ? err.status : undefined,
    });
  }
};

// -------------------------------------------------------------- Verse audio
const getVerseAudio = async (req: Request, res: Response) => {
  const match = /^(\d{1,3}):(\d{1,3})$/.exec(String(req.params.verseKey));
  if (!match) {
    return res.status(400).json({ message: "verseKey must look like 2:255" });
  }
  const chapterNumber = Number(match[1]);
  const verseNumber = Number(match[2]);
  if (chapterNumber < 1 || chapterNumber > 114 || verseNumber < 1) {
    return res.status(400).json({ message: "Invalid verseKey" });
  }
  const verseKey = `${chapterNumber}:${verseNumber}`;

  // ayah-by-ayah recitation id (see /quran/recitations), default 7
  const recitationId = Math.floor(Number(req.query.recitationId)) || 7;
  if (recitationId < 1) {
    return res
      .status(400)
      .json({ message: "recitationId must be a positive integer" });
  }

  try {
    // validate the verse number against your own Chapter table
    const chapter = await db.chapter.findFirst({
      where: { id: chapterNumber, deleted: false },
      select: { id: true, nameSimple: true, versesCount: true },
    });
    if (!chapter) {
      return res.status(404).json({
        message: `Chapter ${chapterNumber} not found. Has the data been seeded?`,
      });
    }
    if (verseNumber > chapter.versesCount) {
      return res.status(400).json({
        message: `${chapter.nameSimple} has only ${chapter.versesCount} verses`,
      });
    }

    const data = await qfGet<{
      verse: {
        verse_key: string;
        audio?: {
          verse_key?: string;
          url: string;
          segments?: number[][]; // [wordPosition, startMs, endMs]
        } | null;
      };
    }>(
      `/verses/by_key/${verseKey}`,
      { words: false, audio: recitationId },
      DAY,
    );

    const audio = data.verse?.audio;
    if (!audio?.url) {
      return res.status(404).json({
        message: `No audio for ${verseKey} with recitation ${recitationId}. Check /quran/recitations for valid ids.`,
      });
    }

    res.json({
      verseKey,
      recitationId,
      chapter: { id: chapter.id, nameSimple: chapter.nameSimple },
      audio: {
        url: toAbsolute(audio.url),
        segments: audio.segments ?? [],
      },
    });
  } catch (err) {
    console.error("Quran API error (verse audio):", err);
    res.status(502).json({
      message: "Failed to fetch verse audio",
      upstream: err instanceof QuranApiError ? err.status : undefined,
    });
  }
};

// the earlier verses of a surah this enrollment has not attempted yet, each with its
// juz / hizb / page; null when one of them cannot be placed
type PreviousVerse = {
  verseKey: string;
  juzId: number;
  hizbId: number;
  pageId: string;
};
const findPreviousVerses = async ({
  enrollmentId,
  chapterId,
  verseNumber,
  mushafId,
}: {
  enrollmentId: number;
  chapterId: number;
  verseNumber: number;
  mushafId: number;
}): Promise<PreviousVerse[] | null> => {
  const keys = Array.from(
    { length: verseNumber - 1 },
    (_, index) => `${chapterId}:${index + 1}`,
  );
  if (keys.length === 0) return [];

  const attempted = await db.verseAttempt.findMany({
    where: { courseEnrollmentId: enrollmentId, VerseKey: { in: keys } },
    select: { VerseKey: true },
  });
  const attemptedKeys = new Set(attempted.map((row) => row.VerseKey));
  const missingKeys = keys.filter((key) => !attemptedKeys.has(key));
  if (missingKeys.length === 0) return [];

  const [juzs, hizbs, pages] = await Promise.all([
    db.juz.findMany({
      where: { deleted: false, OR: [{ mushafId: null }, { mushafId }] },
      select: { id: true, verseMapping: true },
    }),
    db.hizb.findMany({
      where: { deleted: false },
      select: { id: true, verseMapping: true },
    }),
    db.mushafPage.findMany({
      where: { mushafId, deleted: false },
      select: { id: true, verseMapping: true },
    }),
  ]);
  // only divisions that list this surah (inMapping accepts a missing mapping)
  const findDivision = <T extends { verseMapping: unknown }>(rows: T[], key: string) =>
    rows.find(
      (row) =>
        !!row.verseMapping &&
        typeof row.verseMapping === "object" &&
        String(chapterId) in (row.verseMapping as object) &&
        inMapping(row.verseMapping, key),
    );

  const verses: PreviousVerse[] = [];
  for (const key of missingKeys) {
    const juz = findDivision(juzs, key);
    const hizb = findDivision(hizbs, key);
    const page = findDivision(pages, key);
    if (!juz || !hizb || !page) return null;
    verses.push({ verseKey: key, juzId: juz.id, hizbId: hizb.id, pageId: page.id });
  }
  return verses;
};

const verseAttempt = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const verseKeyParam = req?.params?.verseKey;
    const slotId = req?.query?.slotId;
    const enrollmentId = req?.query?.enrollmentId;
    const chapterId = req?.query?.chapterId;
    const juzId = req?.query?.juzId;
    const hizbId = req?.query?.hizbId;
    const pageId = req?.query?.pageId ? String(req?.query?.pageId) : null;

    if (typeof verseKeyParam !== "string" || !verseKeyParam) {
      return res.status(400).json({ message: "Verse key is required!" });
    }
    const verseKey = verseKeyParam;
    if (!slotId) {
      return res.status(400).json({ message: "Slot Id is required!" });
    }
    if (!enrollmentId) {
      return res.status(400).json({ message: "Enrollment Id is required!" });
    }
    if (!chapterId) {
      return res.status(400).json({ message: "Chapter Id is required!" });
    }
    if (!juzId) {
      return res.status(400).json({ message: "Juz Id is required!" });
    }
    if (!hizbId) {
      return res.status(400).json({ message: "Hizb Id is required!" });
    }
    if (!pageId) {
      return res.status(400).json({ message: "Page Id is required!" });
    }

    const keyMatch = /^(\d{1,3}):(\d{1,3})$/.exec(verseKey);
    if (!keyMatch) {
      return res
        .status(400)
        .json({ message: "Verse key must look like 2:255" });
    }
    const keyChapter = Number(keyMatch[1]);
    const keyVerse = Number(keyMatch[2]);

    const numericIds = [slotId, enrollmentId, chapterId, juzId, hizbId].map(
      Number,
    );
    if (numericIds.some((n) => !Number.isInteger(n) || n < 1)) {
      return res
        .status(400)
        .json({ message: "Ids must be positive integers!" });
    }
    if (keyChapter !== +chapterId) {
      return res
        .status(400)
        .json({ message: "Verse key does not belong to this chapter!" });
    }

    const slot = await db.slot.findUnique({
      where: {
        id: +slotId,
        deleted: false,
      },
      select: {
        id: true,
        mushafId: true,
        slotType: true,
      },
    });

    if (!slot) {
      return res.status(400).json({ message: "Slot not found!" });
    }
    if (!slot?.mushafId) {
      return res.status(400).json({ message: "Mushaf Id not found!" });
    }

    const enrollment = await db.courseEnrollment.findUnique({
      where: {
        id: +enrollmentId,
        deleted: false,
      },
      select: {
        id: true,
        isCompleted: true,
        mushafId: true,
        Teacher: {
          where: {
            deleted: false,
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
        VerseAttempts: {
          where: {
            VerseKey: verseKey,
          },
          select: {
            VerseKey: true,
          },
        },
        MushafProgress: {
          where: {
            deleted: false,
          },
          select: {
            id: true,
          },
        },
      },
    });

    if (!enrollment) {
      return res.status(400).json({ message: "Enrollment not found!" });
    }
    if (enrollment?.isCompleted) {
      return res.status(400).json({ message: "Mushaf already completed!" });
    }
    if (enrollment?.VerseAttempts?.find((v) => v?.VerseKey === verseKey)) {
      return res.status(400).json({ message: "Verse already attempted!" });
    }

    const chapter = await db.chapter.findUnique({
      where: {
        id: +chapterId,
        deleted: false,
      },
    });

    if (!chapter) {
      return res.status(400).json({ message: "Chapter not found!" });
    }

    if (keyVerse > chapter.versesCount) {
      return res.status(400).json({ message: "Verse does not exist!" });
    }

    const juz = await db.juz.findUnique({
      where: {
        id: +juzId,
        deleted: false,
      },
    });

    if (!juz) {
      return res.status(400).json({ message: "Juz not found!" });
    }

    const hizb = await db.hizb.findUnique({
      where: {
        id: +hizbId,
        deleted: false,
      },
    });

    if (!hizb) {
      return res.status(400).json({ message: "Hizb not found!" });
    }

    const page = await db.mushafPage.findUnique({
      where: {
        id: pageId,
        deleted: false,
      },
    });

    if (!page) {
      return res.status(400).json({ message: "Page not found!" });
    }

    if (page.mushafId !== slot.mushafId) {
      return res
        .status(400)
        .json({ message: "Page does not belong to this mushaf!" });
    }

    // The verse must really sit inside the juz / hizb / page it was sent with
    if (!inMapping(juz.verseMapping, verseKey)) {
      return res
        .status(400)
        .json({ message: "Verse does not belong to this juz!" });
    }
    if (!inMapping(hizb.verseMapping, verseKey)) {
      return res
        .status(400)
        .json({ message: "Verse does not belong to this hizb!" });
    }
    if (!inMapping(page.verseMapping, verseKey)) {
      return res
        .status(400)
        .json({ message: "Verse does not belong to this page!" });
    }

    // a cover-up class is credited to the teacher covering it: CoverUpTeacher
    // is a Teacher id, while userId is that teacher's user id
    const coverUpTeacher =
      slot?.slotType === "COVER_UP"
        ? await db.teacher.findFirst({
            where: { userId: +userId, deleted: false },
            select: { id: true },
          })
        : null;
    if (slot?.slotType === "COVER_UP" && !coverUpTeacher) {
      return res.status(400).json({ message: "Cover-up teacher not found!" });
    }

    // includePrevious: the earlier verses of this surah not read yet are recorded with it
    const previousVerses =
      req?.query?.includePrevious === "true"
        ? await findPreviousVerses({
            enrollmentId: enrollment.id,
            chapterId: chapter.id,
            verseNumber: keyVerse,
            mushafId: slot.mushafId,
          })
        : [];
    if (!previousVerses) {
      return res.status(400).json({
        message: "Could not find the juz, hizb or page of an earlier verse!",
      });
    }
    const verseTeacher =
      slot?.slotType === "REGULAR"
        ? { teacherId: enrollment?.Teacher?.id }
        : slot?.slotType === "COVER_UP"
          ? { coverUpTeacherId: coverUpTeacher?.id }
          : {};

    const completed = await db.$transaction(async (tx) => {
      if (previousVerses.length > 0) {
        await tx.verseAttempt.createMany({
          data: previousVerses.map((verse) => ({
            courseEnrollmentId: enrollment.id,
            VerseKey: verse.verseKey,
            chapterId: chapter.id,
            juzId: verse.juzId,
            hizbId: verse.hizbId,
            pageId: verse.pageId,
            ...verseTeacher,
          })),
        });
      }

      await tx.verseAttempt.create({
        data: {
          VerseKey: verseKey,
          CourseEnrollment: {
            connect: {
              id: +enrollmentId,
            },
          },
          Chapter: {
            connect: {
              id: +chapterId,
            },
          },
          Juz: {
            connect: {
              id: +juzId,
            },
          },
          Hizb: {
            connect: {
              id: +hizbId,
            },
          },
          Page: {
            connect: {
              id: pageId,
            },
          },
          ...(slot?.slotType === "REGULAR"
            ? {
                Teacher: {
                  connect: {
                    id: enrollment?.Teacher?.id,
                  },
                },
              }
            : slot?.slotType === "COVER_UP"
              ? {
                  CoverUpTeacher: {
                    connect: {
                      id: coverUpTeacher?.id,
                    },
                  },
                }
              : {}),
        },
      });

      // Distinct verses this enrollment has attempted in a division
      // (includes the attempt created just above, same transaction)
      const countVerses = async (where: Prisma.VerseAttemptWhereInput) => {
        const rows = await tx.verseAttempt.findMany({
          where: {
            courseEnrollmentId: enrollment.id,
            deleted: false,
            ...where,
          },
          select: { VerseKey: true },
          distinct: ["VerseKey"],
        });
        return rows.length;
      };

      const chapterCompleted =
        (await countVerses({ chapterId: chapter.id })) >= chapter.versesCount;

      // every juz / hizb / page a recorded verse is in (several when earlier verses are included)
      const recorded = [
        ...previousVerses,
        { verseKey, juzId: juz.id, hizbId: hizb.id, pageId: page.id },
      ];
      const juzIds = [...new Set(recorded.map((verse) => verse.juzId))];
      const hizbIds = [...new Set(recorded.map((verse) => verse.hizbId))];
      const pageIds = [...new Set(recorded.map((verse) => verse.pageId))];
      const [divisionAttempts, juzRows, hizbRows, pageRows] = await Promise.all([
        tx.verseAttempt.findMany({
          where: {
            courseEnrollmentId: enrollment.id,
            deleted: false,
            OR: [
              { juzId: { in: juzIds } },
              { hizbId: { in: hizbIds } },
              { pageId: { in: pageIds } },
            ],
          },
          select: { VerseKey: true, juzId: true, hizbId: true, pageId: true },
        }),
        tx.juz.findMany({
          where: { id: { in: juzIds } },
          select: { id: true, versesCount: true },
        }),
        tx.hizb.findMany({
          where: { id: { in: hizbIds } },
          select: { id: true, versesCount: true },
        }),
        tx.mushafPage.findMany({
          where: { id: { in: pageIds } },
          select: { id: true, versesCount: true },
        }),
      ]);
      // distinct verses attempted in a division
      const versesIn = (inDivision: (row: (typeof divisionAttempts)[number]) => boolean) =>
        new Set(divisionAttempts.filter(inDivision).map((row) => row.VerseKey)).size;
      const completedJuzIds = juzRows
        .filter((row) => versesIn((a) => a.juzId === row.id) >= row.versesCount)
        .map((row) => row.id);
      const completedHizbIds = hizbRows
        .filter((row) => versesIn((a) => a.hizbId === row.id) >= row.versesCount)
        .map((row) => row.id);
      const completedPageIds = pageRows
        .filter((row) => versesIn((a) => a.pageId === row.id) >= row.versesCount)
        .map((row) => row.id);
      const juzCompleted = completedJuzIds.includes(juz.id);
      const hizbCompleted = completedHizbIds.includes(hizb.id);
      const pageCompleted = completedPageIds.includes(page.id);

      const completion = {
        ...(chapterCompleted && {
          CompletedChapters: { connect: { id: chapter.id } },
        }),
        ...(completedJuzIds.length > 0 && {
          CompletedJuzs: { connect: completedJuzIds.map((id) => ({ id })) },
        }),
        ...(completedHizbIds.length > 0 && {
          CompletedHizbs: { connect: completedHizbIds.map((id) => ({ id })) },
        }),
        ...(completedPageIds.length > 0 && {
          CompletedPages: { connect: completedPageIds.map((id) => ({ id })) },
        }),
      };
      const newVerseKeys = recorded.map((verse) => verse.verseKey);

      if (enrollment?.MushafProgress) {
        await tx.mushafProgress.update({
          where: {
            id: enrollment?.MushafProgress?.id,
            deleted: false,
          },
          data: {
            CurrentVerseKey: verseKey,
            CourseEnrollment: {
              connect: {
                id: enrollment?.id,
              },
            },
            CurrentChapter: {
              connect: {
                id: chapter?.id,
              },
            },
            CurrentJuz: {
              connect: {
                id: juz?.id,
              },
            },
            CurrentHizb: {
              connect: {
                id: hizb?.id,
              },
            },
            CurrentPage: {
              connect: {
                id: page?.id,
              },
            },
            CompletedVerses: {
              push: newVerseKeys,
            },
            ...completion,
          },
        });
      } else {
        await tx.mushafProgress.create({
          data: {
            CurrentVerseKey: verseKey,
            CourseEnrollment: {
              connect: {
                id: enrollment?.id,
              },
            },
            CurrentChapter: {
              connect: {
                id: chapter?.id,
              },
            },
            CurrentJuz: {
              connect: {
                id: juz?.id,
              },
            },
            CurrentHizb: {
              connect: {
                id: hizb?.id,
              },
            },
            CurrentPage: {
              connect: {
                id: page?.id,
              },
            },
            CompletedVerses: newVerseKeys,
            ...completion,
          },
        });
      }

      // the whole mushaf: every verse of the quran attempted -> the
      // enrollment is completed
      const { _sum } = await tx.chapter.aggregate({
        where: { deleted: false },
        _sum: { versesCount: true },
      });
      const totalVerses = _sum.versesCount ?? 0;
      const mushafCompleted =
        totalVerses > 0 && (await countVerses({})) >= totalVerses;
      if (mushafCompleted) {
        await tx.courseEnrollment.update({
          where: { id: enrollment.id },
          data: { isCompleted: true, completeAt: new Date() },
        });
      }

      return {
        chapter: chapterCompleted,
        juz: juzCompleted,
        hizb: hizbCompleted,
        page: pageCompleted,
        mushaf: mushafCompleted,
      };
    });

    if (completed.mushaf) {
      await createLmsLog({
        entityType: LmsLogEntityType.COURSE_ENROLLMENT,
        entityId: enrollment.id,
        action: LmsLogAction.COURSE_COMPLETED,
        actionBy: +userId,
        description: "Mushaf completed: every verse attempted",
      }).catch((logErr) =>
        console.error("Mushaf completion log failed:", logErr),
      );
    }

    res.json({
      message: "Verse attempted successfully",
      completed,
      previousVerses: previousVerses.map((verse) => verse.verseKey),
    });
  } catch (err) {
    console.error("Error Attempting verse:", err);
    res.status(502).json({
      message: "Failed to attempt verse",
    });
  }
};

// ------------------------------------------------------------------ Tafsirs
// Every tafsir the Quran API offers (for the Tafsir modal's language + source pickers)
const getTafsirs = async (_req: Request, res: Response) => {
  try {
    const data = await qfGet<{
      tafsirs: {
        id: number;
        name: string;
        author_name?: string | null;
        language_name?: string;
        slug?: string;
      }[];
    }>("/resources/tafsirs", {}, DAY);

    if (!Array.isArray(data.tafsirs)) {
      throw new Error("Unexpected tafsirs response shape");
    }

    const tafsirs = data.tafsirs
      .map((t) => ({
        id: t.id,
        name: t.name,
        authorName: t.author_name ?? null,
        languageName: (t.language_name ?? "").toLowerCase(),
        slug: t.slug ?? null,
      }))
      .sort((a, b) => a.id - b.id);

    res.json({
      tafsirs,
      languages: [...new Set(tafsirs.map((t) => t.languageName))].sort(),
    });
  } catch (err) {
    console.error("Quran API error (tafsirs):", err);
    res.status(502).json({
      message: "Failed to fetch tafsirs",
      upstream: err instanceof QuranApiError ? err.status : undefined,
    });
  }
};

// Tafsir entries for every verse in a chapter, paged by Quran Foundation.
const getChapterTafsir = async (req: Request, res: Response) => {
  const tafsirId = Number(req.params.tafsirId);
  const chapterNumber = Number(req.params.chapterNumber);
  if (!Number.isInteger(tafsirId) || tafsirId < 1) {
    return res.status(400).json({ message: "tafsirId must be a positive integer" });
  }
  if (!Number.isInteger(chapterNumber) || chapterNumber < 1 || chapterNumber > 114) {
    return res.status(400).json({ message: "chapterNumber must be between 1 and 114" });
  }
  const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
  const perPage = Math.min(50, Math.max(1, Math.floor(Number(req.query.perPage)) || 50));

  try {
    const data = await qfGet(
      `/tafsirs/${tafsirId}/by_chapter/${chapterNumber}`,
      { page, per_page: perPage },
      DAY,
    );
    res.json(data);
  } catch (err) {
    console.error("Quran API error (chapter tafsir):", err);
    res.status(502).json({
      message: "Failed to fetch chapter tafsir",
      upstream: err instanceof QuranApiError ? err.status : undefined,
    });
  }
};

// The tafsir of one verse. Some tafsirs explain a group of verses together;
// `verses` lists every verse this text covers (e.g. 2:2 to 2:5).
const getVerseTafsir = async (req: Request, res: Response) => {
  const tafsirId = Number(req.params.tafsirId);
  if (!Number.isInteger(tafsirId) || tafsirId < 1) {
    return res
      .status(400)
      .json({ message: "tafsirId must be a positive integer" });
  }
  const match = /^(\d{1,3}):(\d{1,3})$/.exec(String(req.params.verseKey));
  if (!match) {
    return res.status(400).json({ message: "verseKey must look like 2:255" });
  }
  const chapterNumber = Number(match[1]);
  const verseNumber = Number(match[2]);
  if (chapterNumber < 1 || chapterNumber > 114 || verseNumber < 1) {
    return res.status(400).json({ message: "Invalid verseKey" });
  }
  const verseKey = `${chapterNumber}:${verseNumber}`;

  try {
    const data = await qfGet<{
      tafsir?: {
        resource_id: number;
        resource_name?: string;
        text?: string;
        verses?: Record<string, unknown>;
      };
    }>(`/tafsirs/${tafsirId}/by_ayah/${verseKey}`, {}, DAY);

    const tafsir = data.tafsir;
    res.json({
      tafsirId,
      verseKey,
      name: tafsir?.resource_name ?? null,
      // verse keys this text covers, in order
      verses: Object.keys(tafsir?.verses ?? {}).sort((a, b) => {
        const [ac, av] = a.split(":").map(Number);
        const [bc, bv] = b.split(":").map(Number);
        return ac - bc || av - bv;
      }),
      // HTML from the Quran API; the frontend sanitizes it before showing it
      text: tafsir?.text ?? "",
    });
  } catch (err) {
    if (err instanceof QuranApiError && err.status === 404) {
      return res
        .status(404)
        .json({ message: `No tafsir ${tafsirId} for verse ${verseKey}` });
    }
    console.error("Quran API error (verse tafsir):", err);
    res.status(502).json({
      message: "Failed to fetch tafsir",
      upstream: err instanceof QuranApiError ? err.status : undefined,
    });
  }
};

// --------------------------------------------------------------- Surah info
// The Quran API has surah info in these languages; others fall back to English
const SURAH_INFO_LANGUAGES = ["en", "ur", "ar"];

const getChapterInfo = async (req: Request, res: Response) => {
  const chapterId = Number(req.params.id);
  if (!Number.isInteger(chapterId) || chapterId < 1 || chapterId > 114) {
    return res
      .status(400)
      .json({ message: "chapterId must be between 1 and 114" });
  }
  const language =
    typeof req.query.language === "string" ? req.query.language : "en";
  if (!SURAH_INFO_LANGUAGES.includes(language)) {
    return res.status(400).json({
      message: `language must be one of: ${SURAH_INFO_LANGUAGES.join(", ")}`,
    });
  }

  try {
    const data = await qfGet<{
      chapter_info?: {
        source?: string | null;
        short_text?: string | null;
        text?: string | null;
      };
    }>(`/chapters/${chapterId}/info`, { language }, DAY);

    const info = data.chapter_info;
    if (!info?.text) {
      return res
        .status(404)
        .json({ message: `No info for chapter ${chapterId}` });
    }

    res.json({
      chapterId,
      language,
      source: info.source ?? null,
      shortText: info.short_text || null,
      // HTML from the Quran API; the frontend sanitizes it before showing it
      text: info.text,
    });
  } catch (err) {
    console.error("Quran API error (chapter info):", err);
    res.status(502).json({
      message: "Failed to fetch chapter info",
      upstream: err instanceof QuranApiError ? err.status : undefined,
    });
  }
};

export {
  getChapterInfo,
  getChapterTafsir,
  getTafsirs,
  getVerseTafsir,
  getMushaf,
  getChapters,
  getJuzs,
  getPages,
  getVerses,
  getStudentProgress,
  getChapterProgress,
  bookmarkVerse,
  getBookmarkVerses,
  deleteBookmarkVerse,
  getReciters,
  getTranslations,
  getChapterAudio,
  getVerseRecitations,
  getVerseAudio,
  verseAttempt,
};
