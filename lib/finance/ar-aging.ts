/**
 * Accounts-receivable aging buckets per client + repeat-late-payer flag.
 */

import { sql as dsql } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";

export type AgingBuckets = {
  clientId: string;
  bucket0_30: number;
  bucket31_60: number;
  bucket61_90: number;
  bucket90Plus: number;
  totalOutstanding: number;
  weightedDaysOverdueX100: number;
  repeatLatePayer: boolean;
  lastPaymentAt: string | null;
};

function bucketDays(days: number): "0_30" | "31_60" | "61_90" | "90_plus" {
  if (days <= 30) return "0_30";
  if (days <= 60) return "31_60";
  if (days <= 90) return "61_90";
  return "90_plus";
}

export async function agePerClient(tx: Tx): Promise<AgingBuckets[]> {
  // gap-hunt schema-fixes: outstanding = total - paid_amount, and
  // cancelled invoices are excluded (treat like fully paid). The
  // status filter listing only draft+sent already excludes 'paid' and
  // 'cancelled'; the paid_amount_cents < total_cents filter additionally
  // skips fully-paid-but-not-yet-status-flipped edge rows.
  const invRows = await tx.execute(dsql`
    SELECT c.id AS client_id,
           (i.total_cents - i.paid_amount_cents) AS total_cents,
           i.due_date
      FROM invoices i
      JOIN projects p ON p.id = i.project_id
      JOIN clients c ON c.id = p.client_id
     WHERE i.status IN ('draft','sent')
       AND i.paid_amount_cents < i.total_cents`) as unknown as Array<{ client_id: string; total_cents: number | string; due_date: string | null }>;

  const lateMap = await repeatLatePayerCheck(tx);

  const lpRows = await tx.execute(dsql`
    SELECT c.id AS client_id, MAX(i.paid_at) AS last_paid
      FROM invoices i
      JOIN projects p ON p.id = i.project_id
      JOIN clients c ON c.id = p.client_id
     WHERE i.paid_at IS NOT NULL
     GROUP BY c.id`) as unknown as Array<{ client_id: string; last_paid: string }>;
  const lpMap = new Map(lpRows.map((x) => [x.client_id, x.last_paid]));

  const now = Date.now();
  const out = new Map<string, AgingBuckets>();
  for (const row of invRows) {
    const cents = Number(row.total_cents);
    const due = row.due_date ? new Date(row.due_date).getTime() : null;
    const overdueDays = due ? Math.max(0, Math.floor((now - due) / 86_400_000)) : 0;
    const b = bucketDays(overdueDays);
    const cur = out.get(row.client_id) ?? {
      clientId: row.client_id,
      bucket0_30: 0, bucket31_60: 0, bucket61_90: 0, bucket90Plus: 0,
      totalOutstanding: 0,
      weightedDaysOverdueX100: 0,
      repeatLatePayer: false,
      lastPaymentAt: lpMap.get(row.client_id) ?? null,
    };
    if (b === "0_30") cur.bucket0_30 += cents;
    else if (b === "31_60") cur.bucket31_60 += cents;
    else if (b === "61_90") cur.bucket61_90 += cents;
    else cur.bucket90Plus += cents;
    cur.totalOutstanding += cents;
    cur.weightedDaysOverdueX100 += cents * overdueDays * 100;
    cur.repeatLatePayer = lateMap.get(row.client_id) ?? false;
    out.set(row.client_id, cur);
  }
  for (const v of out.values()) {
    v.weightedDaysOverdueX100 = v.totalOutstanding > 0
      ? Math.round(v.weightedDaysOverdueX100 / v.totalOutstanding)
      : 0;
  }
  return [...out.values()];
}

export async function repeatLatePayerCheck(tx: Tx): Promise<Map<string, boolean>> {
  const rows = await tx.execute(dsql`
    SELECT c.id AS client_id, COUNT(*)::int AS late_count
      FROM invoices i
      JOIN projects p ON p.id = i.project_id
      JOIN clients c ON c.id = p.client_id
     WHERE i.status = 'paid'
       AND i.paid_at IS NOT NULL AND i.due_date IS NOT NULL
       AND i.paid_at > i.due_date + interval '7 days'
       AND i.paid_at >= now() - interval '12 months'
     GROUP BY c.id`) as unknown as Array<{ client_id: string; late_count: number }>;
  const m = new Map<string, boolean>();
  for (const x of rows) m.set(x.client_id, Number(x.late_count) >= 3);
  return m;
}
