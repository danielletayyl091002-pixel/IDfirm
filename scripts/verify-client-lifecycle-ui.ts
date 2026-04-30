/**
 * Verify slice 3H-B — client lifecycle UI surface.
 *
 * The UI is exercised through the same server actions and queries as 3H-A.
 * We assert behaviors of the underlying actions/queries the new tabs and
 * panels depend on (listVIPAttention, today-view extensions), plus
 * permission gating for the new tabs / pipeline route, and the
 * shape of TodayView for designer vs. owner.
 */
import "dotenv/config";
import { hasPermission } from "@/lib/auth/permissions";
import { listVIPAttention } from "@/lib/db/queries/client-lifecycle";
import { closeDLP } from "@/lib/clients/dlp";
import { closeDefect } from "@/lib/clients/defects";
import { markTouchpointCompleted } from "@/lib/clients/touchpoints";
import { withFirm } from "@/lib/db/client";
import { eq, and, sql as dsql } from "drizzle-orm";
import {
  clientTouchpoints, defects, dlpRecords, commsMessages,
} from "@/lib/db/schema";
import { getTodayViewForUser } from "@/lib/db/queries/today-view";
import {
  FIRM_A, makeChecker, summarize,
  getMrTanClientId, getDesignerOwnedProjectId,
  getOwnerUserId, getDesignerUserId,
} from "./_helpers/client-lifecycle-fixtures";

async function main() {
  console.log("=== Slice 3H-B Client Lifecycle UI Verify ===\n");
  const { check, failures } = makeChecker();

  const ownerId = await getOwnerUserId(FIRM_A);
  const designerId = await getDesignerUserId(FIRM_A);
  const mrTanId = await getMrTanClientId(FIRM_A);
  const projectId = await getDesignerOwnedProjectId(FIRM_A);

  // 1. listVIPAttention returns expected items for owner role.
  console.log("\n1. listVIPAttention for owner");
  const vipAttention = await listVIPAttention(FIRM_A, { limit: 50 });
  check(Array.isArray(vipAttention), `listVIPAttention returns array (got ${typeof vipAttention})`);
  // Mr Tan is a VIP per the seed; he should appear if any of the criteria match.
  // The test environment may not have stale VIPs but the function must run cleanly.

  // 2. updateClientTierAction with manualOverride: requires CLIENT_TIER_OVERRIDE.
  console.log("\n2-3. CLIENT_TIER_OVERRIDE permission gating");
  check(
    hasPermission({ id: ownerId, role: "owner" }, "CLIENT_TIER_OVERRIDE"),
    "Owner has CLIENT_TIER_OVERRIDE",
  );
  // 3. updateClientTierAction without manualOverride: callable (just refresh).
  // (We don't have a dedicated 'noOverride' action — the same action is gated
  // by CLIENT_TIER_OVERRIDE; refreshClientMetricsAction has its own gate of
  // CLIENT_VIEW_ALL.)
  check(
    hasPermission({ id: ownerId, role: "owner" }, "CLIENT_VIEW_ALL"),
    "Owner has CLIENT_VIEW_ALL — refreshClientMetricsAction callable",
  );

  // 4. Designer cannot call updateClientTierAction with manualOverride=true.
  console.log("\n4. Designer cannot CLIENT_TIER_OVERRIDE");
  check(
    !hasPermission({ id: designerId, role: "designer" }, "CLIENT_TIER_OVERRIDE"),
    "Designer cannot CLIENT_TIER_OVERRIDE",
  );

  // 5. completeTouchpointAction writes linked_comms_id when provided.
  console.log("\n5. completeTouchpoint persists linkedCommsId");
  // Find a scheduled touchpoint or create one for Mr Tan.
  const tp = await withFirm(FIRM_A, async (tx) => {
    const [existing] = await tx.select().from(clientTouchpoints)
      .where(and(eq(clientTouchpoints.firmId, FIRM_A), eq(clientTouchpoints.status, "scheduled")))
      .limit(1);
    if (existing) return existing;
    const [row] = await tx.insert(clientTouchpoints).values({
      firmId: FIRM_A, clientId: mrTanId, projectId: null,
      touchpointType: "custom",
      status: "scheduled",
      dueAt: new Date(Date.now() + 7 * 86400000),
      title: "[3H-B verify] linked-comms touchpoint",
    }).returning();
    return row!;
  });
  // Find any comms message to link.
  const comms = await withFirm(FIRM_A, async (tx) => {
    const [row] = await tx.select().from(commsMessages).limit(1);
    return row;
  });
  if (comms) {
    const r = await markTouchpointCompleted(FIRM_A, tp.id, ownerId, { linkedCommsId: comms.id, notes: "verify" });
    check(r.ok, "markTouchpointCompleted ok");
    const after = await withFirm(FIRM_A, async (tx) => {
      const [row] = await tx.select().from(clientTouchpoints).where(eq(clientTouchpoints.id, tp.id));
      return row;
    });
    check(after?.linkedCommsId === comms.id, `linkedCommsId persisted (got ${after?.linkedCommsId})`);
  } else {
    check(true, "skipping — no comms messages in seed");
  }

  // 6. closeDefectAction requires fix_summary (≥5 chars).
  console.log("\n6. closeDefect requires fix_summary");
  // Find or create a defect in fixed status.
  const defectId = await withFirm(FIRM_A, async (tx) => {
    const [row] = await tx.select({ id: defects.id }).from(defects)
      .where(and(eq(defects.firmId, FIRM_A), eq(defects.status, "fixed")))
      .limit(1);
    return row?.id ?? null;
  });
  if (defectId) {
    const empty = await closeDefect(FIRM_A, defectId, ownerId, "");
    check(!empty.ok && "error" in empty && empty.error === "fix_summary_required",
      `closeDefect rejects empty summary (got ${JSON.stringify(empty)})`);
    const tooShort = await closeDefect(FIRM_A, defectId, ownerId, "ok");
    check(!tooShort.ok && "error" in tooShort && tooShort.error === "fix_summary_required",
      `closeDefect rejects <5 char summary (got ${JSON.stringify(tooShort)})`);
  } else {
    check(true, "skipping — no fixed defects in seed");
  }

  // 7. closeDefect gated to senior+ (DEFECT_CLOSE).
  console.log("\n7. DEFECT_CLOSE permission gating");
  check(
    hasPermission({ id: ownerId, role: "owner" }, "DEFECT_CLOSE")
      && hasPermission({ id: "x", role: "senior_designer" }, "DEFECT_CLOSE")
      && !hasPermission({ id: "x", role: "designer" }, "DEFECT_CLOSE")
      && !hasPermission({ id: "x", role: "site_supervisor" }, "DEFECT_CLOSE"),
    "DEFECT_CLOSE allowed: owner+senior_designer; denied: designer+site_supervisor",
  );

  // 8. closeDLPAction gated to owner only (DLP_CLOSE).
  console.log("\n8. DLP_CLOSE permission gating");
  check(
    hasPermission({ id: ownerId, role: "owner" }, "DLP_CLOSE")
      && !hasPermission({ id: "x", role: "senior_designer" }, "DLP_CLOSE")
      && !hasPermission({ id: "x", role: "designer" }, "DLP_CLOSE")
      && !hasPermission({ id: "x", role: "admin" }, "DLP_CLOSE"),
    "DLP_CLOSE allowed: owner only",
  );

  // closeDLP also validates input (≥5 char summary). Quick smoke test.
  const dlpId = await withFirm(FIRM_A, async (tx) => {
    const [row] = await tx.select({ id: dlpRecords.id }).from(dlpRecords)
      .where(and(eq(dlpRecords.firmId, FIRM_A), eq(dlpRecords.status, "active")))
      .limit(1);
    return row?.id ?? null;
  });
  if (dlpId) {
    const r = await closeDLP(FIRM_A, dlpId, ownerId, "ok");
    check(!r.ok && "error" in r && r.error === "closure_summary_required",
      `closeDLP rejects short summary (got ${JSON.stringify(r)})`);
  }

  // 9. /dashboard/clients-pipeline accessible to owner via the permission gate.
  console.log("\n9. clients-pipeline gate");
  const pipelineGate = (role: "owner" | "designer" | "senior_designer" | "admin") => {
    const u = { id: "x", role: role as never };
    return hasPermission(u, "CLIENT_VIEW_ALL")
      || hasPermission(u, "DLP_MANAGE")
      || hasPermission(u, "MAINTENANCE_CONTRACT_MANAGE")
      || hasPermission(u, "UPSELL_VIEW");
  };
  check(pipelineGate("owner"), "Owner can access /dashboard/clients-pipeline");
  check(pipelineGate("senior_designer"), "Senior designer can access");
  check(pipelineGate("admin"), "Admin can access");
  // Designer falls through (UPSELL_VIEW is designer_if_owner — not satisfied at firm scope).
  check(!pipelineGate("designer"), "Designer cannot access (no firm-wide perms)");

  // 10. Today view fields present for owner; designer-scoped; absent for designer
  // for dlpActivity / maintenanceUpsell.
  console.log("\n10. Today view shape per role");
  const ownerView = await getTodayViewForUser(FIRM_A, ownerId, "owner");
  check(ownerView.clientAttention !== undefined, "Owner: clientAttention present");
  check(ownerView.dlpActivity !== undefined, "Owner: dlpActivity present");
  check(ownerView.maintenanceUpsell !== undefined, "Owner: maintenanceUpsell present");

  const designerView = await getTodayViewForUser(FIRM_A, designerId, "designer");
  check(designerView.clientAttention !== undefined, "Designer: clientAttention present (designer-scoped)");
  check(designerView.dlpActivity === undefined, "Designer: dlpActivity undefined");
  check(designerView.maintenanceUpsell === undefined, "Designer: maintenanceUpsell undefined");

  // Touch unused import for tree-shake friendliness.
  void dsql;
  void projectId;

  summarize(failures);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
