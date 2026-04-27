import Link from "next/link";
import { Siren, Clock } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import type { IncidentAttentionRow } from "@/lib/db/queries/workplace-incidents-attention";

export type SafetyAttentionData = {
  momPending: IncidentAttentionRow[];
  openOlder: IncidentAttentionRow[];
};

export function SafetyAttentionSection({ data }: { data: SafetyAttentionData }) {
  const total = data.momPending.length + data.openOlder.length;
  if (total === 0) return null;

  return (
    <section id="safety" className="scroll-mt-20">
      <ContentCard>
        <ContentCardHeader
          title="Safety attention"
          subtitle={`${total} incident${total === 1 ? "" : "s"} need follow-up`}
        />
        <ContentCardBody>
          <div className="space-y-4">
            {data.momPending.length > 0 && (
              <div>
                <div className="mb-2 flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-destructive">
                  <Siren className="h-3 w-3" /> MOM Form 1A pending ({data.momPending.length})
                </div>
                <List rows={data.momPending} tone="text-destructive" />
              </div>
            )}
            {data.openOlder.length > 0 && (
              <div>
                <div className="mb-2 flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  <Clock className="h-3 w-3" /> Open &gt; 7 days ({data.openOlder.length})
                </div>
                <List rows={data.openOlder} />
              </div>
            )}
          </div>
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}

function List({ rows, tone }: { rows: IncidentAttentionRow[]; tone?: string }) {
  return (
    <ul className="space-y-1.5">
      {rows.slice(0, 8).map((i) => (
        <li key={i.id} className="flex items-center justify-between gap-3 rounded-md border bg-background p-2 text-sm">
          <Link
            href={`/dashboard/safety/incidents/${i.id}`}
            className={`font-medium hover:underline ${tone ?? ""}`}
          >
            {i.title}
          </Link>
          <span className="text-xs text-muted-foreground">
            {i.projectName ?? "Project"} · {i.severity.replace(/_/g, " ")}
          </span>
        </li>
      ))}
    </ul>
  );
}
