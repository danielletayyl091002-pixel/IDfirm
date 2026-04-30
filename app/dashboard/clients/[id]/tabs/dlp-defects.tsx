import Link from "next/link";
import { Shield, AlertOctagon } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { SeverityPill, DefectStatusPill } from "../_parts/severity-pill";
import { CloseDefectButton, UpdateDefectStatusButton, CloseDLPButton } from "../_dialogs/defect-actions";
import type { DefectStatus } from "@/lib/db/schema";

type DLP = {
  id: string;
  projectId: string;
  status: string;
  startDate: string;
  endDate: string;
  durationMonths: number;
  closedAt: string | Date | null;
  closureSummary?: string | null;
};

type Defect = {
  id: string;
  projectId: string;
  dlpId: string | null;
  status: string;
  severity: string;
  title: string;
  description: string;
  location: string | null;
  raisedAt: string | Date;
  scheduledFixDate: string | null;
  fixSummary?: string | null;
};

type Project = { id: string; name: string };

function daysFromToday(end: string): number {
  const e = new Date(end + "T00:00:00Z").getTime();
  return Math.round((e - Date.now()) / 86400000);
}

export function DLPDefectsTab({
  dlps, defects, projects, canCloseDLP, canCloseDefect, canUpdateStatus,
}: {
  dlps: DLP[]; defects: Defect[]; projects: Project[];
  canCloseDLP: boolean; canCloseDefect: boolean; canUpdateStatus: boolean;
}) {
  const projectName = (id: string) => projects.find((p) => p.id === id)?.name ?? "Project";
  const defectsByProject = new Map<string, Defect[]>();
  for (const d of defects) {
    const list = defectsByProject.get(d.projectId) ?? [];
    list.push(d);
    defectsByProject.set(d.projectId, list);
  }

  if (dlps.length === 0 && defects.length === 0) {
    return (
      <ContentCard>
        <ContentCardBody>
          <p className="text-sm text-muted-foreground">No DLPs or defects for this client yet.</p>
        </ContentCardBody>
      </ContentCard>
    );
  }

  return (
    <div className="space-y-6">
      {dlps.map((dlp) => {
        const projectDefects = defectsByProject.get(dlp.projectId) ?? [];
        const remaining = daysFromToday(dlp.endDate);
        return (
          <ContentCard key={dlp.id}>
            <ContentCardHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <Shield className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <Link href={`/dashboard/projects/${dlp.projectId}` as never} className="text-primary hover:underline">{projectName(dlp.projectId)}</Link>
                  <DefectStatusPill status={dlp.status} />
                </span>
              }
              subtitle={
                dlp.status === "closed"
                  ? `Closed${dlp.closedAt ? ` ${new Date(dlp.closedAt).toLocaleDateString()}` : ""}${dlp.closureSummary ? ` — ${dlp.closureSummary}` : ""}`
                  : `${dlp.startDate} → ${dlp.endDate} · ${dlp.durationMonths} mo · ${remaining >= 0 ? `${remaining} day${remaining === 1 ? "" : "s"} remaining` : `expired ${-remaining}d ago`}`
              }
              action={dlp.status !== "closed" && canCloseDLP ? <CloseDLPButton dlpId={dlp.id} projectId={dlp.projectId} /> : undefined}
            />
            <ContentCardBody>
              {projectDefects.length === 0 ? (
                <p className="text-sm text-muted-foreground">No defects raised under this DLP.</p>
              ) : (
                <ul className="space-y-2">
                  {projectDefects.map((d) => (
                    <li key={d.id} className="rounded-md border bg-background p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <SeverityPill severity={d.severity} />
                          <DefectStatusPill status={d.status} />
                          <span className="text-sm font-medium">{d.title}</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {canUpdateStatus && d.status !== "closed" && (
                            <UpdateDefectStatusButton defectId={d.id} projectId={d.projectId} currentStatus={d.status as DefectStatus} />
                          )}
                          {canCloseDefect && d.status !== "closed" && d.status !== "reported" && (
                            <CloseDefectButton defectId={d.id} projectId={d.projectId} />
                          )}
                        </div>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{d.description}</p>
                      {d.location && <p className="text-xs text-muted-foreground">Location: {d.location}</p>}
                      <div className="mt-1 flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
                        <span>Raised {new Date(d.raisedAt).toLocaleDateString()}</span>
                        {d.scheduledFixDate && <span>Scheduled fix {d.scheduledFixDate}</span>}
                      </div>
                      {d.fixSummary && d.status === "closed" && (
                        <p className="mt-1 text-xs italic text-muted-foreground">Fix: {d.fixSummary}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </ContentCardBody>
          </ContentCard>
        );
      })}

      {/* Defects without a DLP record (rare) */}
      {(() => {
        const orphan = defects.filter((d) => !dlps.some((p) => p.projectId === d.projectId));
        if (orphan.length === 0) return null;
        return (
          <ContentCard>
            <ContentCardHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <AlertOctagon className="h-4 w-4 text-destructive" /> Defects without DLP
                </span>
              }
              subtitle={`${orphan.length} defect${orphan.length === 1 ? "" : "s"}`}
            />
            <ContentCardBody>
              <ul className="space-y-2">
                {orphan.map((d) => (
                  <li key={d.id} className="rounded-md border bg-background p-3 text-sm">
                    <div className="flex items-center gap-2">
                      <SeverityPill severity={d.severity} />
                      <DefectStatusPill status={d.status} />
                      <span className="font-medium">{d.title}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{d.description}</p>
                  </li>
                ))}
              </ul>
            </ContentCardBody>
          </ContentCard>
        );
      })()}
    </div>
  );
}
