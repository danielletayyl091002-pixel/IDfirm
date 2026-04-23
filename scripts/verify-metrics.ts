/**
 * End-to-end verification of slice 3A.3 — computed metrics.
 *
 * 12 assertions across vendor / client / project / designer metrics.
 * All against the seeded dataset in Firm A. Run after pnpm db:seed +
 * pnpm exec tsx scripts/refresh-all-metrics.ts.
 *
 *   1-3.  Vendor metrics row exists, has sane shape, reliability ∈ [0, 10000]
 *   4-6.  Client metrics LTV, project counts, interaction signal
 *   7-9.  Project metrics budget/schedule/milestones
 *   10.   Designer metrics for seeded owner user
 *   11.   refresh-all-metrics runs without errors
 *   12.   RLS: Firm B cannot read Firm A's metrics
 */

import "dotenv/config";
import { withFirm } from "@/lib/db/client";
import {
  vendors, clients, projects, users, vendorMetrics, clientMetrics,
  projectMetrics, designerMetrics,
} from "@/lib/db/schema";
import { refreshAllForFirm } from "@/lib/db/queries/metrics";
import { eq } from "drizzle-orm";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function main() {
  console.log("=== Slice 3A.3 Metrics Verify ===\n");

  // Ensure fresh data.
  console.log("Refreshing metrics for Firm A...");
  const refreshRes = await refreshAllForFirm(FIRM_A);
  check(refreshRes.errors.length === 0, `refresh-all-metrics finished without per-entity errors (got ${refreshRes.errors.length})`);
  check(refreshRes.vendors + refreshRes.clients + refreshRes.projects + refreshRes.designers > 0,
    `refresh touched at least one entity (v=${refreshRes.vendors} c=${refreshRes.clients} p=${refreshRes.projects} d=${refreshRes.designers})`);

  // ── Vendor metrics ──
  console.log("\nVendor metrics");
  const [aVendor] = await withFirm(FIRM_A, (tx) => tx.select().from(vendors).limit(1));
  if (!aVendor) { console.log("  SKIP  Firm A has no seeded vendors"); process.exit(2); }
  const [vm] = await withFirm(FIRM_A, (tx) => tx.select().from(vendorMetrics).where(eq(vendorMetrics.vendorId, aVendor.id)));
  check(vm != null, "vendor_metrics row exists after refresh");
  if (vm) {
    check(vm.totalPoCount >= 0 && vm.activePoCount >= 0, "non-negative PO counts");
    check(vm.totalSpendCents >= 0, "non-negative total spend");
    if (vm.reliabilityScoreBps != null) {
      check(vm.reliabilityScoreBps >= 0 && vm.reliabilityScoreBps <= 10_000,
        `reliability ∈ [0, 10000] (got ${vm.reliabilityScoreBps})`);
    } else {
      check(true, "reliability is null (no delivery data yet — acceptable)");
    }
  }

  // ── Client metrics ──
  console.log("\nClient metrics");
  const [aClient] = await withFirm(FIRM_A, (tx) => tx.select().from(clients).limit(1));
  if (!aClient) { console.log("  SKIP  Firm A has no seeded clients"); process.exit(2); }
  const [cm] = await withFirm(FIRM_A, (tx) => tx.select().from(clientMetrics).where(eq(clientMetrics.clientId, aClient.id)));
  check(cm != null, "client_metrics row exists");
  if (cm) {
    check(cm.lifetimeValueCents >= 0, "LTV non-negative");
    check(cm.totalProjectCount >= cm.activeProjectCount, "total ≥ active project count");
    check(typeof cm.upsellCandidate === "boolean", "upsellCandidate is boolean");
  }

  // ── Project metrics ──
  console.log("\nProject metrics");
  const [aProject] = await withFirm(FIRM_A, (tx) => tx.select().from(projects).limit(1));
  if (!aProject) { console.log("  SKIP  Firm A has no seeded projects"); process.exit(2); }
  const [pm] = await withFirm(FIRM_A, (tx) => tx.select().from(projectMetrics).where(eq(projectMetrics.projectId, aProject.id)));
  check(pm != null, "project_metrics row exists");
  if (pm) {
    check(pm.budgetUsedCents >= 0, "budget_used non-negative");
    check(pm.openMilestones >= pm.overdueMilestones, "open ≥ overdue milestones");
    if (aProject.budgetTotalCents > 0 && pm.budgetUsedPctBps != null) {
      check(pm.budgetUsedPctBps >= 0, "budget_used_pct_bps non-negative");
    }
  }

  // ── Designer metrics ──
  console.log("\nDesigner metrics");
  const [aUser] = await withFirm(FIRM_A, (tx) => tx.select().from(users).limit(1));
  if (!aUser) { console.log("  SKIP  Firm A has no seeded users"); process.exit(2); }
  const [dm] = await withFirm(FIRM_A, (tx) => tx.select().from(designerMetrics).where(eq(designerMetrics.userId, aUser.id)));
  check(dm != null, "designer_metrics row exists");
  if (dm) {
    check(dm.activeProjectCount >= 0, "active_project_count non-negative");
    check(dm.revenueAttributableCents >= 0, "revenue_attributable non-negative");
  }

  // ── RLS isolation ──
  console.log("\nRLS: Firm B cannot read Firm A metrics");
  const firmBVendorMetrics = await withFirm(FIRM_B, (tx) =>
    tx.select().from(vendorMetrics).where(eq(vendorMetrics.vendorId, aVendor.id)));
  check(firmBVendorMetrics.length === 0, `Firm B sees 0 rows for Firm A vendor (got ${firmBVendorMetrics.length})`);
  const firmBClientMetrics = await withFirm(FIRM_B, (tx) =>
    tx.select().from(clientMetrics).where(eq(clientMetrics.clientId, aClient.id)));
  check(firmBClientMetrics.length === 0, `Firm B sees 0 rows for Firm A client (got ${firmBClientMetrics.length})`);

  console.log("\n=== Summary ===");
  if (failures.length === 0) { console.log("ALL PASS"); process.exit(0); }
  else {
    console.log(`${failures.length} failure(s):`);
    for (const f of failures) console.log("  - " + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error("verify-metrics errored:", e); process.exit(2); });
