import { redirect } from "next/navigation";
import Link from "next/link";
import { eq, desc } from "drizzle-orm";
import { getDevSession } from "@/lib/auth/dev-login";
import { withFirm } from "@/lib/db/client";
import { reportRuns, reportDefinitions } from "@/lib/db/schema";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const CARDS: { key: string; title: string; desc: string }[] = [
  { key: "pipeline",              title: "Sales pipeline",         desc: "Lead funnel + conversion rates + avg days in each stage." },
  { key: "quote_win_rate",        title: "Quote win rate",         desc: "Accepted vs rejected vs expired, by property type + month." },
  { key: "ar_aging",              title: "AR aging",               desc: "Unpaid invoices bucketed by days past due." },
  { key: "project_margin",        title: "Project margin",         desc: "Quoted vs actual margin, with at-risk flag." },
  { key: "designer_productivity", title: "Designer productivity",  desc: "Quotes created / sent / accepted + turnaround per designer." },
];

export default async function ReportsLanding() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const runs = await withFirm(s.firmId, (tx) =>
    tx.select({ id: reportRuns.id, name: reportDefinitions.name, runAt: reportRuns.runAt, deliveredTo: reportRuns.deliveredTo })
      .from(reportRuns)
      .innerJoin(reportDefinitions, eq(reportDefinitions.id, reportRuns.definitionId))
      .orderBy(desc(reportRuns.runAt))
      .limit(10),
  );
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Reports</h1>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {CARDS.map((c) => (
          <Link key={c.key} href={(`/dashboard/reports/${c.key.replace(/_/g, "-")}`) as never} className="block rounded-lg border bg-card p-5 shadow-sm hover:border-foreground/20">
            <div className="text-sm font-semibold">{c.title}</div>
            <p className="mt-1 text-xs text-muted-foreground">{c.desc}</p>
            <span className="mt-3 inline-block text-xs underline">Run report →</span>
          </Link>
        ))}
      </div>
      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase text-muted-foreground">Recent report runs</h2>
        <div className="rounded-md border">
          <Table>
            <TableHeader><TableRow><TableHead>Run at</TableHead><TableHead>Report</TableHead><TableHead>Duration</TableHead></TableRow></TableHeader>
            <TableBody>
              {runs.length === 0 && <TableRow><TableCell colSpan={3} className="py-8 text-center text-sm text-muted-foreground">No runs yet.</TableCell></TableRow>}
              {runs.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="text-xs">{new Date(r.runAt).toLocaleString()}</TableCell>
                  <TableCell>{r.name}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {typeof (r.deliveredTo as Record<string, unknown>)?.durationMs === "number" ? `${(r.deliveredTo as Record<string, number>).durationMs}ms` : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
