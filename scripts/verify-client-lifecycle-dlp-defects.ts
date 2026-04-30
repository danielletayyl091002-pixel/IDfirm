/**
 * Verify (slice 3H-A.2 — DLP + defects): assertions 10-19.
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { dlpRecords, defects } from "@/lib/db/schema";
import {
  createDLPForProject, listActiveDLPs, closeDLP, extendDLP,
  gateRetentionRelease, getDLPForProject,
} from "@/lib/clients/dlp";
import {
  raiseDefect, listDefects, updateDefectStatus, closeDefect, assignDefectFix,
  canTransitionDefect,
} from "@/lib/clients/defects";
import {
  FIRM_A, FIRM_B, makeChecker, summarize, withFirm,
  getDesignerOwnedProjectId, getOwnerUserId,
} from "./_helpers/client-lifecycle-fixtures";

async function main() {
  console.log("=== Slice 3H-A.2 Client-Lifecycle Verify (DLP + defects) ===\n");
  const { check, failures } = makeChecker();

  const projA = await getDesignerOwnedProjectId(FIRM_A);
  const ownerA = await getOwnerUserId(FIRM_A);

  // ── DLP (10-14) ────────────────────────────────────────────────
  console.log("10-14. DLP lifecycle");

  // 10. Seed produced exactly one DLP for the handover project.
  const dlp = await getDLPForProject(FIRM_A, projA);
  check(dlp !== null && dlp.status === "active",
    `DLP exists for handover project with status=active (got ${dlp?.status ?? "null"})`);

  // 11. createDLPForProject is idempotent.
  const ago = new Date(Date.now() - 10 * 86400000);
  const re = await createDLPForProject(FIRM_A, projA, ago);
  check(re.ok && !re.created, `createDLPForProject is idempotent (created=${re.ok ? re.created : "err"})`);

  // 12. listActiveDLPs returns active ones only.
  const active = await listActiveDLPs(FIRM_A);
  check(active.every((d) => d.status === "active"), "listActiveDLPs filters by status=active");
  check(active.length >= 1, `at least 1 active DLP (got ${active.length})`);

  // 13. extendDLP guards.
  const old = dlp!;
  const badExt = await extendDLP(FIRM_A, old.id, old.endDate, "");
  check(!badExt.ok, "extendDLP rejects empty reason");
  const beforeEnd = old.endDate;
  // pick a date guaranteed > current end_date (add 365 days to current end_date)
  const newEnd = (() => {
    const d = new Date(beforeEnd + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + 365);
    return d.toISOString().slice(0, 10);
  })();
  const goodExt = await extendDLP(FIRM_A, old.id, newEnd, "Verify-script extension reason");
  check(goodExt.ok, "extendDLP succeeds with valid input");
  const afterExt = await getDLPForProject(FIRM_A, projA);
  check(afterExt?.status === "extended" && afterExt?.endDate === newEnd,
    `DLP status=extended + end_date updated (got status=${afterExt?.status})`);

  // 14. gateRetentionRelease — returns false until closed.
  const gateBefore = await gateRetentionRelease(FIRM_A, projA);
  check(gateBefore === false, "gateRetentionRelease=false while DLP open");
  const closeR = await closeDLP(FIRM_A, old.id, ownerA, "Verify-script closure summary");
  check(closeR.ok, "closeDLP succeeds");
  const gateAfter = await gateRetentionRelease(FIRM_A, projA);
  check(gateAfter === true, "gateRetentionRelease=true after DLP closed");

  // closeDLP rejects empty summary
  const closeEmpty = await closeDLP(FIRM_A, "00000000-0000-0000-0000-000000000000", ownerA, "");
  check(!closeEmpty.ok, "closeDLP rejects empty summary");

  // ── Defects (15-19) ───────────────────────────────────────────
  console.log("\n15-19. Defects");

  // 15. listDefects: 2 seeded
  const defAll = await listDefects(FIRM_A, { projectId: projA });
  check(defAll.length === 2, `2 defects on handover project (got ${defAll.length})`);
  const fixedCount = defAll.filter((d) => d.status === "fixed").length;
  const reviewCount = defAll.filter((d) => d.status === "under_review").length;
  check(fixedCount === 1 && reviewCount === 1,
    `1 fixed + 1 under_review (got fixed=${fixedCount}, review=${reviewCount})`);

  // 16. raiseDefect
  // Re-open the DLP because we closed it above — defects need an active DLP record.
  // We'll insert a synthetic dlp first by extending the closed one... actually
  // raiseDefect just looks up dlp_records by project; status doesn't matter.
  const raised = await raiseDefect(FIRM_A, projA,
    { userId: ownerA, party: "firm" }, "minor",
    "[verify] tile chip", "Small tile chip near doorway", { location: "kitchen" });
  check(raised.ok, "raiseDefect ok");
  const defId = raised.ok ? raised.id : null;

  const noTitle = await raiseDefect(FIRM_A, projA,
    { userId: ownerA, party: "firm" }, "minor", "", "desc");
  check(!noTitle.ok, "raiseDefect rejects empty title");

  // 17. canTransitionDefect rules
  check(canTransitionDefect("reported", "under_review") === true, "valid: reported→under_review");
  check(canTransitionDefect("reported", "closed") === true, "valid: reported→closed (transition itself allowed)");
  check(canTransitionDefect("closed", "fixed") === false, "invalid: closed terminal");

  // 18. closeDefect cannot close from reported (the BUSINESS rule, separate from transition rule)
  if (defId) {
    const wrongClose = await closeDefect(FIRM_A, defId, ownerA, "Sufficiently long fix summary");
    check(!wrongClose.ok && wrongClose.error === "cannot_close_from_reported",
      "closeDefect rejects close from 'reported'");

    // walk through under_review → fix_scheduled → fixed → closed
    const r1 = await updateDefectStatus(FIRM_A, defId, "under_review", ownerA);
    check(r1.ok, "transition reported→under_review ok");
    const r2 = await updateDefectStatus(FIRM_A, defId, "fix_scheduled", ownerA);
    check(r2.ok, "transition under_review→fix_scheduled ok");
    const assigned = await assignDefectFix(FIRM_A, defId, {
      scheduledFixDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    }, ownerA);
    check(assigned.ok, "assignDefectFix ok");

    const r3 = await updateDefectStatus(FIRM_A, defId, "fixed", ownerA);
    check(r3.ok, "transition fix_scheduled→fixed ok");

    const closeOK = await closeDefect(FIRM_A, defId, ownerA, "Repaired and inspected", { costCents: 5000 });
    check(closeOK.ok, "closeDefect succeeds from 'fixed' with cost");
  }

  // 19. closeDefect rejects empty fix summary
  if (defId) {
    const closeEmpty = await closeDefect(FIRM_A, defId, ownerA, "");
    check(!closeEmpty.ok, "closeDefect rejects empty summary");
  }

  // ── RLS isolation ────────────────────────────────────────────
  const aDlpIds = new Set([old.id]);
  const bDlps = await withFirm(FIRM_B, (tx) => tx.select().from(dlpRecords));
  const dlpOverlap = bDlps.filter((r) => aDlpIds.has(r.id));
  check(dlpOverlap.length === 0, "no DLP id overlap across firms");

  const aDef = await withFirm(FIRM_A, (tx) => tx.select().from(defects));
  const aDefIds = new Set(aDef.map((d) => d.id));
  const bDef = await withFirm(FIRM_B, (tx) => tx.select().from(defects));
  const defOverlap = bDef.filter((r) => aDefIds.has(r.id));
  check(defOverlap.length === 0, "no defect id overlap across firms");

  summarize(failures);
}

main().catch((e) => { console.error("verify-client-lifecycle-dlp-defects errored:", e); process.exit(2); });
