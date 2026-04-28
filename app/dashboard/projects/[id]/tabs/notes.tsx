import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { NotesPanel } from "@/components/notes/notes-panel";
import { listForEntity as listNotesForEntity } from "@/lib/db/queries/notes";

export async function NotesTab({
  firmId, projectId, currentUserId,
}: { firmId: string; projectId: string; currentUserId: string }) {
  const notes = await listNotesForEntity(firmId, "project", projectId);
  return (
    <ContentCard>
      <ContentCardHeader title="Notes" subtitle={`${notes.length} note${notes.length === 1 ? "" : "s"}`} />
      <ContentCardBody>
        <NotesPanel entityType="project" entityId={projectId} currentUserId={currentUserId} initialNotes={notes} />
      </ContentCardBody>
    </ContentCard>
  );
}
