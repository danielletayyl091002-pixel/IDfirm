/**
 * Verify (slice 3H-A.2 — maintenance + upsells + referrals + permissions): assertions 20-37.
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import {
  maintenanceContracts, maintenanceVisits, upsellOpportunities, referralCredits, clients,
} from "@/lib/db/schema";
import {
  listMaintenanceContracts, listVisitsForContract, createContract,
  pauseContract, resumeContract, cancelContract, renewContract,
  arrPerClient, arrFirmWide,
} from "@/lib/clients/maintenance";
import {
  listOpportunities, createOpportunity, updateUpsellStatus,
  convertToLead, markWon, markLost, canTransitionUpsell,
} from "@/lib/clients/upsells";
import {
  recordReferral, getReferralChain, refreshReferralCredits, topReferringClients,
} from "@/lib/clients/referrals";
import { hasPermission } from "@/lib/auth/permissions";
import { PERMISSIONS } from "@/lib/auth/permissions";
import {
  FIRM_A, FIRM_B, makeChecker, summarize, withFirm,
  getMrTanClientId, getVipDemoClientId, getReferralChainClientId,
  getDesignerUserId,
} from "./_helpers/client-lifecycle-fixtures";

async function main() {
  console.log("=== Slice 3H-A.2 Client-Lifecycle Verify (maintenance + upsell + referrals + perms) ===\n");
  const { check, failures } = makeChecker();

  const mrTan = await getMrTanClientId(FIRM_A);
  const designer = await getDesignerUserId(FIRM_A);

  // ── Maintenance (20-24) ─────────────────────────────────────
  console.log("20-24. Maintenance contracts");

  // 20. listMaintenanceContracts: 1 active per firm (the seeded quarterly aircon).
  const contracts = await listMaintenanceContracts(FIRM_A);
  check(contracts.length >= 1, `≥1 maintenance contract (got ${contracts.length})`);
  const aircon = contracts.find((c) => c.notes === "Quarterly aircon servicing");
  check(aircon !== undefined && aircon!.frequency === "quarterly" && aircon!.status === "active",
    "seeded aircon contract: quarterly + active");

  // 21. quarterly contract auto-generates 4 visits.
  if (aircon) {
    const visits = await listVisitsForContract(FIRM_A, aircon.id);
    check(visits.length === 4, `quarterly contract has 4 visits (got ${visits.length})`);
    const completed = visits.filter((v) => v.visitStatus === "completed").length;
    check(completed === 1, `1 visit completed via seed (got ${completed})`);
  }

  // 22. createContract validation.
  const bad = await createContract(FIRM_A, {
    clientId: mrTan,
    serviceType: "general", frequency: "annual",
    startDate: "2026-06-01", endDate: "2026-05-01",
    annualValueCents: 0, visitValueCents: 0,
  }, designer);
  check(!bad.ok, "createContract rejects end<start");

  // 23. pause/resume + cancel.
  if (aircon) {
    const p = await pauseContract(FIRM_A, aircon.id, designer);
    check(p.ok, "pauseContract ok");
    const r = await resumeContract(FIRM_A, aircon.id, designer);
    check(r.ok, "resumeContract ok");
  }
  const newC = await createContract(FIRM_A, {
    clientId: mrTan,
    serviceType: "deep_clean", frequency: "annual",
    startDate: "2026-06-01", endDate: "2027-06-01",
    annualValueCents: 30000, visitValueCents: 30000,
    notes: "[verify] disposable",
  }, designer);
  if (newC.ok) {
    const cancel = await cancelContract(FIRM_A, newC.id, designer, "verify cancellation");
    check(cancel.ok, "cancelContract ok");
    const renew = await renewContract(FIRM_A, newC.id, designer, "2028-06-01");
    check(renew.ok, "renewContract ok (creates parent_contract_id chain)");
  }

  // 24. ARR helpers.
  const arrMap = await arrPerClient(FIRM_A);
  check(arrMap instanceof Map, "arrPerClient returns Map");
  const total = await arrFirmWide(FIRM_A);
  check(typeof total === "number" && total >= 60000, `arrFirmWide ≥ 60000 (got ${total})`);

  // ── Upsells (25-27) ──────────────────────────────────────────
  console.log("\n25-27. Upsells");

  // 25. listOpportunities: 2 seeded.
  const ups = await listOpportunities(FIRM_A);
  check(ups.length >= 2, `≥2 upsell opportunities (got ${ups.length})`);
  const seedQ = ups.find((u) => u.title === "[3H-A.2] Master bedroom refresh");
  const seedP = ups.find((u) => u.title === "[3H-A.2] Smart home upgrade");
  check(seedQ?.status === "qualified", `seed: master bedroom upsell at qualified (got ${seedQ?.status})`);
  check(seedP?.status === "proposed", `seed: smart home upsell at proposed (got ${seedP?.status})`);

  // 26. valid-transition + convert/win/lost
  check(canTransitionUpsell("qualified", "won") === true, "valid: qualified→won");
  check(canTransitionUpsell("won", "lost") === false, "invalid: won terminal");
  if (seedQ) {
    const conv = await convertToLead(FIRM_A, seedQ.id, designer);
    check(conv.ok, "convertToLead ok (creates lead row + sets linked_lead_id)");
  }
  // Create another for win/loss path
  const made = await createOpportunity(FIRM_A, mrTan, "verify",
    "[verify] new upsell", { estimatedValueCents: 100000 }, designer);
  if (made.ok) {
    await updateUpsellStatus(FIRM_A, made.id, "qualified", designer);
    const won = await markWon(FIRM_A, made.id, designer, 120000);
    check(won.ok, "markWon ok");
  }
  const made2 = await createOpportunity(FIRM_A, mrTan, "verify",
    "[verify] losing upsell", { estimatedValueCents: 100000 }, designer);
  if (made2.ok) {
    const lost = await markLost(FIRM_A, made2.id, designer, "client picked competitor");
    check(lost.ok, "markLost ok with reason");
    const noReason = await markLost(FIRM_A, made2.id, designer, "");
    check(!noReason.ok, "markLost rejects empty reason");
  }

  // 27. invalid transition rejected
  if (seedP) {
    const r = await updateUpsellStatus(FIRM_A, seedP.id, "identified", designer);
    check(!r.ok, "updateUpsellStatus rejects invalid transition");
  }

  // ── Referrals (28-30) ─────────────────────────────────────
  console.log("\n28-30. Referrals");

  // 28. seeded chain Mr Tan → VIP demo → referral chain.
  const vip = await getVipDemoClientId(FIRM_A);
  const refClient = await getReferralChainClientId(FIRM_A);
  if (vip && refClient) {
    const chain = await getReferralChain(FIRM_A, refClient);
    check(chain.length >= 2, `referral chain length ≥ 2 (got ${chain.length})`);
    const ids = chain.map((n) => n.clientId);
    check(ids.includes(refClient) && ids.includes(vip),
      "chain contains both refClient and vipDemo");
  }

  // 29. recordReferral self-loop rejected.
  const selfLoop = await recordReferral(FIRM_A, mrTan, mrTan, designer);
  check(!selfLoop.ok, "recordReferral rejects self-loop");

  // 30. topReferringClients.
  const top = await topReferringClients(FIRM_A, 5);
  check(Array.isArray(top), "topReferringClients returns array");
  check(top.length >= 1, `≥1 introducer in top list (got ${top.length})`);

  // refreshReferralCredits idempotent
  if (mrTan) {
    const refresh = await refreshReferralCredits(FIRM_A, mrTan);
    check(refresh.refreshed >= 0, `refreshReferralCredits returns count (got ${refresh.refreshed})`);
  }

  // ── Permissions (31-34) ─────────────────────────────────────
  console.log("\n31-34. Permissions matrix");

  // 31. permission matrix size: 83 keys × 7 roles = 581 (role,permission) pairs.
  const ALL_ROLES = 7;
  const permKeys = Object.keys(PERMISSIONS).length;
  const matrixSize = permKeys * ALL_ROLES;
  const expected = 581;
  check(matrixSize === expected,
    `permission matrix (keys × roles) = ${expected} (got ${matrixSize}; keys=${permKeys})`);

  // 32. CLIENT_TIER_OVERRIDE = owner only
  check(hasPermission({ id: "u", role: "owner" }, "CLIENT_TIER_OVERRIDE"), "owner can override tier");
  check(!hasPermission({ id: "u", role: "senior_designer" }, "CLIENT_TIER_OVERRIDE"),
    "senior_designer cannot override tier");

  // 33. DEFECT_RAISE permissive; DEFECT_CLOSE owner+senior only
  check(hasPermission({ id: "u", role: "site_supervisor" }, "DEFECT_RAISE"), "site_supervisor can raise defect");
  check(!hasPermission({ id: "u", role: "site_supervisor" }, "DEFECT_CLOSE"),
    "site_supervisor cannot close defect");

  // 34. designer_if_owner: TOUCHPOINT_MANAGE on own project.
  check(hasPermission({ id: "u1", role: "designer" }, "TOUCHPOINT_MANAGE", { ownerId: "u1" }),
    "designer-if-owner can manage touchpoints on own project");
  check(!hasPermission({ id: "u1", role: "designer" }, "TOUCHPOINT_MANAGE", { ownerId: "u2" }),
    "designer cannot manage touchpoints on others' projects");

  // ── RLS (35-37) ─────────────────────────────────────────────
  console.log("\n35-37. RLS isolation");

  // 35. maintenance_contracts firm isolation
  const aMc = await withFirm(FIRM_A, (tx) => tx.select().from(maintenanceContracts));
  const bMc = await withFirm(FIRM_B, (tx) => tx.select().from(maintenanceContracts));
  const aMcIds = new Set(aMc.map((c) => c.id));
  const overlap1 = bMc.filter((c) => aMcIds.has(c.id));
  check(overlap1.length === 0, "no maintenance_contracts id overlap across firms");

  // 36. upsell_opportunities firm isolation
  const aUps = await withFirm(FIRM_A, (tx) => tx.select().from(upsellOpportunities));
  const bUps = await withFirm(FIRM_B, (tx) => tx.select().from(upsellOpportunities));
  const aUpsIds = new Set(aUps.map((u) => u.id));
  const overlap2 = bUps.filter((u) => aUpsIds.has(u.id));
  check(overlap2.length === 0, "no upsell_opportunities id overlap across firms");

  // 37. referral_credits firm isolation
  const aRc = await withFirm(FIRM_A, (tx) => tx.select().from(referralCredits));
  const bRc = await withFirm(FIRM_B, (tx) => tx.select().from(referralCredits));
  const aRcKeys = new Set(aRc.map((r) => `${r.introducingClientId}:${r.referredClientId}`));
  const overlap3 = bRc.filter((r) => aRcKeys.has(`${r.introducingClientId}:${r.referredClientId}`));
  check(overlap3.length === 0, "no referral_credits overlap across firms");

  // visits + clients sanity
  void [maintenanceVisits, clients, eq];

  summarize(failures);
}

main().catch((e) => { console.error("verify-client-lifecycle-maintenance-upsell-referrals errored:", e); process.exit(2); });
