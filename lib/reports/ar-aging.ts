import { sql as dsql } from "drizzle-orm";
import { withReport } from "./run";
import type { DateRange, ReportResult } from "./types";
import { assertRange } from "./date-ranges";

export type ArBucket = "current" | "1-30" | "31-60" | "61-90" | "90+";
export type ArAgingRow = { bucket: ArBucket; count: number; totalCents: number };
export type ClientAgingRow = { clientId: string; clientName: string; totalCents: number; bucket: ArBucket };

export async function runArAgingReport(firmId: string, range: DateRange, opts: { fresh?: boolean } = {}): Promise<ReportResult<{ buckets: ArAgingRow[]; byClient: ClientAgingRow[] }>> {
  assertRange(range);
  void opts;
  const now = new Date();

  const { result, durationMs } = await withReport(firmId, "ar_aging", { range, asOf: now.toISOString() }, async (tx) => {
    const rows = await tx.execute(dsql`
      WITH aging AS (
        SELECT
          i.id, i.total_cents, i.due_date,
          CASE
            WHEN i.due_date IS NULL OR i.due_date >= ${now.toISOString()}::timestamptz THEN 'current'
            WHEN i.due_date >= (${now.toISOString()}::timestamptz - interval '30 days') THEN '1-30'
            WHEN i.due_date >= (${now.toISOString()}::timestamptz - interval '60 days') THEN '31-60'
            WHEN i.due_date >= (${now.toISOString()}::timestamptz - interval '90 days') THEN '61-90'
            ELSE '90+'
          END AS bucket,
          p.client_id
        FROM invoices i
        LEFT JOIN projects p ON p.id = i.project_id
        WHERE i.paid_at IS NULL AND i.status <> 'paid'
      )
      SELECT bucket, count(*)::int AS count, sum(total_cents)::bigint AS total_cents
      FROM aging
      GROUP BY bucket
    `);

    const buckets: ArAgingRow[] = (["current", "1-30", "31-60", "61-90", "90+"] as ArBucket[]).map((b) => {
      const row = (rows as unknown as { bucket: string; count: number; total_cents: string | number }[]).find((r) => r.bucket === b);
      return {
        bucket: b,
        count: row ? Number(row.count) : 0,
        totalCents: row ? Number(row.total_cents) : 0,
      };
    });

    const byClientRows = await tx.execute(dsql`
      WITH aging AS (
        SELECT
          i.id, i.total_cents,
          CASE
            WHEN i.due_date IS NULL OR i.due_date >= ${now.toISOString()}::timestamptz THEN 'current'
            WHEN i.due_date >= (${now.toISOString()}::timestamptz - interval '30 days') THEN '1-30'
            WHEN i.due_date >= (${now.toISOString()}::timestamptz - interval '60 days') THEN '31-60'
            WHEN i.due_date >= (${now.toISOString()}::timestamptz - interval '90 days') THEN '61-90'
            ELSE '90+'
          END AS bucket,
          p.client_id, c.name AS client_name
        FROM invoices i
        JOIN projects p ON p.id = i.project_id
        JOIN clients  c ON c.id = p.client_id
        WHERE i.paid_at IS NULL AND i.status <> 'paid'
      )
      SELECT client_id, client_name, bucket, sum(total_cents)::bigint AS total_cents
      FROM aging
      GROUP BY 1, 2, 3
      ORDER BY 4 DESC
      LIMIT 100
    `);
    const byClient: ClientAgingRow[] = (byClientRows as unknown as { client_id: string; client_name: string; bucket: ArBucket; total_cents: string | number }[])
      .map((r) => ({ clientId: r.client_id, clientName: r.client_name, bucket: r.bucket, totalCents: Number(r.total_cents) }));

    return { buckets, byClient };
  });

  return {
    reportKey: "ar_aging", generatedAtIso: new Date().toISOString(), durationMs, range, data: result,
  };
}
