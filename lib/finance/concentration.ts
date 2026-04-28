/**
 * Vendor / subcontractor YTD spend concentration. Threshold default = 30% (3000 bps).
 */

import { sql as dsql } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";

export type ConcentrationRow = {
  id: string;
  ytdSpendCents: number;
  ytdSpendPctBps: number;
  isRisk: boolean;
};

function startOfYearIso(): string {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), 0, 1)).toISOString();
}

export async function computeVendorConcentration(
  tx: Tx,
  thresholdBps = 3000,
): Promise<ConcentrationRow[]> {
  const since = startOfYearIso();
  const rows = await tx.execute(dsql`
    SELECT vendor_id, COALESCE(SUM(total_cents), 0)::bigint AS ytd
      FROM supplier_invoices
     WHERE invoice_date >= ${since}::date
     GROUP BY vendor_id`) as unknown as Array<{ vendor_id: string; ytd: string | number }>;
  const total = rows.reduce((s, x) => s + Number(x.ytd), 0);
  return rows.map((x) => {
    const spend = Number(x.ytd);
    const pct = total > 0 ? Math.round((spend / total) * 10000) : 0;
    return { id: x.vendor_id, ytdSpendCents: spend, ytdSpendPctBps: pct, isRisk: pct >= thresholdBps };
  });
}

export async function computeSubcontractorConcentration(
  tx: Tx,
  thresholdBps = 3000,
): Promise<ConcentrationRow[]> {
  const since = startOfYearIso();
  const rows = await tx.execute(dsql`
    SELECT subcontractor_id, COALESCE(SUM(COALESCE(agreed_rate_cents, 0)), 0)::bigint AS ytd
      FROM subcontractor_project_assignments
     WHERE status IN ('completed','engaged')
       AND (completed_at >= ${since}::timestamptz OR approved_at >= ${since}::timestamptz OR created_at >= ${since}::timestamptz)
     GROUP BY subcontractor_id`) as unknown as Array<{ subcontractor_id: string; ytd: string | number }>;
  const total = rows.reduce((s, x) => s + Number(x.ytd), 0);
  return rows.map((x) => {
    const spend = Number(x.ytd);
    const pct = total > 0 ? Math.round((spend / total) * 10000) : 0;
    return { id: x.subcontractor_id, ytdSpendCents: spend, ytdSpendPctBps: pct, isRisk: pct >= thresholdBps };
  });
}

export function flagRisks(rows: ConcentrationRow[], thresholdBps = 3000): ConcentrationRow[] {
  return rows.filter((r) => r.ytdSpendPctBps >= thresholdBps);
}
