import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { runDesignerProductivityReport } from "@/lib/reports/designer-productivity";
import { lastNDays } from "@/lib/reports/date-ranges";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";
import { ReportAgentBanner } from "../agent-banner";

export default async function DesignerProdPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const sp = await searchParams;
  const range = sp.from && sp.to ? { fromIso: sp.from, toIso: sp.to } : lastNDays(180);
  const r = await runDesignerProductivityReport(s.firmId, range);
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between">
        <div><h1 className="text-2xl font-semibold">Designer productivity</h1><p className="text-sm text-muted-foreground">{new Date(range.fromIso).toDateString()} → {new Date(range.toIso).toDateString()} · {r.durationMs}ms</p></div>
        <a href={`/api/reports/designer_productivity/export?from=${range.fromIso}&to=${range.toIso}`} className="rounded-md border px-3 py-2 text-sm hover:bg-accent">CSV</a>
      </div>
      <ReportAgentBanner workflowKey="reporting" firmId={s.firmId} />
      <div className="rounded-md border">
        <Table>
          <TableHeader><TableRow><TableHead>Designer</TableHead><TableHead className="text-right">Created</TableHead><TableHead className="text-right">Sent</TableHead><TableHead className="text-right">Accepted</TableHead><TableHead className="text-right">Avg turnaround (d)</TableHead><TableHead className="text-right">Avg accepted value</TableHead></TableRow></TableHeader>
          <TableBody>
            {r.data.rows.length === 0 && <TableRow><TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">No designers.</TableCell></TableRow>}
            {r.data.rows.map((d) => (
              <TableRow key={d.userId}>
                <TableCell>{d.userName}</TableCell>
                <TableCell className="text-right">{d.quotesCreated}</TableCell>
                <TableCell className="text-right">{d.quotesSent}</TableCell>
                <TableCell className="text-right">{d.quotesAccepted}</TableCell>
                <TableCell className="text-right">{d.avgTurnaroundDays === null ? "—" : d.avgTurnaroundDays.toFixed(1)}</TableCell>
                <TableCell className="text-right font-mono">{d.avgQuoteValueCents === null ? "—" : centsToSgd(d.avgQuoteValueCents)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
