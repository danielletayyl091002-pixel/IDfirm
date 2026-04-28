/**
 * Snapshot read/refresh for financial intelligence tables. Each refresh
 * computes via lib/finance helpers under withFirm and UPSERTs the snapshot.
 */

import { eq, sql as dsql, and } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  projectFinancialMetrics, cashflowForecasts, vendorConcentration,
  subcontractorConcentration, arAgingPerClient, projects, clients, vendors, subcontractors,
} from "@/lib/db/schema";
import {
  computeQuotedRevenue, computeActualRevenue, computeQuotedCost, computeActualCost, computePhaseBurn,
} from "@/lib/finance/job-costing";
import { composeForecast, DEFAULT_ASSUMPTIONS } from "@/lib/finance/cashflow-forecast";
import { computeVendorConcentration, computeSubcontractorConcentration } from "@/lib/finance/concentration";
import { agePerClient } from "@/lib/finance/ar-aging";

// ─── reads ────────────────────────────────────────────────────────────

export async function getProjectFinancialMetrics(firmId: string, projectId: string) {
  return withFirm(firmId, async (tx) => {
    const r = await tx.select().from(projectFinancialMetrics)
      .where(and(eq(projectFinancialMetrics.firmId, firmId), eq(projectFinancialMetrics.projectId, projectId)))
      .limit(1);
    return r[0] ?? null;
  });
}

export async function listAllProjectMetrics(firmId: string) {
  return withFirm(firmId, async (tx) => {
    const r = await tx.select({
      m: projectFinancialMetrics,
      projectName: projects.name,
      ownerUserId: projects.ownerUserId,
    })
      .from(projectFinancialMetrics)
      .leftJoin(projects, eq(projects.id, projectFinancialMetrics.projectId))
      .where(eq(projectFinancialMetrics.firmId, firmId));
    return r;
  });
}

export async function getCashflowForecast(firmId: string) {
  return withFirm(firmId, async (tx) => {
    const r = await tx.select().from(cashflowForecasts)
      .where(eq(cashflowForecasts.firmId, firmId)).limit(1);
    return r[0] ?? null;
  });
}

export async function getVendorConcentration(firmId: string) {
  return withFirm(firmId, async (tx) => {
    return tx.select({ row: vendorConcentration, vendorName: vendors.name })
      .from(vendorConcentration)
      .leftJoin(vendors, eq(vendors.id, vendorConcentration.vendorId))
      .where(eq(vendorConcentration.firmId, firmId));
  });
}

export async function getSubcontractorConcentration(firmId: string) {
  return withFirm(firmId, async (tx) => {
    return tx.select({ row: subcontractorConcentration, subName: subcontractors.name })
      .from(subcontractorConcentration)
      .leftJoin(subcontractors, eq(subcontractors.id, subcontractorConcentration.subcontractorId))
      .where(eq(subcontractorConcentration.firmId, firmId));
  });
}

export async function getARAgingPerClient(firmId: string) {
  return withFirm(firmId, async (tx) => {
    return tx.select({ row: arAgingPerClient, clientName: clients.name })
      .from(arAgingPerClient)
      .leftJoin(clients, eq(clients.id, arAgingPerClient.clientId))
      .where(eq(arAgingPerClient.firmId, firmId));
  });
}

// ─── refresh ──────────────────────────────────────────────────────────

export async function refreshProjectFinancialMetrics(firmId: string, projectId: string) {
  return withFirm(firmId, async (tx) => {
    const [qRev, aRev, qCost, aCost, phaseBurn] = await Promise.all([
      computeQuotedRevenue(tx, projectId),
      computeActualRevenue(tx, projectId),
      computeQuotedCost(tx, projectId),
      computeActualCost(tx, projectId),
      computePhaseBurn(tx, projectId),
    ]);
    const arRow = await tx.execute(dsql`
      SELECT
        COALESCE(SUM(total_cents) FILTER (WHERE status IN ('draft','sent')), 0)::bigint AS outstanding,
        COALESCE(SUM(total_cents) FILTER (WHERE status IN ('draft','sent') AND due_date < now()), 0)::bigint AS overdue,
        MAX(created_at) FILTER (WHERE status IN ('sent','paid')) AS last_inv,
        MAX(paid_at) AS last_paid
      FROM invoices WHERE project_id = ${projectId}`) as unknown as Array<{ outstanding: number | string; overdue: number | string; last_inv: string | null; last_paid: string | null }>;
    const arr = arRow[0];
    const arOut = Number(arr?.outstanding ?? 0);
    const arOver = Number(arr?.overdue ?? 0);

    const quotedMargin = qRev - qCost.total;
    const actualMargin = aRev - aCost.total;
    const variance = actualMargin - quotedMargin;
    const variancePctBps = qRev > 0 ? Math.round((variance / qRev) * 10000) : null;

    await tx.execute(dsql`
      INSERT INTO project_financial_metrics (
        firm_id, project_id, computed_at,
        quoted_revenue_cents, actual_revenue_cents, quoted_cost_cents, actual_cost_cents,
        quoted_margin_cents, actual_margin_cents, margin_variance_cents, margin_variance_pct_bps,
        materials_quoted_cents, materials_actual_cents, labor_quoted_cents, labor_actual_cents,
        subcontractor_committed_cents, subcontractor_invoiced_cents,
        supplier_invoiced_cents, supplier_paid_cents,
        ar_outstanding_cents, ar_overdue_cents, phase_burn_data,
        last_invoice_at, last_payment_at)
      VALUES (
        ${firmId}, ${projectId}, now(),
        ${qRev}, ${aRev}, ${qCost.total}, ${aCost.total},
        ${quotedMargin}, ${actualMargin}, ${variance}, ${variancePctBps},
        ${qCost.materialsCents}, 0, ${qCost.laborCents}, 0,
        ${aCost.subcontractorCents}, ${aCost.subcontractorCents},
        ${aCost.supplierCents}, ${aCost.supplierPaidCents},
        ${arOut}, ${arOver}, ${JSON.stringify({ phases: phaseBurn })}::jsonb,
        ${arr?.last_inv ?? null}, ${arr?.last_paid ?? null})
      ON CONFLICT (firm_id, project_id) DO UPDATE SET
        computed_at = EXCLUDED.computed_at,
        quoted_revenue_cents = EXCLUDED.quoted_revenue_cents,
        actual_revenue_cents = EXCLUDED.actual_revenue_cents,
        quoted_cost_cents = EXCLUDED.quoted_cost_cents,
        actual_cost_cents = EXCLUDED.actual_cost_cents,
        quoted_margin_cents = EXCLUDED.quoted_margin_cents,
        actual_margin_cents = EXCLUDED.actual_margin_cents,
        margin_variance_cents = EXCLUDED.margin_variance_cents,
        margin_variance_pct_bps = EXCLUDED.margin_variance_pct_bps,
        materials_quoted_cents = EXCLUDED.materials_quoted_cents,
        labor_quoted_cents = EXCLUDED.labor_quoted_cents,
        subcontractor_committed_cents = EXCLUDED.subcontractor_committed_cents,
        subcontractor_invoiced_cents = EXCLUDED.subcontractor_invoiced_cents,
        supplier_invoiced_cents = EXCLUDED.supplier_invoiced_cents,
        supplier_paid_cents = EXCLUDED.supplier_paid_cents,
        ar_outstanding_cents = EXCLUDED.ar_outstanding_cents,
        ar_overdue_cents = EXCLUDED.ar_overdue_cents,
        phase_burn_data = EXCLUDED.phase_burn_data,
        last_invoice_at = EXCLUDED.last_invoice_at,
        last_payment_at = EXCLUDED.last_payment_at`);
  });
}

export async function refreshCashflowForecast(firmId: string, horizonDays = 90) {
  return withFirm(firmId, async (tx) => {
    const f = await composeForecast(tx, horizonDays);
    await tx.execute(dsql`
      INSERT INTO cashflow_forecasts (firm_id, forecast_date, horizon_days, forecast_data, assumptions, computed_at)
      VALUES (${firmId}, CURRENT_DATE, ${horizonDays}, ${JSON.stringify(f)}::jsonb, ${JSON.stringify(DEFAULT_ASSUMPTIONS)}::jsonb, now())
      ON CONFLICT (firm_id) DO UPDATE SET
        forecast_date = EXCLUDED.forecast_date,
        horizon_days = EXCLUDED.horizon_days,
        forecast_data = EXCLUDED.forecast_data,
        assumptions = EXCLUDED.assumptions,
        computed_at = EXCLUDED.computed_at`);
  });
}

export async function refreshVendorConcentration(firmId: string) {
  return withFirm(firmId, async (tx) => {
    const rows = await computeVendorConcentration(tx);
    await tx.execute(dsql`DELETE FROM vendor_concentration WHERE firm_id = ${firmId}`);
    for (const r of rows) {
      await tx.execute(dsql`
        INSERT INTO vendor_concentration (firm_id, vendor_id, ytd_spend_cents, ytd_spend_pct_bps, is_concentration_risk, computed_at)
        VALUES (${firmId}, ${r.id}, ${r.ytdSpendCents}, ${r.ytdSpendPctBps}, ${r.isRisk}, now())
        ON CONFLICT (firm_id, vendor_id) DO UPDATE SET
          ytd_spend_cents = EXCLUDED.ytd_spend_cents,
          ytd_spend_pct_bps = EXCLUDED.ytd_spend_pct_bps,
          is_concentration_risk = EXCLUDED.is_concentration_risk,
          computed_at = EXCLUDED.computed_at`);
    }
  });
}

export async function refreshSubcontractorConcentration(firmId: string) {
  return withFirm(firmId, async (tx) => {
    const rows = await computeSubcontractorConcentration(tx);
    await tx.execute(dsql`DELETE FROM subcontractor_concentration WHERE firm_id = ${firmId}`);
    for (const r of rows) {
      await tx.execute(dsql`
        INSERT INTO subcontractor_concentration (firm_id, subcontractor_id, ytd_spend_cents, ytd_spend_pct_bps, is_concentration_risk, computed_at)
        VALUES (${firmId}, ${r.id}, ${r.ytdSpendCents}, ${r.ytdSpendPctBps}, ${r.isRisk}, now())
        ON CONFLICT (firm_id, subcontractor_id) DO UPDATE SET
          ytd_spend_cents = EXCLUDED.ytd_spend_cents,
          ytd_spend_pct_bps = EXCLUDED.ytd_spend_pct_bps,
          is_concentration_risk = EXCLUDED.is_concentration_risk,
          computed_at = EXCLUDED.computed_at`);
    }
  });
}

export async function refreshARAgingPerClient(firmId: string) {
  return withFirm(firmId, async (tx) => {
    const rows = await agePerClient(tx);
    await tx.execute(dsql`DELETE FROM ar_aging_per_client WHERE firm_id = ${firmId}`);
    for (const r of rows) {
      await tx.execute(dsql`
        INSERT INTO ar_aging_per_client (
          firm_id, client_id, bucket_0_30_cents, bucket_31_60_cents, bucket_61_90_cents, bucket_90_plus_cents,
          total_outstanding_cents, weighted_days_overdue_x100, repeat_late_payer, last_payment_at, computed_at)
        VALUES (
          ${firmId}, ${r.clientId}, ${r.bucket0_30}, ${r.bucket31_60}, ${r.bucket61_90}, ${r.bucket90Plus},
          ${r.totalOutstanding}, ${r.weightedDaysOverdueX100}, ${r.repeatLatePayer}, ${r.lastPaymentAt}, now())
        ON CONFLICT (firm_id, client_id) DO UPDATE SET
          bucket_0_30_cents = EXCLUDED.bucket_0_30_cents,
          bucket_31_60_cents = EXCLUDED.bucket_31_60_cents,
          bucket_61_90_cents = EXCLUDED.bucket_61_90_cents,
          bucket_90_plus_cents = EXCLUDED.bucket_90_plus_cents,
          total_outstanding_cents = EXCLUDED.total_outstanding_cents,
          weighted_days_overdue_x100 = EXCLUDED.weighted_days_overdue_x100,
          repeat_late_payer = EXCLUDED.repeat_late_payer,
          last_payment_at = EXCLUDED.last_payment_at,
          computed_at = EXCLUDED.computed_at`);
    }
  });
}

export async function refreshAllFinancialMetrics(firmId: string) {
  // Refresh project metrics first (need a list of projects).
  const projectIds = await withFirm(firmId, async (tx) => {
    const r = await tx.select({ id: projects.id }).from(projects).where(eq(projects.firmId, firmId));
    return r.map((x) => x.id);
  });
  for (const pid of projectIds) {
    await refreshProjectFinancialMetrics(firmId, pid);
  }
  await Promise.all([
    refreshCashflowForecast(firmId),
    refreshVendorConcentration(firmId),
    refreshSubcontractorConcentration(firmId),
    refreshARAgingPerClient(firmId),
  ]);
}
