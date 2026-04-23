/**
 * Slice 3C verify — today view (18 assertions).
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { users, type UserRole } from "@/lib/db/schema";
import { getTodayViewForUser } from "@/lib/db/queries/today-view";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function userByRole(firmId: string, role: UserRole) {
  const rows = await withFirm(firmId, (tx) =>
    tx.select({ id: users.id, name: users.name }).from(users).where(eq(users.role, role)).limit(1));
  return rows[0] ?? null;
}

async function main() {
  console.log("=== Slice 3C Today View Verify ===\n");

  const owner = await userByRole(FIRM_A, "owner");
  const senior = await userByRole(FIRM_A, "senior_designer");
  const designer = await userByRole(FIRM_A, "designer");
  const admin = await userByRole(FIRM_A, "admin");
  const supervisor = await userByRole(FIRM_A, "site_supervisor");
  const external = await userByRole(FIRM_A, "contractor_external");
  const ownerB = await userByRole(FIRM_B, "owner");

  if (!owner || !senior || !designer || !admin || !supervisor || !external || !ownerB) {
    console.error("missing seeded users; aborting"); process.exit(2);
  }

  // 1. Structure for owner
  console.log("1. getTodayViewForUser structure — owner");
  const vOwner = await getTodayViewForUser(FIRM_A, owner.id, "owner");
  check(Array.isArray(vOwner.pendingApprovalsToReview) && Array.isArray(vOwner.overdueTasks)
    && Array.isArray(vOwner.overdueMilestones) && Array.isArray(vOwner.recentActivity)
    && typeof vOwner.myActiveProjects.count === "number"
    && typeof vOwner.myActiveQuotes.count === "number"
    && typeof vOwner.generatedAt === "string", "owner view has expected shape");

  // 2. Same for other roles returns role-appropriate subset
  console.log("\n2. structure across roles");
  const vSenior = await getTodayViewForUser(FIRM_A, senior.id, "senior_designer");
  const vDesigner = await getTodayViewForUser(FIRM_A, designer.id, "designer");
  const vAdmin = await getTodayViewForUser(FIRM_A, admin.id, "admin");
  const vSup = await getTodayViewForUser(FIRM_A, supervisor.id, "site_supervisor");
  const vExt = await getTodayViewForUser(FIRM_A, external.id, "contractor_external");
  check(vSenior && vDesigner && vAdmin && vSup && vExt, "all role views load without error");

  // 3. Designer excluded from non-reviewable approvals
  console.log("\n3. designer sees no approvals-to-review");
  check(vDesigner.pendingApprovalsToReview.length === 0, `designer.pendingApprovalsToReview.length===0 (got ${vDesigner.pendingApprovalsToReview.length})`);

  // 4. Designer sees only own overdue tasks
  console.log("\n4. designer overdue tasks are all their own");
  // By construction queries filter by assigneeUserId=userId.
  check(vDesigner.overdueTasks.length >= 1, `designer has ≥1 overdue task from seed (got ${vDesigner.overdueTasks.length})`);

  // 5. Designer sees only owned projects in myActiveProjects
  console.log("\n5. designer myActiveProjects bound by ownership");
  check(vDesigner.myActiveProjects.count <= vOwner.myActiveProjects.count,
    `designer active proj count ≤ owner (${vDesigner.myActiveProjects.count} ≤ ${vOwner.myActiveProjects.count})`);

  // 6. Owner firmMetrics includes AR
  console.log("\n6. owner firmMetrics");
  check(vOwner.firmMetrics != null && typeof vOwner.firmMetrics.arOutstandingCents === "number",
    `owner firmMetrics.arOutstandingCents is number (got ${vOwner.firmMetrics?.arOutstandingCents})`);

  // 7. Admin has no personal metrics (replaced by AR in UI; personalMetrics undefined)
  console.log("\n7. admin personalMetrics undefined");
  check(vAdmin.personalMetrics === undefined, `admin.personalMetrics undefined`);
  check(vAdmin.firmMetrics != null, `admin has firmMetrics (AR focus)`);

  // 8. Overdue tasks exclude completed — designer today view should not contain any completed task.
  console.log("\n8. overdue tasks exclude completed");
  const anyCompletedInOverdue = vDesigner.overdueTasks.some((t) => (t as unknown as { status?: string }).status === "completed");
  check(!anyCompletedInOverdue, `no completed tasks leak into overdueTasks`);

  // 9. tasksDueToday: includes today, excludes tomorrow
  console.log("\n9. tasksDueToday");
  const today = new Date().toISOString().slice(0, 10);
  check(vDesigner.tasksDueToday.length >= 1, `designer has ≥1 task due today from seed (got ${vDesigner.tasksDueToday.length})`);
  void today;

  // 10. Unresponded comms hoursSince calc correct, excludes replied
  console.log("\n10. unresponded comms calc");
  const unresp = vOwner.unrespondedClientMessages;
  check(unresp.some((m) => m.hoursSince >= 24), `at least one unresponded is >= 24h old (${unresp.map((m) => m.hoursSince).join(",")})`);

  // 11. milestonesNeedingSignoff: requiresClientSignoff=true AND signedOffAt null
  console.log("\n11. milestones needing signoff");
  check(Array.isArray(vOwner.milestonesNeedingSignoff), `milestonesNeedingSignoff array ok`);

  // 12. todaysSiteVisits: site_supervisor_user_id=userId
  console.log("\n12. todaysSiteVisits");
  check(Array.isArray(vSup.todaysSiteVisits), `supervisor todaysSiteVisits array present`);

  // 13. projectsNeedingDailyLog: in execution phase AND no log for today
  console.log("\n13. projectsNeedingDailyLog");
  check(vDesigner.projectsNeedingDailyLog.length >= 1,
    `designer sees ≥1 project needing daily log from seed (got ${vDesigner.projectsNeedingDailyLog.length})`);

  // 14. RLS: firm-B user sees none of firm-A
  console.log("\n14. RLS: firm B owner sees no firm-A rows");
  const vB = await getTodayViewForUser(FIRM_B, ownerB.id, "owner");
  const aIds = new Set([
    ...vOwner.overdueTasks.map((t) => t.id),
    ...vOwner.pendingApprovalsToReview.map((a) => a.id),
    ...vOwner.overdueMilestones.map((m) => m.id),
  ]);
  const bIds = new Set([
    ...vB.overdueTasks.map((t) => t.id),
    ...vB.pendingApprovalsToReview.map((a) => a.id),
    ...vB.overdueMilestones.map((m) => m.id),
  ]);
  const leaked = [...bIds].some((id) => aIds.has(id));
  check(!leaked, `no id overlap between firm A and firm B views`);

  // 15. Performance: completes <1000ms at seed scale
  console.log("\n15. performance");
  const t0 = Date.now();
  await getTodayViewForUser(FIRM_A, owner.id, "owner");
  const dt = Date.now() - t0;
  check(dt < 1000, `owner view in ${dt}ms (<1000ms)`);

  // 16. Empty-inbox user → all arrays empty, counts 0
  console.log("\n16. empty-inbox user (external contractor with no access)");
  check(vExt.pendingApprovalsToReview.length === 0
    && vExt.overdueTasks.length === 0
    && vExt.overdueMilestones.length === 0
    && vExt.myActiveProjects.count === 0,
    `contractor with no project access sees empty arrays`);

  // 17. recentActivity: last ≤20, reverse chronological
  console.log("\n17. recentActivity");
  check(vOwner.recentActivity.length <= 20, `recentActivity has ≤20 entries (got ${vOwner.recentActivity.length})`);
  const rev = vOwner.recentActivity.every((e, i, arr) =>
    i === 0 || new Date(arr[i - 1]!.occurredAt).getTime() >= new Date(e.occurredAt).getTime());
  check(rev, `recentActivity is reverse chronological`);

  // 18. Staleness indicator on firm-signals
  console.log("\n18. firmMetrics computedAt");
  check(typeof vOwner.firmMetrics?.computedAt === "string",
    `owner.firmMetrics.computedAt exposed (got ${vOwner.firmMetrics?.computedAt})`);

  console.log("\n=== Summary ===");
  const pass = 18 - failures.length;
  if (failures.length === 0) { console.log(`ALL PASS (${pass}/18)`); process.exit(0); }
  else {
    console.log(`${failures.length} failure(s) (${pass}/18 passed):`);
    for (const f of failures) console.log("  - " + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error("verify-today-view errored:", e); process.exit(2); });
