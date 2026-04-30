import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";

type CommsRow = {
  id: string;
  direction: string;
  channel: string;
  subject: string | null;
  body: string | null;
  status: string;
  createdAt: string | Date;
};

export function CommsTab({ comms }: { comms: CommsRow[] }) {
  return (
    <ContentCard>
      <ContentCardHeader title="Comms" subtitle={`${comms.length} message${comms.length === 1 ? "" : "s"}`} />
      <ContentCardBody>
        {comms.length === 0 ? (
          <p className="text-sm text-muted-foreground">No messages yet.</p>
        ) : (
          <ul className="space-y-2">
            {comms.slice(0, 50).map((m) => (
              <li key={m.id} className="rounded-md border bg-background p-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2">
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                      {m.direction} · {m.channel}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] capitalize ${m.status === "sent" || m.status === "delivered" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>
                      {m.status}
                    </span>
                  </span>
                  <span className="tabular-nums text-muted-foreground">{new Date(m.createdAt).toLocaleString()}</span>
                </div>
                {m.subject && <div className="mt-1 text-sm font-medium">{m.subject}</div>}
                {m.body && <div className="mt-1 line-clamp-3 text-xs text-muted-foreground">{m.body}</div>}
              </li>
            ))}
          </ul>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
