import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { runProjectMarginReport } from "@/lib/reports/project-margin";
import { lastNDays } from "@/lib/reports/date-ranges";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";
import { ReportAgentBanner } from "../agent-banner";

export default async function ProjectMarginPage({ searchParams }: { searchParams: Promise<{ atRisk?: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const sp = await searchParams;
  const range = lastNDays(365);
  const r = await runProjectMarginReport(s.firmId, range);
  const rows = sp.atRisk === "1" ? r.data.rows.filter((x) => x.atRisk) : r.data.rows;
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between">
        <div><h1 className="text-2xl font-semibold">Project margin</h1><p className="text-sm text-muted-foreground">Quoted vs actual · {r.durationMs}ms</p></div>
        <div className="flex items-center gap-2">
          <a href={sp.atRisk === "1" ? "/dashboard/reports/project-margin" : "/dashboard/reports/project-margin?atRisk=1"} className="rounded-md border px-3 py-2 text-sm hover:bg-accent">{sp.atRisk === "1" ? "Show all" : "At risk only"}</a>
          <a href="/api/reports/project_margin/export" className="rounded-md border px-3 py-2 text-sm hover:bg-accent">CSV</a>
        </div>
      </div>
      <ReportAgentBanner workflowKey="reporting" firmId={s.firmId} />
      <div className="rounded-md border">
        <Table>
          <TableHeader><TableRow><TableHead>Project</TableHead><TableHead className="text-right">Quoted total</TableHead><TableHead className="text-right">Quoted margin</TableHead><TableHead className="text-right">Actual revenue</TableHead><TableHead className="text-right">Actual cost</TableHead><TableHead className="text-right">Actual margin</TableHead><TableHead className="text-right">Δ</TableHead><TableHead>Risk</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">No data.</TableCell></TableRow>}
            {rows.map((r2) => (
              <TableRow key={r2.quoteId} className={r2.atRisk ? "bg-red-50" : undefined}>
                <TableCell>{r2.projectName}</TableCell>
                <TableCell className="text-right font-mono">{centsToSgd(r2.quotedTotalCents)}</TableCell>
                <TableCell className="text-right">{(r2.quotedMarginBps / 100).toFixed(1)}%</TableCell>
                <TableCell className="text-right font-mono">{centsToSgd(r2.actualRevenueCents)}</TableCell>
                <TableCell className="text-right font-mono">{centsToSgd(r2.actualCostCents)}</TableCell>
                <TableCell className="text-right">{r2.actualMarginBps === null ? "—" : `${(r2.actualMarginBps / 100).toFixed(1)}%`}</TableCell>
                <TableCell className="text-right">{r2.deltaBps === null ? "—" : `${(r2.deltaBps / 100).toFixed(1)}pp`}</TableCell>
                <TableCell>{r2.atRisk ? <span className="rounded-full bg-red-200 px-2 py-0.5 text-xs text-red-900">at risk</span> : "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
