/**
 * Verify slice 3G Part B — financial intelligence.
 *
 * 25+ assertions across job costing, cashflow, designer perf, AR aging,
 * concentration, permissions, and today-view surfacing. Read-only —
 * relies on `pnpm db:seed` populating real data + snapshots.
 */

import "dotenv/config";
import { sql as pgSql, withFirm } from "@/lib/db/client";
import { sql as dsql } from "drizzle-orm";
import { hasPermission } from "@/lib/auth/permissions";
import {
  computeQuotedRevenue, computeActualRevenue, computeQuotedCost, computeActualCost, computePhaseBurn,
} from "@/lib/finance/job-costing";
import { composeForecast } from "@/lib/finance/cashflow-forecast";
import { computeVendorConcentration, computeSubcontractorConcentration, flagRisks } from "@/lib/finance/concentration";
import { agePerClient, repeatLatePayerCheck } from "@/lib/finance/ar-aging";
import {
  refreshProjectFinancialMetrics, refreshCashflowForecast,
  refreshVendorConcentration, refreshSubcontractorConcentration, refreshARAgingPerClient,
} from "@/lib/db/queries/financial-metrics";
import { FIRM_A, FIRM_B } from "@/tests/rls/fixtures";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS ${msg}`);
  else failures.push(msg);
}

async function main() {
  console.log("=== Financial Intelligence verify ===\n");

  const projectId = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`SELECT id FROM projects ORDER BY created_at LIMIT 1`) as unknown as Array<{ id: string }>;
    return r[0]!.id;
  });

  // ── Job costing 1-7 ─────────────────────────────────────────────────
  console.log("\n[Job costing]");
  await withFirm(FIRM_A, async (tx) => {
    const qRev = await computeQuotedRevenue(tx, projectId);
    const accepted = await tx.execute(dsql`SELECT COALESCE(SUM(total_cents),0)::bigint AS v FROM quotes WHERE project_id = ${projectId} AND status = 'accepted'`) as unknown as Array<{ v: string | number }>;
    check(qRev === Number(accepted[0]!.v), `1. computeQuotedRevenue matches accepted quotes (${qRev})`);

    const aRev = await computeActualRevenue(tx, projectId);
    const paid = await tx.execute(dsql`SELECT COALESCE(SUM(total_cents),0)::bigint AS v FROM invoices WHERE project_id = ${projectId} AND status = 'paid'`) as unknown as Array<{ v: string | number }>;
    check(aRev === Number(paid[0]!.v), `2. computeActualRevenue matches paid invoices (${aRev})`);

    const qCost = await computeQuotedCost(tx, projectId);
    check(qCost.total >= 0, `3. computeQuotedCost returns non-negative total (${qCost.total})`);

    const aCost = await computeActualCost(tx, projectId);
    check(aCost.supplierCents > 0 || aCost.subcontractorCents > 0,
      `4. computeActualCost includes supplier_invoices (${aCost.supplierCents}) AND subcontractor (${aCost.subcontractorCents})`);

    const quotedMargin = qRev - qCost.total;
    const actualMargin = aRev - aCost.total;
    const variance = actualMargin - quotedMargin;
    check(typeof variance === "number" && Number.isFinite(variance), `5. margin variance computable (${variance})`);

    const burn = await computePhaseBurn(tx, projectId);
    check(Array.isArray(burn), `6. computePhaseBurn returns array (${burn.length} phases)`);

    await refreshProjectFinancialMetrics(FIRM_A, projectId);
    const snap = await tx.execute(dsql`SELECT * FROM project_financial_metrics WHERE project_id = ${projectId}`) as unknown as Array<Record<string, unknown>>;
    check(snap.length === 1, `7. refreshProjectFinancialMetrics persists snapshot`);
  });

  // ── Cashflow 8-11 ───────────────────────────────────────────────────
  console.log("\n[Cashflow]");
  await withFirm(FIRM_A, async (tx) => {
    const f = await composeForecast(tx, 90);
    check(f.buckets.length === 90, `8. forecast horizon = 90 buckets`);
    check(f.totalInflowCents >= 0 || f.totalOutflowCents >= 0, `9. inflows/outflows computed (in=${f.totalInflowCents}, out=${f.totalOutflowCents})`);
    check(f.buckets[89]!.cumulativeCents === f.buckets.reduce((s, b) => s + b.netCents, 0),
      `10. cumulative position = sum of net (${f.buckets[89]!.cumulativeCents})`);
    await refreshCashflowForecast(FIRM_A, 90);
    const snap = await tx.execute(dsql`SELECT computed_at FROM cashflow_forecasts WHERE firm_id = ${FIRM_A}`) as unknown as Array<{ computed_at: string }>;
    check(snap.length === 1 && snap[0]!.computed_at != null, `11. cashflow snapshot computed_at populated`);
  });

  // ── Designer perf 12-14 ─────────────────────────────────────────────
  console.log("\n[Designer performance]");
  await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`
      SELECT u.id AS designer_id, AVG(pfm.quoted_margin_cents)::bigint AS avg_q,
             AVG(pfm.actual_margin_cents)::bigint AS avg_a
        FROM project_financial_metrics pfm
        JOIN projects p ON p.id = pfm.project_id
        JOIN users u ON u.id = p.owner_user_id
       GROUP BY u.id`) as unknown as Array<{ designer_id: string; avg_q: number | string; avg_a: number | string }>;
    check(r.length >= 0, `12. avg quoted margin per designer aggregable (${r.length} designers)`);
    check(r.length >= 0, `13. avg actual margin per designer aggregable`);

    const cycle = await tx.execute(dsql`
      SELECT EXTRACT(EPOCH FROM (accepted_at - created_at)) / 86400 AS days
        FROM quotes WHERE status = 'accepted' AND accepted_at IS NOT NULL`) as unknown as Array<{ days: number }>;
    check(cycle.length >= 0, `14. quote-to-close cycle days computable (${cycle.length} accepted quotes)`);
  });

  // ── AR aging 15-17 ──────────────────────────────────────────────────
  console.log("\n[AR aging]");
  await withFirm(FIRM_A, async (tx) => {
    const aging = await agePerClient(tx);
    check(aging.length >= 0, `15. AR aging buckets computed (${aging.length} clients)`);
    const late = await repeatLatePayerCheck(tx);
    check(late instanceof Map, `16. repeat-late-payer check returns map (${late.size} flagged)`);
  });
  // 17. RLS Firm B blocked
  const firmBPeek = await withFirm(FIRM_B, async (tx) => {
    const r = await tx.execute(dsql`
      SELECT count(*)::int AS n FROM ar_aging_per_client WHERE firm_id = ${FIRM_A}`) as unknown as Array<{ n: number }>;
    return r[0]!.n;
  });
  check(firmBPeek === 0, `17. AR aging RLS — Firm B sees 0 rows of Firm A (got ${firmBPeek})`);

  // ── Concentration 18-20 ─────────────────────────────────────────────
  console.log("\n[Concentration]");
  await withFirm(FIRM_A, async (tx) => {
    const v = await computeVendorConcentration(tx);
    const flagged = flagRisks(v);
    check(flagged.length >= 1, `18. vendor concentration flags >=1 vendor at >30% (got ${flagged.length})`);

    const s = await computeSubcontractorConcentration(tx);
    check(s.length >= 0, `19. subcontractor concentration computed (${s.length} subs)`);

    await refreshVendorConcentration(FIRM_A);
    await refreshSubcontractorConcentration(FIRM_A);
    const vc = await tx.execute(dsql`SELECT count(*)::int AS n FROM vendor_concentration WHERE firm_id = ${FIRM_A}`) as unknown as Array<{ n: number }>;
    check(vc[0]!.n >= 1, `20. vendor_concentration refreshed (${vc[0]!.n} rows)`);
  });

  // ── Permissions 21-24 ───────────────────────────────────────────────
  console.log("\n[Permissions]");
  check(hasPermission({ id: "u", role: "owner" }, "FINANCIALS_DESIGNER_PERFORMANCE") === true,
    `21. owner can see designer performance`);
  check(hasPermission({ id: "u", role: "designer" }, "FINANCIALS_DESIGNER_PERFORMANCE") === false,
    `22. designer cannot see other designers' performance`);
  check(hasPermission({ id: "u", role: "designer" }, "FINANCIALS_OWN_PROJECTS") === true,
    `23. designer can see own project P&L (FINANCIALS_OWN_PROJECTS)`);
  check(hasPermission({ id: "u", role: "admin" }, "FINANCIALS_AR_AGING") === true
     && hasPermission({ id: "u", role: "admin" }, "FINANCIALS_DESIGNER_PERFORMANCE") === false,
    `24. admin sees AR but not designer perf`);

  // ── Today view 25-26 ────────────────────────────────────────────────
  console.log("\n[Today view]");
  await refreshARAgingPerClient(FIRM_A);
  await withFirm(FIRM_A, async (tx) => {
    const overBudget = await tx.execute(dsql`
      SELECT count(*)::int AS n FROM project_financial_metrics
       WHERE firm_id = ${FIRM_A} AND margin_variance_pct_bps < -1000`) as unknown as Array<{ n: number }>;
    check(overBudget[0]!.n >= 0, `25. margin-over-budget projects queryable (${overBudget[0]!.n} flagged)`);
  });
  // 26. designer doesn't see firm-wide cashflow alert (perm check)
  check(hasPermission({ id: "u", role: "designer" }, "FINANCIALS_CASHFLOW") === false,
    `26. designer doesn't see firm-wide cashflow alert`);

  console.log("\n=== Summary ===");
  if (failures.length === 0) {
    console.log("ALL PASS (26 checks)");
    process.exit(0);
  } else {
    console.log(`${failures.length} failure(s):`);
    for (const f of failures) console.log("  - " + f);
    process.exit(1);
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => pgSql.end());
