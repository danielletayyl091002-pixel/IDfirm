import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { NotesPanel } from "@/components/notes/notes-panel";
import { listForEntity as listNotesForEntity } from "@/lib/db/queries/notes";

export async function NotesTab({
  firmId, clientId, currentUserId,
}: { firmId: string; clientId: string; currentUserId: string }) {
  const notes = await listNotesForEntity(firmId, "client", clientId);
  return (
    <ContentCard>
      <ContentCardHeader title="Notes" subtitle={`${notes.length} note${notes.length === 1 ? "" : "s"}`} />
      <ContentCardBody>
        <NotesPanel entityType="client" entityId={clientId} currentUserId={currentUserId} initialNotes={notes} />
      </ContentCardBody>
    </ContentCard>
  );
}
