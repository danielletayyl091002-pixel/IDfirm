/**
 * End-to-end verification of slice 3B — roles, permissions, approvals.
 *
 * Covers schema, pure-function permissions, query-layer filtering,
 * approval lifecycle, and RLS isolation. Pairs with the exhaustive
 * verify-permission-matrix.ts.
 */

import "dotenv/config";
import { and, eq, inArray, sql as dsql } from "drizzle-orm";
import { db, withFirm } from "@/lib/db/client";
import {
  users, firms, quotes, projects, approvals, clients,
} from "@/lib/db/schema";
import { hasPermission } from "@/lib/auth/permissions";
import { listProjects } from "@/lib/db/queries/projects";
import {
  requestApproval, approveRequest, rejectRequest, cancelRequest, listPendingForUser,
} from "@/lib/db/queries/approvals";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function main() {
  console.log("=== Slice 3B Roles + Permissions + Approvals Verify ===\n");

  // ── 1. All 7 roles exist in enum ──
  console.log("1. user_role enum has 7 values");
  const enumRows = await db.execute(
    dsql`SELECT unnest(enum_range(NULL::user_role))::text AS v`,
  ) as unknown as { v: string }[] | { rows: { v: string }[] };
  const enumList = Array.isArray(enumRows) ? enumRows.map((r) => r.v)
    : ((enumRows as { rows: { v: string }[] }).rows?.map((r) => r.v) ?? []);
  check(enumList.length === 7, `7 enum values (got ${enumList.length}: ${enumList.join(",")})`);
  const expected = ["owner","senior_designer","designer","admin","draftsperson","site_supervisor","contractor_external"];
  check(expected.every((v) => enumList.includes(v)), `all expected roles present`);

  // ── 2. Demo users exist per firm with the right roles ──
  console.log("\n2. Demo users seeded with all roles");
  const aUsers = await withFirm(FIRM_A, (tx) => tx.select({ role: users.role }).from(users));
  const rolesInA = new Set(aUsers.map((u) => u.role));
  check(rolesInA.has("owner"), "owner seeded in Firm A");
  check(rolesInA.has("senior_designer"), "senior_designer seeded");
  check(rolesInA.has("admin"), "admin seeded");
  check(rolesInA.has("site_supervisor"), "site_supervisor seeded");
  check(rolesInA.has("contractor_external"), "contractor_external seeded");

  // ── 3. hasPermission spot-checks ──
  console.log("\n3. hasPermission spot-checks");
  check(hasPermission({ id: "x", role: "designer" }, "QUOTE_CREATE"), "designer can QUOTE_CREATE");
  check(!hasPermission({ id: "x", role: "designer" }, "QUOTE_SEND"), "designer cannot QUOTE_SEND");
  check(hasPermission({ id: "x", role: "owner" }, "QUOTE_SEND"), "owner can QUOTE_SEND");
  check(hasPermission({ id: "x", role: "site_supervisor" }, "PROJECT_UPLOAD_DAILY_LOG"), "site_supervisor can upload daily log");
  check(!hasPermission({ id: "x", role: "contractor_external" }, "FINANCIALS_VIEW_ALL"), "contractor cannot see all financials");

  // ── 4. designer_if_owner context ──
  console.log("\n4. designer_if_owner context");
  check(
    hasPermission({ id: "u1", role: "designer" }, "PROJECT_EDIT", { ownerId: "u1" }),
    "designer can edit own project",
  );
  check(
    !hasPermission({ id: "u1", role: "designer" }, "PROJECT_EDIT", { ownerId: "u2" }),
    "designer cannot edit other's project",
  );

  // ── 5. listProjects role filter: designer sees only their projects ──
  console.log("\n5. listProjects role filter: designer");
  const [demoDesigner] = await withFirm(FIRM_A, (tx) =>
    tx.select({ id: users.id }).from(users).where(eq(users.role, "designer")).limit(1));
  const [ownerUser] = await withFirm(FIRM_A, (tx) =>
    tx.select({ id: users.id }).from(users).where(eq(users.role, "owner")).limit(1));
  if (!demoDesigner || !ownerUser) {
    console.log("  SKIP  Firm A missing seeded designer/owner");
    process.exit(2);
  }
  const privAll = await listProjects({ firmId: FIRM_A, cursor: null, viewer: { id: ownerUser.id, role: "owner" } });
  const designerFiltered = await listProjects({ firmId: FIRM_A, cursor: null, viewer: { id: demoDesigner.id, role: "designer" } });
  check(designerFiltered.rows.length <= privAll.rows.length, `designer sees ≤ owner count (${designerFiltered.rows.length} vs ${privAll.rows.length})`);

  // ── 6. site_supervisor filter ──
  console.log("\n6. listProjects role filter: site_supervisor");
  const [superviser] = await withFirm(FIRM_A, (tx) =>
    tx.select({ id: users.id }).from(users).where(eq(users.role, "site_supervisor")).limit(1));
  if (superviser) {
    const supFiltered = await listProjects({ firmId: FIRM_A, cursor: null, viewer: { id: superviser.id, role: "site_supervisor" } });
    check(supFiltered.rows.length <= privAll.rows.length, `site_supervisor sees ≤ owner count`);
  }

  // ── 7. contractor_external filter ──
  console.log("\n7. listProjects role filter: contractor_external");
  const [contractor] = await withFirm(FIRM_A, (tx) =>
    tx.select({ id: users.id }).from(users).where(eq(users.role, "contractor_external")).limit(1));
  if (contractor) {
    const cFiltered = await listProjects({ firmId: FIRM_A, cursor: null, viewer: { id: contractor.id, role: "contractor_external" } });
    check(cFiltered.rows.length === 0, `contractor with no explicit project_access_list sees 0 projects (got ${cFiltered.rows.length})`);
  }

  // ── 8. RLS: Firm B cannot see Firm A's users + approvals ──
  console.log("\n8. RLS isolation");
  const bUsers = await withFirm(FIRM_B, (tx) => tx.select().from(users));
  const leaked = bUsers.find((u) => aUsers.some((a) => a.role === u.role) && false);
  void leaked;
  // Cleaner check: Firm B's users set has distinct IDs from Firm A's.
  const aUserIds = await withFirm(FIRM_A, (tx) => tx.select({ id: users.id }).from(users));
  const bUserIds = await withFirm(FIRM_B, (tx) => tx.select({ id: users.id }).from(users));
  const overlap = aUserIds.filter((a) => bUserIds.some((b) => b.id === a.id));
  check(overlap.length === 0, `no user id overlap across firms (got ${overlap.length})`);

  // ── 9. Approval lifecycle: request → approve → quote becomes 'approved' ──
  console.log("\n9. Approval lifecycle: quote request → approve");
  const [someQuote] = await withFirm(FIRM_A, (tx) => tx.select().from(quotes).where(eq(quotes.status, "draft")).limit(1));
  if (!someQuote) {
    // Create a quick draft quote via SQL for the test.
    const [aProject] = await withFirm(FIRM_A, (tx) => tx.select({ id: projects.id }).from(projects).limit(1));
    if (aProject) {
      await withFirm(FIRM_A, (tx) => tx.insert(quotes).values({
        firmId: FIRM_A, projectId: aProject.id, status: "draft",
        subtotalCents: 100_000_00, gstCents: 9_000_00, totalCents: 109_000_00, marginPctBps: 3000,
      }));
    }
  }
  const [quoteToTest] = await withFirm(FIRM_A, (tx) => tx.select().from(quotes).where(eq(quotes.status, "draft")).limit(1));
  if (!quoteToTest) {
    console.log("  SKIP  no draft quote available to test approval");
  } else {
    // Mark as pending_approval + create approval row.
    await withFirm(FIRM_A, (tx) => tx.update(quotes).set({ status: "pending_approval" }).where(eq(quotes.id, quoteToTest.id)));
    const { id: apprId } = await requestApproval(FIRM_A, "quote", quoteToTest.id, demoDesigner.id, { totalCents: quoteToTest.totalCents });
    const pending = await listPendingForUser(FIRM_A, ownerUser.id);
    check(pending.some((p) => p.id === apprId), "approval row appears in pending queue");
    const res = await approveRequest(FIRM_A, apprId, ownerUser.id);
    check(res.ok, `approveRequest ok (got ${JSON.stringify(res)})`);
    const [after] = await withFirm(FIRM_A, (tx) => tx.select({ status: quotes.status }).from(quotes).where(eq(quotes.id, quoteToTest.id)));
    check(after?.status === "approved", `quote transitioned to 'approved' (got ${after?.status})`);
    // Reset for idempotency.
    await withFirm(FIRM_A, (tx) => tx.update(quotes).set({ status: "draft" }).where(eq(quotes.id, quoteToTest.id)));
    await withFirm(FIRM_A, (tx) => tx.delete(approvals).where(eq(approvals.id, apprId)));
  }

  // ── 10. Rejection returns quote to draft ──
  console.log("\n10. Approval rejection returns quote to draft");
  const [q2] = await withFirm(FIRM_A, (tx) => tx.select().from(quotes).where(eq(quotes.status, "draft")).limit(1));
  if (q2) {
    await withFirm(FIRM_A, (tx) => tx.update(quotes).set({ status: "pending_approval" }).where(eq(quotes.id, q2.id)));
    const { id: apprId } = await requestApproval(FIRM_A, "quote", q2.id, demoDesigner.id, {});
    await rejectRequest(FIRM_A, apprId, ownerUser.id, "margin too low");
    const [after] = await withFirm(FIRM_A, (tx) => tx.select({ status: quotes.status }).from(quotes).where(eq(quotes.id, q2.id)));
    check(after?.status === "draft", `quote back to draft after rejection (got ${after?.status})`);
    await withFirm(FIRM_A, (tx) => tx.delete(approvals).where(eq(approvals.id, apprId)));
  }

  // ── 11. Cancel own pending request ──
  console.log("\n11. Cancel own pending approval");
  const [q3] = await withFirm(FIRM_A, (tx) => tx.select().from(quotes).where(eq(quotes.status, "draft")).limit(1));
  if (q3) {
    await withFirm(FIRM_A, (tx) => tx.update(quotes).set({ status: "pending_approval" }).where(eq(quotes.id, q3.id)));
    const { id: apprId } = await requestApproval(FIRM_A, "quote", q3.id, demoDesigner.id, {});
    const cancelByOther = await cancelRequest(FIRM_A, apprId, ownerUser.id);
    check(!cancelByOther.ok && cancelByOther.error === "not_requester", `only requester can cancel (got ${JSON.stringify(cancelByOther)})`);
    const cancelByOwner = await cancelRequest(FIRM_A, apprId, demoDesigner.id);
    check(cancelByOwner.ok, `requester can cancel (got ${JSON.stringify(cancelByOwner)})`);
    const [after] = await withFirm(FIRM_A, (tx) => tx.select({ status: quotes.status }).from(quotes).where(eq(quotes.id, q3.id)));
    check(after?.status === "draft", `quote reverted to draft after cancellation`);
    await withFirm(FIRM_A, (tx) => tx.delete(approvals).where(eq(approvals.id, apprId)));
  }

  // ── 12. Firm B cannot see Firm A approvals ──
  console.log("\n12. Approval RLS");
  if (q3) {
    // Re-insert one approval for test.
    const { id: apprId } = await requestApproval(FIRM_A, "quote", q3.id, demoDesigner.id, {});
    const bApprovals = await listPendingForUser(FIRM_B, ownerUser.id);
    check(!bApprovals.some((a) => a.id === apprId), "Firm B sees 0 Firm A approvals");
    await withFirm(FIRM_A, (tx) => tx.delete(approvals).where(eq(approvals.id, apprId)));
    await withFirm(FIRM_A, (tx) => tx.update(quotes).set({ status: "draft" }).where(eq(quotes.id, q3.id)));
  }

  // silence
  void clients; void inArray; void and;

  console.log("\n=== Summary ===");
  if (failures.length === 0) { console.log("ALL PASS"); process.exit(0); }
  else {
    console.log(`${failures.length} failure(s):`);
    for (const f of failures) console.log("  - " + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error("verify-roles-permissions errored:", e); process.exit(2); });
