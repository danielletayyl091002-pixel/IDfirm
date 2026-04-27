import { sql as dsql, and, gte, lt } from "drizzle-orm";
import { quotes, projects } from "@/lib/db/schema";
import { assertRange } from "./date-ranges";
import { withReport } from "./run";
import type { DateRange, ReportResult } from "./types";

export type QuoteWinRateRow = {
  month: string; propertyType: string;
  sent: number; accepted: number; rejected: number; expired: number;
  winRatePctBps: number | null;
  avgAcceptedValueCents: number | null;
};

export async function runQuoteWinRateReport(
  firmId: string, range: DateRange, opts: { propertyType?: string; fresh?: boolean } = {},
): Promise<ReportResult<{ rows: QuoteWinRateRow[] }>> {
  assertRange(range);
  const from = new Date(range.fromIso);
  const to = new Date(range.toIso);
  void opts;

  const { result, durationMs } = await withReport(firmId, "quote_win_rate", { range, ...opts }, async (tx) => {
    // Derive the legacy 4-bucket from property_category so existing report
    // shape (and CSV export schema) is preserved post-3D.1.5.
    const bucketSql = dsql`
      CASE
        WHEN l.property_category IN ('hdb') THEN 'hdb'
        WHEN l.property_category IN ('condo','penthouse','cluster_house','apartment_non_strata','townhouse','walkup_apartment') THEN 'condo'
        WHEN l.property_category IN ('landed_terrace','landed_semi_detached','landed_detached','landed_bungalow','good_class_bungalow') THEN 'landed'
        WHEN l.property_category IN ('commercial_office','commercial_retail','commercial_fnb','shophouse_residential','shophouse_commercial_conservation','industrial','mixed_use') THEN 'commercial'
        ELSE 'unspecified'
      END
    `;
    const rows = await tx.execute(dsql`
      SELECT
        to_char(date_trunc('month', q.created_at), 'YYYY-MM') AS month,
        COALESCE(${bucketSql}, 'unspecified')                  AS property_type,
        COUNT(*) FILTER (WHERE q.status IN ('sent','viewed','rejected','accepted','expired'))::int AS considered,
        COUNT(*) FILTER (WHERE q.status = 'accepted')::int AS accepted,
        COUNT(*) FILTER (WHERE q.status = 'rejected')::int AS rejected,
        COUNT(*) FILTER (WHERE q.status = 'expired')::int  AS expired,
        COUNT(*) FILTER (WHERE q.status IN ('sent','viewed'))::int AS sent_only,
        ROUND(AVG(q.total_cents) FILTER (WHERE q.status = 'accepted'))::int AS avg_accepted_value_cents
      FROM quotes q
      LEFT JOIN projects p ON p.id = q.project_id
      LEFT JOIN leads l    ON l.id = p.lead_id
      WHERE q.created_at >= ${from.toISOString()}::timestamptz AND q.created_at < ${to.toISOString()}::timestamptz
        ${opts.propertyType ? dsql`AND ${bucketSql} = ${opts.propertyType}` : dsql``}
      GROUP BY 1, 2
      ORDER BY 1, 2
    `);

    type Row = { month: string; property_type: string; considered: number; accepted: number; rejected: number; expired: number; sent_only: number; avg_accepted_value_cents: number | null };
    const data: QuoteWinRateRow[] = (rows as unknown as Row[]).map((r) => {
      const sent = Number(r.sent_only);
      const accepted = Number(r.accepted);
      const total = Number(r.considered);
      const winRatePctBps = total === 0 ? null : Math.round((accepted * 10_000) / total);
      return {
        month: r.month, propertyType: r.property_type,
        sent, accepted, rejected: Number(r.rejected), expired: Number(r.expired),
        winRatePctBps,
        avgAcceptedValueCents: r.avg_accepted_value_cents !== null ? Number(r.avg_accepted_value_cents) : null,
      };
    });
    return { rows: data };
  });
  void projects;

  return {
    reportKey: "quote_win_rate", generatedAtIso: new Date().toISOString(), durationMs, range, data: result,
  };
}
