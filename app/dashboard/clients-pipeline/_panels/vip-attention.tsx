import Link from "next/link";
import { AlertTriangle, Clock, ListChecks, Sparkles } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";
import { TierPill } from "@/app/dashboard/clients/_parts/tier-pill";

type Row = {
  clientId: string;
  name: string;
  tier: string;
  lifetimeValueCents: number;
  daysSinceEngaged: number | null;
  openDefectCount: number;
  reasons: string[];
};

export function VIPAttentionPanel({ rows }: { rows: Row[] }) {
  return (
    <ContentCard className="border-amber-500/30">
      <ContentCardHeader
        title={
          <span className="inline-flex items-center gap-2 text-amber-700 dark:text-amber-400">
            <AlertTriangle className="h-4 w-4" /> VIP attention queue
          </span>
        }
        subtitle={`${rows.length} VIP client${rows.length === 1 ? "" : "s"} need follow-up`}
      />
      <ContentCardBody>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">All VIPs are warm and engaged.</p>
        ) : (
          <div className="max-h-96 space-y-1.5 overflow-y-auto pr-1">
            {rows.map((r) => (
              <div key={r.clientId} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/dashboard/clients/${r.clientId}` as never} className="font-medium text-primary hover:underline">{r.name}</Link>
                  <TierPill tier={r.tier} />
                  <span className="font-mono text-xs tabular-nums text-muted-foreground">
                    {r.lifetimeValueCents > 0 ? centsToSgd(r.lifetimeValueCents) : "—"}
                  </span>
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
                      {r.openDefectCount} defect{r.openDefectCount === 1 ? "" : "s"}
                    </span>
                  )}
                  {r.reasons.includes("touchpoint_due") && (
                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                      <Sparkles className="h-3 w-3" /> touchpoint due
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
