import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import type { TodayView } from "@/lib/db/queries/today-view";

export function ActivitySection({ rows }: { rows: TodayView["recentActivity"] }) {
  if (rows.length === 0) return null;
  const grouped = groupByDay(rows);
  return (
    <section id="activity" className="scroll-mt-20">
      <ContentCard>
        <ContentCardHeader title="Recent activity" subtitle={`Last ${rows.length} events`} />
        <ContentCardBody>
          <div className="space-y-4">
            {Array.from(grouped.entries()).map(([day, events]) => (
              <div key={day}>
                <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{day}</div>
                <ul className="space-y-1.5 text-sm">
                  {events.map((e, i) => (
                    <li key={`${day}-${i}`} className="flex items-center justify-between gap-3 border-b pb-1.5 last:border-0 last:pb-0">
                      <span className="min-w-0 truncate">
                        <span className="font-medium">{e.type}</span>
                        {e.entityName && <span className="ml-1 text-muted-foreground">· {e.entityName}</span>}
                        {e.actorName && <span className="ml-1 text-xs text-muted-foreground">by {e.actorName}</span>}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {new Date(e.occurredAt).toLocaleTimeString()}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}

function groupByDay(rows: TodayView["recentActivity"]): Map<string, TodayView["recentActivity"]> {
  const m = new Map<string, TodayView["recentActivity"]>();
  for (const r of rows) {
    const d = new Date(r.occurredAt);
    const key = d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    const arr = m.get(key) ?? [];
    arr.push(r);
    m.set(key, arr);
  }
  return m;
}
