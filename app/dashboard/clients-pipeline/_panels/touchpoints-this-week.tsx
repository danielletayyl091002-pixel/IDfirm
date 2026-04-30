import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";

type TPRow = {
  id: string;
  clientId: string;
  projectId: string | null;
  touchpointType: string;
  dueAt: string;
  title: string;
  clientName: string | null;
  projectName: string | null;
};

export function TouchpointsThisWeekPanel({ rows }: { rows: TPRow[] }) {
  return (
    <ContentCard>
      <ContentCardHeader
        title={
          <span className="inline-flex items-center gap-2 text-amber-700 dark:text-amber-400">
            <CalendarClock className="h-4 w-4" /> Touchpoints due this week
          </span>
        }
        subtitle={`${rows.length} scheduled`}
      />
      <ContentCardBody>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No touchpoints due in the next 7 days.</p>
        ) : (
          <ul className="space-y-1.5">
            {rows.slice(0, 12).map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-2 text-sm">
                <div>
                  <Link href={`/dashboard/clients/${t.clientId}?tab=touchpoints` as never} className="font-medium text-primary hover:underline">
                    {t.clientName ?? "—"}
                  </Link>
                  <span className="ml-2 text-xs text-muted-foreground">{t.title}</span>
                </div>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {new Date(t.dueAt).toLocaleDateString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
