import Link from "next/link";
import { Shield } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { CloseDLPButton } from "@/app/dashboard/clients/[id]/_dialogs/defect-actions";

type DLPRow = {
  id: string;
  projectId: string;
  projectName: string | null;
  clientName: string | null;
  endDate: string;
  status: string;
};

function daysFromToday(end: string): number {
  const e = new Date(end + "T00:00:00Z").getTime();
  return Math.round((e - Date.now()) / 86400000);
}

export function DLPsExpiringPanel({ rows, canClose }: { rows: DLPRow[]; canClose: boolean }) {
  return (
    <ContentCard>
      <ContentCardHeader
        title={
          <span className="inline-flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
            <Shield className="h-4 w-4" /> DLPs expiring in 30 days
          </span>
        }
        subtitle={`${rows.length} active`}
      />
      <ContentCardBody>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No DLPs expiring soon.</p>
        ) : (
          <ul className="space-y-1.5">
            {rows.slice(0, 12).map((d) => {
              const remaining = daysFromToday(d.endDate);
              return (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-2 text-sm">
                  <div>
                    <Link href={`/dashboard/projects/${d.projectId}?tab=dlp-defects` as never} className="font-medium text-primary hover:underline">
                      {d.projectName ?? "Project"}
                    </Link>
                    <span className="ml-2 text-xs text-muted-foreground">{d.clientName ?? ""}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs tabular-nums ${remaining <= 7 ? "text-destructive" : "text-muted-foreground"}`}>
                      {remaining >= 0 ? `${remaining}d left` : `expired ${-remaining}d ago`}
                    </span>
                    {canClose && <CloseDLPButton dlpId={d.id} projectId={d.projectId} />}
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
