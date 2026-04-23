import Link from "next/link";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import type { TodayView } from "@/lib/db/queries/today-view";

function fmtMoneyCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}$${(abs / 100).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

export function MyWorkSection({ view }: { view: TodayView }) {
  const pm = view.personalMetrics;
  const aq = view.myActiveQuotes;
  const projects = view.myActiveProjects;

  return (
    <section id="my-work" className="scroll-mt-20">
      <ContentCard>
        <ContentCardHeader title="My work at a glance" />
        <ContentCardBody>
          <div className="grid gap-4 md:grid-cols-3">
            <Card title="Active projects" value={projects.count}>
              {projects.list.length === 0 ? (
                <p className="text-xs text-muted-foreground">No active projects.</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {projects.list.slice(0, 5).map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2">
                      <Link href={`/dashboard/projects/${p.id}` as never} className="truncate hover:underline">{p.name}</Link>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {p.scheduleHealthDays != null ? (
                          <span className={p.scheduleHealthDays < -7 ? "text-destructive" : p.scheduleHealthDays < 0 ? "text-amber-600 dark:text-amber-400" : "text-primary"}>
                            {p.scheduleHealthDays}d
                          </span>
                        ) : "—"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Active quotes" value={aq.count}>
              <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                <li>{aq.pendingApprovalCount} pending approval</li>
                <li>{aq.sentAwaitingResponse} sent awaiting response</li>
                <li>{aq.expiringSoon} portal links expiring ≤ 3d</li>
              </ul>
            </Card>

            {pm ? (
              <Card title="Personal metrics (30d)" value={pm.activeProjects}>
                <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                  <li>Win rate: {pm.quoteWinRate30d != null ? `${(pm.quoteWinRate30d / 100).toFixed(1)}%` : "—"}</li>
                  <li>Avg margin: {pm.avgMarginBps != null ? `${(pm.avgMarginBps / 100).toFixed(1)}%` : "—"}</li>
                  <li>Revenue: {fmtMoneyCents(pm.revenue30dCents)}</li>
                </ul>
              </Card>
            ) : view.firmMetrics && view.user.role === "admin" ? (
              <Card title="AR & payments" value={fmtMoneyCents(view.firmMetrics.arOutstandingCents)}>
                <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                  <li>Overdue AR: {fmtMoneyCents(view.firmMetrics.arOverdueCents)}</li>
                  <li>Pending payment runs: {view.firmMetrics.pendingPaymentRuns ?? 0}</li>
                  <li>Invoices to match: {view.firmMetrics.invoicesToMatch ?? 0}</li>
                </ul>
              </Card>
            ) : null}
          </div>
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}

function Card({ title, value, children }: { title: string; value: number | string; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border bg-background p-4">
      <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</div>
      <div className="mt-1 font-serif text-2xl font-semibold tabular-nums">{value}</div>
      {children}
    </div>
  );
}
