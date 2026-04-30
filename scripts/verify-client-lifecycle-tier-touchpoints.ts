/**
 * Verify (slice 3H-A.2 — tier + touchpoints): assertions 1-9.
 */
import "dotenv/config";
import { and, eq } from "drizzle-orm";
import {
  clients, clientTouchpoints, firms,
} from "@/lib/db/schema";
import {
  computeTier, shouldAutoUpdate, getResponseSLA, coerceThresholds,
} from "@/lib/clients/tier-rules";
import {
  generateTouchpointsForProject, listUpcomingTouchpoints,
  markTouchpointCompleted, skipTouchpoint, createTouchpoint,
} from "@/lib/clients/touchpoints";
import { refreshClientMetrics } from "@/lib/db/queries/client-lifecycle";
import {
  FIRM_A, FIRM_B, makeChecker, summarize, withFirm,
  getMrTanClientId, getVipDemoClientId, getDesignerOwnedProjectId,
} from "./_helpers/client-lifecycle-fixtures";

async function main() {
  console.log("=== Slice 3H-A.2 Client-Lifecycle Verify (tier + touchpoints) ===\n");
  const { check, failures } = makeChecker();

  // ── Tier rules (1-4) ─────────────────────────────────────────────
  console.log("1-4. Tier rules");

  // 1. computeTier: VIP boundary
  const t1 = computeTier({ lifetimeValueCents: 25_000_000, projectCount: 2, tierOverride: false },
    { vip_min_cents: 20_000_000, standard_min_cents: 5_000_000 });
  check(t1 === "vip", `computeTier ≥ VIP threshold returns 'vip' (got ${t1})`);

  // 2. computeTier: standard / one_off / prospect
  const t2 = computeTier({ lifetimeValueCents: 8_000_000, projectCount: 1, tierOverride: false },
    { vip_min_cents: 20_000_000, standard_min_cents: 5_000_000 });
  check(t2 === "standard", `computeTier mid-band returns 'standard' (got ${t2})`);
  const t3 = computeTier({ lifetimeValueCents: 0, projectCount: 1, tierOverride: false },
    { vip_min_cents: 20_000_000, standard_min_cents: 5_000_000 });
  check(t3 === "one_off", `computeTier projects=1 returns 'one_off' (got ${t3})`);
  const t4 = computeTier({ lifetimeValueCents: 0, projectCount: 0, tierOverride: false },
    { vip_min_cents: 20_000_000, standard_min_cents: 5_000_000 });
  check(t4 === "prospect", `computeTier no history returns 'prospect' (got ${t4})`);

  // 3. shouldAutoUpdate respects override.
  check(shouldAutoUpdate({ tierOverride: false }) === true, "shouldAutoUpdate true when not overridden");
  check(shouldAutoUpdate({ tierOverride: true }) === false, "shouldAutoUpdate false when overridden");

  // 4. getResponseSLA defaults
  check(getResponseSLA("vip", { vip: 4 }) === 4, "getResponseSLA reads firm config (vip=4)");
  check(getResponseSLA("vip", null) === 4, "getResponseSLA falls back to defaults (vip=4)");
  check(getResponseSLA("standard", null) === 24, "getResponseSLA standard default = 24h");

  // ── Tier persisted in seed (1-4 cont.) ───────────────────────────
  const mrTanA = await getMrTanClientId(FIRM_A);
  const [mrTanRow] = await withFirm(FIRM_A, (tx) =>
    tx.select().from(clients).where(eq(clients.id, mrTanA)));
  check(mrTanRow?.tier === "vip" && mrTanRow?.tierOverride === true,
    "seed: Mr Tan (manual VIP) tier=vip tier_override=true");

  const vipDemo = await getVipDemoClientId(FIRM_A);
  if (vipDemo) {
    const [vipRow] = await withFirm(FIRM_A, (tx) =>
      tx.select().from(clients).where(eq(clients.id, vipDemo)));
    check(vipRow?.tier === "vip" && vipRow?.tierOverride === false,
      "seed: VIP demo client (auto VIP) tier=vip tier_override=false");
  }

  // ── Touchpoints (5-9) ────────────────────────────────────────────
  console.log("\n5-9. Touchpoints");

  // 5. seed produced 5 touchpoints for the handover project.
  const proj = await getDesignerOwnedProjectId(FIRM_A);
  const tpRows = await withFirm(FIRM_A, (tx) =>
    tx.select().from(clientTouchpoints).where(eq(clientTouchpoints.projectId, proj)));
  check(tpRows.length === 5, `5 touchpoints generated for handover project (got ${tpRows.length})`);

  // 6. Idempotent re-run
  const handoverTs = (() => {
    const t = tpRows[0]?.dueAt; return t instanceof Date ? new Date(t.getTime() - 30 * 86400000) : new Date();
  })();
  const re = await generateTouchpointsForProject(FIRM_A, proj, handoverTs);
  check(re.inserted === 0, `idempotent generation does not duplicate (got inserted=${re.inserted})`);

  // 7. Touchpoint types: first 3 = check_in, 4th post_handover_survey, 5th anniversary.
  const sorted = [...tpRows].sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  const types = sorted.map((r) => r.touchpointType);
  check(types[0] === "check_in" && types[1] === "check_in" && types[2] === "check_in",
    `first 3 touchpoints are check_in (got ${types.slice(0, 3).join(",")})`);
  check(types[3] === "post_handover_survey", `180-day touchpoint = post_handover_survey (got ${types[3]})`);
  check(types[4] === "anniversary", `365-day touchpoint = anniversary (got ${types[4]})`);

  // 8. listUpcomingTouchpoints
  const upcoming = await listUpcomingTouchpoints(FIRM_A, { withinDays: 400 });
  check(upcoming.length >= 1, `listUpcomingTouchpoints returns scheduled rows (got ${upcoming.length})`);

  // 9. complete + skip + create life cycle
  const tpId = sorted[0]!.id;
  const c1 = await markTouchpointCompleted(FIRM_A, tpId, null, { notes: "verify completed" });
  check(c1.ok, "markTouchpointCompleted ok");
  const tpId2 = sorted[1]!.id;
  const s1 = await skipTouchpoint(FIRM_A, tpId2, null, "verify skip reason");
  check(s1.ok, "skipTouchpoint ok");
  const skipNoReason = await skipTouchpoint(FIRM_A, sorted[2]!.id, null, "");
  check(!skipNoReason.ok, "skipTouchpoint rejects empty reason");

  // create touchpoint
  const created = await createTouchpoint(FIRM_A, {
    clientId: mrTanA,
    projectId: null,
    touchpointType: "custom",
    dueAt: new Date(Date.now() + 7 * 86400000),
    title: "[verify] custom touchpoint",
  }, null);
  check(created.ok, "createTouchpoint ok");

  // ── refreshClientMetrics auto-tier path ──
  const refreshed = await refreshClientMetrics(FIRM_A, mrTanA);
  check(refreshed.ok, "refreshClientMetrics returns ok");

  // ── RLS: Firm B can't see Firm A touchpoints ──
  const aIds = new Set(tpRows.map((r) => r.id));
  const bRows = await withFirm(FIRM_B, (tx) => tx.select().from(clientTouchpoints));
  const overlap = bRows.filter((r) => aIds.has(r.id));
  check(overlap.length === 0, "no touchpoint id overlap across firms");

  // Validate firm config thresholds shape
  const [firmRow] = await withFirm(FIRM_A, (tx) =>
    tx.select({ thresholds: firms.tierThresholds }).from(firms).where(eq(firms.id, FIRM_A)));
  const th = coerceThresholds(firmRow?.thresholds);
  check(th.vip_min_cents > 0 && th.standard_min_cents > 0,
    `firms.tier_thresholds shape valid (vip=${th.vip_min_cents}, std=${th.standard_min_cents})`);

  // Cleanup helper imports (touch unused).
  void [and];

  summarize(failures);
}

main().catch((e) => { console.error("verify-client-lifecycle-tier-touchpoints errored:", e); process.exit(2); });
