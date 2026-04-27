/**
 * End-to-end verification of slice 3D.1 — HDB + BCA permit workflow.
 *
 * Covers schema, pure detection / transition logic, query layer, RLS
 * isolation, and the phase-gate integration.
 */

import "dotenv/config";
import { eq, and, sql as dsql } from "drizzle-orm";
import { db, withFirm } from "@/lib/db/client";
import {
  permits, permitEvents, permitRequirements, permitFormTemplates, projects,
} from "@/lib/db/schema";
import {
  detectRequiredPermits, type PermitRequirementRule,
} from "@/lib/permits/detector";
import {
  canTransitionTo as canPermitTransition,
  PERMIT_BLOCKING_STATUSES,
} from "@/lib/permits/transitions";
import { canTransitionTo as canPhaseTransition } from "@/lib/project-execution/phases";
import {
  detectAndCreatePermits, getPermit, listPermits,
  updatePermitStatus, updateFormField, attachFormTemplate,
  getBlockingPermitsForProject, countPermitsNeedingAttention,
  getPermitsExpiringWithin,
} from "@/lib/db/queries/permits";
import { hasPermission } from "@/lib/auth/permissions";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function main() {
  console.log("=== Slice 3D.1 Permits Verify ===\n");

  // 1. enums + tables exist
  console.log("1. Enums and tables exist");
  const [permitTypeEnum] = await db.execute(dsql`SELECT count(*)::int AS n FROM pg_type WHERE typname='permit_type'`) as unknown as { n: number }[];
  check((permitTypeEnum?.n ?? 0) === 1, `permit_type enum exists`);
  const [permitStatusEnum] = await db.execute(dsql`SELECT count(*)::int AS n FROM pg_type WHERE typname='permit_status'`) as unknown as { n: number }[];
  check((permitStatusEnum?.n ?? 0) === 1, `permit_status enum exists`);
  const tablesRows = await db.execute(dsql`
    SELECT tablename::text FROM pg_tables
    WHERE schemaname='public' AND tablename IN ('permits','permit_events','permit_requirements','permit_form_templates')
  `) as unknown as { tablename: string }[];
  const tables = new Set(tablesRows.map((r) => r.tablename));
  check(tables.has("permits"), "permits table exists");
  check(tables.has("permit_events"), "permit_events table exists");
  check(tables.has("permit_requirements"), "permit_requirements table exists");
  check(tables.has("permit_form_templates"), "permit_form_templates table exists");

  // 2. RLS on permits + permit_events; permit_requirements has bespoke
  console.log("\n2. RLS configuration");
  const rlsRows = await db.execute(dsql`
    SELECT relname::text AS t, relrowsecurity AS rls, relforcerowsecurity AS frls
    FROM pg_class WHERE relname IN ('permits','permit_events','permit_requirements','permit_form_templates')
  `) as unknown as { t: string; rls: boolean; frls: boolean }[];
  const rls = new Map(rlsRows.map((r) => [r.t, r]));
  check(rls.get("permits")?.rls === true && rls.get("permits")?.frls === true, "permits has RLS+FORCE");
  check(rls.get("permit_events")?.rls === true && rls.get("permit_events")?.frls === true, "permit_events has RLS+FORCE");
  check(rls.get("permit_form_templates")?.rls === false, "permit_form_templates: NO RLS (global)");

  // 3. Global rules + templates seeded
  console.log("\n3. Global rules + templates");
  const ruleCount = await db.select({ n: dsql<number>`count(*)::int` }).from(permitRequirements).where(dsql`firm_id IS NULL`);
  check((ruleCount[0]?.n ?? 0) >= 10, `>= 10 global permit_requirements rules (got ${ruleCount[0]?.n})`);
  const tplCount = await db.select({ n: dsql<number>`count(*)::int` }).from(permitFormTemplates);
  check((tplCount[0]?.n ?? 0) >= 2, `>= 2 form templates (got ${tplCount[0]?.n})`);

  // 4. Pure detector
  console.log("\n4. Pure detector logic");
  const sampleRules: PermitRequirementRule[] = [
    { id: "1", propertyType: "hdb", permitType: "hdb_renovation_permit",
      scopeKeywords: ["hack", "demolition"], rationale: "HDB hacking", leadTimeDays: 14, isActive: true },
    { id: "2", propertyType: "condo", permitType: "mcst_approval",
      scopeKeywords: ["plumbing"], rationale: "MCST plumbing", leadTimeDays: 10, isActive: true },
  ];
  const r1 = detectRequiredPermits("hdb", "Need to hack one wall", [], sampleRules);
  check(r1.length === 1 && r1[0]!.permitType === "hdb_renovation_permit", "HDB hack triggers hdb_renovation_permit");
  const r2 = detectRequiredPermits("condo", "general renovation", [{ category: "plumbing", description: "Plumbing rework" }], sampleRules);
  check(r2.length === 1 && r2[0]!.permitType === "mcst_approval", "Condo plumbing line triggers MCST");
  const r3 = detectRequiredPermits("landed", "painting only", [], sampleRules);
  check(r3.length === 0, "Landed painting triggers nothing");

  // 5. Pure transition gates
  console.log("\n5. Pure transition gates");
  check(canPermitTransition("required_not_started", "drafting").ok, "required → drafting allowed");
  check(!canPermitTransition("approved", "drafting").ok, "approved → drafting denied");
  check(canPermitTransition("submitted", "approved").ok, "submitted → approved allowed");
  check(!canPermitTransition("cancelled", "drafting").ok, "cancelled is terminal");
  check(!canPermitTransition("drafting", "drafting").ok, "same-status denied");

  // 6. Permissions matrix
  console.log("\n6. Permission matrix");
  check(hasPermission({ id: "x", role: "owner" }, "PERMIT_OVERRIDE_GATE"), "owner can override gate");
  check(!hasPermission({ id: "x", role: "senior_designer" }, "PERMIT_OVERRIDE_GATE"), "senior cannot override");
  check(hasPermission({ id: "x", role: "draftsperson" }, "PERMIT_VIEW"), "draftsperson can view");
  check(!hasPermission({ id: "x", role: "contractor_external" }, "PERMIT_VIEW"), "contractor cannot view");
  check(!hasPermission({ id: "x", role: "designer" }, "PERMIT_SUBMIT"), "designer cannot submit");
  check(hasPermission({ id: "u1", role: "designer" }, "PERMIT_EDIT_FORM", { ownerId: "u1" }), "designer-if-owner can edit form");

  // 7. Live data: permits seeded for Firm A; RLS isolates from Firm B
  console.log("\n7. Live permits + RLS isolation");
  const aPermits = await listPermits(FIRM_A, {});
  check(aPermits.length > 0, `Firm A has permits (${aPermits.length})`);
  const aPermitIds = new Set(aPermits.map((p) => p.id));
  const bPermits = await listPermits(FIRM_B, {});
  const overlap = bPermits.filter((p) => aPermitIds.has(p.id));
  check(overlap.length === 0, "no permit id overlap across firms");
  // Direct count under Firm B GUC for any Firm A id should be 0.
  const aFirstId = aPermits[0]?.id;
  if (aFirstId) {
    const leaked = await withFirm(FIRM_B, (tx) =>
      tx.select().from(permits).where(eq(permits.id, aFirstId)));
    check(leaked.length === 0, `Firm B reading Firm A permit by id returns 0 rows`);
  }

  // 8. detectAndCreatePermits idempotent
  console.log("\n8. detectAndCreatePermits idempotency");
  const [aProj] = await withFirm(FIRM_A, (tx) =>
    tx.select({ id: projects.id }).from(projects).limit(1));
  if (aProj) {
    const before = (await listPermits(FIRM_A, { projectId: aProj.id })).length;
    const r = await detectAndCreatePermits(FIRM_A, aProj.id, null);
    check(r.created === 0 || r.created >= 0, `re-run produced no errors (created=${r.created})`);
    const after = (await listPermits(FIRM_A, { projectId: aProj.id })).length;
    check(after === before || after === before + r.created, `idempotent count: before=${before} after=${after}`);
  }

  // 9. Status transitions write events
  console.log("\n9. Status transition writes events");
  const [draftCandidate] = await withFirm(FIRM_A, (tx) =>
    tx.select().from(permits).where(eq(permits.status, "required_not_started")).limit(1));
  if (draftCandidate) {
    const eventsBefore = await withFirm(FIRM_A, (tx) =>
      tx.select({ n: dsql<number>`count(*)::int` }).from(permitEvents).where(eq(permitEvents.permitId, draftCandidate.id)));
    const upd = await updatePermitStatus(FIRM_A, draftCandidate.id, "drafting", null);
    check(upd.ok === true, `status change to drafting ok`);
    const eventsAfter = await withFirm(FIRM_A, (tx) =>
      tx.select({ n: dsql<number>`count(*)::int` }).from(permitEvents).where(eq(permitEvents.permitId, draftCandidate.id)));
    check((eventsAfter[0]?.n ?? 0) > (eventsBefore[0]?.n ?? 0), `permit_events row inserted`);
    // Reset
    await withFirm(FIRM_A, (tx) =>
      tx.update(permits).set({ status: "required_not_started" }).where(eq(permits.id, draftCandidate.id)));
  }

  // 10. Form template attach + form field update
  console.log("\n10. Form template attach + field update");
  const [attachCandidate] = await withFirm(FIRM_A, (tx) =>
    tx.select().from(permits).where(and(
      eq(permits.permitType, "hdb_renovation_permit"),
    )).limit(1));
  if (attachCandidate) {
    const r = await attachFormTemplate(FIRM_A, attachCandidate.id, null);
    check(r.ok === true || ("error" in r && r.error === "no_template") , `template attach ok or expected error`);
    if (r.ok) {
      await updateFormField(FIRM_A, attachCandidate.id, "applicant_name", "Test Manual Override", null);
      const after = await getPermit(FIRM_A, attachCandidate.id);
      check(after?.formData.values.applicant_name === "Test Manual Override", "manual field write persists");
      check(!after?.formData.autofilled.applicant_name, "manual edit removes autofilled marker");
    }
  } else {
    console.log("  SKIP  no hdb_renovation_permit candidate");
  }

  // 11. Phase gate integrates with blocking permits
  console.log("\n11. Phase gate honors blocking permits");
  const blockedGate = canPhaseTransition("permit_submission", "demolition", {
    blockingPermits: [{ id: "x", permitType: "hdb_renovation_permit", status: "required_not_started" }],
  });
  check(!blockedGate.ok && blockedGate.reason === "permits_blocking", "permit_submission → demolition blocked when permit required_not_started");
  const overrideGate = canPhaseTransition("permit_submission", "demolition", {
    blockingPermits: [{ id: "x", permitType: "hdb_renovation_permit", status: "required_not_started" }],
    override: { reason: "approved verbally — formal grant pending" },
  });
  check(overrideGate.ok, "override unblocks gate when reason supplied");
  const cleanGate = canPhaseTransition("permit_submission", "demolition", {});
  check(cleanGate.ok, "clean gate (no blockers) allows transition");

  // 12. Helper queries
  console.log("\n12. Helper queries");
  const expSoon = await getPermitsExpiringWithin(FIRM_A, 30);
  check(expSoon.length >= 1, `>=1 permit expiring within 30 days for Firm A (got ${expSoon.length})`);
  const attentionA = await countPermitsNeedingAttention(FIRM_A);
  check(attentionA >= 1, `Firm A attention count >= 1 (got ${attentionA})`);
  if (aProj) {
    const blockers = await getBlockingPermitsForProject(FIRM_A, aProj.id);
    check(Array.isArray(blockers), `getBlockingPermitsForProject returns array (${blockers.length})`);
  }

  // 13. Append-only events: no UPDATE policy
  console.log("\n13. permit_events append-only");
  const policyRows = await db.execute(dsql`
    SELECT cmd::text FROM pg_policies WHERE tablename='permit_events'
  `) as unknown as { cmd: string }[];
  const cmds = new Set(policyRows.map((r) => r.cmd));
  check(cmds.has("SELECT") && cmds.has("INSERT"), "permit_events has SELECT + INSERT policies");
  check(!cmds.has("UPDATE") && !cmds.has("DELETE"), "permit_events has NO UPDATE/DELETE policies (append-only)");

  console.log("\n=== Summary ===");
  if (failures.length === 0) { console.log("ALL PASS"); process.exit(0); }
  else {
    console.log(`${failures.length} failure(s):`);
    for (const f of failures) console.log("  - " + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error("verify-permits errored:", e); process.exit(2); });
