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

// Touch unused enum import so consumer compatibility is preserved.
void [{} as DefectStatus];
