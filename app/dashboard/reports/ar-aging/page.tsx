import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { runArAgingReport } from "@/lib/reports/ar-aging";
import { lastNDays } from "@/lib/reports/date-ranges";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";
import { ReportAgentBanner } from "../agent-banner";

export default async function ArAgingPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const range = lastNDays(365);
  const r = await runArAgingReport(s.firmId, range);
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between">
        <div><h1 className="text-2xl font-semibold">AR aging</h1><p className="text-sm text-muted-foreground">as of {new Date().toDateString()} · {r.durationMs}ms</p></div>
        <a href={`/api/reports/ar_aging/export`} className="rounded-md border px-3 py-2 text-sm hover:bg-accent">CSV</a>
      </div>
      <ReportAgentBanner workflowKey="reporting" firmId={s.firmId} />
      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase text-muted-foreground">Buckets</h2>
        <div className="rounded-md border">
          <Table>
            <TableHeader><TableRow><TableHead>Bucket</TableHead><TableHead className="text-right">Count</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
            <TableBody>
              {r.data.buckets.map((b) => (
                <TableRow key={b.bucket}><TableCell>{b.bucket}</TableCell><TableCell className="text-right">{b.count}</TableCell><TableCell className="text-right font-mono">{centsToSgd(b.totalCents)}</TableCell></TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase text-muted-foreground">By client</h2>
        <div className="rounded-md border">
          <Table>
            <TableHeader><TableRow><TableHead>Client</TableHead><TableHead>Bucket</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
            <TableBody>
              {r.data.byClient.length === 0 && <TableRow><TableCell colSpan={3} className="py-6 text-center text-sm text-muted-foreground">None.</TableCell></TableRow>}
              {r.data.byClient.map((c, i) => <TableRow key={`${c.clientId}-${c.bucket}-${i}`}><TableCell>{c.clientName}</TableCell><TableCell>{c.bucket}</TableCell><TableCell className="text-right font-mono">{centsToSgd(c.totalCents)}</TableCell></TableRow>)}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
