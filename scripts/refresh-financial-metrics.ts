/**
 * Orchestrator: refresh all financial intelligence snapshots for both firms.
 * Idempotent — re-runs UPSERT with current values.
 */

import "dotenv/config";
import { sql as pgSql } from "@/lib/db/client";
import { refreshAllFinancialMetrics } from "@/lib/db/queries/financial-metrics";
import { FIRM_A, FIRM_B } from "@/tests/rls/fixtures";

async function main() {
  for (const firmId of [FIRM_A, FIRM_B]) {
    console.log(`Refreshing financial metrics for ${firmId}...`);
    await refreshAllFinancialMetrics(firmId);
  }
  console.log("done.");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => pgSql.end());
