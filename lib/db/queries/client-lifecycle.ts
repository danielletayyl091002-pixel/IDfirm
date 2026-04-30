/**
 * Client lifecycle aggregator + tier maintenance.
 * Slice 3H-A.2: extends the existing client-360° aggregator with
 * touchpoints, defects, contracts, upsells, and referrals.
 */
import { and, asc, desc, eq, ilike, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  clients, projects, invoices, commsMessages, firms, events,
  clientTouchpoints, dlpRecords, defects, maintenanceContracts,
  upsellOpportunities, referralCredits,
  type ClientTier, type DefectStatus,
} from "@/lib/db/schema";
import {
  computeTier, shouldAutoUpdate, coerceThresholds,
} from "@/lib/clients/tier-rules";
import { nextTouchpointAtForClient } from "@/lib/clients/touchpoints";
import { getClientWithRelations } from "@/lib/db/queries/clients";

/**
 * Full 360° aggregator: existing relations + new lifecycle slices.
 */
export async function get360ForClient(firmId: string, clientId: string) {
  const base = await getClientWithRelations(firmId, clientId);
  if (!base) return null;
  const lifecycle = await withFirm(firmId, async (tx) => {
    const [touchpoints, dlps, openDefects, contracts, upsells, referredOut, credits] = await Promise.all([
      tx.select().from(clientTouchpoints)
        .where(eq(clientTouchpoints.clientId, clientId))
        .orderBy(asc(clientTouchpoints.dueAt)).limit(50),
      tx.select().from(dlpRecords).where(eq(dlpRecords.clientId, clientId)),
      tx.select().from(defects)
        .where(and(
          eq(defects.firmId, firmId),
          dsql`${defects.projectId} IN (SELECT id FROM projects WHERE firm_id = ${firmId} AND client_id = ${clientId})`,
        ))
        .orderBy(desc(defects.raisedAt)).limit(50),
      tx.select().from(maintenanceContracts).where(eq(maintenanceContracts.clientId, clientId)),
      tx.select().from(upsellOpportunities)
        .where(eq(upsellOpportunities.clientId, clientId))
        .orderBy(desc(upsellOpportunities.identifiedAt)),
      tx.select({ id: clients.id, name: clients.name, tier: clients.tier })
        .from(clients)
        .where(and(eq(clients.firmId, firmId), eq(clients.referredByClientId, clientId))),
      tx.select().from(referralCredits)
        .where(and(eq(referralCredits.firmId, firmId), eq(referralCredits.introducingClientId, clientId))),
    ]);
    return {
      touchpoints,
      dlps,
      defects: openDefects,
      maintenanceContracts: contracts,
      upsells,
      referredClients: referredOut,
      referralCredits: credits,
    };
  });
  return { ...base, lifecycle };
}

export type TierListParams = {
  tier?: ClientTier;
  search?: string;
  limit?: number;
};

export async function listClientsByTier(firmId: string, opts: TierListParams = {}) {
  return withFirm(firmId, async (tx) => {
    const where = [
      opts.tier ? eq(clients.tier, opts.tier) : undefined,
      opts.search ? ilike(clients.name, `%${opts.search}%`) : undefined,
    ].filter(Boolean);
    const rows = await tx.select({
      id: clients.id, name: clients.name, email: clients.email,
      tier: clients.tier, tierOverride: clients.tierOverride,
      lifetimeValueCents: clients.lifetimeValueCents,
      projectCount: clients.projectCount,
      lastEngagedAt: clients.lastEngagedAt,
      nextTouchpointDueAt: clients.nextTouchpointDueAt,
      responseSlaHours: clients.responseSlaHours,
      createdAt: clients.createdAt,
    }).from(clients)
      .where(where.length ? and(...(where as [])) : undefined)
      .orderBy(desc(clients.lifetimeValueCents))
      .limit(opts.limit ?? 200);
    return rows.map((r) => ({
      ...r,
      tier: r.tier as ClientTier,
      lastEngagedAt: r.lastEngagedAt?.toISOString() ?? null,
      nextTouchpointDueAt: r.nextTouchpointDueAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
  });
}

/**
 * Set tier explicitly. Manual override flips tier_override=true.
 * Auto path skips if tier_override=true.
 */
export async function updateClientTier(
  firmId: string, clientId: string, newTier: ClientTier, manualOverride: boolean,
  actorUserId: string | null = null,
): Promise<{ ok: true; updated: boolean } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [c] = await tx.select().from(clients).where(eq(clients.id, clientId));
    if (!c) return { ok: false as const, error: "client_not_found" };
    if (!manualOverride && !shouldAutoUpdate(c)) {
      return { ok: true as const, updated: false };
    }
    if (c.tier === newTier && c.tierOverride === manualOverride) {
      return { ok: true as const, updated: false };
    }
    await tx.update(clients).set({
      tier: newTier,
      tierOverride: manualOverride,
      updatedAt: new Date(),
    }).where(eq(clients.id, clientId));

    await tx.insert(events).values({
      firmId, name: "client.tier_changed",
      subjectType: "client", subjectId: clientId, actorUserId,
      payload: { from: c.tier, to: newTier, manualOverride },
    });

    return { ok: true as const, updated: true };
  });
}

/**
 * Atomic recompute of derived metrics for a client.
 *   • lifetime_value_cents = SUM(paid invoices)
 *   • project_count        = COUNT(projects)
 *   • last_engaged_at      = MAX(comms_messages.created_at)
 *   • next_touchpoint_due_at = MIN(scheduled touchpoints)
 *   • tier (if !tier_override) — recomputed via firm thresholds.
 */
export async function refreshClientMetrics(
  firmId: string, clientId: string,
): Promise<{ ok: true; tier: ClientTier; ltv: number; projects: number } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [c] = await tx.select().from(clients).where(eq(clients.id, clientId));
    if (!c) return { ok: false as const, error: "client_not_found" };

    const [ltvRow] = await tx.select({
      ltv: dsql<number>`COALESCE(SUM(${invoices.totalCents})::bigint, 0)::int8`,
    }).from(invoices)
      .innerJoin(projects, eq(projects.id, invoices.projectId))
      .where(and(
        eq(invoices.firmId, firmId),
        eq(projects.clientId, clientId),
        eq(invoices.status, "paid"),
      ));
    const ltv = Number(ltvRow?.ltv ?? 0);

    const [projCount] = await tx.select({
      n: dsql<number>`COUNT(*)::int`,
    }).from(projects).where(and(eq(projects.firmId, firmId), eq(projects.clientId, clientId)));
    const projects_n = Number(projCount?.n ?? 0);

    const [lastEng] = await tx.select({
      ts: dsql<Date | string | null>`MAX(${commsMessages.createdAt})`,
    }).from(commsMessages).where(and(
      eq(commsMessages.firmId, firmId),
      eq(commsMessages.clientId, clientId),
    ));
    const lastEngDate = (() => {
      const v = lastEng?.ts;
      if (v == null) return null;
      if (v instanceof Date) return v;
      const d = new Date(v as string);
      return isNaN(d.getTime()) ? null : d;
    })();

    const nextTouchpoint = await nextTouchpointAtForClient(tx, firmId, clientId);

    const [firm] = await tx.select({ thresholds: firms.tierThresholds }).from(firms).where(eq(firms.id, firmId));
    const thresholds = coerceThresholds(firm?.thresholds);
    const autoTier = computeTier(
      { lifetimeValueCents: ltv, projectCount: projects_n, tierOverride: c.tierOverride },
      thresholds,
    );
    const finalTier: ClientTier = c.tierOverride ? (c.tier as ClientTier) : autoTier;

    const tierChanged = finalTier !== c.tier;

    await tx.update(clients).set({
      lifetimeValueCents: ltv,
      projectCount: projects_n,
      lastEngagedAt: lastEngDate,
      nextTouchpointDueAt: nextTouchpoint,
      tier: finalTier,
      updatedAt: new Date(),
    }).where(eq(clients.id, clientId));

    if (tierChanged) {
      await tx.insert(events).values({
        firmId, name: "client.tier_changed",
        subjectType: "client", subjectId: clientId,
        payload: { from: c.tier, to: finalTier, auto: !c.tierOverride },
      });
    }

    return { ok: true as const, tier: finalTier, ltv, projects: projects_n };
  });
}

export async function refreshAllClientMetrics(firmId: string): Promise<{ refreshed: number }> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({ id: clients.id }).from(clients).where(eq(clients.firmId, firmId));
    void rows;
    return rows;
  }).then(async (rows) => {
    let n = 0;
    for (const r of rows) {
      const res = await refreshClientMetrics(firmId, r.id);
      if (res.ok) n++;
    }
    return { refreshed: n };
  });
}

/**
 * VIP attention queue: VIP clients with one of:
 *   - last_engaged_at older than `staleDays` (default 14) OR null,
 *   - open defects on any of their projects,
 *   - upcoming touchpoint due within `withinDays` (default 7).
 * Pure aggregation over existing tables. Limit defaults to 50.
 */
export async function listVIPAttention(
  firmId: string, opts: { staleDays?: number; withinDays?: number; limit?: number } = {},
): Promise<Array<{
  clientId: string; name: string; tier: ClientTier;
  lifetimeValueCents: number;
  lastEngagedAt: string | null;
  daysSinceEngaged: number | null;
  nextTouchpointDueAt: string | null;
  openDefectCount: number;
  reasons: string[];
}>> {
  const staleDays = opts.staleDays ?? 14;
  const withinDays = opts.withinDays ?? 7;
  const limit = opts.limit ?? 50;
  return withFirm(firmId, async (tx) => {
    const rows = await tx.execute<{
      client_id: string; name: string; tier: string;
      lifetime_value_cents: number;
      last_engaged_at: string | null; next_touchpoint_due_at: string | null;
      open_defect_count: number;
    }>(dsql`
      SELECT c.id::text AS client_id, c.name, c.tier::text,
             c.lifetime_value_cents,
             c.last_engaged_at::text AS last_engaged_at,
             c.next_touchpoint_due_at::text AS next_touchpoint_due_at,
             COALESCE((
               SELECT COUNT(*)::int FROM defects d
                JOIN projects p ON p.id = d.project_id
                WHERE p.firm_id = ${firmId} AND p.client_id = c.id
                  AND d.status NOT IN ('closed')
             ), 0) AS open_defect_count
        FROM clients c
       WHERE c.firm_id = ${firmId}
         AND c.tier = 'vip'
       ORDER BY c.lifetime_value_cents DESC
       LIMIT ${limit * 3}
    `);
    const now = Date.now();
    const horizon = now + withinDays * 86400000;
    const out: Array<ReturnType<typeof toRow>> = [];
    function toRow(r: typeof rows[number]) {
      const last = r.last_engaged_at ? new Date(r.last_engaged_at) : null;
      const daysSince = last ? Math.floor((now - last.getTime()) / 86400000) : null;
      const next = r.next_touchpoint_due_at ? new Date(r.next_touchpoint_due_at).getTime() : null;
      const reasons: string[] = [];
      if (daysSince === null || daysSince > staleDays) reasons.push("stale");
      if (Number(r.open_defect_count) > 0) reasons.push("open_defects");
      if (next !== null && next >= now && next <= horizon) reasons.push("touchpoint_due");
      return {
        clientId: r.client_id,
        name: r.name,
        tier: r.tier as ClientTier,
        lifetimeValueCents: Number(r.lifetime_value_cents ?? 0),
        lastEngagedAt: r.last_engaged_at,
        daysSinceEngaged: daysSince,
        nextTouchpointDueAt: r.next_touchpoint_due_at,
        openDefectCount: Number(r.open_defect_count ?? 0),
        reasons,
      };
    }
    for (const r of rows as unknown as typeof rows[number][]) {
      const row = toRow(r);
      if (row.reasons.length > 0) out.push(row);
      if (out.length >= limit) break;
    }
    return out;
  });
}

// Touch unused enum import so consumer compatibility is preserved.
void [{} as DefectStatus];
