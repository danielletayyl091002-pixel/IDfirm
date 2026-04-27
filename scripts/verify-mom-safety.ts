/**
 * End-to-end verification of slice 3D.2-A — MOM work permits + workplace
 * safety incidents. Asserts schema, query semantics, MOM auto-flag, RLS,
 * and permission gating.
 */

import "dotenv/config";
import { eq, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  workplaceIncidents, incidentAttachments, subcontractorWorkers,
  documents, projects,
} from "@/lib/db/schema";
import {
  reportIncident, updateStatus as updIncidentStatus, markMOMSubmitted,
  closeIncident, attachDocument, listOverdueMOM, listIncidents,
  listAttachments,
} from "@/lib/db/queries/workplace-incidents";
import {
  updateWorkPermit, listExpiring, bulkRefreshStatuses, getWorkerPermit,
} from "@/lib/db/queries/work-permits";
import { hasPermission } from "@/lib/auth/permissions";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function main() {
  console.log("=== Slice 3D.2-A MOM + Safety Verify ===\n");

  // 0. enums + tables exist
  const tablesRows = await withFirm(FIRM_A, (tx) =>
    tx.execute(dsql`SELECT tablename::text FROM pg_tables WHERE schemaname='public' AND tablename IN ('workplace_incidents','incident_attachments')`)
  ) as unknown as { tablename: string }[];
  const tables = new Set(tablesRows.map((r) => r.tablename));
  check(tables.has("workplace_incidents"), "workplace_incidents table exists");
  check(tables.has("incident_attachments"), "incident_attachments table exists");

  // Pick a worker for permit tests + a project for incident tests.
  const [worker] = await withFirm(FIRM_A, (tx) =>
    tx.select().from(subcontractorWorkers).limit(1));
  if (!worker) { failures.push("no worker"); console.log("FAIL no worker"); return; }

  const [proj] = await withFirm(FIRM_A, (tx) =>
    tx.select().from(projects).limit(1));
  if (!proj) { failures.push("no project"); return; }

  // 1-2. Update worker permit captures type/number/expiry
  console.log("\n1. Update work permit fields");
  const future = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
  const u1 = await updateWorkPermit(FIRM_A, worker.id, {
    workPermitType: "work_permit",
    workPermitNumber: "WP-" + Date.now(),
    workPermitExpiryDate: future,
    nationality: "Indonesian",
  }, null);
  check(u1.ok, "updateWorkPermit ok");
  const got = await getWorkerPermit(FIRM_A, worker.id);
  check(got?.workPermitType === "work_permit" && !!got?.workPermitNumber, "permit type + number persisted");

  // 3. Status auto-computed valid
  check(u1.ok && "computedStatus" in u1 && u1.computedStatus === "valid",
    `status computed 'valid' for >30d expiry`);

  // expiring_soon
  const soon = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  const u2 = await updateWorkPermit(FIRM_A, worker.id, { workPermitExpiryDate: soon }, null);
  check(u2.ok && "computedStatus" in u2 && u2.computedStatus === "expiring_soon", "<=30d → expiring_soon");

  // expired
  const past = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const u3 = await updateWorkPermit(FIRM_A, worker.id, { workPermitExpiryDate: past }, null);
  check(u3.ok && "computedStatus" in u3 && u3.computedStatus === "expired", "<today → expired");

  // 4. Bulk refresh
  console.log("\n2. Bulk refresh statuses");
  // Reset to a known mid-state then refresh.
  await withFirm(FIRM_A, (tx) =>
    tx.update(subcontractorWorkers).set({
      workPermitExpiryDate: future, workPermitStatus: "valid", workPermitType: "work_permit",
    }).where(eq(subcontractorWorkers.id, worker.id)));
  const br = await bulkRefreshStatuses(FIRM_A);
  check(br.updated >= 1, `bulkRefresh touched >=1 (${br.updated})`);
  const after = await getWorkerPermit(FIRM_A, worker.id);
  check(after?.workPermitStatus === "valid", "after refresh: valid");

  // 5. listExpiring
  console.log("\n3. listExpiring");
  // Set worker to within 30d.
  await withFirm(FIRM_A, (tx) =>
    tx.update(subcontractorWorkers).set({
      workPermitExpiryDate: soon, workPermitStatus: "expiring_soon",
    }).where(eq(subcontractorWorkers.id, worker.id)));
  const exp = await listExpiring(FIRM_A, 30);
  check(exp.some((e) => e.workerId === worker.id), "expiring list contains updated worker");

  // 6-9. Report incident with auto MOM flag
  console.log("\n4. Report incident: severity → mom_required");
  const rMinor = await reportIncident(FIRM_A, {
    projectId: proj.id, severity: "minor",
    title: "verify-minor-" + Date.now(), description: "minor cut",
  }, null);
  check(rMinor.ok && "momRequired" in rMinor && !rMinor.momRequired, "minor → momRequired=false");

  const rReportable = await reportIncident(FIRM_A, {
    projectId: proj.id, severity: "reportable",
    title: "verify-reportable-" + Date.now(), description: "reportable injury",
  }, null);
  check(rReportable.ok && "momRequired" in rReportable && rReportable.momRequired, "reportable → momRequired=true");

  const rMajor = await reportIncident(FIRM_A, {
    projectId: proj.id, severity: "major",
    title: "verify-major-" + Date.now(), description: "fatal hazard",
  }, null);
  check(rMajor.ok && "momRequired" in rMajor && rMajor.momRequired, "major → momRequired=true");

  if (!rReportable.ok) { failures.push("reportable insert"); return; }
  const incId = rReportable.id;

  // 10. Status lifecycle
  console.log("\n5. Status lifecycle");
  const us1 = await updIncidentStatus(FIRM_A, incId, "under_investigation", null);
  check(us1.ok, "→ under_investigation ok");

  // 11. MOM submission
  console.log("\n6. MOM submission");
  const m1 = await markMOMSubmitted(FIRM_A, incId, "", null);
  check(!m1.ok && "error" in m1 && m1.error === "reference_required", "empty MOM ref rejected");
  const m2 = await markMOMSubmitted(FIRM_A, incId, "MOM-REF-" + Date.now(), null);
  check(m2.ok, "markMOMSubmitted with reference ok");

  const inc = await withFirm(FIRM_A, (tx) =>
    tx.select().from(workplaceIncidents).where(eq(workplaceIncidents.id, incId)));
  check(inc[0]?.status === "mom_submitted" && !!inc[0]?.momForm1aSubmittedAt && !!inc[0]?.momForm1aReference,
    "MOM submission captures status + date + reference");

  // 12. Overdue query: simulate by backdating an unsubmitted reportable >7d
  console.log("\n7. Overdue MOM query");
  const oldDate = new Date(Date.now() - 8 * 86_400_000);
  const overInc = await reportIncident(FIRM_A, {
    projectId: proj.id, severity: "reportable", occurredAt: oldDate,
    title: "verify-overdue-" + Date.now(), description: "overdue test",
  }, null);
  if (overInc.ok) {
    // Force older occurred_at via direct update (reportIncident already used Date param).
    await withFirm(FIRM_A, (tx) =>
      tx.update(workplaceIncidents).set({ occurredAt: oldDate })
        .where(eq(workplaceIncidents.id, overInc.id)));
    const overdue = await listOverdueMOM(FIRM_A);
    check(overdue.some((o) => o.id === overInc.id), `overdue list contains backdated reportable (${overdue.length})`);
  }

  // 13. Close requires RCA + corrective_actions
  console.log("\n8. Close requires RCA + corrective_actions");
  const c0 = await closeIncident(FIRM_A, incId, "", "actions", null);
  check(!c0.ok && "error" in c0 && c0.error === "rca_required", "empty RCA rejected");
  const c0b = await closeIncident(FIRM_A, incId, "rca text here", "", null);
  check(!c0b.ok && "error" in c0b && c0b.error === "corrective_actions_required", "empty corrective rejected");
  const cFull = await closeIncident(FIRM_A, incId,
    "Worker stepped on exposed nail", "Daily housekeeping checklist + steel toe boots mandated", null);
  check(cFull.ok, "close with both fields ok");

  // 14. Attach document
  console.log("\n9. Attach document");
  const [aDoc] = await withFirm(FIRM_A, (tx) =>
    tx.select().from(documents).limit(1));
  if (aDoc) {
    const at1 = await attachDocument(FIRM_A, incId, aDoc.id, null, "verify");
    check(at1.ok || ("error" in at1 && at1.error === "already_attached"),
      `attachDocument ok or already_attached`);
    const at2 = await attachDocument(FIRM_A, incId, aDoc.id, null, "dup");
    check(!at2.ok && "error" in at2 && at2.error === "already_attached", "duplicate attach rejected");
    const att = await listAttachments(FIRM_A, incId);
    check(att.length >= 1, `>=1 attachment listed (${att.length})`);
  }

  // 15-17. RLS isolation
  console.log("\n10. RLS isolation");
  const bIncidents = await withFirm(FIRM_B, (tx) =>
    tx.select().from(workplaceIncidents).where(eq(workplaceIncidents.id, incId)));
  check(bIncidents.length === 0, "Firm B reads Firm A incident by id → 0 rows");

  const bWorkers = await withFirm(FIRM_B, (tx) =>
    tx.select().from(subcontractorWorkers).where(eq(subcontractorWorkers.id, worker.id)));
  check(bWorkers.length === 0, "Firm B reads Firm A worker by id → 0 rows");

  const bAtt = await withFirm(FIRM_B, (tx) =>
    tx.select().from(incidentAttachments).where(eq(incidentAttachments.incidentId, incId)));
  check(bAtt.length === 0, "Firm B reads Firm A incident_attachments → 0 rows");

  // 18-20. Permission gates
  console.log("\n11. Permission gates");
  check(hasPermission({ id: "u", role: "site_supervisor" }, "INCIDENT_REPORT"), "supervisor can INCIDENT_REPORT");
  check(!hasPermission({ id: "u", role: "contractor_external" }, "INCIDENT_REPORT"), "contractor cannot report");
  check(hasPermission({ id: "u", role: "site_supervisor" }, "INCIDENT_INVESTIGATE"), "supervisor can INCIDENT_INVESTIGATE");
  check(!hasPermission({ id: "u", role: "designer" }, "INCIDENT_INVESTIGATE"), "designer cannot INCIDENT_INVESTIGATE");
  check(hasPermission({ id: "u", role: "admin" }, "INCIDENT_MOM_SUBMIT"), "admin can INCIDENT_MOM_SUBMIT");
  check(!hasPermission({ id: "u", role: "site_supervisor" }, "INCIDENT_MOM_SUBMIT"), "supervisor cannot submit MOM");
  check(hasPermission({ id: "u", role: "site_supervisor" }, "WORK_PERMIT_VIEW"), "supervisor can WORK_PERMIT_VIEW");
  check(!hasPermission({ id: "u", role: "designer" }, "WORK_PERMIT_VIEW"), "designer cannot WORK_PERMIT_VIEW");
  check(!hasPermission({ id: "u", role: "site_supervisor" }, "WORK_PERMIT_EDIT"), "supervisor cannot edit work permit");

  // mom-not-required path
  console.log("\n12. mom_not_required path");
  if (rMinor.ok) {
    const m3 = await markMOMSubmitted(FIRM_A, rMinor.id, "REF", null);
    check(!m3.ok && "error" in m3 && m3.error === "mom_not_required", "minor incident: MOM submission rejected");
  }

  // listIncidents filter
  const open = await listIncidents(FIRM_A, { status: "reported" });
  check(Array.isArray(open), `listIncidents(reported) returns array (${open.length})`);

  console.log("\n=== Summary ===");
  if (failures.length === 0) { console.log("ALL PASS"); process.exit(0); }
  else {
    console.log(`${failures.length} failure(s):`);
    for (const f of failures) console.log("  - " + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error("verify-mom-safety errored:", e); process.exit(2); });
