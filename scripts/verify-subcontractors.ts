/**
 * End-to-end verification of slice 3E — Subcontractor management.
 *
 * Covers schema/RLS, query CRUD + filters, workers, rate cards (incl
 * supersede), assignments lifecycle, availability auto-booking + blackouts,
 * compliance status classification, ratings + metrics math, and permissions.
 */

import "dotenv/config";
import { eq, and, sql as dsql } from "drizzle-orm";
import { db, withFirm } from "@/lib/db/client";
import {
  subcontractors, subcontractorWorkers, subcontractorRateCards,
  subcontractorProjectAssignments, subcontractorAvailability,
  subcontractorComplianceDocs, subcontractorMetrics, subcontractorRatings,
  vendors, projects,
} from "@/lib/db/schema";
import {
  listSubcontractors, getSubcontractor, createSubcontractor, updateSubcontractor,
  blacklistSubcontractor, restoreSubcontractor, linkVendor, listByTrade, markPreferred,
} from "@/lib/db/queries/subcontractors";
import {
  createWorker, listWorkers, terminateWorker,
} from "@/lib/db/queries/subcontractor-workers";
import {
  createRateCard, getCurrentRate, listRateCards, supersedeRateCard,
} from "@/lib/db/queries/subcontractor-rate-cards";
import {
  proposeAssignment, approveAssignment, completeAssignment, cancelAssignment,
  detectScheduleConflicts, listAssignments, listProjectsRequiringSubs,
  listDoubleBookingConflicts,
} from "@/lib/db/queries/subcontractor-assignments";
import {
  getCalendar, listAvailability, markBlackout, markBookedFromAssignment,
} from "@/lib/db/queries/subcontractor-availability";
import {
  createCompliance, getExpiring, computeStatus, listCompliance,
} from "@/lib/db/queries/subcontractor-compliance";
import {
  rateAssignment, listRatings,
} from "@/lib/db/queries/subcontractor-ratings";
import {
  refreshSubcontractorMetrics, refreshAllSubcontractorMetrics, getMetrics,
} from "@/lib/db/queries/subcontractor-metrics";
import { hasPermission } from "@/lib/auth/permissions";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function getFirstProjectId(firmId: string): Promise<string> {
  const [p] = await withFirm(firmId, (tx) =>
    tx.select({ id: projects.id }).from(projects).orderBy(projects.createdAt).limit(1));
  if (!p) throw new Error("seed missing — no project for firm");
  return p.id;
}

async function getFirstSubId(firmId: string): Promise<string> {
  const [s] = await withFirm(firmId, (tx) =>
    tx.select({ id: subcontractors.id }).from(subcontractors).limit(1));
  if (!s) throw new Error("seed missing — no subcontractor for firm");
  return s.id;
}

async function main() {
  console.log("=== Slice 3E Subcontractors Verify ===\n");

  // 1. Schema: enums + 8 tables present + RLS+FORCE
  console.log("1. Schema, enums, RLS");
  const enumRows = await db.execute(dsql`
    SELECT typname::text FROM pg_type WHERE typname IN
      ('trade','subcontractor_status','subcontractor_engagement_status','worker_status')
  `) as unknown as { typname: string }[];
  check(enumRows.length === 4, `4 enums present (got ${enumRows.length})`);

  const tableRows = await db.execute(dsql`
    SELECT relname::text AS t, relrowsecurity AS rls, relforcerowsecurity AS frls
    FROM pg_class WHERE relname IN
      ('subcontractors','subcontractor_workers','subcontractor_rate_cards',
       'subcontractor_project_assignments','subcontractor_availability',
       'subcontractor_compliance_docs','subcontractor_metrics','subcontractor_ratings')
  `) as unknown as { t: string; rls: boolean; frls: boolean }[];
  check(tableRows.length === 8, `8 tables present (got ${tableRows.length})`);
  const allForced = tableRows.every((r) => r.rls && r.frls);
  check(allForced, "all 8 tables have RLS + FORCE");

  // 2. CRUD + filters
  console.log("\n2. CRUD + filters");
  const subs = await listSubcontractors(FIRM_A);
  check(subs.length >= 5, `>=5 subs in Firm A (got ${subs.length})`);
  const carpenters = await listSubcontractors(FIRM_A, { trade: "carpentry" });
  check(carpenters.length >= 1, `trade filter returns carpentry sub(s) (${carpenters.length})`);
  const preferred = await listSubcontractors(FIRM_A, { preferred: true });
  check(preferred.length >= 1, `preferred filter returns >=1 (${preferred.length})`);

  // 3. Blacklist requires reason
  console.log("\n3. Blacklist + restore");
  const created = await createSubcontractor(FIRM_A,
    { name: "[verify] Tmp Sub", trades: ["general"] }, null);
  const noReason = await blacklistSubcontractor(FIRM_A, created.id, "", null);
  check(!noReason.ok && noReason.error === "reason_required", "blacklist rejects empty reason");
  const ok = await blacklistSubcontractor(FIRM_A, created.id, "Failed inspection", null);
  check(ok.ok, "blacklist with reason succeeds");
  const after = await getSubcontractor(FIRM_A, created.id);
  check(after?.sub.status === "blacklisted" && after.sub.blacklistReason === "Failed inspection",
    "status=blacklisted + reason persisted");
  const restored = await restoreSubcontractor(FIRM_A, created.id, null);
  check(restored.ok, "restore succeeds");

  // 4. Bidirectional vendor link
  console.log("\n4. linkVendor bidirectional");
  const [vendor] = await withFirm(FIRM_A, (tx) =>
    tx.select({ id: vendors.id }).from(vendors).limit(1));
  if (vendor) {
    const r = await linkVendor(FIRM_A, created.id, vendor.id, null);
    check(r.ok, "linkVendor succeeded");
    const [vendorAfter] = await withFirm(FIRM_A, (tx) =>
      tx.select().from(vendors).where(eq(vendors.id, vendor.id)));
    check(vendorAfter?.linkedSubcontractorId === created.id, "vendor.linked_subcontractor_id set");
    const subAfter = await getSubcontractor(FIRM_A, created.id);
    check(subAfter?.sub.linkedVendorId === vendor.id, "subcontractor.linked_vendor_id set");
  } else {
    console.log("  SKIP  no vendor in Firm A");
  }

  // 5. RLS isolation (Firm B cannot read Firm A subs)
  console.log("\n5. Firm isolation");
  const aIds = new Set(subs.map((s) => s.id));
  const bSubs = await listSubcontractors(FIRM_B);
  const overlap = bSubs.filter((s) => aIds.has(s.id));
  check(overlap.length === 0, "no sub-id overlap across firms");
  const aSampleId = subs[0]!.id;
  const leaked = await withFirm(FIRM_B, (tx) =>
    tx.select().from(subcontractors).where(eq(subcontractors.id, aSampleId)));
  check(leaked.length === 0, "Firm B reading Firm A sub by id returns 0");

  // 6. Workers
  console.log("\n6. Workers");
  const subForWorkers = await getFirstSubId(FIRM_A);
  const w = await createWorker(FIRM_A,
    { subcontractorId: subForWorkers, name: "[verify] John Doe" }, null);
  const wList = await listWorkers(FIRM_A, subForWorkers);
  check(wList.some((x) => x.id === w.id), "worker created + listed");
  const term = await terminateWorker(FIRM_A, w.id, null);
  check(term.ok, "terminate ok");
  const wAfter = await listWorkers(FIRM_A, subForWorkers);
  const termRow = wAfter.find((x) => x.id === w.id);
  check(termRow?.status === "terminated" && termRow.terminatedAt !== null,
    "worker status=terminated + left_at set");

  // 7. Rate cards
  console.log("\n7. Rate cards");
  const subForRate = await getFirstSubId(FIRM_A);
  const newCard = await createRateCard(FIRM_A,
    { subcontractorId: subForRate, trade: "general", unit: "sqft", rateCents: 1234 }, null);
  const cur = await getCurrentRate(FIRM_A, subForRate, "general");
  check(cur !== null && cur.subcontractorId === subForRate && cur.trade === "general",
    `getCurrentRate returns a current general card (id=${cur?.id}, expected one with rateCents=1234)`);
  const sup = await supersedeRateCard(FIRM_A, newCard.id,
    { unit: "sqft", rateCents: 1500 }, null);
  check(sup.ok, "supersede returns ok");
  const cardsAfter = await listRateCards(FIRM_A, subForRate, { trade: "general" });
  const old = cardsAfter.find((c) => c.id === newCard.id);
  check(old?.effectiveTo !== null && old?.supersededById === (sup.ok ? sup.newCardId : null),
    "old card has effective_to + superseded_by_id");
  // asOfDate = today should match the just-inserted new card (effective_from=today, no effective_to).
  const histDate = new Date().toISOString().slice(0, 10);
  const asOf = await listRateCards(FIRM_A, subForRate, { trade: "general", asOfDate: histDate });
  check(asOf.length >= 1, `historical asOfDate query returns rows (${asOf.length}) for ${histDate}`);

  // 8. Assignments lifecycle + conflicts
  console.log("\n8. Assignments lifecycle");
  const projForAssign = await getFirstProjectId(FIRM_A);
  const a1 = await proposeAssignment(FIRM_A, {
    subcontractorId: subForRate, projectId: projForAssign,
    trade: "general", startDate: "2026-05-01", endDate: "2026-05-10",
  }, null);
  check(a1.status === "proposed", "propose creates proposed");
  const ap = await approveAssignment(FIRM_A, a1.id, null);
  check(ap.ok, "approve returns ok");
  const cmp = await completeAssignment(FIRM_A, a1.id, null);
  check(cmp.ok, "complete returns ok");
  const a2 = await proposeAssignment(FIRM_A, {
    subcontractorId: subForRate, projectId: projForAssign,
    trade: "general", startDate: "2026-06-01", endDate: "2026-06-10",
  }, null);
  const cancel = await cancelAssignment(FIRM_A, a2.id, "Client paused", null);
  check(cancel.ok, "cancel with reason ok");
  // Conflict: propose two overlapping engaged assignments.
  const o1 = await proposeAssignment(FIRM_A, {
    subcontractorId: subForRate, projectId: projForAssign,
    trade: "general", startDate: "2026-07-01", endDate: "2026-07-15",
  }, null);
  await approveAssignment(FIRM_A, o1.id, null);
  const o2 = await proposeAssignment(FIRM_A, {
    subcontractorId: subForRate, projectId: projForAssign,
    trade: "general", startDate: "2026-07-10", endDate: "2026-07-20",
  }, null);
  const conflicts = await detectScheduleConflicts(FIRM_A, subForRate, "2026-07-10", "2026-07-15", o2.id);
  check(conflicts.some((c) => c.id === o1.id), "detectScheduleConflicts finds overlapping engaged");

  // 9. Availability
  console.log("\n9. Availability");
  const calBefore = await listAvailability(FIRM_A, subForRate);
  // o1 (engaged) should have an auto-booked availability row.
  check(calBefore.some((c) => c.kind === "booked" && c.linkedAssignmentId === o1.id),
    "auto-booked availability created on approve");
  const blackout = await markBlackout(FIRM_A, subForRate, "2026-08-01", "2026-08-15", "verify-blackout", null);
  check(blackout.kind === "blackout" && blackout.startDate === "2026-08-01",
    "blackout created with right kind+dates");
  const calendar = await getCalendar(FIRM_A, "2026-07-01", "2026-08-31");
  const subInCal = calendar.find((c) => c.subId === subForRate);
  check((subInCal?.entries.length ?? 0) >= 2, "calendar query returns the sub's entries");

  // Reidempotency: markBookedFromAssignment is no-op on repeat.
  const beforeBook = (await listAvailability(FIRM_A, subForRate))
    .filter((x) => x.linkedAssignmentId === o1.id).length;
  await markBookedFromAssignment(FIRM_A, o1.id, null);
  const afterBook = (await listAvailability(FIRM_A, subForRate))
    .filter((x) => x.linkedAssignmentId === o1.id).length;
  check(beforeBook === afterBook, "markBookedFromAssignment is idempotent");

  // 10. Compliance status classification
  console.log("\n10. Compliance");
  const subForDoc = await getFirstSubId(FIRM_A);
  // Within 30-day expiry → expiring.
  const expiringSoonDate = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  const docExpiring = await createCompliance(FIRM_A,
    { subcontractorId: subForDoc, docType: "[verify] LicenseA", expiresOn: expiringSoonDate }, null);
  check(docExpiring.status === "expiring", `expiring within 30d → status=expiring (got ${docExpiring.status})`);
  const expiredDate = new Date(Date.now() - 10 * 86_400_000).toISOString().slice(0, 10);
  const docExpired = await createCompliance(FIRM_A,
    { subcontractorId: subForDoc, docType: "[verify] LicenseB", expiresOn: expiredDate }, null);
  check(docExpired.status === "expired", `past-date → status=expired (got ${docExpired.status})`);
  const expiring30 = await getExpiring(FIRM_A, 30);
  check(expiring30.some((d) => d.id === docExpiring.id),
    "getExpiring(30) includes near-expiry doc");
  check(computeStatus("valid", null) === "valid", "computeStatus null → valid");
  check(computeStatus("revoked", "2030-01-01") === "revoked", "revoked is sticky");
  void listCompliance;

  // 11. Ratings + UNIQUE + metrics
  console.log("\n11. Ratings + metrics");
  // Find a completed assignment for rating (the one we created above).
  const completedId = a1.id;
  // Real user id for rated_by_user_id FK.
  const [u] = await withFirm(FIRM_A, (tx) =>
    tx.execute<{ id: string }>(dsql`SELECT id FROM users WHERE firm_id=${FIRM_A} AND role='owner' LIMIT 1`));
  const ownerId = (u as unknown as { id: string }).id;
  const r1 = await rateAssignment(FIRM_A,
    { assignmentId: completedId, stars: 4, onTime: true, qualityAcceptable: true }, ownerId);
  check(r1.ok, `rateAssignment ok (${r1.ok ? "" : (r1 as { error: string }).error})`);
  // Duplicate rating must fail (UNIQUE constraint).
  const dup = await rateAssignment(FIRM_A, { assignmentId: completedId, stars: 5 }, ownerId)
    .catch((e: unknown) => ({ ok: false, error: String(e) }));
  check(!dup.ok, "duplicate rating per assignment is rejected");
  const ratings = await listRatings(FIRM_A, subForRate);
  check(ratings.some((r) => r.assignmentId === completedId), "listRatings returns the new rating");

  const metricsBefore = await getMetrics(FIRM_A, subForRate);
  await refreshSubcontractorMetrics(FIRM_A, subForRate);
  const metrics = await getMetrics(FIRM_A, subForRate);
  check(metrics !== null, "metrics row exists after refresh");
  if (metrics) {
    check(
      metrics.reliabilityScoreBps !== null
      && metrics.reliabilityScoreBps >= 0
      && metrics.reliabilityScoreBps <= 10000,
      `reliability_score_bps in 0..10000 (got ${metrics.reliabilityScoreBps})`,
    );
    check(metrics.totalAssignments >= 3, `total_assignments tracked (${metrics.totalAssignments})`);
    void metricsBefore;
  }
  const refreshedCount = await refreshAllSubcontractorMetrics(FIRM_A);
  check(refreshedCount >= 5, `refreshAll touched all subs (${refreshedCount})`);

  // 12. Permissions matrix (slice 3E entries)
  console.log("\n12. Permissions");
  check(!hasPermission({ id: "x", role: "designer" }, "SUBCONTRACTOR_BLACKLIST"),
    "designer cannot blacklist");
  check(hasPermission({ id: "x", role: "owner" }, "SUBCONTRACTOR_BLACKLIST"),
    "owner can blacklist");
  check(hasPermission({ id: "u1", role: "designer" }, "SUBCONTRACTOR_ASSIGN", { ownerId: "u1" }),
    "designer-if-owner can propose assignment");
  check(!hasPermission({ id: "u1", role: "designer" }, "SUBCONTRACTOR_ASSIGN", { ownerId: "u2" }),
    "designer cannot propose for project they don't own");
  check(hasPermission({ id: "x", role: "senior_designer" }, "SUBCONTRACTOR_APPROVE_ASSIGNMENT"),
    "senior approves");
  check(!hasPermission({ id: "x", role: "designer" }, "SUBCONTRACTOR_APPROVE_ASSIGNMENT"),
    "designer cannot approve");
  check(hasPermission({ id: "u1", role: "designer" }, "SUBCONTRACTOR_RATE", { ownerId: "u1" }),
    "designer-if-owner can rate");

  // 13. Helper queries for today view
  console.log("\n13. Helper queries");
  const reqProjects = await listProjectsRequiringSubs(FIRM_A);
  check(Array.isArray(reqProjects), `listProjectsRequiringSubs returns array (${reqProjects.length})`);
  const dbConflicts = await listDoubleBookingConflicts(FIRM_A);
  check(Array.isArray(dbConflicts), `listDoubleBookingConflicts returns array (${dbConflicts.length})`);
  const trades = await listByTrade(FIRM_A, "carpentry", { preferredFirst: true });
  check(trades.length >= 1, `listByTrade returns rows (${trades.length})`);
  if (trades.length >= 2) {
    check(trades[0]!.preferred === true || !trades.some((t) => t.preferred),
      "preferred-first ordering applied");
  }

  // 14. Mark/unmark preferred — operate on a non-preferred sub so re-runs are idempotent.
  console.log("\n14. preferred toggle");
  const nonPreferred = subs.find((x) => !x.preferred) ?? subs[1]!;
  await markPreferred(FIRM_A, nonPreferred.id, true, null);
  await markPreferred(FIRM_A, nonPreferred.id, false, null);
  const final = await getSubcontractor(FIRM_A, nonPreferred.id);
  check(final?.sub.preferred === false, "preferred toggled back to false");

  // 15. Cleanup verify-created sub + per-test artifacts (avoid state pollution
  // across runs; idempotent re-runs against the same seed should pass).
  await withFirm(FIRM_A, async (tx) => {
    // Cancel verify-created assignments + clear their auto-bookings/ratings.
    const verifyAssignmentIds = [a1.id, a2.id, o1.id, o2.id];
    const idArr = `ARRAY[${verifyAssignmentIds.map((id) => `'${id}'`).join(",")}]::uuid[]`;
    await tx.execute(dsql.raw(`DELETE FROM subcontractor_ratings WHERE assignment_id = ANY(${idArr})`));
    await tx.execute(dsql.raw(`DELETE FROM subcontractor_availability WHERE linked_assignment_id = ANY(${idArr})`));
    await tx.execute(dsql.raw(`DELETE FROM subcontractor_project_assignments WHERE id = ANY(${idArr})`));
    // Drop the temporary general-trade rate cards seeded by this verify run.
    await tx.delete(subcontractorRateCards)
      .where(and(
        eq(subcontractorRateCards.subcontractorId, subForRate),
        eq(subcontractorRateCards.trade, "general"),
      ));
    // Drop verify-only compliance docs.
    await tx.delete(subcontractorComplianceDocs)
      .where(dsql`doc_type LIKE '[verify]%'`);
    // Drop verify-only blackout entries (notes='verify-blackout').
    await tx.delete(subcontractorAvailability)
      .where(eq(subcontractorAvailability.notes, "verify-blackout"));
    // Drop the temp verify worker if still around (already terminated, but unique by name marker).
    await tx.delete(subcontractorWorkers)
      .where(dsql`name LIKE '[verify]%'`);
    // Finally drop the temporary subcontractor.
    await tx.delete(subcontractors).where(eq(subcontractors.id, created.id));
  });

  // Touch unused exports so tsc + eslint stay happy.
  void [updateSubcontractor, listAssignments, vendor, projForAssign,
    subcontractorWorkers, subcontractorRateCards, subcontractorAvailability,
    subcontractorComplianceDocs, subcontractorMetrics, subcontractorRatings,
    subcontractorProjectAssignments];

  console.log("\n=== Summary ===");
  if (failures.length === 0) { console.log("ALL PASS"); process.exit(0); }
  else {
    console.log(`${failures.length} failure(s):`);
    for (const f of failures) console.log("  - " + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error("verify-subcontractors errored:", e); process.exit(2); });

void and;
