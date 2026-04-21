import { sql as dsql } from "drizzle-orm";
import { withReport } from "./run";
import { assertRange } from "./date-ranges";
import type { DateRange, ReportResult } from "./types";

export type DesignerRow = {
  userId: string; userName: string;
  quotesCreated: number; quotesSent: number; quotesAccepted: number;
  avgTurnaroundDays: number | null;
  avgQuoteValueCents: number | null;
};

/**
 * Links designer → quote via leads.assigned_to → projects.lead_id → quotes.project_id.
 * Avg turnaround = quote.sent_at − lead.qualified_at (where both exist).
 */
export async function runDesignerProductivityReport(firmId: string, range: DateRange, opts: { fresh?: boolean } = {}): Promise<ReportResult<{ rows: DesignerRow[] }>> {
  assertRange(range);
  const from = new Date(range.fromIso);
  const to = new Date(range.toIso);
  void opts;

  const { result, durationMs } = await withReport(firmId, "designer_productivity", { range }, async (tx) => {
    const rows = await tx.execute(dsql`
      SELECT
        u.id   AS user_id,
        u.name AS user_name,
        COUNT(DISTINCT q.id) FILTER (WHERE q.created_at >= ${from.toISOString()}::timestamptz AND q.created_at < ${to.toISOString()}::timestamptz)::int AS quotes_created,
        COUNT(DISTINCT q.id) FILTER (WHERE q.status IN ('sent','viewed','accepted','rejected','expired') AND q.sent_at >= ${from.toISOString()}::timestamptz AND q.sent_at < ${to.toISOString()}::timestamptz)::int AS quotes_sent,
        COUNT(DISTINCT q.id) FILTER (WHERE q.status = 'accepted' AND q.accepted_at >= ${from.toISOString()}::timestamptz AND q.accepted_at < ${to.toISOString()}::timestamptz)::int AS quotes_accepted,
        AVG(EXTRACT(EPOCH FROM (q.sent_at - l.qualified_at)) / 86400)
          FILTER (WHERE q.sent_at IS NOT NULL AND l.qualified_at IS NOT NULL)                    AS avg_turnaround_days,
        ROUND(AVG(q.total_cents) FILTER (WHERE q.status = 'accepted'))::int                      AS avg_quote_value_cents
      FROM users u
      LEFT JOIN leads    l ON l.assigned_to = u.id
      LEFT JOIN projects p ON p.lead_id = l.id
      LEFT JOIN quotes   q ON q.project_id = p.id
      WHERE u.role = 'designer'
      GROUP BY u.id, u.name
      ORDER BY u.name
    `);

    type Row = {
      user_id: string; user_name: string;
      quotes_created: number; quotes_sent: number; quotes_accepted: number;
      avg_turnaround_days: number | null; avg_quote_value_cents: number | null;
    };
    const data: DesignerRow[] = (rows as unknown as Row[]).map((r) => ({
      userId: r.user_id, userName: r.user_name,
      quotesCreated: Number(r.quotes_created), quotesSent: Number(r.quotes_sent), quotesAccepted: Number(r.quotes_accepted),
      avgTurnaroundDays: r.avg_turnaround_days === null ? null : Number(r.avg_turnaround_days),
      avgQuoteValueCents: r.avg_quote_value_cents === null ? null : Number(r.avg_quote_value_cents),
    }));
    return { rows: data };
  });

  return {
    reportKey: "designer_productivity", generatedAtIso: new Date().toISOString(), durationMs, range, data: result,
  };
}
