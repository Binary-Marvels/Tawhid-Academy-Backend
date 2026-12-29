import db from "../../db";

const unSequencedUnits = async ({
  courseId,
  search,
  skip,
  take,
}: {
  courseId: number;
  search: string;
  skip: number;
  take: number;
}) => {
  const units = await db.unit.findMany({
    where: {
      deleted: false,
    },
    select: {
      id: true,
      title: true,
      description: true,
      createdAt: true,
      updatedAt: true,
      UnitSequence: { where: { deleted:false,courseId: +courseId } },
      Illustration: {
        select: {
          id: true,
          url: true,
          mimeType: true,
        },
      },
      _count: {
        select: {
          Lesson: { where: { deleted: false } },
          Quiz: { where: { deleted: false } },
        },
      },
    },
    skip,
    take,
  });

  // Transform the data to match your original response format

  // Count total units for pagination metadata
  const count = await db.unit.count({
    where: {
      deleted: false,

      ...(search && {
        title: {
          contains: search,
          mode: "insensitive",
        },
      }),
    },
  });
  return { units, count };
};
const sequencedUnits = async ({
  courseId,
  search,
  skip,
  take,
}: {
  courseId: number;
  search: string;
  skip: number;
  take: number;
}) => {
  const unitsWithSequence = await db.unitSequence.findMany({
    where: {
      deleted: false,
      Unit: {
        deleted: false,
        ...(courseId && {
          Course: {
            some: {
              id: +courseId,
            },
          },
        }),
        ...(search && {
          title: {
            contains: search,
            mode: "insensitive",
          },
        }),
      },
    },
    distinct: ["unitId"],
    select: {
      id: true,
      sequence: true,
      Unit: {
        select: {
          id: true,
          title: true,
          description: true,
          createdAt: true,
          updatedAt: true,
          Illustration: {
            select: {
              id: true,
              url: true,
              mimeType: true,
            },
          },
          _count: {
            select: {
              Lesson: { where: { deleted: false } },
              Quiz: { where: { deleted: false } },
            },
          },
        },
      },
    },
    orderBy: {
      sequence: "asc",
    },
    skip,
    take,
  });

  // Transform the data to match your original response format
  const units = unitsWithSequence?.map(({ Unit, sequence }) => ({
    ...Unit,
    sequence, // Include sequence if needed
  }));

  // Count total units for pagination metadata
  const count = await db.unit.count({
    where: {
      deleted: false,
      ...(courseId && {
        Course: {
          some: {
            id: +courseId,
          },
        },
      }),
      ...(search && {
        title: {
          contains: search,
          mode: "insensitive",
        },
      }),
    },
  });
  return { units, count };
};

/**
 * Keep a unit's per-course order (UnitSequence) in step with the courses it is
 * linked to (Unit.Course).
 *
 * Moving a unit between courses only changed the Unit.Course link. The old
 * course kept a live UnitSequence row, so it still listed the moved unit and its
 * lesson flow still saw a "next" unit after the real last one, which meant the
 * course never completed and the next course never started. The new course
 * got no row, so the unit was missing from its flow.
 *
 * Rows for courses the unit left are soft deleted; courses it joined get a row
 * at the end of that course (an old soft-deleted row is revived, because
 * (courseId, unitId) is unique).
 */
const syncUnitSequences = async ({
  unitId,
  courseIds,
}: {
  unitId: number;
  courseIds: number[];
}) => {
  const wanted = new Set(courseIds.map(Number));

  const rows = await db.unitSequence.findMany({
    where: { unitId },
    select: { id: true, courseId: true, deleted: true },
  });

  const toRemove = rows
    .filter((row) => !row.deleted && !wanted.has(row.courseId))
    .map((row) => row.id);

  if (toRemove.length > 0) {
    await db.unitSequence.updateMany({
      where: { id: { in: toRemove } },
      data: { deleted: true },
    });
  }

  for (const courseId of wanted) {
    const existing = rows.find((row) => row.courseId === courseId);
    if (existing && !existing.deleted) continue;

    const last = await db.unitSequence.findFirst({
      where: { courseId, deleted: false },
      orderBy: { sequence: "desc" },
      select: { sequence: true },
    });
    const sequence = (last?.sequence ?? 0) + 1;

    if (existing) {
      await db.unitSequence.update({
        where: { id: existing.id },
        data: { deleted: false, sequence },
      });
    } else {
      await db.unitSequence.create({
        data: { courseId, unitId, sequence },
      });
    }
  }

  return { removed: toRemove.length };
};

export { unSequencedUnits, sequencedUnits, syncUnitSequences };
