import { ClipboardList } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";

type Event = {
  id: string;
  name: string;
  occurredAt: string | Date;
};

export function ActivityTab({ events }: { events: Event[] }) {
  return (
    <ContentCard>
      <ContentCardHeader title="Activity" subtitle="Events across this client's projects" />
      <ContentCardBody>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">No activity yet.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {events.slice(0, 50).map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 border-b pb-2 last:border-0 last:pb-0">
                <span className="inline-flex items-center gap-2">
                  <ClipboardList className="h-3.5 w-3.5 text-muted-foreground" />
                  {e.name}
                </span>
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
