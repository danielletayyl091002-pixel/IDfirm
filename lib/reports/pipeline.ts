import { sql as dsql, and, gte, lt } from "drizzle-orm";
import { leads, quotes, contracts, invoices } from "@/lib/db/schema";
import { assertRange } from "./date-ranges";
import { withReport } from "./run";
import type { DateRange, ReportResult } from "./types";

export type PipelineData = {
  counts: { new: number; qualified: number; quoted: number; won: number; lost: number };
  funnel: { stage: string; count: number; conversionPctBps: number | null }[];
  avgDaysInStage: { stage: string; avgDays: number | null }[];
};

export async function runPipelineReport(firmId: string, range: DateRange, opts: { fresh?: boolean } = {}): Promise<ReportResult<PipelineData>> {
  assertRange(range);
  const from = new Date(range.fromIso);
  const to = new Date(range.toIso);
  void opts;

  const { result, durationMs } = await withReport(firmId, "pipeline", { range }, async (tx) => {
    const statusRows = await tx
      .select({ status: leads.status, n: dsql<number>`count(*)::int` })
      .from(leads)
      .where(and(gte(leads.createdAt, from), lt(leads.createdAt, to)))
      .groupBy(leads.status);
    const counts: PipelineData["counts"] = { new: 0, qualified: 0, quoted: 0, won: 0, lost: 0 };
    for (const r of statusRows) counts[r.status as keyof typeof counts] = Number(r.n);

    // Quote/contract/invoice gates downstream (signed + paid) — based on any
    // lead in this window, how many progressed.
    const [qR] = await tx.select({
      quotedN: dsql<number>`count(distinct ${quotes.projectId})::int`,
    }).from(quotes).where(and(gte(quotes.createdAt, from), lt(quotes.createdAt, to)));
    const [sR] = await tx.select({
      signedN: dsql<number>`count(*)::int`,
    }).from(contracts).where(and(gte(contracts.createdAt, from), lt(contracts.createdAt, to), dsql`${contracts.status} = 'signed'`));
    const [pR] = await tx.select({
      paidN: dsql<number>`count(*)::int`,
    }).from(invoices).where(and(gte(invoices.createdAt, from), lt(invoices.createdAt, to), dsql`${invoices.status} = 'paid'`));
    const quotedN = Number(qR?.quotedN ?? 0);
    const signedN = Number(sR?.signedN ?? 0);
    const paidN = Number(pR?.paidN ?? 0);

    const totalLeads = counts.new + counts.qualified + counts.quoted + counts.won + counts.lost;
    const stages: [string, number][] = [
      ["new", totalLeads],
      ["qualified", counts.qualified + counts.quoted + counts.won],
      ["quoted", quotedN],
      ["signed", signedN],
      ["paid", paidN],
    ];
    const funnel: PipelineData["funnel"] = stages.map(([stage, count], i) => {
      if (i === 0) return { stage, count, conversionPctBps: null };
      const prev = stages[i - 1]![1];
      return {
        stage, count,
        conversionPctBps: prev === 0 ? null : Math.round((count * 10_000) / prev),
      };
    });

    // Avg days in stage: qualified = qualified_at - created_at, where qualified_at set.
    const [qual] = await tx.select({
      avgDays: dsql<number>`extract(epoch from avg(${leads.qualifiedAt} - ${leads.createdAt})) / 86400`,
    }).from(leads).where(and(gte(leads.createdAt, from), lt(leads.createdAt, to), dsql`${leads.qualifiedAt} IS NOT NULL`));

    const avgDaysInStage: PipelineData["avgDaysInStage"] = [
      { stage: "new → qualified", avgDays: qual?.avgDays !== null && qual?.avgDays !== undefined ? Number(qual.avgDays) : null },
    ];

    return { counts, funnel, avgDaysInStage };
  });

  return {
    reportKey: "pipeline", generatedAtIso: new Date().toISOString(), durationMs, range, data: result,
  };
}
