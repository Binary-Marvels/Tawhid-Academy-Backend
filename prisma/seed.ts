import db from "../src/db";
import "dotenv/config"; // must be first so Client_ID / Client_Secret are loaded
import { qfGet } from "../src/services/mushaf/mushaf.service";
import { hashingPassword } from "../src/services/auth/auth.services";
import {
  extractTimeAndConvertToMins,
  convertTimeToMinsInPatches,
  convertMinutesToHours,
} from "../src/utils/slot/slot.utils";
import { UserRole, CourseType } from "@prisma/client";
import { v4 as uuidv4 } from "uuid";

const SOURCE_MUSHAF_ID = 1;
let MUSHAF_ID: number;
const LANGUAGE = "en";
const RESOURCE_ID = "quran.com";

type VerseMapping = Record<string, string>;

interface ApiChapter {
  id: number;
  revelation_place?: string;
  revelation_order?: number;
  bismillah_pre?: boolean;
  name_simple: string;
  name_complex: string;
  name_arabic: string;
  verses_count: number;
}
interface ApiJuz {
  juz_number: number;
  first_verse_id: number;
  last_verse_id: number;
  verses_count: number;
  verse_mapping?: VerseMapping;
}
interface ApiHizb {
  hizb_number: number;
  first_verse_id: number;
  last_verse_id: number;
  verses_count: number;
  verse_mapping?: VerseMapping;
}
interface ApiPage {
  page_number: number;
  first_verse_id: number;
  last_verse_id: number;
  verses_count: number;
  verse_mapping?: VerseMapping;
}

/* Create First Admin User */
const createFirstAdmin = async () => {
  const admins = [
    {
      username: "admin",
      email: process.env.FIRST_ADMIN_EMAIL || "admin@example.com",
    },
    {
      username: "admin02",
      email: process.env.SECOND_ADMIN_EMAIL || "admin02@example.com",
    },
  ];
  const password = process.env.FIRST_ADMIN_PASSWORD || "admin123";

  for (const admin of admins) {
    if (
      !(await db.user.findFirst({
        where: {
          email: admin?.email,
          deleted: false,
        },
      }))
    ) {
      const hashedPassword = await hashingPassword({ password });

      await db.user.create({
        data: {
          email: admin?.email,
          password: hashedPassword,
          role: UserRole.ADMIN,
          username: admin?.username,
        },
      });
      console.log(`Admin ${admin?.username} Created Sucessfully!`);
    }
    console.log(`Admin ${admin?.username} Already Exists!`);
  }
};

const createSystem = async () => {
  const email = process.env.FIRST_SYSTEM_EMAIL || "system@example.com";
  const password = process.env.FIRST_SYSTEM_PASSWORD || "system123";

  if (
    await db.user.findFirst({
      where: {
        email,
        deleted: true,
      },
    })
  ) {
    return console.log("System Already Exists!");
  }
  const hashedPassword = await hashingPassword({ password });

  const system = await db.user.create({
    data: {
      email,
      password: hashedPassword,
      role: UserRole.SYSTEM,
      username: "system",
      deleted: true,
    },
  });
  return system;
};

// create courses
const createCourses = async () => {
  const courses = [
    { title: "Beginners Qaida", type: CourseType.ARABIC },
    { title: "Tajweed ul Quran", type: CourseType.ARABIC },
    { title: "Quran Recitation", type: CourseType.ARABIC },
    { title: "Seerah & Islamic Studies", type: CourseType.ARABIC },
    { title: "Quran Memorization", type: CourseType.ARABIC },
    { title: "English", type: CourseType.ENGLISH },
    { title: "Math", type: CourseType.ENGLISH },
  ];

  const system = await db.user.findFirst({
    where: { role: "SYSTEM" },
  });

  if (!system) {
    throw new Error("System user not found");
  }

  let createdCount = 0;
  let updatedCount = 0;

  for (const course of courses) {
    try {
      // Check if course already exists
      const existingCourse = await db.course.findFirst({
        where: {
          title: course.title,
          type: course.type,
          deleted: false,
        },
      });

      if (existingCourse) {
        // Update existing course to set system user as creator
        await db.course.update({
          where: { id: existingCourse.id },
          data: {
            userId: system.id, // Update the CreatedBy relation
          },
        });
        console.log(`Updated course: ${course.title}`);
        updatedCount++;
      } else {
        // Create new course
        await db.course.create({
          data: {
            title: course.title,
            type: course.type,
            userId: system.id,
            deleted: false,
          },
        });
        console.log(`Created course: ${course.title}`);
        createdCount++;
      }
    } catch (error) {
      console.error(`Error processing course "${course.title}":`, error);
    }
  }

  const message = `Process completed! Created: ${createdCount}, Updated: ${updatedCount}`;
  console.log(message);
  return message;
};
// const createRandomStudents = async () => {
//   for (let i = 0; i < 100; i++) {
//     const username = uuidv4();
//     const password = 'musa0000';

//     // hashing password
//     const hashedPassword = await hashingPassword({ password });

//     await db.user.create({
//       data: {
//         email: username + '@gmail.com',
//         password: hashedPassword,
//         role: 'STUDENT',
//         username,
//         Student: {
//           create: {
//             firstName: username,
//             lastName: username,
//             timezone: 'Europe/London',
//             guardianName: username,
//             age: 12,
//             country: 'UK',
//             phone: '123',
//             Teacher: { connect: { id: 1 } },
//           },
//         },
//       },
//     });
//   }
// };

// ********************** update no-repeat slots **************

const createCourseSequences = async () => {
  const subjects = await db.subject.findMany({
    where: { deleted: false },
    select: {
      id: true,
    },
  });

  for (const subject of subjects) {
    const courses = await db.course.findMany({
      where: {
        subjectId: subject?.id,
        deleted: false,
      },
      orderBy: {
        id: "asc",
      },
      select: {
        id: true,
      },
    });

    for (const [index, course] of courses?.entries()) {
      const exists = await db.courseSequence.findFirst({
        where: { courseId: course?.id, deleted: false },
      });

      if (!exists) {
        await db.courseSequence.create({
          data: {
            subjectId: subject?.id,
            courseId: course?.id,
            sequence: index + 1,
          },
        });
      }
    }
  }

  console.log("✅ Course Sequences created.");
};

const createUnitSequences = async () => {
  const courses = await db.course.findMany({
    where: { deleted: false },
    select: { id: true },
  });

  for (const course of courses) {
    const units = await db.unit.findMany({
      where: { Course: { some: { id: course?.id } }, deleted: false },
      orderBy: { id: "asc" },
      select: { id: true },
    });

    for (const [index, unit] of units?.entries()) {
      const exists = await db.unitSequence.findFirst({
        where: {
          courseId: course?.id,
          unitId: unit?.id,
          deleted: false,
        },
      });

      if (!exists) {
        await db.unitSequence.create({
          data: {
            courseId: course?.id,
            unitId: unit?.id,
            sequence: index + 1,
          },
        });
      }
    }
  }

  console.log("✅ Unit Sequences created.");
};

const createLessonSequences = async () => {
  const units = await db.unit.findMany({
    where: { deleted: false },
    select: { id: true },
  });

  for (const unit of units) {
    const lessons = await db.lesson.findMany({
      where: { Unit: { some: { id: unit?.id } }, deleted: false },
      orderBy: { id: "asc" },
      select: { id: true },
    });

    for (const [index, lesson] of lessons?.entries()) {
      const exists = await db.lessonSequence.findFirst({
        where: {
          unitId: unit?.id,
          lessonId: lesson?.id,
          deleted: false,
        },
      });

      if (!exists) {
        await db.lessonSequence.create({
          data: {
            unitId: unit?.id,
            lessonId: lesson?.id,
            sequence: index + 1,
          },
        });
      }
    }
  }

  console.log("✅ Lesson Sequences created.");
};

const createLessonQuizSequences = async () => {
  const lessons = await db.lesson.findMany({
    where: {
      deleted: false,
    },
    select: { id: true },
  });

  for (const lesson of lessons) {
    const quizzes = await db.quiz.findMany({
      where: { Lesson: { some: { id: lesson.id } }, deleted: false },
      orderBy: { id: "asc" },
      select: { id: true },
    });

    for (const [index, quiz] of quizzes.entries()) {
      const exists = await db.lessonQuizSequence.findFirst({
        where: {
          lessonId: lesson.id,
          quizId: quiz.id,
          deleted: false,
        },
      });

      if (!exists) {
        await db.lessonQuizSequence.create({
          data: {
            lessonId: lesson?.id,
            quizId: quiz?.id,
            sequence: index + 1,
          },
        });
      }
    }
  }

  console.log("✅ Lesson-Quiz Sequences created.");
};

const createUnitQuizSequences = async () => {
  const units = await db.unit.findMany({
    where: {
      deleted: false,
    },
    select: { id: true },
  });

  for (const unit of units) {
    const quizzes = await db.quiz.findMany({
      where: {
        Unit: {
          some: {
            id: unit?.id,
          },
        },
        deleted: false,
      },
      orderBy: { id: "asc" },
      select: { id: true },
    });

    for (const [index, quiz] of quizzes.entries()) {
      const exists = await db.unitQuizSequence.findFirst({
        where: {
          unitId: unit?.id,
          quizId: quiz?.id,
          deleted: false,
        },
      });

      if (!exists) {
        await db.unitQuizSequence.create({
          data: {
            unitId: unit?.id,
            quizId: quiz?.id,
            sequence: index + 1,
          },
        });
      }
    }
  }

  console.log("✅ Unit-Quiz Sequences created.");
};

// ---- Seeders --------------------------------------------------------------
const createMushaf = async () => {
  const mushaf = await db.mushaf.upsert({
    where: { sourceMushafId: SOURCE_MUSHAF_ID },
    create: { sourceMushafId: SOURCE_MUSHAF_ID, title: "Mushaf" },
    update: {},
  });
  MUSHAF_ID = mushaf.id;
  console.log(
    `Mushaf ready (id ${MUSHAF_ID}, sourceMushafId ${SOURCE_MUSHAF_ID})`,
  );
  return mushaf;
};

async function seedChapters() {
  const { chapters } = await qfGet<{ chapters: ApiChapter[] }>("/chapters", {
    language: LANGUAGE,
  });

  await db.$transaction(
    chapters.map((c) => {
      const data = {
        language: LANGUAGE,
        nameArabic: c.name_arabic,
        nameSimple: c.name_simple,
        nameComplex: c.name_complex,
        resourceId: RESOURCE_ID,
        revelationPlace: c.revelation_place ?? null,
        revelationOrder: c.revelation_order ?? null,
        bismillahPre: c.bismillah_pre ?? null,
        versesCount: c.verses_count,
        mushafId: MUSHAF_ID,
      };
      return db.chapter.upsert({
        where: { id: c.id },
        create: { id: c.id, ...data },
        update: data,
      });
    }),
  );
  console.log(`Chapters: ${chapters.length}`);
}

async function seedJuzs(): Promise<ApiJuz[]> {
  const { juzs } = await qfGet<{ juzs: ApiJuz[] }>("/juzs");

  await db.$transaction(
    juzs.map((j) => {
      const data = {
        juzNumber: j.juz_number,
        firstVerseId: j.first_verse_id,
        lastVerseId: j.last_verse_id,
        versesCount: j.verses_count,
        verseMapping: j.verse_mapping ?? undefined,
      };
      return db.juz.upsert({
        where: { id: j.juz_number },
        create: { id: j.juz_number, ...data },
        update: data,
      });
    }),
  );
  console.log(`Juzs: ${juzs.length}`);
  return juzs;
}

async function seedHizbs(juzs: ApiJuz[]) {
  const { hizbs } = await qfGet<{ hizbs: ApiHizb[] }>("/hizbs");

  await db.$transaction(
    hizbs.map((h) => {
      // The API doesn't return the parent juz, so find it by verse range
      const juz = juzs.find(
        (j) =>
          h.first_verse_id >= j.first_verse_id &&
          h.first_verse_id <= j.last_verse_id,
      );
      if (!juz) throw new Error(`No juz found for hizb ${h.hizb_number}`);

      const data = {
        hizbNumber: h.hizb_number,
        firstVerseId: h.first_verse_id,
        lastVerseId: h.last_verse_id,
        versesCount: h.verses_count,
        verseMapping: h.verse_mapping ?? undefined,
        juzNumber: juz.juz_number,
      };
      return db.hizb.upsert({
        where: { id: h.hizb_number },
        create: { id: h.hizb_number, ...data },
        update: data,
      });
    }),
  );
  console.log(`Hizbs: ${hizbs.length}`);
}

async function seedPages(sourceMushafId: number | null) {
  const { pages } = await qfGet<{ pages: ApiPage[] }>("/pages", {
    mushaf: sourceMushafId ?? undefined,
  });

  await db.$transaction(
    pages.map((p) => {
      const data = {
        firstVerseId: p.first_verse_id,
        lastVerseId: p.last_verse_id,
        versesCount: p.verses_count,
        verseMapping: p.verse_mapping ?? undefined,
      };
      return db.mushafPage.upsert({
        where: {
          mushafId_pageNumber: {
            mushafId: MUSHAF_ID,
            pageNumber: p.page_number,
          },
        },
        create: { mushafId: MUSHAF_ID, pageNumber: p.page_number, ...data },
        update: data,
      });
    }),
  );
  console.log(
    `Pages: ${pages.length} (check this matches your mushaf's page count)`,
  );
}

async function main() {
  await createFirstAdmin();
  await createSystem();
  await createCourses();
  await createCourseSequences();
  await createUnitSequences();
  await createLessonSequences();
  await createLessonQuizSequences();
  await createUnitQuizSequences();
  // await createRandomStudents();

  const mushaf = await createMushaf();

  await seedChapters();
  const juzs = await seedJuzs();
  await seedHizbs(juzs); // after juzs: Hizb.juzNumber references Juz.id
  await seedPages(mushaf.sourceMushafId);
  console.log("seed!");
}

main()
  .then(async () => {
    await db.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  });
