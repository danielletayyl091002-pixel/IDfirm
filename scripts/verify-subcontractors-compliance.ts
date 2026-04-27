/**
 * Verify (slice 3E compliance + ratings + metrics): compliance docs CRUD,
 * expiry status auto-classification, getExpiring; ratings UNIQUE per
 * assignment; metrics reliability bps formula + refresh.
 */
import "dotenv/config";
import { sql as dsql } from "drizzle-orm";
import { subcontractorComplianceDocs } from "@/lib/db/schema";
import {
  proposeAssignment, approveAssignment, completeAssignment,
} from "@/lib/db/queries/subcontractor-assignments";
import {
  createCompliance, getExpiring, computeStatus, listCompliance,
} from "@/lib/db/queries/subcontractor-compliance";
import {
  rateAssignment, listRatings,
} from "@/lib/db/queries/subcontractor-ratings";
import {
  refreshSubcontractorMetrics, refreshAllSubcontractorMetrics, getMetrics,
} from "@/lib/db/queries/subcontractor-metrics";
import {
  FIRM_A, makeChecker, summarize, getFirstProjectId, getFirstSubId,
  getOwnerUserId, withFirm,
} from "./_helpers/subcontractor-fixtures";

async function main() {
  console.log("=== Slice 3E Subcontractors Verify (compliance) ===\n");
  const { check, failures } = makeChecker();

  const subForDoc = await getFirstSubId(FIRM_A);

  // 1. Compliance status classification
  console.log("1. Compliance");
  const expiringSoonDate = new Date(Date.now() + 10 * 86_400_000)
    .toISOString().slice(0, 10);
  const docExpiring = await createCompliance(FIRM_A,
    { subcontractorId: subForDoc, docType: "[verify-comp] LicenseA", expiresOn: expiringSoonDate }, null);
  check(docExpiring.status === "expiring",
    `expiring within 30d → status=expiring (got ${docExpiring.status})`);
  const expiredDate = new Date(Date.now() - 10 * 86_400_000)
    .toISOString().slice(0, 10);
  const docExpired = await createCompliance(FIRM_A,
    { subcontractorId: subForDoc, docType: "[verify-comp] LicenseB", expiresOn: expiredDate }, null);
  check(docExpired.status === "expired",
    `past-date → status=expired (got ${docExpired.status})`);
  const expiring30 = await getExpiring(FIRM_A, 30);
  check(expiring30.some((d) => d.id === docExpiring.id),
    "getExpiring(30) includes near-expiry doc");
  check(computeStatus("valid", null) === "valid", "computeStatus null → valid");
  check(computeStatus("revoked", "2030-01-01") === "revoked", "revoked is sticky");
  void listCompliance;

  // 2. Ratings + UNIQUE + metrics
  console.log("\n2. Ratings + metrics");
  // Create + complete an assignment so we can rate it.
  const projForAssign = await getFirstProjectId(FIRM_A);
  const a1 = await proposeAssignment(FIRM_A, {
    subcontractorId: subForDoc, projectId: projForAssign,
    trade: "general", startDate: "2026-09-01", endDate: "2026-09-10",
  }, null);
  await approveAssignment(FIRM_A, a1.id, null);
  await completeAssignment(FIRM_A, a1.id, null);

  const ownerId = await getOwnerUserId(FIRM_A);
  const r1 = await rateAssignment(FIRM_A,
    { assignmentId: a1.id, stars: 4, onTime: true, qualityAcceptable: true }, ownerId);
  check(r1.ok, `rateAssignment ok (${r1.ok ? "" : (r1 as { error: string }).error})`);
  // Duplicate rating must fail (UNIQUE constraint).
  const dup = await rateAssignment(FIRM_A, { assignmentId: a1.id, stars: 5 }, ownerId)
    .catch((e: unknown) => ({ ok: false, error: String(e) }));
  check(!dup.ok, "duplicate rating per assignment is rejected");
  const ratings = await listRatings(FIRM_A, subForDoc);
  check(ratings.some((r) => r.assignmentId === a1.id), "listRatings returns the new rating");

  await refreshSubcontractorMetrics(FIRM_A, subForDoc);
  const metrics = await getMetrics(FIRM_A, subForDoc);
  check(metrics !== null, "metrics row exists after refresh");
  if (metrics) {
    check(
      metrics.reliabilityScoreBps !== null
      && metrics.reliabilityScoreBps >= 0
      && metrics.reliabilityScoreBps <= 10000,
      `reliability_score_bps in 0..10000 (got ${metrics.reliabilityScoreBps})`,
    );
    check(metrics.totalAssignments >= 1,
      `total_assignments tracked (${metrics.totalAssignments})`);
  }
  const refreshedCount = await refreshAllSubcontractorMetrics(FIRM_A);
  check(refreshedCount >= 5, `refreshAll touched all subs (${refreshedCount})`);

  // Cleanup verify-only artifacts.
  await withFirm(FIRM_A, async (tx) => {
    const ids = [a1.id];
    const idArr = `ARRAY[${ids.map((id) => `'${id}'`).join(",")}]::uuid[]`;
    await tx.execute(dsql.raw(`DELETE FROM subcontractor_ratings WHERE assignment_id = ANY(${idArr})`));
    await tx.execute(dsql.raw(`DELETE FROM subcontractor_availability WHERE linked_assignment_id = ANY(${idArr})`));
    await tx.execute(dsql.raw(`DELETE FROM subcontractor_project_assignments WHERE id = ANY(${idArr})`));
    await tx.delete(subcontractorComplianceDocs)
      .where(dsql`doc_type LIKE '[verify-comp]%'`);
  });

  summarize(failures);
}

main().catch((e) => { console.error("verify-subcontractors-compliance errored:", e); process.exit(2); });
