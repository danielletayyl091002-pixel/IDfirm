import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { listLogsForProject } from "@/lib/db/queries/daily-logs";
import { DailyLogsPanel } from "../daily-logs-panel";

export async function DailyLogsTab({
  firmId, projectId,
}: { firmId: string; projectId: string }) {
  const logs = await listLogsForProject(firmId, projectId);
  return (
    <ContentCard>
      <ContentCardHeader title="Daily logs" subtitle={`${logs.length} entr${logs.length === 1 ? "y" : "ies"}`} />
      <ContentCardBody>
        <DailyLogsPanel projectId={projectId} initialLogs={logs} />
      </ContentCardBody>
    </ContentCard>
  );
}
