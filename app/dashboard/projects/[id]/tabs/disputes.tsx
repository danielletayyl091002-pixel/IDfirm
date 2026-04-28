import { listDisputes } from "@/lib/db/queries/disputes";
import { ProjectDisputesSection } from "../_tabs/disputes-section";

export async function DisputesTab({
  firmId, projectId, clientId, canRaise,
}: { firmId: string; projectId: string; clientId: string; canRaise: boolean }) {
  const disputes = await listDisputes(firmId, { projectId });
  return (
    <ProjectDisputesSection
      projectId={projectId}
      clientId={clientId}
      disputes={disputes}
      canRaise={canRaise}
    />
  );
}
