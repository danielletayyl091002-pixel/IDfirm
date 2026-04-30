import Link from "next/link";
import { Shield } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";

type Data = {
  dlpsExpiring: { count: number; items: Array<{ id: string; projectId: string; projectName: string | null; clientName: string | null; endDate: string; daysRemaining: number }> };
  defectsAwaitingClosure: { count: number };
};

export function DLPActivitySection({ data }: { data: Data }) {
  const total = data.dlpsExpiring.count + data.defectsAwaitingClosure.count;
  if (total === 0) return null;
  return (
    <section id="dlp-activity" className="scroll-mt-20">
      <ContentCard>
        <ContentCardHeader
          title={
            <span className="inline-flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
              <Shield className="h-4 w-4" /> DLP activity
            </span>
          }
          subtitle={`${data.dlpsExpiring.count} expiring · ${data.defectsAwaitingClosure.count} fixed defect${data.defectsAwaitingClosure.count === 1 ? "" : "s"} awaiting closure`}
        />
        <ContentCardBody>
          {data.dlpsExpiring.items.length === 0 ? (
            <p className="text-xs text-muted-foreground">No DLPs expiring within 30 days.</p>
          ) : (
            <ul className="space-y-1">
              {data.dlpsExpiring.items.slice(0, 5).map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-2 text-sm">
                  <Link href={`/dashboard/projects/${d.projectId}?tab=dlp-defects` as never} className="text-primary hover:underline">
                    {d.projectName ?? "Project"}
                  </Link>
                  <span className={`text-xs tabular-nums ${d.daysRemaining <= 7 ? "text-destructive" : "text-muted-foreground"}`}>
                    {d.daysRemaining}d left
                  </span>
                </li>
              ))}
            </ul>
          )}
          {data.defectsAwaitingClosure.count > 0 && (
            <div className="mt-3 border-t pt-3">
              <Link href="/dashboard/clients-pipeline" className="text-xs text-primary hover:underline">
                {data.defectsAwaitingClosure.count} defect{data.defectsAwaitingClosure.count === 1 ? "" : "s"} marked fixed — review and close →
              </Link>
            </div>
          )}
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}
