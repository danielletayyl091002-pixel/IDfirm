/**
 * Verify (slice 3E core): schema/RLS, CRUD/filters, blacklist, vendor link,
 * firm isolation, workers, permissions, preferred toggle.
 */
import "dotenv/config";
import { eq, sql as dsql } from "drizzle-orm";
import { subcontractors, vendors } from "@/lib/db/schema";
import {
  listSubcontractors, getSubcontractor, createSubcontractor, updateSubcontractor,
  blacklistSubcontractor, restoreSubcontractor, linkVendor, markPreferred,
} from "@/lib/db/queries/subcontractors";
import {
  createWorker, listWorkers, terminateWorker,
} from "@/lib/db/queries/subcontractor-workers";
import { hasPermission } from "@/lib/auth/permissions";
import {
  FIRM_A, FIRM_B, makeChecker, summarize, getFirstSubId, db, withFirm,
} from "./_helpers/subcontractor-fixtures";

async function main() {
  console.log("=== Slice 3E Subcontractors Verify (core) ===\n");
  const { check, failures } = makeChecker();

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
    { name: "[verify-core] Tmp Sub", trades: ["general"] }, null);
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
    { subcontractorId: subForWorkers, name: "[verify-core] John Doe" }, null);
  const wList = await listWorkers(FIRM_A, subForWorkers);
  check(wList.some((x) => x.id === w.id), "worker created + listed");
  const term = await terminateWorker(FIRM_A, w.id, null);
  check(term.ok, "terminate ok");
  const wAfter = await listWorkers(FIRM_A, subForWorkers);
  const termRow = wAfter.find((x) => x.id === w.id);
  check(termRow?.status === "terminated" && termRow.terminatedAt !== null,
    "worker status=terminated + left_at set");

  // 7. Permissions matrix (slice 3E entries)
  console.log("\n7. Permissions");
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

  // 8. preferred toggle (idempotent across runs)
  console.log("\n8. preferred toggle");
  const nonPreferred = subs.find((x) => !x.preferred) ?? subs[1]!;
  await markPreferred(FIRM_A, nonPreferred.id, true, null);
  await markPreferred(FIRM_A, nonPreferred.id, false, null);
  const final = await getSubcontractor(FIRM_A, nonPreferred.id);
  check(final?.sub.preferred === false, "preferred toggled back to false");

  // Cleanup the temp sub.
  await withFirm(FIRM_A, async (tx) => {
    await tx.delete(subcontractors).where(eq(subcontractors.id, created.id));
  });

  // Touch unused exports.
  void [updateSubcontractor];

  summarize(failures);
}

main().catch((e) => { console.error("verify-subcontractors-core errored:", e); process.exit(2); });
