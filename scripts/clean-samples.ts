/**
 * Removes the sample professionals added by scripts/seed-samples.ts, and nothing else.
 *
 *   npm run samples:clean                        # the database in .env (refuses a non-local host)
 *   npm run samples:clean -- --allow-remote      # e.g. the production database, on purpose
 *   npm run samples:clean -- --dry-run           # count only
 *
 * A row is removed only if BOTH markers agree: the user's email is @sample.fixeditnow.test AND their worker profile
 * is isSample. Their worker profile, services and any favorites go with them (cascade); samples cannot be booked or
 * reviewed, so nothing else refers to them.
 */
import { createScriptClient } from "./db.js";
import { guardDatabase, parseArgs } from "./perf-common.js";

const SAMPLE_EMAIL_DOMAIN = "sample.fixeditnow.test";

async function main() {
  const args = parseArgs();
  const host = guardDatabase(args, "remove sample professionals");
  const prisma = createScriptClient();
  try {
    const where = { email: { endsWith: `@${SAMPLE_EMAIL_DOMAIN}` }, workerProfile: { isSample: true } };
    const count = await prisma.user.count({ where });
    const odd = await prisma.user.count({ where: { email: { endsWith: `@${SAMPLE_EMAIL_DOMAIN}` }, NOT: { workerProfile: { isSample: true } } } });
    if (odd > 0) console.warn(`${odd} user(s) at @${SAMPLE_EMAIL_DOMAIN} are not marked as samples and are left alone.`);
    const bookings = await prisma.booking.count({ where: { workerProfile: { isSample: true } } });
    if (bookings > 0) throw new Error(`${bookings} booking(s) refer to sample profiles; refusing to delete. Investigate first.`);
    if (args.flags.has("dry-run")) {
      console.log(`Dry run on ${host}: ${count} sample professionals would be removed.`);
      return;
    }
    const removed = await prisma.user.deleteMany({ where });
    console.log(`Removed ${removed.count} sample professionals from ${host}.`);
  } finally {
    await prisma.$disconnect();
  }
}

await main();
