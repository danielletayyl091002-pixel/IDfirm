import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { runQuoteWinRateReport } from "@/lib/reports/quote-win-rate";
import { lastNDays } from "@/lib/reports/date-ranges";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";
import { ReportAgentBanner } from "../agent-banner";

export default async function QuoteWinPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; propertyType?: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const sp = await searchParams;
  const range = sp.from && sp.to ? { fromIso: sp.from, toIso: sp.to } : lastNDays(365);
  const r = await runQuoteWinRateReport(s.firmId, range, { propertyType: sp.propertyType });
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between">
        <div><h1 className="text-2xl font-semibold">Quote win rate</h1><p className="text-sm text-muted-foreground">{r.durationMs}ms</p></div>
        <a href={`/api/reports/quote_win_rate/export?from=${range.fromIso}&to=${range.toIso}${sp.propertyType ? `&propertyType=${sp.propertyType}` : ""}`} className="rounded-md border px-3 py-2 text-sm hover:bg-accent">CSV</a>
      </div>
      <ReportAgentBanner workflowKey="reporting" firmId={s.firmId} />
      <div className="rounded-md border">
        <Table>
          <TableHeader><TableRow><TableHead>Month</TableHead><TableHead>Property</TableHead><TableHead className="text-right">Sent</TableHead><TableHead className="text-right">Accepted</TableHead><TableHead className="text-right">Rejected</TableHead><TableHead className="text-right">Expired</TableHead><TableHead className="text-right">Win %</TableHead><TableHead className="text-right">Avg value</TableHead></TableRow></TableHeader>
          <TableBody>
            {r.data.rows.length === 0 && <TableRow><TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">No data.</TableCell></TableRow>}
            {r.data.rows.map((row) => (
              <TableRow key={`${row.month}-${row.propertyType}`}>
                <TableCell>{row.month}</TableCell>
                <TableCell className="capitalize">{row.propertyType}</TableCell>
                <TableCell className="text-right">{row.sent}</TableCell>
                <TableCell className="text-right">{row.accepted}</TableCell>
                <TableCell className="text-right">{row.rejected}</TableCell>
                <TableCell className="text-right">{row.expired}</TableCell>
                <TableCell className="text-right">{row.winRatePctBps === null ? "—" : `${(row.winRatePctBps / 100).toFixed(1)}%`}</TableCell>
                <TableCell className="text-right font-mono">{row.avgAcceptedValueCents === null ? "—" : centsToSgd(row.avgAcceptedValueCents)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
