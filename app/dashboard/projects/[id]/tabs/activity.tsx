import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";

type EventRow = { id: string; name: string; occurredAt: Date };

export function ActivityTab({ events }: { events: EventRow[] }) {
  return (
    <ContentCard>
      <ContentCardHeader title="Activity" subtitle="Latest events" />
      <ContentCardBody>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">No activity yet.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {events.slice(0, 50).map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 border-b pb-2 last:border-0 last:pb-0">
                <span className="font-medium">{e.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {new Date(e.occurredAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
