import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { TasksPanel } from "@/components/tasks/tasks-panel";
import { listForEntity as listTasksForEntity } from "@/lib/db/queries/tasks";
import { listFirmUsersBasic } from "@/lib/db/queries/projects";

export async function TasksTab({
  firmId, projectId,
}: { firmId: string; projectId: string }) {
  const [tasks, firmUsers] = await Promise.all([
    listTasksForEntity(firmId, "project", projectId),
    listFirmUsersBasic(firmId),
  ]);
  const userOptions = firmUsers.map((u) => ({ id: u.id, name: u.name }));
  const open = tasks.filter((t) => t.status === "pending" || t.status === "in_progress").length;
  return (
    <ContentCard>
      <ContentCardHeader title="Tasks" subtitle={`${open} open`} />
      <ContentCardBody>
        <TasksPanel entityType="project" entityId={projectId} initialTasks={tasks} users={userOptions} />
      </ContentCardBody>
    </ContentCard>
  );
}
