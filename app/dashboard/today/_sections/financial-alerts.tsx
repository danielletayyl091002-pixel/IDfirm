import Link from "next/link";
import { TrendingDown, AlertCircle, BadgeDollarSign } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { withFirm } from "@/lib/db/client";
import { sql as dsql } from "drizzle-orm";
import { centsToSgd } from "@/lib/utils";
import type { UserRole } from "@/lib/db/schema";

/**
 * Today-view financial alerts. Self-contained (queries snapshots directly)
 * so we don't expand the central today-view query map. Visibility: owner,
 * senior_designer, admin (FINANCIALS_OWN_PROJECTS minus designer scope).
 */

export type FinancialAlertsData = {
  marginOverBudget: { count: number; top3: Array<{ projectId: string; name: string | null; pct: number }> };
  net30Cents: number;
  arOverdueTotal: { count: number; cents: number };
  concentrationRisks: number;
  showCashflowAlert: boolean;
};

export async function loadFinancialAlerts(firmId: string, role: UserRole): Promise<FinancialAlertsData | null> {
  // Designer sees own-projects only (no firm-wide cashflow). Site supervisor + external: nothing.
  if (role !== "owner" && role !== "senior_designer" && role !== "admin" && role !== "designer") {
    return null;
  }
  const showCashflowAlert = role !== "designer"; // designer doesn't see firm-wide cashflow

  return withFirm(firmId, async (tx) => {
    const overBudget = await tx.execute(dsql`
      SELECT pfm.project_id, p.name, pfm.margin_variance_pct_bps AS pct
        FROM project_financial_metrics pfm
        LEFT JOIN projects p ON p.id = pfm.project_id
       WHERE pfm.firm_id = ${firmId} AND pfm.margin_variance_pct_bps < -1000
       ORDER BY pfm.margin_variance_pct_bps ASC LIMIT 3`) as unknown as Array<{ project_id: string; name: string | null; pct: number }>;

    const overBudgetCount = await tx.execute(dsql`
      SELECT count(*)::int AS n FROM project_financial_metrics
       WHERE firm_id = ${firmId} AND margin_variance_pct_bps < -1000`) as unknown as Array<{ n: number }>;

    const cf = await tx.execute(dsql`
      SELECT (forecast_data->>'net30Cents')::bigint AS v FROM cashflow_forecasts WHERE firm_id = ${firmId}`) as unknown as Array<{ v: number | string | null }>;
    const net30 = Number(cf[0]?.v ?? 0);

    const ar = await tx.execute(dsql`
      SELECT count(*)::int AS n,
             COALESCE(SUM(bucket_31_60_cents + bucket_61_90_cents + bucket_90_plus_cents), 0)::bigint AS cents
        FROM ar_aging_per_client WHERE firm_id = ${firmId}
         AND (bucket_31_60_cents + bucket_61_90_cents + bucket_90_plus_cents) > 0`) as unknown as Array<{ n: number; cents: number | string }>;

    const conc = await tx.execute(dsql`
      SELECT
        (SELECT count(*) FROM vendor_concentration WHERE firm_id = ${firmId} AND is_concentration_risk) +
        (SELECT count(*) FROM subcontractor_concentration WHERE firm_id = ${firmId} AND is_concentration_risk)
        AS n`) as unknown as Array<{ n: number | string }>;

    return {
      marginOverBudget: {
        count: Number(overBudgetCount[0]?.n ?? 0),
        top3: overBudget.map((r) => ({ projectId: r.project_id, name: r.name, pct: Number(r.pct) })),
      },
      net30Cents: net30,
      arOverdueTotal: { count: Number(ar[0]?.n ?? 0), cents: Number(ar[0]?.cents ?? 0) },
      concentrationRisks: Number(conc[0]?.n ?? 0),
      showCashflowAlert,
    };
  });
}

export function FinancialAlertsSection({ data }: { data: FinancialAlertsData }) {
  const total = data.marginOverBudget.count
    + (data.showCashflowAlert && data.net30Cents < 0 ? 1 : 0)
    + (data.arOverdueTotal.count > 0 ? 1 : 0)
    + (data.concentrationRisks > 0 ? 1 : 0);
  if (total === 0) return null;

  return (
    <section id="financials" className="scroll-mt-20">
      <ContentCard>
        <ContentCardHeader title="Financial alerts" subtitle={`${total} item${total === 1 ? "" : "s"} need attention`} />
        <ContentCardBody>
          <div className="space-y-3">
            {data.marginOverBudget.count > 0 && (
              <div>
                <div className="mb-1 flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-destructive">
                  <TrendingDown className="h-3 w-3" /> Margin over-budget ({data.marginOverBudget.count})
                </div>
                <ul className="space-y-1.5">
                  {data.marginOverBudget.top3.map((p) => (
                    <li key={p.projectId} className="flex items-center justify-between rounded-md border bg-background p-2 text-sm">
                      <Link href={`/dashboard/projects/${p.projectId}?tab=job-costing`} className="font-medium hover:underline">
                        {p.name ?? p.projectId.slice(0, 8)}
                      </Link>
                      <span className="font-mono tabular-nums text-destructive">{(p.pct / 100).toFixed(1)}%</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {data.showCashflowAlert && data.net30Cents < 0 && (
              <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
                <div className="flex items-center gap-1 text-destructive">
                  <AlertCircle className="h-4 w-4" />
                  <span className="font-medium">30-day cashflow net negative: {centsToSgd(data.net30Cents)}</span>
                </div>
              </div>
            )}
            {data.arOverdueTotal.count > 0 && (
              <div className="flex items-center justify-between rounded-md border bg-background p-2 text-sm">
                <span className="flex items-center gap-1 text-amber-700">
                  <BadgeDollarSign className="h-4 w-4" /> AR overdue: {data.arOverdueTotal.count} client{data.arOverdueTotal.count === 1 ? "" : "s"}
                </span>
                <Link href="/dashboard/financials?tab=ar-aging" className="font-mono tabular-nums hover:underline">
                  {centsToSgd(data.arOverdueTotal.cents)}
                </Link>
              </div>
            )}
            {data.concentrationRisks > 0 && (
              <div className="flex items-center justify-between rounded-md border bg-background p-2 text-sm">
                <span className="text-amber-700">Concentration risks: {data.concentrationRisks} counterparty &gt;30%</span>
                <Link href="/dashboard/financials?tab=concentration" className="text-xs hover:underline">View →</Link>
              </div>
            )}
          </div>
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}
