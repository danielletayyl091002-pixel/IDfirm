import Link from "next/link";
import { Wrench } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { CompleteVisitButton } from "@/app/dashboard/clients/[id]/_dialogs/maintenance-actions";

type VisitRow = {
  id: string;
  contractId: string;
  scheduledDate: string;
  clientId: string;
  clientName: string | null;
  serviceType: string;
};

export function MaintenanceVisitsPanel({ rows, canManage }: { rows: VisitRow[]; canManage: boolean }) {
  return (
    <ContentCard>
      <ContentCardHeader
        title={
          <span className="inline-flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
            <Wrench className="h-4 w-4" /> Maintenance visits this week
          </span>
        }
        subtitle={`${rows.length} scheduled`}
      />
      <ContentCardBody>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No visits scheduled in the next 7 days.</p>
        ) : (
          <ul className="space-y-1.5">
            {rows.slice(0, 12).map((v) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-2 text-sm">
                <div>
                  <Link href={`/dashboard/clients/${v.clientId}?tab=maintenance` as never} className="font-medium text-primary hover:underline">
                    {v.clientName ?? "—"}
                  </Link>
                  <span className="ml-2 text-xs text-muted-foreground capitalize">{v.serviceType.replace(/_/g, " ")}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs tabular-nums text-muted-foreground">{v.scheduledDate}</span>
                  {canManage && <CompleteVisitButton visitId={v.id} clientId={v.clientId} />}
                </div>
              </li>
            ))}
          </ul>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
