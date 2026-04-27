import Link from "next/link";
import { Hammer, AlertTriangle, ShieldAlert } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import type { ComplianceRow } from "@/lib/db/queries/subcontractor-compliance";
import type { AssignmentRow } from "@/lib/db/queries/subcontractor-assignments";

export type SubcontractorAttentionData = {
  expiringCompliance: ComplianceRow[];
  unassignedProjects: Array<{ projectId: string; projectName: string; currentPhase: string }>;
  doubleBookings: Array<{ subId: string; subName: string; conflicts: AssignmentRow[] }>;
};

function daysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const today = new Date(); today.setHours(0,0,0,0);
  const d = new Date(dateStr + "T00:00:00Z");
  return Math.round((d.getTime() - today.getTime()) / 86_400_000);
}

export function SubcontractorAttentionSection({ data }: { data: SubcontractorAttentionData }) {
  const totalCount = data.expiringCompliance.length + data.unassignedProjects.length + data.doubleBookings.length;
  if (totalCount === 0) return null;

  return (
    <section id="subcontractors" className="scroll-mt-20">
      <ContentCard>
        <ContentCardHeader
          title="Subcontractor attention"
          subtitle={`${totalCount} item${totalCount === 1 ? "" : "s"} need follow-up`}
        />
        <ContentCardBody>
          <div className="space-y-4">
            {data.expiringCompliance.length > 0 && (
              <div>
                <div className="mb-2 flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  <ShieldAlert className="h-3 w-3" /> Compliance expiring within 30 days
                </div>
                <ul className="space-y-1.5">
                  {data.expiringCompliance.map((c) => {
                    const d = daysUntil(c.expiresOn);
                    return (
                      <li key={c.id} className="flex items-center justify-between gap-3 rounded-md border bg-background p-2 text-sm">
                        <Link href={`/dashboard/subcontractors/${c.subcontractorId}`} className="font-medium hover:underline">
                          {c.subName ?? "Subcontractor"}
                        </Link>
                        <span className="text-xs">
                          <span className="text-muted-foreground">{c.docType}</span>
                          {d !== null && <span className="ml-2 tabular-nums text-amber-700 dark:text-amber-400">{d}d</span>}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {data.unassignedProjects.length > 0 && (
              <div>
                <div className="mb-2 flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  <Hammer className="h-3 w-3" /> Active projects with no subcontractor
                </div>
                <ul className="space-y-1.5">
                  {data.unassignedProjects.map((p) => (
                    <li key={p.projectId} className="flex items-center justify-between gap-3 rounded-md border bg-background p-2 text-sm">
                      <Link href={`/dashboard/projects/${p.projectId}`} className="font-medium hover:underline">{p.projectName}</Link>
                      <span className="text-xs text-muted-foreground capitalize">{p.currentPhase.replace(/_/g, " ")}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {data.doubleBookings.length > 0 && (
              <div>
                <div className="mb-2 flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  <AlertTriangle className="h-3 w-3" /> Double-booking conflicts
                </div>
                <ul className="space-y-1.5">
                  {data.doubleBookings.map((db) => (
                    <li key={db.subId} className="rounded-md border bg-background p-2 text-sm">
                      <Link href={`/dashboard/subcontractors/${db.subId}`} className="font-medium hover:underline">{db.subName}</Link>
                      <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                        {db.conflicts.map((a) => (
                          <li key={a.id}>· {a.projectName ?? "Project"} ({a.startDate} → {a.endDate})</li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}
