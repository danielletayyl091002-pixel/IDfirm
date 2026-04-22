import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { eq, desc } from "drizzle-orm";
import { getDevSession } from "@/lib/auth/dev-login";
import { withFirm } from "@/lib/db/client";
import { reportRuns, reportDefinitions } from "@/lib/db/schema";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";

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
    <div>
      <PageHeader
        title="Reports"
        subtitle="Deterministic SQL aggregations — CSV export available on every report."
      />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {CARDS.map((c) => (
          <Link
            key={c.key}
            href={(`/dashboard/reports/${c.key.replace(/_/g, "-")}`) as never}
            className="group flex flex-col gap-3 rounded-2xl border bg-card p-6 shadow-sm transition-shadow hover:shadow-md"
          >
            <div className="text-sm font-semibold tracking-tight">{c.title}</div>
            <p className="text-xs leading-relaxed text-muted-foreground">{c.desc}</p>
            <span className="mt-auto inline-flex items-center gap-1 text-xs font-medium text-primary">
              Run report <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        ))}
      </div>
      <section className="mt-8">
        <ContentCard>
          <ContentCardHeader title="Recent report runs" subtitle="Last 10" />
          <ContentCardBody padded={false}>
            <Table>
              <TableHeader><TableRow><TableHead>Run at</TableHead><TableHead>Report</TableHead><TableHead>Duration</TableHead></TableRow></TableHeader>
              <TableBody>
                {runs.length === 0 && <TableRow><TableCell colSpan={3} className="py-8 text-center text-sm text-muted-foreground">No runs yet.</TableCell></TableRow>}
                {runs.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-xs tabular-nums">{new Date(r.runAt).toLocaleString()}</TableCell>
                    <TableCell>{r.name}</TableCell>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">
                      {typeof (r.deliveredTo as Record<string, unknown>)?.durationMs === "number" ? `${(r.deliveredTo as Record<string, number>).durationMs}ms` : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ContentCardBody>
        </ContentCard>
      </section>
    </div>
  );
}
