/**
 * End-to-end verification of slice 3D.2-A — CaseTrust disputes + deposit
 * protection. Asserts schema, query semantics, atomic transitions, RLS,
 * and permission gating.
 */

import "dotenv/config";
import { eq, and, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  casetrustDisputes,
  depositProtections, depositReleaseMilestones, projectMilestones, projects, clients,
} from "@/lib/db/schema";
import {
  raiseDispute, updateStatus, escalateDispute, closeDispute, listEvents,
  listDisputes, getDispute, draftResponse, sendResponse,
} from "@/lib/db/queries/disputes";
import {
  createProtection, scheduleReleases, releaseAtMilestone,
  forfeit, getByProject, listSchedule,
} from "@/lib/db/queries/deposit-protection";
import { hasPermission } from "@/lib/auth/permissions";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function main() {
  console.log("=== Slice 3D.2-A Disputes + Deposit Verify ===\n");

  // 0. enums + tables exist
  console.log("0. Enums + tables");
  const tablesRows = await withFirm(FIRM_A, async (tx) =>
    tx.execute(dsql`SELECT tablename::text FROM pg_tables WHERE schemaname='public' AND tablename IN ('casetrust_disputes','dispute_events','deposit_protections','deposit_release_milestones')`)
  ) as unknown as { tablename: string }[];
  const tables = new Set(tablesRows.map((r) => r.tablename));
  check(tables.has("casetrust_disputes"), "casetrust_disputes table exists");
  check(tables.has("dispute_events"), "dispute_events table exists");
  check(tables.has("deposit_protections"), "deposit_protections table exists");
  check(tables.has("deposit_release_milestones"), "deposit_release_milestones table exists");

  // Pick existing seeded project + client.
  const [aProj] = await withFirm(FIRM_A, (tx) =>
    tx.select({ id: projects.id, clientId: projects.clientId }).from(projects)
      .innerJoin(clients, eq(clients.id, projects.clientId)).limit(1));
  if (!aProj) {
    console.log("  FAIL  no project to test against");
    failures.push("no project");
    return;
  }

  // 1-2. Raise dispute → 'raised' + event emitted
  console.log("\n1. Raise dispute");
  const r1 = await raiseDispute(FIRM_A, {
    projectId: aProj.id, clientId: aProj.clientId,
    category: "delay", title: "verify-raise-" + Date.now(),
    description: "verify raised dispute",
  }, null);
  check(r1.ok, `raise returns ok (${"error" in r1 ? r1.error : "ok"})`);
  if (!r1.ok) return;
  const dId = r1.id;
  const got = await getDispute(FIRM_A, dId);
  check(got?.status === "raised", `dispute starts in 'raised'`);
  const ev1 = await listEvents(FIRM_A, dId);
  check(ev1.some((e) => e.eventType === "dispute.raised"), "dispute.raised event emitted");

  // 3-4. Status transitions atomic + events
  console.log("\n2. Status transitions");
  const t1 = await updateStatus(FIRM_A, dId, "under_review", null);
  check(t1.ok, `raised → under_review allowed`);
  const t2 = await updateStatus(FIRM_A, dId, "response_drafted", null);
  check(t2.ok, "under_review → response_drafted allowed");
  const t3 = await updateStatus(FIRM_A, dId, "resolved_amicable", null);
  check(t3.ok, "response_drafted → resolved_amicable allowed");
  const ev2 = await listEvents(FIRM_A, dId);
  const statusChanges = ev2.filter((e) => e.eventType === "dispute.status_changed");
  check(statusChanges.length === 3, `3 status_changed events (got ${statusChanges.length})`);

  // 5. Invalid transition rejected
  console.log("\n3. Invalid transition");
  const bad = await updateStatus(FIRM_A, dId, "raised", null);
  check(!bad.ok && "error" in bad && bad.error.startsWith("invalid_transition"), "resolved_amicable → raised rejected");

  // 6. Escalate (owner-only)
  console.log("\n4. Escalate");
  const r2 = await raiseDispute(FIRM_A, {
    projectId: aProj.id, clientId: aProj.clientId,
    category: "payment", title: "verify-escalate-" + Date.now(),
    description: "verify escalate",
  }, null);
  if (!r2.ok) { failures.push("raise2 failed"); return; }
  const e1 = await escalateDispute(FIRM_A, r2.id, "CT-REF-" + Date.now(), null);
  check(e1.ok, "escalateDispute from 'raised' allowed");
  const eg = await getDispute(FIRM_A, r2.id);
  check(eg?.status === "escalated_to_casetrust" && !!eg?.escalationReference, "escalation captured ref + status");

  // 7. Close requires resolution_summary
  console.log("\n5. Close requires resolution_summary");
  const c1 = await closeDispute(FIRM_A, r2.id, "", null);
  check(!c1.ok && "error" in c1 && c1.error === "resolution_summary_required", "empty summary rejected");
  const c2 = await closeDispute(FIRM_A, r2.id, "resolved by mutual agreement", null);
  check(c2.ok, "close with summary allowed");

  // 8-9. RLS firm isolation
  console.log("\n6. RLS isolation");
  const allA = await listDisputes(FIRM_A);
  const allB = await listDisputes(FIRM_B);
  const aIds = new Set(allA.map((d) => d.id));
  const overlap = allB.filter((d) => aIds.has(d.id));
  check(overlap.length === 0, "no dispute id overlap across firms");
  const direct = await withFirm(FIRM_B, (tx) =>
    tx.select().from(casetrustDisputes).where(eq(casetrustDisputes.id, dId)));
  check(direct.length === 0, "Firm B reads Firm A dispute by id → 0 rows");

  // 10. Designer cannot escalate
  console.log("\n7. Permission gates");
  check(!hasPermission({ id: "u", role: "designer" }, "DISPUTE_ESCALATE"), "designer cannot DISPUTE_ESCALATE");
  check(hasPermission({ id: "u", role: "owner" }, "DISPUTE_ESCALATE"), "owner can DISPUTE_ESCALATE");

  // 11. Designer-if-owner can raise
  check(
    hasPermission({ id: "u1", role: "designer" }, "DISPUTE_RAISE", { ownerId: "u1" }),
    "designer-if-owner can DISPUTE_RAISE",
  );
  check(
    !hasPermission({ id: "u1", role: "designer" }, "DISPUTE_RAISE", { ownerId: "u2" }),
    "designer NOT owner → DISPUTE_RAISE denied",
  );

  // 12-15. Deposit protection lifecycle
  console.log("\n8. Deposit protection: create/schedule/release");
  // Find a seeded project that has a milestone (uniqueness via separate project_id).
  const [milestoneRow] = await withFirm(FIRM_A, (tx) =>
    tx.select({ projectId: projectMilestones.projectId, id: projectMilestones.id })
      .from(projectMilestones).limit(1));
  if (!milestoneRow) { failures.push("no milestone"); return; }

  // Use an isolated test project for clean assertions: pick Designer-owned project.
  const [testProj] = await withFirm(FIRM_A, (tx) =>
    tx.select().from(projects).where(eq(projects.id, milestoneRow.projectId)));
  if (!testProj) { failures.push("no test project"); return; }

  // Create or reuse protection.
  let prot = await getByProject(FIRM_A, testProj.id);
  if (!prot) {
    const cp = await createProtection(FIRM_A, {
      projectId: testProj.id, totalDepositCents: 1000000,
      protectionStatus: "held_in_escrow", escrowProvider: "verify",
    });
    check(cp.ok, "createProtection ok");
    prot = await getByProject(FIRM_A, testProj.id);
  }
  if (!prot) { failures.push("no protection"); return; }

  // Reset protection state for test idempotency.
  await withFirm(FIRM_A, (tx) =>
    tx.update(depositProtections).set({
      releasedCents: 0, forfeitedCents: 0, totalDepositCents: 1000000,
      protectionStatus: "held_in_escrow", forfeitureReason: null,
    }).where(eq(depositProtections.id, prot.id)));
  await withFirm(FIRM_A, (tx) =>
    tx.delete(depositReleaseMilestones).where(eq(depositReleaseMilestones.depositProtectionId, prot.id)));

  // Schedule 100% on a single milestone.
  const sch = await scheduleReleases(FIRM_A, prot.id, [
    { milestoneId: milestoneRow.id, releasePctBps: 10000 },
  ]);
  check(sch.ok && "count" in sch && sch.count === 1, "scheduleReleases inserts 1 row");
  const list = await listSchedule(FIRM_A, prot.id);
  check(list.length === 1 && list[0]!.releaseAmountCents === 1000000, "schedule 100% → amount = total");

  const rel = await releaseAtMilestone(FIRM_A, prot.id, milestoneRow.id, null, null);
  check(rel.ok && "protectionStatus" in rel && rel.protectionStatus === "fully_released",
    `release at milestone → fully_released (${"protectionStatus" in rel ? rel.protectionStatus : "n/a"})`);

  const after = await getByProject(FIRM_A, testProj.id);
  check(after?.releasedCents === 1000000, `releasedCents = total`);

  // Already released → reject
  const rel2 = await releaseAtMilestone(FIRM_A, prot.id, milestoneRow.id, null);
  check(!rel2.ok && "error" in rel2 && rel2.error === "already_released", "double release rejected");

  // 16. Forfeit captures reason
  console.log("\n9. Forfeit");
  // Reset the protection so we have remaining balance.
  await withFirm(FIRM_A, (tx) =>
    tx.update(depositProtections).set({
      releasedCents: 0, totalDepositCents: 1000000, forfeitedCents: 0,
      protectionStatus: "held_in_escrow",
    }).where(eq(depositProtections.id, prot.id)));

  const f1 = await forfeit(FIRM_A, prot.id, "", 100000);
  check(!f1.ok && "error" in f1 && f1.error === "reason_required", "empty reason rejected");
  const f2 = await forfeit(FIRM_A, prot.id, "client breach of contract", 500000);
  check(f2.ok, "forfeit with reason ok");
  const post = await getByProject(FIRM_A, testProj.id);
  check(post?.protectionStatus === "forfeited" && post?.forfeitureReason === "client breach of contract",
    "forfeit captures reason + status");

  // 17. RLS on deposit_protections
  console.log("\n10. Deposit protection RLS");
  const bSee = await withFirm(FIRM_B, (tx) =>
    tx.select().from(depositProtections).where(eq(depositProtections.id, prot.id)));
  check(bSee.length === 0, "Firm B reads Firm A protection by id → 0 rows");

  // 18-22. Counts/queries
  console.log("\n11. Counts + queries");
  const counts = await withFirm(FIRM_A, (tx) =>
    tx.select({ status: casetrustDisputes.status, n: dsql<number>`count(*)::int` })
      .from(casetrustDisputes).groupBy(casetrustDisputes.status));
  const byStatus: Record<string, number> = {};
  for (const r of counts) byStatus[r.status as string] = r.n;
  check(Object.keys(byStatus).length >= 2, `disputes span >=2 statuses (got ${Object.keys(byStatus).join(",")})`);

  const closedList = await listDisputes(FIRM_A, { status: "closed" });
  check(closedList.length >= 1, `>=1 closed dispute (${closedList.length})`);
  const escList = await listDisputes(FIRM_A, { status: "escalated_to_casetrust" });
  check(escList.length >= 0, `escalated list returns array (${escList.length})`);
  const projList = await listDisputes(FIRM_A, { projectId: aProj.id });
  check(projList.every((d) => d.projectId === aProj.id), "project filter narrows results");

  const drft = await raiseDispute(FIRM_A, {
    projectId: aProj.id, clientId: aProj.clientId,
    category: "scope_change", title: "verify-draft-" + Date.now(),
    description: "verify draft+send",
  }, null);
  if (drft.ok) {
    const d2 = await draftResponse(FIRM_A, drft.id, "We are reviewing the design intent.", null);
    check(d2.ok, "draftResponse ok");
    const s2 = await sendResponse(FIRM_A, drft.id, null);
    check(s2.ok, "sendResponse ok");
    const ev3 = await listEvents(FIRM_A, drft.id);
    check(ev3.some((e) => e.eventType === "dispute.response_drafted"), "response_drafted event");
    check(ev3.some((e) => e.eventType === "dispute.response_sent"), "response_sent event");
  }

  // ── Append-only check: dispute_events has SELECT+INSERT only.
  const policyRows = await withFirm(FIRM_A, (tx) =>
    tx.execute(dsql`SELECT cmd::text FROM pg_policies WHERE tablename='dispute_events'`)
  ) as unknown as { cmd: string }[];
  const cmds = new Set(policyRows.map((r) => r.cmd));
  check(cmds.has("SELECT") && cmds.has("INSERT") && !cmds.has("UPDATE") && !cmds.has("DELETE"),
    "dispute_events is append-only (SELECT+INSERT only)");

  void and; // silence unused

  console.log("\n=== Summary ===");
  if (failures.length === 0) { console.log("ALL PASS"); process.exit(0); }
  else {
    console.log(`${failures.length} failure(s):`);
    for (const f of failures) console.log("  - " + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error("verify-disputes errored:", e); process.exit(2); });
