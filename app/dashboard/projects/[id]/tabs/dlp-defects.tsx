import { Shield } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { getDLPForProject } from "@/lib/clients/dlp";
import { listDefects } from "@/lib/clients/defects";
import { DLPDefectsTab as ClientDLPDefectsTab } from "@/app/dashboard/clients/[id]/tabs/dlp-defects";

export async function DLPDefectsTab({
  firmId, projectId, projectName, canCloseDLP, canCloseDefect, canUpdateStatus,
}: {
  firmId: string; projectId: string; projectName: string;
  canCloseDLP: boolean; canCloseDefect: boolean; canUpdateStatus: boolean;
}) {
  const [dlp, defects] = await Promise.all([
    getDLPForProject(firmId, projectId),
    listDefects(firmId, { projectId }),
  ]);

  if (!dlp && defects.length === 0) {
    return (
      <ContentCard>
        <ContentCardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Shield className="h-4 w-4 text-muted-foreground" /> DLP & defects
            </span>
          }
          subtitle="No DLP yet"
        />
        <ContentCardBody>
          <p className="text-sm text-muted-foreground">
            A defects-liability period is created automatically on handover. Once active, defect cards appear here.
          </p>
        </ContentCardBody>
      </ContentCard>
    );
  }

  return (
    <ClientDLPDefectsTab
      dlps={dlp ? [{
        id: dlp.id, projectId: dlp.projectId, status: dlp.status as string,
        startDate: dlp.startDate, endDate: dlp.endDate, durationMonths: dlp.durationMonths,
        closedAt: dlp.closedAt, closureSummary: dlp.closureSummary,
      }] : []}
      defects={defects.map((d) => ({
        id: d.id, projectId: d.projectId, dlpId: d.dlpId,
        status: d.status as string, severity: d.severity as string,
        title: d.title, description: d.description, location: d.location,
        raisedAt: d.raisedAt, scheduledFixDate: d.scheduledFixDate,
        fixSummary: d.fixSummary,
      }))}
      projects={[{ id: projectId, name: projectName }]}
      canCloseDLP={canCloseDLP}
      canCloseDefect={canCloseDefect}
      canUpdateStatus={canUpdateStatus}
    />
  );
}
