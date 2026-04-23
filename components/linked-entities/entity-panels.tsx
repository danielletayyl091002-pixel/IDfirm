import { listForEntity as listNotesForEntity } from "@/lib/db/queries/notes";
import { listForEntity as listTasksForEntity } from "@/lib/db/queries/tasks";
import { listTagsForEntity, listFirmTags } from "@/lib/db/queries/tags";
import { listFirmUsersBasic } from "@/lib/db/queries/projects";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { EntityTagsDisplay } from "@/components/tags/entity-tags-display";
import { NotesPanel } from "@/components/notes/notes-panel";
import { TasksPanel } from "@/components/tasks/tasks-panel";
import type { PolyEntityType } from "@/lib/db/schema";

/**
 * Server component that fetches + renders the full polymorphic panel set
 * (tags row + tasks card + notes card). Dropped into any detail page with
 * one line:
 *
 *   <EntityPanels firmId={s.firmId} entityType="quote" entityId={id}
 *                 currentUserId={s.userId} />
 *
 * Keeps detail pages minimal; encapsulates the 5-parallel fetch pattern
 * demonstrated on projects/[id] + leads/[id] from slice 3A.2.
 */
export async function EntityPanels({
  firmId, entityType, entityId, currentUserId, tagsOnly = false, className,
}: {
  firmId: string;
  entityType: PolyEntityType;
  entityId: string;
  currentUserId: string;
  /** If true, only render the tags row (for pages where tasks/notes already exist elsewhere). */
  tagsOnly?: boolean;
  className?: string;
}) {
  const [notes, tasks, currentTags, firmTags, users] = await Promise.all([
    tagsOnly ? Promise.resolve([]) : listNotesForEntity(firmId, entityType, entityId),
    tagsOnly ? Promise.resolve([]) : listTasksForEntity(firmId, entityType, entityId),
    listTagsForEntity(firmId, entityType, entityId),
    listFirmTags(firmId),
    tagsOnly ? Promise.resolve([]) : listFirmUsersBasic(firmId),
  ]);
  const userOptions = users.map((u) => ({ id: u.id, name: u.name }));
  const openTasks = tasks.filter((t) => t.status === "pending" || t.status === "in_progress").length;

  return (
    <div className={className}>
      <EntityTagsDisplay
        entityType={entityType}
        entityId={entityId}
        currentTags={currentTags}
        availableTags={firmTags}
        className="mb-6"
      />
      {!tagsOnly && (
        <div className="grid gap-6 md:grid-cols-2">
          <ContentCard>
            <ContentCardHeader title="Tasks" subtitle={`${openTasks} open`} />
            <ContentCardBody>
              <TasksPanel entityType={entityType} entityId={entityId} initialTasks={tasks} users={userOptions} />
            </ContentCardBody>
          </ContentCard>
          <ContentCard>
            <ContentCardHeader title="Notes" subtitle={`${notes.length} note${notes.length === 1 ? "" : "s"}`} />
            <ContentCardBody>
              <NotesPanel entityType={entityType} entityId={entityId} currentUserId={currentUserId} initialNotes={notes} />
            </ContentCardBody>
          </ContentCard>
        </div>
      )}
    </div>
  );
}
