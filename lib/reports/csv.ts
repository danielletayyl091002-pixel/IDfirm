import Papa from "papaparse";
import { centsToSgd } from "@/lib/utils";
import type { PipelineData } from "./pipeline";
import type { QuoteWinRateRow } from "./quote-win-rate";
import type { ArAgingRow, ClientAgingRow } from "./ar-aging";
import type { ProjectMarginRow } from "./project-margin";
import type { DesignerRow } from "./designer-productivity";

export function pipelineToCsv(d: PipelineData): string {
  const counts = Papa.unparse([d.counts]);
  const funnel = Papa.unparse(d.funnel.map((f) => ({ stage: f.stage, count: f.count, conversion_pct: f.conversionPctBps === null ? "" : (f.conversionPctBps / 100).toFixed(2) })));
  return `# counts\n${counts}\n\n# funnel\n${funnel}`;
}
export function quoteWinRateToCsv(rows: QuoteWinRateRow[]): string {
  return Papa.unparse(rows.map((r) => ({
    month: r.month, property_type: r.propertyType,
    sent: r.sent, accepted: r.accepted, rejected: r.rejected, expired: r.expired,
    win_rate_pct: r.winRatePctBps === null ? "" : (r.winRatePctBps / 100).toFixed(2),
    avg_accepted_value_sgd: r.avgAcceptedValueCents === null ? "" : centsToSgd(r.avgAcceptedValueCents),
  })));
}
export function arAgingToCsv(buckets: ArAgingRow[], byClient: ClientAgingRow[]): string {
  return `# buckets\n${Papa.unparse(buckets.map((b) => ({ bucket: b.bucket, count: b.count, total_sgd: centsToSgd(b.totalCents) })))}\n\n# by_client\n${Papa.unparse(byClient.map((r) => ({ client: r.clientName, bucket: r.bucket, total_sgd: centsToSgd(r.totalCents) })))}`;
}
export function projectMarginToCsv(rows: ProjectMarginRow[]): string {
  return Papa.unparse(rows.map((r) => ({
    project: r.projectName,
    quoted_total_sgd: centsToSgd(r.quotedTotalCents),
    quoted_margin_pct: (r.quotedMarginBps / 100).toFixed(2),
    actual_revenue_sgd: centsToSgd(r.actualRevenueCents),
    actual_cost_sgd: centsToSgd(r.actualCostCents),
    actual_margin_pct: r.actualMarginBps === null ? "" : (r.actualMarginBps / 100).toFixed(2),
    delta_pct: r.deltaBps === null ? "" : (r.deltaBps / 100).toFixed(2),
    at_risk: r.atRisk ? "true" : "false",
  })));
}
export function designerProductivityToCsv(rows: DesignerRow[]): string {
  return Papa.unparse(rows.map((r) => ({
    designer: r.userName,
    quotes_created: r.quotesCreated, quotes_sent: r.quotesSent, quotes_accepted: r.quotesAccepted,
    avg_turnaround_days: r.avgTurnaroundDays === null ? "" : r.avgTurnaroundDays.toFixed(2),
    avg_quote_value_sgd: r.avgQuoteValueCents === null ? "" : centsToSgd(r.avgQuoteValueCents),
  })));
}
