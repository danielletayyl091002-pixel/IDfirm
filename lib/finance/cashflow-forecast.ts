/**
 * Cashflow forecasting — pure SQL aggregations into per-day buckets.
 */

import { sql as dsql } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";

export type CashflowAssumptions = {
  conversionRateBps: number;
  paymentLagDaysPastDue: number;
  paymentLagDaysNotYetDue: number;
};

export const DEFAULT_ASSUMPTIONS: CashflowAssumptions = {
  conversionRateBps: 4000,
  paymentLagDaysPastDue: 14,
  paymentLagDaysNotYetDue: 0,
};

export type DayBucket = {
  date: string;
  inflowCents: number;
  outflowCents: number;
  netCents: number;
  cumulativeCents: number;
};

export type CashflowForecast = {
  buckets: DayBucket[];
  totalInflowCents: number;
  totalOutflowCents: number;
  net30Cents: number;
  net60Cents: number;
  net90Cents: number;
  assumptions: CashflowAssumptions;
};

function todayUtc(): Date {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
function addDays(d: Date, n: number): Date { return new Date(d.getTime() + n * 86_400_000); }
function key(d: Date): string { return d.toISOString().slice(0, 10); }

export async function forecastInflows(
  tx: Tx,
  horizonDays: number,
  assumptions: CashflowAssumptions = DEFAULT_ASSUMPTIONS,
): Promise<Map<string, number>> {
  const start = todayUtc();
  const map = new Map<string, number>();
  for (let i = 0; i < horizonDays; i++) map.set(key(addDays(start, i)), 0);

  const invRows = await tx.execute(dsql`
    SELECT total_cents, due_date
      FROM invoices
     WHERE status IN ('draft','sent')
       AND due_date IS NOT NULL`) as unknown as Array<{ total_cents: number | string; due_date: string }>;
  for (const r of invRows) {
    const due = new Date(r.due_date);
    const dueDay = new Date(Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate()));
    const lagDays = dueDay < start ? assumptions.paymentLagDaysPastDue : assumptions.paymentLagDaysNotYetDue;
    const expected = addDays(dueDay < start ? start : dueDay, lagDays);
    const k = key(expected);
    if (map.has(k)) map.set(k, map.get(k)! + Number(r.total_cents));
  }

  const qRows = await tx.execute(dsql`
    SELECT total_cents, accepted_at
      FROM quotes
     WHERE status = 'accepted' AND accepted_at IS NOT NULL`) as unknown as Array<{ total_cents: number | string; accepted_at: string }>;
  for (const r of qRows) {
    const expected = addDays(start, 30);
    const k = key(expected);
    if (map.has(k)) {
      const weighted = Math.round(Number(r.total_cents) * assumptions.conversionRateBps / 10000);
      map.set(k, map.get(k)! + weighted);
    }
  }
  return map;
}

export async function forecastOutflows(
  tx: Tx,
  horizonDays: number,
  assumptions: CashflowAssumptions = DEFAULT_ASSUMPTIONS,
): Promise<Map<string, number>> {
  const start = todayUtc();
  const map = new Map<string, number>();
  for (let i = 0; i < horizonDays; i++) map.set(key(addDays(start, i)), 0);

  const supRows = await tx.execute(dsql`
    SELECT total_cents, due_date
      FROM supplier_invoices
     WHERE status IN ('received','matching','matched','discrepancy','approved')
       AND due_date IS NOT NULL`) as unknown as Array<{ total_cents: number | string; due_date: string }>;
  for (const r of supRows) {
    const due = new Date(r.due_date);
    const dueDay = new Date(Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate()));
    const lagDays = dueDay < start ? assumptions.paymentLagDaysPastDue : assumptions.paymentLagDaysNotYetDue;
    const expected = addDays(dueDay < start ? start : dueDay, lagDays);
    const k = key(expected);
    if (map.has(k)) map.set(k, map.get(k)! + Number(r.total_cents));
  }
  return map;
}

export async function composeForecast(
  tx: Tx,
  horizonDays = 90,
  assumptions: CashflowAssumptions = DEFAULT_ASSUMPTIONS,
): Promise<CashflowForecast> {
  const [inflows, outflows] = await Promise.all([
    forecastInflows(tx, horizonDays, assumptions),
    forecastOutflows(tx, horizonDays, assumptions),
  ]);
  const start = todayUtc();
  const buckets: DayBucket[] = [];
  let cumulative = 0;
  let total30 = 0, total60 = 0, total90 = 0;
  let totalIn = 0, totalOut = 0;
  for (let i = 0; i < horizonDays; i++) {
    const k = key(addDays(start, i));
    const inflow = inflows.get(k) ?? 0;
    const outflow = outflows.get(k) ?? 0;
    const net = inflow - outflow;
    cumulative += net;
    totalIn += inflow;
    totalOut += outflow;
    if (i < 30) total30 += net;
    if (i < 60) total60 += net;
    if (i < 90) total90 += net;
    buckets.push({ date: k, inflowCents: inflow, outflowCents: outflow, netCents: net, cumulativeCents: cumulative });
  }
  return {
    buckets,
    totalInflowCents: totalIn,
    totalOutflowCents: totalOut,
    net30Cents: total30,
    net60Cents: total60,
    net90Cents: total90,
    assumptions,
  };
}
