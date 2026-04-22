/**
 * End-to-end verification of Slice 3A.1 — Project Execution Layer.
 *
 * 11 checks exercised directly against library functions. No HTTP layer,
 * so no running Next.js dev server required.
 *
 *   1. Create project → current_phase='briefing', briefing milestones populated
 *   2. Transition briefing → design_concept: transition row exists, event emitted
 *   3. Attempt invalid transition (design_concept → handover): rejected
 *   4. Complete a requires_client_signoff milestone: status='in_progress'
 *   5. Record signoff: status → 'completed', signed_off_at + signed_off_by_name populated
 *   6. RLS: Firm B cannot see Firm A's project, milestones, or transitions
 *   7. Filter by current_phase returns correct subset
 *   8. Kanban board counts-by-phase returns correct totals
 *   9. Sort by target_completion_date asc returns correct order
 *  10. Search by client name returns project via join
 *  11. Bulk status change to on_hold on up to 100 ids
 *
 * Preconditions: pnpm db:migrate && pnpm db:seed.
 */

import "dotenv/config";
import { eq, and, inArray } from "drizzle-orm";
import {
  createProject, transitionPhase, bulkSetProjectStatus,
  listProjects, countProjectsByPhase, listClientsBasic,
} from "@/lib/db/queries/projects";
import { completeMilestone, recordMilestoneSignoff, upsertMilestone } from "@/lib/db/queries/project-milestones";
import { getProjectWithRelations } from "@/lib/db/queries/project-detail";
import { withFirm } from "@/lib/db/client";
import {
  projects, projectMilestones, projectPhaseTransitions, events,
} from "@/lib/db/schema";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function cleanupProject(firmId: string, id: string) {
  await withFirm(firmId, async (tx) => {
    // Milestones + transitions + events are ON DELETE CASCADE via the
    // projects row. Deleting the project removes them.
    await tx.delete(projects).where(eq(projects.id, id));
  });
}

async function main() {
  console.log("=== Slice 3A.1 Project Execution Verify ===\n");

  // Need a client + a real user in Firm A up front.
  const firmAClients = await listClientsBasic(FIRM_A);
  const firmAClient = firmAClients[0];
  if (!firmAClient) {
    console.log("  SKIP  Firm A has no seeded clients; cannot run verify.");
    process.exit(2);
  }
  const someUser = await withFirm(FIRM_A, async (tx) => {
    const { users: usersTable } = await import("@/lib/db/schema");
    const [u] = await tx.select({ id: usersTable.id }).from(usersTable).limit(1);
    return u;
  });
  if (!someUser) {
    console.log("  SKIP  Firm A has no seeded users; cannot run verify.");
    process.exit(2);
  }

  // ── 1. Create project ──
  console.log("1. Create project → briefing phase + default milestones");
  const { id: projectId } = await createProject(FIRM_A, {
    name: `Verify test ${Date.now()}`,
    clientId: firmAClient.id,
    propertyAddress: "1 Verify Lane",
    targetCompletionDate: "2026-12-31",
    budgetTotalCents: 8_000_000,
  });
  const detail1 = await getProjectWithRelations(FIRM_A, projectId);
  check(detail1 !== null, "project row exists");
  check(detail1?.project.currentPhase === "briefing", `current_phase='briefing' (got ${detail1?.project.currentPhase})`);
  check((detail1?.milestones.length ?? 0) >= 2, `at least 2 briefing milestones inserted (got ${detail1?.milestones.length})`);

  // ── 2. Valid transition ──
  console.log("\n2. Transition briefing → design_concept");
  const t1 = await transitionPhase(FIRM_A, projectId, "design_concept", someUser.id, "moving forward");
  check(t1.ok, `transitionPhase ok (${JSON.stringify(t1)})`);
  const afterT1 = await getProjectWithRelations(FIRM_A, projectId);
  check(afterT1?.project.currentPhase === "design_concept", `current_phase='design_concept' (got ${afterT1?.project.currentPhase})`);
  check(afterT1!.transitions.length >= 1, `transition row exists (got ${afterT1?.transitions.length})`);
  const transitionEvt = await withFirm(FIRM_A, (tx) => tx.select().from(events).where(and(
    eq(events.subjectType, "project"),
    eq(events.subjectId, projectId),
    eq(events.name, "project.phase_transitioned"),
  )));
  check(transitionEvt.length >= 1, `project.phase_transitioned event emitted (got ${transitionEvt.length})`);

  // ── 3. Invalid transition (skipping required gates) ──
  console.log("\n3. Invalid transition design_concept → handover (must fail)");
  const t2 = await transitionPhase(FIRM_A, projectId, "handover", someUser.id, null);
  check(!t2.ok, `transition rejected (got ${JSON.stringify(t2)})`);

  // ── 4. Complete a requires_client_signoff milestone ──
  console.log("\n4. Complete a signoff-required milestone → status=in_progress");
  const signoffMile = afterT1!.milestones.find((m) => m.requiresClientSignoff && m.status === "pending");
  if (!signoffMile) {
    // Create one for the test.
    const created = await upsertMilestone(FIRM_A, {
      projectId, phase: "design_concept", title: "Signoff test",
      requiresClientSignoff: true, milestoneType: "client_signoff",
    });
    check(!!created, "signoff milestone created for test");
    const resA = await completeMilestone(FIRM_A, created!.id, someUser.id);
    check(resA.ok && resA.requiresSignoff === true, `complete returned requiresSignoff (got ${JSON.stringify(resA)})`);
    const after = await withFirm(FIRM_A, (tx) => tx.select().from(projectMilestones).where(eq(projectMilestones.id, created!.id)));
    check(after[0]?.status === "in_progress", `status=in_progress (got ${after[0]?.status})`);

    // ── 5. Record signoff ──
    console.log("\n5. Record signoff → status=completed");
    const resB = await recordMilestoneSignoff(FIRM_A, created!.id, "Tan Wei Ming", someUser.id);
    check(resB.ok, `recordMilestoneSignoff ok (got ${JSON.stringify(resB)})`);
    const after2 = await withFirm(FIRM_A, (tx) => tx.select().from(projectMilestones).where(eq(projectMilestones.id, created!.id)));
    check(after2[0]?.status === "completed", `status=completed`);
    check(!!after2[0]?.signedOffAt, `signed_off_at populated`);
    check(after2[0]?.signedOffByName === "Tan Wei Ming", `signed_off_by_name='Tan Wei Ming'`);
  } else {
    const resA = await completeMilestone(FIRM_A, signoffMile.id, someUser.id);
    check(resA.ok && resA.requiresSignoff === true, "first complete → requiresSignoff=true");
    console.log("\n5. Record signoff → status=completed");
    const resB = await recordMilestoneSignoff(FIRM_A, signoffMile.id, "Tan Wei Ming", someUser.id);
    check(resB.ok, "recordMilestoneSignoff ok");
  }

  // ── 6. RLS: Firm B cannot see Firm A's project ──
  console.log("\n6. RLS isolation");
  const firmBDetail = await getProjectWithRelations(FIRM_B, projectId);
  check(firmBDetail === null, `Firm B getProjectWithRelations returns null (got ${firmBDetail === null ? "null" : "object"})`);
  const firmBList = await listProjects({ firmId: FIRM_B, cursor: null });
  const leaked = firmBList.rows.find((r) => r.id === projectId);
  check(!leaked, "Firm B listProjects does not contain Firm A's row");

  // ── 7. Filter by current_phase ──
  console.log("\n7. Filter by current_phase=design_concept");
  const filtered = await listProjects({ firmId: FIRM_A, filters: { phase: "design_concept" }, cursor: null });
  check(filtered.rows.some((r) => r.id === projectId), "filtered list contains our design_concept project");
  check(filtered.rows.every((r) => r.currentPhase === "design_concept"), "every row has current_phase=design_concept");

  // ── 8. Kanban counts ──
  console.log("\n8. countProjectsByPhase");
  const counts = await countProjectsByPhase(FIRM_A);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  check(total > 0, `non-zero counts (got ${JSON.stringify(counts)})`);
  check((counts.design_concept ?? 0) >= 1, "design_concept count >= 1");

  // ── 9. Sort by target_completion_date asc ──
  console.log("\n9. Sort by target_completion_date asc");
  const sorted = await listProjects({ firmId: FIRM_A, sort: "target_completion_date:asc", cursor: null });
  const dates = sorted.rows.map((r) => r.targetCompletionDate).filter((d): d is string => !!d);
  const sortedOk = dates.every((d, i) => i === 0 || dates[i - 1]! <= d);
  check(sortedOk, `rows with target_completion_date are in asc order`);

  // ── 10. Search by client name ──
  console.log("\n10. Search by client name");
  const bySearch = await listProjects({ firmId: FIRM_A, search: firmAClient.name, cursor: null });
  check(bySearch.rows.some((r) => r.id === projectId), "search by client name finds our project");

  // ── 11. Bulk status change ──
  console.log("\n11. Bulk status change to on_hold");
  const beforeHold = await withFirm(FIRM_A, (tx) => tx.select({ status: projects.status }).from(projects).where(eq(projects.id, projectId)));
  check(beforeHold[0]?.status !== "on_hold", "project not already on_hold");
  const affected = await bulkSetProjectStatus(FIRM_A, [projectId], "on_hold", "pilot verify script", someUser.id);
  check(affected === 1, `affected=1 (got ${affected})`);
  const afterHold = await withFirm(FIRM_A, (tx) => tx.select({ status: projects.status, reason: projects.statusOverrideReason }).from(projects).where(eq(projects.id, projectId)));
  check(afterHold[0]?.status === "on_hold", `status=on_hold`);
  check(afterHold[0]?.reason === "pilot verify script", `override reason captured`);

  // Cleanup.
  await cleanupProject(FIRM_A, projectId);

  console.log("\n=== Summary ===");
  if (failures.length === 0) { console.log("ALL PASS"); process.exit(0); }
  else {
    console.log(`${failures.length} failure(s):`);
    for (const f of failures) console.log("  - " + f);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("verify-project-execution errored:", e);
  process.exit(2);
});
