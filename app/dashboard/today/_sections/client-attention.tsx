import Link from "next/link";
import { AlertTriangle, CalendarClock, Bug } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { TierPill } from "@/app/dashboard/clients/_parts/tier-pill";

type Data = NonNullable<{
  vipsStale: { count: number; items: Array<{ clientId: string; name: string; tier: string; reason: string }> };
  touchpointsThisWeek: { count: number; items: Array<{ id: string; clientId: string; clientName: string | null; title: string; dueAt: string }> };
  recentDefects: { count: number; bySeverity: Record<string, number> };
}>;

export function ClientAttentionSection({ data }: { data: Data }) {
  const total = data.vipsStale.count + data.touchpointsThisWeek.count + data.recentDefects.count;
  if (total === 0) return null;

  return (
    <section id="client-attention" className="scroll-mt-20">
      <ContentCard>
        <ContentCardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" /> Client attention
            </span>
          }
          subtitle={`${total} item${total === 1 ? "" : "s"} need follow-up`}
        />
        <ContentCardBody>
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <div className="mb-1 flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Stale VIPs ({data.vipsStale.count})
              </div>
              {data.vipsStale.items.length === 0 ? (
                <p className="text-xs text-muted-foreground">All VIPs warm.</p>
              ) : (
                <ul className="space-y-1">
                  {data.vipsStale.items.slice(0, 5).map((c) => (
                    <li key={c.clientId} className="flex items-center justify-between gap-2 text-sm">
                      <Link href={`/dashboard/clients/${c.clientId}` as never} className="inline-flex items-center gap-2 text-primary hover:underline">
                        {c.name} <TierPill tier={c.tier} />
                      </Link>
                      <span className="text-xs text-muted-foreground">{c.reason}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <div className="mb-1 flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                <CalendarClock className="h-3 w-3" /> Touchpoints this week ({data.touchpointsThisWeek.count})
              </div>
              {data.touchpointsThisWeek.items.length === 0 ? (
                <p className="text-xs text-muted-foreground">None scheduled.</p>
              ) : (
                <ul className="space-y-1">
                  {data.touchpointsThisWeek.items.slice(0, 5).map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2 text-sm">
                      <Link href={`/dashboard/clients/${t.clientId}?tab=touchpoints` as never} className="text-primary hover:underline">
                        {t.clientName ?? "—"}
                      </Link>
                      <span className="text-xs text-muted-foreground tabular-nums">{new Date(t.dueAt).toLocaleDateString()}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <div className="mb-1 flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                <Bug className="h-3 w-3" /> Recent defects ({data.recentDefects.count})
              </div>
              {data.recentDefects.count === 0 ? (
                <p className="text-xs text-muted-foreground">None in last 7 days.</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {Object.entries(data.recentDefects.bySeverity).map(([s, n]) => (
                    <li key={s} className="flex items-center justify-between">
                      <span className="capitalize">{s}</span>
                      <span className="tabular-nums">{n}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}
