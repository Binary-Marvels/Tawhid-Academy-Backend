// scripts/backfillRootSlots.js
// Run with: node scripts/backfillRootSlots.js

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const run =async ()=>{

 try {
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS idx_slot_user_lookup 
      ON "_SlotToUser" ("B", "A");
    `);

    return { message: "Index created successfully" };
  } catch (error) {
    console.error(error);
    return { error: "Failed to create index" }
  }

}

 
run()