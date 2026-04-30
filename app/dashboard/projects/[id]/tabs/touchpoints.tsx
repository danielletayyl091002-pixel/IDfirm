import { CalendarClock } from "lucide-react";
import { withFirm } from "@/lib/db/client";
import { eq, and, asc } from "drizzle-orm";
import { clientTouchpoints } from "@/lib/db/schema";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { TouchpointsTab as ClientTouchpointsTab } from "@/app/dashboard/clients/[id]/tabs/touchpoints";

export async function TouchpointsTab({
  firmId, projectId, clientId, canManage,
}: { firmId: string; projectId: string; clientId: string | null; canManage: boolean }) {
  if (!clientId) {
    return (
      <ContentCard>
        <ContentCardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-muted-foreground" /> Touchpoints
            </span>
          }
          subtitle="No client linked"
        />
        <ContentCardBody>
          <p className="text-sm text-muted-foreground">Link a client to this project to schedule touchpoints.</p>
        </ContentCardBody>
      </ContentCard>
    );
  }

  const tpRows = await withFirm(firmId, async (tx) => {
    return tx.select().from(clientTouchpoints)
      .where(and(eq(clientTouchpoints.firmId, firmId), eq(clientTouchpoints.projectId, projectId)))
      .orderBy(asc(clientTouchpoints.dueAt));
  });

  return (
    <ClientTouchpointsTab
      clientId={clientId}
      touchpoints={tpRows.map((t) => ({
        id: t.id, clientId: t.clientId, projectId: t.projectId,
        touchpointType: t.touchpointType as string,
        status: t.status as string,
        dueAt: t.dueAt, completedAt: t.completedAt,
        title: t.title, notes: t.notes,
        skipReason: t.skipReason, linkedCommsId: t.linkedCommsId,
      }))}
      canManage={canManage}
    />
  );
}
