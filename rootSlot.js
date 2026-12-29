// scripts/backfillRootSlots.js
// Run with: node scripts/backfillRootSlots.js

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

// tweak if you want to process in smaller/larger chunks
const BATCH_SIZE = 500;

async function findRootSlotFor(slotId) {
  // Uses the same recursive query pattern you’re using now.
  // We keep it as close as possible so behavior matches your current code.
  const result = await prisma.$queryRawUnsafe(`
    WITH RECURSIVE parent AS (
        SELECT s.*
        FROM "Slot" s
        WHERE s.id = ${slotId}
        UNION ALL
        SELECT p.*
        FROM "Slot" p
        INNER JOIN parent c ON p.id = c."parentId"
        WHERE c."parentId" IS NOT NULL
    )
    SELECT *
    FROM parent
    ORDER BY id ASC
    LIMIT 1;
  `);

  if (!result || result.length === 0) {
    return null;
  }

  // This is your "grandParent"/root slot according to the existing logic
  return result[0];
}

async function backfillRootSlots() {
  console.log('Starting backfill of rootSlotId for Slot records...');

  let skip = 0;
  let totalProcessed = 0;

  while (true) {
    // Fetch a batch of slots that still need rootSlotId filled
    const slots = await prisma.slot.findMany({
      where: {
        deleted: false,
        rootParentId: null,
      },
      select: {
        id: true,
      },
      skip,
      take: BATCH_SIZE,
      orderBy: { id: 'asc' },
    });

    if (slots.length === 0) {
      break;
    }

    console.log(
      `Processing batch: ids ${slots[0].id} - ${
        slots[slots.length - 1].id
      } (count: ${slots.length})`
    );

    // Process each slot in the batch
    for (const slot of slots) {
      try {
        const root = await findRootSlotFor(slot.id);

        if (!root) {
          console.warn(`No root found for slot ${slot.id}, skipping`);
          continue;
        }

        // Build the update payload
        const data = {
          rootParentId: root.id,
        };

        await prisma.slot.update({
          where: { id: slot.id },
          data,
        });

        totalProcessed += 1;
        if (totalProcessed % 100 === 0) {
          console.log(`Updated ${totalProcessed} slots so far...`);
        }
      } catch (err) {
        console.error(`Error processing slot ${slot.id}:`, err);
      }
    }

    skip += BATCH_SIZE;
  }

  console.log(`Backfill complete. Total slots updated: ${totalProcessed}`);
}

backfillRootSlots()
  .catch((e) => {
    console.error('Fatal error during backfill:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
