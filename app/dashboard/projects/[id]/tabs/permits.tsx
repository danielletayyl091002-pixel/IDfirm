import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { listPermitsForProject } from "@/lib/db/queries/permits";
import { PermitsPanel } from "../permits-panel";

export async function PermitsTab({
  firmId, projectId, canCreate,
}: { firmId: string; projectId: string; canCreate: boolean }) {
  const permits = await listPermitsForProject(firmId, projectId);
  return (
    <ContentCard>
      <ContentCardHeader title="Permits" subtitle={`${permits.length} permit${permits.length === 1 ? "" : "s"}`} />
      <ContentCardBody>
        <PermitsPanel projectId={projectId} initialPermits={permits} canCreate={canCreate} />
      </ContentCardBody>
    </ContentCard>
  );
}
