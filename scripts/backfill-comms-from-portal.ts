/**
 * Idempotent one-shot: ingests past client_portal_events 'commented' +
 * 'rejected' rows as inbound comms_messages. Safe to re-run.
 */

import "dotenv/config";
import { db } from "@/lib/db/client";
import { firms } from "@/lib/db/schema";
import { backfillCommsFromPortalEvents } from "@/lib/db/queries/comms";

async function main() {
  const rows = await db.select({ id: firms.id, name: firms.name }).from(firms);
  let totalInserted = 0;
  for (const f of rows) {
    const { inserted } = await backfillCommsFromPortalEvents(f.id);
    console.log(`  ${f.name}: +${inserted} comms`);
    totalInserted += inserted;
  }
  console.log(`\nDone. ${totalInserted} rows inserted total.`);
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
