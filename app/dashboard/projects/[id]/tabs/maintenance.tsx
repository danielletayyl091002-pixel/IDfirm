import { Wrench } from "lucide-react";
import { withFirm } from "@/lib/db/client";
import { and, eq } from "drizzle-orm";
import { maintenanceContracts } from "@/lib/db/schema";
import { listVisitsForContract } from "@/lib/clients/maintenance";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { MaintenanceTab as ClientMaintenanceTab } from "@/app/dashboard/clients/[id]/tabs/maintenance";

export async function MaintenanceTab({
  firmId, projectId, clientId, canManage,
}: { firmId: string; projectId: string; clientId: string | null; canManage: boolean }) {
  if (!clientId) {
    return (
      <ContentCard>
        <ContentCardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Wrench className="h-4 w-4 text-muted-foreground" /> Maintenance
            </span>
          }
          subtitle="No client linked"
        />
        <ContentCardBody>
          <p className="text-sm text-muted-foreground">Maintenance contracts originate after handover from the client view.</p>
        </ContentCardBody>
      </ContentCard>
    );
  }
  const contracts = await withFirm(firmId, async (tx) =>
    tx.select().from(maintenanceContracts)
      .where(and(eq(maintenanceContracts.firmId, firmId), eq(maintenanceContracts.projectId, projectId))));

  if (contracts.length === 0) {
    return (
      <ContentCard>
        <ContentCardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Wrench className="h-4 w-4 text-muted-foreground" /> Maintenance
            </span>
          }
          subtitle="No contracts yet for this project"
        />
        <ContentCardBody>
          <p className="text-sm text-muted-foreground">Create a contract from the client view (Maintenance tab).</p>
        </ContentCardBody>
      </ContentCard>
    );
  }

  const visits = new Map(
    await Promise.all(contracts.map(async (c) => [c.id, await listVisitsForContract(firmId, c.id)] as const)),
  );

  return (
    <ClientMaintenanceTab
      clientId={clientId}
      contracts={contracts.map((c) => ({
        id: c.id, status: c.status as string,
        serviceType: c.serviceType as string, frequency: c.frequency as string,
        startDate: c.startDate, endDate: c.endDate,
        annualValueCents: Number(c.annualValueCents ?? 0),
        visitValueCents: Number(c.visitValueCents ?? 0),
        notes: c.notes,
      }))}
      visitsByContract={
        new Map(
          Array.from(visits.entries()).map(([cid, list]) => [
            cid,
            list.map((v) => ({
              id: v.id, contractId: v.contractId,
              scheduledDate: v.scheduledDate,
              visitStatus: v.visitStatus as string,
              completedAt: v.completedAt,
              notes: v.notes,
            })),
          ]),
        )
      }
      canManage={canManage}
    />
  );
}
