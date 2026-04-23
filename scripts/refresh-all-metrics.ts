/**
 * Manual / cron-driven metrics refresh.
 *
 * Enumerates firms, refreshes all four *_metrics tables per firm, and
 * prints a summary. Per-entity errors are caught and reported; the script
 * exits with status 0 if every firm completed (even with entity-level
 * errors) — failing this script should only indicate infrastructural
 * issues, not data-quality ones.
 *
 * Runtime target: <5s per firm with ~50 entities. Production deployment
 * wires this to a cron or an inbound webhook after quarterly reporting.
 */

import "dotenv/config";
import { db } from "@/lib/db/client";
import { firms } from "@/lib/db/schema";
import { refreshAllForFirm } from "@/lib/db/queries/metrics";

async function main() {
  console.log("=== Metrics refresh ===\n");
  const allFirms = await db.select({ id: firms.id, name: firms.name }).from(firms);
  let totalErrors = 0;

  for (const firm of allFirms) {
    const start = Date.now();
    const res = await refreshAllForFirm(firm.id);
    const ms = Date.now() - start;
    console.log(
      `${firm.name.padEnd(30)} v=${res.vendors} c=${res.clients} p=${res.projects} d=${res.designers}  (${ms}ms)` +
      (res.errors.length > 0 ? `  ${res.errors.length} errors` : ""),
    );
    if (res.errors.length > 0) {
      for (const e of res.errors.slice(0, 5)) console.log(`  - ${e}`);
      if (res.errors.length > 5) console.log(`  ... + ${res.errors.length - 5} more`);
      totalErrors += res.errors.length;
    }
  }

  console.log(`\nDone. ${allFirms.length} firm(s) refreshed, ${totalErrors} per-entity errors.`);
  process.exit(0);
}

main().catch((e) => {
  console.error("refresh-all-metrics errored:", e);
  process.exit(2);
});
