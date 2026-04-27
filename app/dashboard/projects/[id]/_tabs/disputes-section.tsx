import Link from "next/link";
import { Scale } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";
import { StatusPill, CategoryPill } from "@/app/dashboard/disputes/_parts/pills";
import { RaiseDisputeButton } from "@/app/dashboard/disputes/_parts/raise-button";
import type { DisputeRow } from "@/lib/db/queries/disputes";

export function ProjectDisputesSection({
  projectId, clientId, disputes, canRaise,
}: { projectId: string; clientId: string; disputes: DisputeRow[]; canRaise: boolean }) {
  return (
    <ContentCard>
      <ContentCardHeader
        title={
          <span className="flex items-center gap-2">
            <Scale className="h-4 w-4" />
            Disputes
          </span>
        }
        subtitle={`${disputes.length} dispute${disputes.length === 1 ? "" : "s"}`}
        action={canRaise ? <RaiseDisputeButton defaultProjectId={projectId} defaultClientId={clientId} /> : null}
      />
      <ContentCardBody>
        {disputes.length === 0 ? (
          <p className="py-3 text-sm text-muted-foreground">No disputes recorded for this project.</p>
        ) : (
          <ul className="space-y-2">
            {disputes.map((d) => {
              const days = Math.max(0, Math.floor((Date.now() - new Date(d.raisedAt).getTime()) / 86_400_000));
              return (
                <li key={d.id} className="rounded-md border bg-background p-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link href={`/dashboard/disputes/${d.id}`} className="font-medium text-primary hover:underline">
                      {d.title}
                    </Link>
                    <StatusPill status={d.status} />
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <CategoryPill category={d.category} />
                    <span className="tabular-nums">{days}d open</span>
                    {d.amountInDisputeCents != null && (
                      <span className="font-mono">{centsToSgd(d.amountInDisputeCents)}</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
