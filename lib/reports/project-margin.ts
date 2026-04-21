import { sql as dsql } from "drizzle-orm";
import { withReport } from "./run";
import { assertRange } from "./date-ranges";
import type { DateRange, ReportResult } from "./types";

export type ProjectMarginRow = {
  quoteId: string;
  projectId: string;
  projectName: string;
  quotedTotalCents: number;
  quotedMarginBps: number;
  actualRevenueCents: number;
  actualCostCents: number;
  actualMarginBps: number | null;
  deltaBps: number | null;
  atRisk: boolean;
};

/** Flag threshold: actual < quoted by > 5 percentage points (500 bps). */
export const AT_RISK_DELTA_BPS = 500;

export async function runProjectMarginReport(firmId: string, range: DateRange, opts: { fresh?: boolean } = {}): Promise<ReportResult<{ rows: ProjectMarginRow[] }>> {
  assertRange(range);
  const from = new Date(range.fromIso);
  const to = new Date(range.toIso);
  void opts;

  const { result, durationMs } = await withReport(firmId, "project_margin", { range }, async (tx) => {
    const rows = await tx.execute(dsql`
      SELECT
        q.id            AS quote_id,
        q.project_id    AS project_id,
        p.name          AS project_name,
        q.total_cents   AS quoted_total_cents,
        q.margin_pct_bps AS quoted_margin_bps,
        COALESCE((
          SELECT SUM(total_cents)::bigint FROM invoices
          WHERE project_id = q.project_id AND status = 'paid'
        ), 0) AS actual_revenue_cents,
        COALESCE((
          SELECT SUM(si.total_cents)::bigint FROM supplier_invoices si
          JOIN purchase_orders po ON po.id = si.po_id
          WHERE po.project_id = q.project_id AND si.status = 'paid'
        ), 0) AS actual_cost_cents
      FROM quotes q
      JOIN projects p ON p.id = q.project_id
      WHERE q.status IN ('accepted','expired') AND q.accepted_at IS NOT NULL
        AND q.accepted_at >= ${from.toISOString()}::timestamptz AND q.accepted_at < ${to.toISOString()}::timestamptz
    `);

    type Row = {
      quote_id: string; project_id: string; project_name: string;
      quoted_total_cents: number; quoted_margin_bps: number;
      actual_revenue_cents: string | number; actual_cost_cents: string | number;
    };
    const data: ProjectMarginRow[] = (rows as unknown as Row[]).map((r) => {
      const revenue = Number(r.actual_revenue_cents);
      const cost = Number(r.actual_cost_cents);
      const actualMarginBps = revenue === 0 ? null : Math.round(((revenue - cost) * 10_000) / revenue);
      const deltaBps = actualMarginBps === null ? null : r.quoted_margin_bps - actualMarginBps;
      const atRisk = deltaBps !== null && deltaBps > AT_RISK_DELTA_BPS;
      return {
        quoteId: r.quote_id, projectId: r.project_id, projectName: r.project_name,
        quotedTotalCents: Number(r.quoted_total_cents),
        quotedMarginBps: Number(r.quoted_margin_bps),
        actualRevenueCents: revenue, actualCostCents: cost,
        actualMarginBps, deltaBps, atRisk,
      };
    });
    return { rows: data };
  });

  return {
    reportKey: "project_margin", generatedAtIso: new Date().toISOString(), durationMs, range, data: result,
  };
}
