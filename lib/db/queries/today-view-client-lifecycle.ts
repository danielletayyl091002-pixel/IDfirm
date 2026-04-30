/**
 * Today-view client-lifecycle slices — slice 3H-B.
 * Three additive blocks: client attention, DLP activity, maintenance & upsell.
 * Each gated at the call site by role; this module only provides the queries.
 */
import { and, asc, eq, gte, lte, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  clientTouchpoints, dlpRecords, defects, maintenanceVisits, maintenanceContracts,
  upsellOpportunities, clients, projects,
} from "@/lib/db/schema";

export type ClientAttentionItem = {
  clientId: string;
  name: string;
  tier: string;
  daysSinceEngaged: number | null;
  reason: string;
};

export type TouchpointItem = {
  id: string;
  clientId: string;
  clientName: string | null;
  title: string;
  dueAt: string;
};

export type DLPItem = {
  id: string;
  projectId: string;
  projectName: string | null;
  clientName: string | null;
  endDate: string;
  daysRemaining: number;
};

export type VisitItem = {
  id: string;
  contractId: string;
  clientId: string;
  clientName: string | null;
  scheduledDate: string;
  serviceType: string;
};

function isoDate(d: Date): string { return d.toISOString().slice(0, 10); }

export async function loadClientAttention(
  firmId: string,
  scope: { ownProjectsForUserId?: string } = {},
): Promise<{
  vipsStale: { count: number; items: ClientAttentionItem[] };
  touchpointsThisWeek: { count: number; items: TouchpointItem[] };
  recentDefects: { count: number; bySeverity: Record<string, number> };
}> {
  return withFirm(firmId, async (tx) => {
    const today = new Date();
    const weekEnd = new Date(today.getTime() + 7 * 86400000);

    const designerScope = scope.ownProjectsForUserId
      ? dsql`${scope.ownProjectsForUserId}::uuid = ANY(${projects.assignedDesignerUserIds}) OR ${projects.ownerUserId} = ${scope.ownProjectsForUserId}::uuid`
      : null;

    // Stale VIPs (> 14 days no engagement) — scope-aware via projects join when designer.
    const staleRows = await tx.execute<{
      client_id: string; name: string; tier: string;
      last_engaged_at: string | null;
    }>(designerScope
      ? dsql`
          SELECT c.id::text AS client_id, c.name, c.tier::text,
                 c.last_engaged_at::text AS last_engaged_at
            FROM clients c
           WHERE c.firm_id = ${firmId}
             AND c.tier = 'vip'
             AND (c.last_engaged_at IS NULL OR c.last_engaged_at < (now() - interval '14 days'))
             AND EXISTS (
               SELECT 1 FROM projects p
                WHERE p.client_id = c.id AND p.firm_id = c.firm_id
                  AND (${scope.ownProjectsForUserId}::uuid = ANY(p.assigned_designer_user_ids)
                       OR p.owner_user_id = ${scope.ownProjectsForUserId}::uuid)
             )
           ORDER BY c.lifetime_value_cents DESC
           LIMIT 10
        `
      : dsql`
          SELECT c.id::text AS client_id, c.name, c.tier::text,
                 c.last_engaged_at::text AS last_engaged_at
            FROM clients c
           WHERE c.firm_id = ${firmId}
             AND c.tier = 'vip'
             AND (c.last_engaged_at IS NULL OR c.last_engaged_at < (now() - interval '14 days'))
           ORDER BY c.lifetime_value_cents DESC
           LIMIT 10
        `);
    const now = Date.now();
    const vipItems: ClientAttentionItem[] = (staleRows as unknown as Array<{
      client_id: string; name: string; tier: string; last_engaged_at: string | null;
    }>).map((r) => {
      const last = r.last_engaged_at ? new Date(r.last_engaged_at) : null;
      const daysSince = last ? Math.floor((now - last.getTime()) / 86400000) : null;
      return {
        clientId: r.client_id,
        name: r.name,
        tier: r.tier,
        daysSinceEngaged: daysSince,
        reason: daysSince === null ? "no contact yet" : `${daysSince}d stale`,
      };
    });

    const tpRows = await tx.select({
      id: clientTouchpoints.id,
      clientId: clientTouchpoints.clientId,
      clientName: clients.name,
      title: clientTouchpoints.title,
      dueAt: clientTouchpoints.dueAt,
    }).from(clientTouchpoints)
      .leftJoin(clients, eq(clients.id, clientTouchpoints.clientId))
      .where(and(
        eq(clientTouchpoints.firmId, firmId),
        eq(clientTouchpoints.status, "scheduled"),
        gte(clientTouchpoints.dueAt, today),
        lte(clientTouchpoints.dueAt, weekEnd),
        scope.ownProjectsForUserId
          ? eq(clientTouchpoints.assignedToUserId, scope.ownProjectsForUserId)
          : dsql`TRUE`,
      ))
      .orderBy(asc(clientTouchpoints.dueAt))
      .limit(10);

    const recentDefectsRows = await tx.execute<{ severity: string; n: number }>(dsql`
      SELECT severity::text AS severity, COUNT(*)::int AS n
        FROM defects
       WHERE firm_id = ${firmId}
         AND status <> 'closed'
         AND raised_at > (now() - interval '7 days')
       GROUP BY severity
    `);
    const bySeverity: Record<string, number> = {};
    let totalRecent = 0;
    for (const r of recentDefectsRows as unknown as Array<{ severity: string; n: number }>) {
      bySeverity[r.severity] = Number(r.n ?? 0);
      totalRecent += Number(r.n ?? 0);
    }

    return {
      vipsStale: { count: vipItems.length, items: vipItems },
      touchpointsThisWeek: {
        count: tpRows.length,
        items: tpRows.map((t) => ({
          id: t.id, clientId: t.clientId, clientName: t.clientName,
          title: t.title, dueAt: t.dueAt.toISOString(),
        })),
      },
      recentDefects: { count: totalRecent, bySeverity },
    };
  });
}

export async function loadDLPActivity(firmId: string): Promise<{
  dlpsExpiring: { count: number; items: DLPItem[] };
  defectsAwaitingClosure: { count: number };
}> {
  return withFirm(firmId, async (tx) => {
    const cutoff = isoDate(new Date(Date.now() + 30 * 86400000));
    const todayD = isoDate(new Date());

    const rows = await tx.select({
      id: dlpRecords.id, projectId: dlpRecords.projectId,
      projectName: projects.name, clientName: clients.name,
      endDate: dlpRecords.endDate,
    }).from(dlpRecords)
      .leftJoin(projects, eq(projects.id, dlpRecords.projectId))
      .leftJoin(clients, eq(clients.id, dlpRecords.clientId))
      .where(and(
        eq(dlpRecords.firmId, firmId),
        eq(dlpRecords.status, "active"),
        lte(dlpRecords.endDate, cutoff),
        gte(dlpRecords.endDate, todayD),
      ))
      .orderBy(asc(dlpRecords.endDate))
      .limit(10);

    const [closureCount] = await tx.select({
      n: dsql<number>`COUNT(*)::int`,
    }).from(defects).where(and(
      eq(defects.firmId, firmId),
      dsql`${defects.status} = 'fixed'`,
    ));

    return {
      dlpsExpiring: {
        count: rows.length,
        items: rows.map((r) => ({
          id: r.id, projectId: r.projectId,
          projectName: r.projectName, clientName: r.clientName,
          endDate: r.endDate,
          daysRemaining: Math.round((new Date(r.endDate + "T00:00:00Z").getTime() - Date.now()) / 86400000),
        })),
      },
      defectsAwaitingClosure: { count: Number(closureCount?.n ?? 0) },
    };
  });
}

export async function loadMaintenanceUpsell(firmId: string): Promise<{
  visitsThisWeek: { count: number; items: VisitItem[] };
  upsellsPastDue: { count: number };
}> {
  return withFirm(firmId, async (tx) => {
    const todayD = isoDate(new Date());
    const weekEnd = isoDate(new Date(Date.now() + 7 * 86400000));

    const visits = await tx.select({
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
        eq(maintenanceVisits.firmId, firmId),
        eq(maintenanceVisits.visitStatus, "scheduled"),
        gte(maintenanceVisits.scheduledDate, todayD),
        lte(maintenanceVisits.scheduledDate, weekEnd),
      ))
      .orderBy(asc(maintenanceVisits.scheduledDate))
      .limit(10);

    const [upsellCount] = await tx.select({
      n: dsql<number>`COUNT(*)::int`,
    }).from(upsellOpportunities).where(and(
      eq(upsellOpportunities.firmId, firmId),
      dsql`${upsellOpportunities.status} IN ('identified', 'contacted')`,
      dsql`${upsellOpportunities.identifiedAt} < (now() - interval '14 days')`,
    ));

    return {
      visitsThisWeek: {
        count: visits.length,
        items: visits.map((v) => ({
          id: v.id, contractId: v.contractId,
          clientId: v.clientId, clientName: v.clientName,
          scheduledDate: v.scheduledDate,
          serviceType: v.serviceType as string,
        })),
      },
      upsellsPastDue: { count: Number(upsellCount?.n ?? 0) },
    };
  });
}
