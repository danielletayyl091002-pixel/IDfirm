import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { TasksPanel } from "@/components/tasks/tasks-panel";
import { listForEntity as listTasksForEntity } from "@/lib/db/queries/tasks";
import { listFirmUsersBasic } from "@/lib/db/queries/projects";

export async function TasksTab({
  firmId, clientId,
}: { firmId: string; clientId: string }) {
  const [tasks, users] = await Promise.all([
    listTasksForEntity(firmId, "client", clientId),
    listFirmUsersBasic(firmId),
  ]);
  const userOptions = users.map((u) => ({ id: u.id, name: u.name }));
  return (
    <ContentCard>
      <ContentCardHeader
        title="Tasks"
        subtitle={`${tasks.filter((t) => t.status === "pending" || t.status === "in_progress").length} open`}
      />
      <ContentCardBody>
        <TasksPanel entityType="client" entityId={clientId} initialTasks={tasks} users={userOptions} />
      </ContentCardBody>
    </ContentCard>
  );
}
