import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";

export function CommunicationTab({
  events,
}: { events: Array<{
  id: string; eventType: string; fromStatus: string | null; toStatus: string | null;
  payload: Record<string, unknown>; actorUserId: string | null; occurredAt: string;
}> }) {
  return (
    <ContentCard>
      <ContentCardHeader
        title="Communication log"
        subtitle={`${events.length} event${events.length === 1 ? "" : "s"}`}
      />
      <ContentCardBody>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">No events yet.</p>
        ) : (
          <ol className="space-y-3 text-sm">
            {events.map((e) => (
              <li key={e.id} className="border-l-2 border-primary/40 pl-3">
                <div className="text-xs text-muted-foreground tabular-nums">
                  {new Date(e.occurredAt).toLocaleString()}
                </div>
                <div className="font-medium">{e.eventType}</div>
                {(e.fromStatus || e.toStatus) && (
                  <div className="text-xs text-muted-foreground">
                    {e.fromStatus ?? "—"} → <b>{e.toStatus ?? "—"}</b>
                  </div>
                )}
                <div className="text-[11px] text-muted-foreground">
                  by {e.actorUserId ? e.actorUserId.slice(0, 8) + "…" : "system"}
                </div>
                {Object.keys(e.payload).length > 0 && (
                  <pre className="mt-1 max-w-full overflow-x-auto rounded bg-muted/50 p-2 text-[11px]">
                    {JSON.stringify(e.payload, null, 2)}
                  </pre>
                )}
              </li>
            ))}
          </ol>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
