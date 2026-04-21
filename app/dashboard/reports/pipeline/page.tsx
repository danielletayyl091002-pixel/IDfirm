import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { runPipelineReport } from "@/lib/reports/pipeline";
import { lastNDays } from "@/lib/reports/date-ranges";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ReportAgentBanner } from "../agent-banner";

export default async function PipelinePage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; fresh?: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const sp = await searchParams;
  const range = sp.from && sp.to ? { fromIso: sp.from, toIso: sp.to } : lastNDays(90);
  const r = await runPipelineReport(s.firmId, range, { fresh: sp.fresh === "1" });

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Sales pipeline</h1>
          <p className="text-sm text-muted-foreground">{new Date(range.fromIso).toDateString()} → {new Date(range.toIso).toDateString()} · {r.durationMs}ms</p>
        </div>
        <a href={`/api/reports/pipeline/export?from=${range.fromIso}&to=${range.toIso}`} className="rounded-md border px-3 py-2 text-sm hover:bg-accent">CSV</a>
      </div>
      <ReportAgentBanner workflowKey="reporting" firmId={s.firmId} />
      <section className="rounded-lg border bg-card p-4">
        <h2 className="mb-2 text-sm font-semibold uppercase text-muted-foreground">Counts</h2>
        <div className="grid grid-cols-5 gap-2 text-sm">
          {(["new", "qualified", "quoted", "won", "lost"] as const).map((k) => (
            <div key={k} className="rounded border p-2"><div className="text-xs text-muted-foreground capitalize">{k}</div><div className="text-xl font-semibold">{r.data.counts[k]}</div></div>
          ))}
        </div>
      </section>
      <section className="rounded-lg border bg-card p-4">
        <h2 className="mb-2 text-sm font-semibold uppercase text-muted-foreground">Funnel</h2>
        <Table>
          <TableHeader><TableRow><TableHead>Stage</TableHead><TableHead className="text-right">Count</TableHead><TableHead className="text-right">Conversion</TableHead></TableRow></TableHeader>
          <TableBody>
            {r.data.funnel.map((f) => (
              <TableRow key={f.stage}>
                <TableCell className="capitalize">{f.stage}</TableCell>
                <TableCell className="text-right">{f.count}</TableCell>
                <TableCell className="text-right">{f.conversionPctBps === null ? "—" : `${(f.conversionPctBps / 100).toFixed(1)}%`}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
      <section className="rounded-lg border bg-card p-4">
        <h2 className="mb-2 text-sm font-semibold uppercase text-muted-foreground">Avg days in stage</h2>
        <ul className="space-y-1 text-sm">
          {r.data.avgDaysInStage.map((s2) => (
            <li key={s2.stage} className="flex justify-between"><span>{s2.stage}</span><span className="font-mono">{s2.avgDays === null ? "—" : s2.avgDays.toFixed(1)}</span></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
