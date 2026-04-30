import { redirect } from "next/navigation";
import { sql as dsql, and, eq, gte, lte } from "drizzle-orm";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { withFirm } from "@/lib/db/client";
import {
  defects, dlpRecords, projects, clients, maintenanceVisits, maintenanceContracts,
  upsellOpportunities,
} from "@/lib/db/schema";
import { listVIPAttention } from "@/lib/db/queries/client-lifecycle";
import { listUpcomingTouchpoints } from "@/lib/clients/touchpoints";
import { listActiveDLPs } from "@/lib/clients/dlp";
import { PageHeader } from "@/components/layout/page-header";
import { VIPAttentionPanel } from "./_panels/vip-attention";
import { TouchpointsThisWeekPanel } from "./_panels/touchpoints-this-week";
import { OpenDefectsPanel } from "./_panels/open-defects";
import { DLPsExpiringPanel } from "./_panels/dlps-expiring";
import { MaintenanceVisitsPanel } from "./_panels/maintenance-visits";
import { UpsellPipelinePanel } from "./_panels/upsell-pipeline";

export const dynamic = "force-dynamic";

export default async function ClientsPipelinePage() {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  const can =
    hasPermission(s, "CLIENT_VIEW_ALL")
    || hasPermission(s, "DLP_MANAGE")
    || hasPermission(s, "MAINTENANCE_CONTRACT_MANAGE")
    || hasPermission(s, "UPSELL_VIEW");
  if (!can) redirect("/dashboard/today");

  const today = new Date();
  const weekEnd = new Date(today.getTime() + 7 * 86400000);
  const weekEndIso = weekEnd.toISOString().slice(0, 10);
  const todayIso = today.toISOString().slice(0, 10);

  const [
    vipAttention, touchpointsWeek, defectCounts, dlpsExpiring, visitsWeek, upsellRows,
  ] = await Promise.all([
    listVIPAttention(s.firmId, { limit: 50 }),
    listUpcomingTouchpoints(s.firmId, { withinDays: 7 }),
    withFirm(s.firmId, async (tx) => {
      const rows = await tx.select({
        severity: defects.severity,
        n: dsql<number>`COUNT(*)::int`,
      }).from(defects).where(eq(defects.firmId, s.firmId)).groupBy(defects.severity);
      const out: Record<string, number> = {};
      for (const r of rows) {
        if ((r.severity as string) === "critical" || (r.severity as string) === "major"
          || (r.severity as string) === "minor" || (r.severity as string) === "cosmetic") {
          out[r.severity as string] = Number(r.n ?? 0);
        }
      }
      // Filter to only OPEN (status != closed)
      const openRows = await tx.select({
        severity: defects.severity,
        n: dsql<number>`COUNT(*)::int`,
      }).from(defects)
        .where(and(eq(defects.firmId, s.firmId), dsql`${defects.status} <> 'closed'`))
        .groupBy(defects.severity);
      const openOut: Record<string, number> = {};
      for (const r of openRows) openOut[r.severity as string] = Number(r.n ?? 0);
      return openOut;
    }),
    listActiveDLPs(s.firmId, { expiringWithinDays: 30 }),
    withFirm(s.firmId, async (tx) => {
      return tx.select({
        id: maintenanceVisits.id,
        contractId: maintenanceVisits.contractId,
        scheduledDate: maintenanceVisits.scheduledDate,
        clientId: maintenanceContracts.clientId,
        clientName: clients.name,
        serviceType: maintenanceContracts.serviceType,
      }).from(maintenanceVisits)
        .innerJoin(maintenanceContracts, eq(maintenanceContracts.id, maintenanceVisits.contractId))
        .leftJoin(clients, eq(clients.id, maintenanceContracts.clientId))
        .where(and(
          eq(maintenanceVisits.firmId, s.firmId),
          eq(maintenanceVisits.visitStatus, "scheduled"),
          gte(maintenanceVisits.scheduledDate, todayIso),
          lte(maintenanceVisits.scheduledDate, weekEndIso),
        ))
        .orderBy(maintenanceVisits.scheduledDate)
        .limit(20);
    }),
    withFirm(s.firmId, async (tx) => {
      const rows = await tx.select().from(upsellOpportunities)
        .where(eq(upsellOpportunities.firmId, s.firmId))
        .orderBy(upsellOpportunities.identifiedAt)
        .limit(200);
      void projects;
      return rows;
    }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Client pipeline"
        subtitle="VIP attention, DLPs, defects, maintenance, and upsell — all the post-handover signals at a glance."
      />

      <VIPAttentionPanel rows={vipAttention} />

      <div className="grid gap-6 md:grid-cols-2">
        <TouchpointsThisWeekPanel
          rows={touchpointsWeek.slice(0, 5).map((t) => ({
            id: t.id, clientId: t.clientId, projectId: t.projectId,
            touchpointType: t.touchpointType as string,
            dueAt: t.dueAt, title: t.title,
            clientName: t.clientName, projectName: t.projectName,
          }))}
        />
        <OpenDefectsPanel counts={defectCounts} />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <DLPsExpiringPanel
          rows={dlpsExpiring.map((d) => ({
            id: d.id, projectId: d.projectId, projectName: d.projectName, clientName: d.clientName,
            endDate: d.endDate, status: d.status as string,
          }))}
          canClose={hasPermission(s, "DLP_CLOSE")}
        />
        <MaintenanceVisitsPanel
          rows={visitsWeek.map((v) => ({
            id: v.id, contractId: v.contractId,
            scheduledDate: v.scheduledDate,
            clientId: v.clientId,
            clientName: v.clientName,
            serviceType: v.serviceType as string,
          }))}
          canManage={hasPermission(s, "MAINTENANCE_CONTRACT_MANAGE")}
        />
      </div>

      <UpsellPipelinePanel
        rows={upsellRows.map((u) => ({
          id: u.id, clientId: u.clientId,
          status: u.status as string, title: u.title,
          estimatedValueCents: u.estimatedValueCents != null ? Number(u.estimatedValueCents) : null,
          finalRevenueCents: u.finalRevenueCents != null ? Number(u.finalRevenueCents) : null,
        }))}
      />
    </div>
  );
}
