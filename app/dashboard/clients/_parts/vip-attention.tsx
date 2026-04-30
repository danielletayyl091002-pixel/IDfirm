import Link from "next/link";
import { AlertTriangle, Clock, ListChecks, Sparkles } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";
import { TierPill } from "./tier-pill";

export type VIPAttentionRow = {
  clientId: string;
  name: string;
  tier: string;
  lifetimeValueCents: number;
  daysSinceEngaged: number | null;
  nextTouchpointDueAt: string | null;
  openDefectCount: number;
  reasons: string[];
};

export function VIPAttentionCallout({
  rows, total, viewAllHref,
}: { rows: VIPAttentionRow[]; total: number; viewAllHref?: string }) {
  if (rows.length === 0) return null;
  return (
    <ContentCard className="mb-4 border-amber-500/40 bg-amber-500/5">
      <ContentCardHeader
        title={
          <span className="inline-flex items-center gap-2 text-amber-700 dark:text-amber-400">
            <AlertTriangle className="h-4 w-4" /> VIP attention
          </span>
        }
        subtitle={`${total} VIP client${total === 1 ? "" : "s"} need follow-up`}
      />
      <ContentCardBody>
        <ul className="space-y-1.5">
          {rows.slice(0, 5).map((r) => (
            <li key={r.clientId} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/dashboard/clients/${r.clientId}` as never} className="font-medium text-primary hover:underline">{r.name}</Link>
                <TierPill tier={r.tier} />
                {r.lifetimeValueCents > 0 && (
                  <span className="font-mono text-xs tabular-nums text-muted-foreground">
                    {centsToSgd(r.lifetimeValueCents)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                {r.reasons.includes("stale") && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {r.daysSinceEngaged != null ? `${r.daysSinceEngaged}d stale` : "no contact"}
                  </span>
                )}
                {r.reasons.includes("open_defects") && (
                  <span className="inline-flex items-center gap-1 text-destructive">
                    <ListChecks className="h-3 w-3" />
                    {r.openDefectCount} open defect{r.openDefectCount === 1 ? "" : "s"}
                  </span>
                )}
                {r.reasons.includes("touchpoint_due") && (
                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                    <Sparkles className="h-3 w-3" /> touchpoint due
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
        {viewAllHref && total > rows.length && (
          <div className="mt-2">
            <Link href={viewAllHref as never} className="text-xs font-medium text-primary hover:underline">
              View all VIP attention items →
            </Link>
          </div>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
