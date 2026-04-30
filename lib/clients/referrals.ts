/**
 * Referrals — chains via clients.referred_by_client_id and a snapshot
 * referral_credits table for "top introducer" reporting.
 */
import { and, desc, eq, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  clients, projects, invoices, referralCredits, events,
} from "@/lib/db/schema";

export type ReferralChainNode = {
  clientId: string;
  name: string;
  referredByClientId: string | null;
  depth: number;
};

export async function recordReferral(
  firmId: string,
  newClientId: string,
  referredByClientId: string,
  attributingUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (newClientId === referredByClientId) {
    return { ok: false as const, error: "cannot_refer_self" };
  }
  return withFirm(firmId, async (tx) => {
    const [newClient] = await tx.select().from(clients).where(eq(clients.id, newClientId));
    if (!newClient) return { ok: false as const, error: "client_not_found" };
    const [byClient] = await tx.select().from(clients).where(eq(clients.id, referredByClientId));
    if (!byClient) return { ok: false as const, error: "referring_client_not_found" };

    await tx.update(clients).set({
      referredByClientId,
      referredByUserId: attributingUserId,
      updatedAt: new Date(),
    }).where(eq(clients.id, newClientId));

    // Snapshot row (recompute happens via refreshReferralCredits).
    await tx.insert(referralCredits).values({
      firmId,
      introducingClientId: referredByClientId,
      referredClientId: newClientId,
      attributedUserId: attributingUserId,
      referredProjectCount: 0,
      referredLifetimeValueCents: 0,
    }).onConflictDoNothing();

    await tx.insert(events).values({
      firmId, name: "client.referred",
      subjectType: "client", subjectId: newClientId, actorUserId: attributingUserId,
      payload: { referredByClientId, attributedUserId: attributingUserId },
    });

    return { ok: true as const };
  });
}

/**
 * Walk referred_by_client_id recursively. Returns ordered chain from
 * the given client up to the original introducer.
 */
export async function getReferralChain(
  firmId: string, clientId: string,
): Promise<ReferralChainNode[]> {
  return withFirm(firmId, async (tx) => {
    const result = await tx.execute(dsql`
      WITH RECURSIVE chain AS (
        SELECT id::text AS "clientId", name, referred_by_client_id::text AS "referredByClientId", 0 AS depth
          FROM clients WHERE id = ${clientId} AND firm_id = ${firmId}
        UNION ALL
        SELECT c.id::text, c.name, c.referred_by_client_id::text, ch.depth + 1
          FROM clients c
          JOIN chain ch ON c.id::text = ch."referredByClientId"
         WHERE c.firm_id = ${firmId}
           AND ch.depth < 25
      )
      SELECT "clientId", name, "referredByClientId", depth FROM chain ORDER BY depth ASC
    `);
    const rows = (result as unknown as ReferralChainNode[]) ?? [];
    return rows.map((r) => ({
      clientId: r.clientId,
      name: r.name,
      referredByClientId: r.referredByClientId,
      depth: Number(r.depth),
    }));
  });
}

/**
 * Recompute snapshot of referred_lifetime_value_cents for a single
 * introducing client. Sum of paid invoices for projects of every client they
 * referred.
 */
export async function refreshReferralCredits(
  firmId: string, introducingClientId: string,
): Promise<{ refreshed: number }> {
  return withFirm(firmId, async (tx) => {
    // All clients referred by this one.
    const referredRows = await tx.select({
      id: clients.id,
    }).from(clients).where(and(
      eq(clients.firmId, firmId),
      eq(clients.referredByClientId, introducingClientId),
    ));

    let refreshed = 0;
    for (const ref of referredRows) {
      // Sum paid invoices for projects of this referred client.
      const [agg] = await tx.select({
        ltv: dsql<number>`COALESCE(SUM(${invoices.totalCents})::bigint, 0)::int8`,
        n: dsql<number>`COUNT(DISTINCT ${projects.id})::int`,
      }).from(invoices)
        .innerJoin(projects, eq(projects.id, invoices.projectId))
        .where(and(
          eq(invoices.firmId, firmId),
          eq(projects.clientId, ref.id),
          eq(invoices.status, "paid"),
        ));
      const ltv = Number(agg?.ltv ?? 0);
      const projCount = Number(agg?.n ?? 0);

      // Fallback to project budget if no paid invoices.
      let finalLtv = ltv;
      let finalProjCount = projCount;
      if (finalLtv === 0) {
        const [budget] = await tx.select({
          total: dsql<number>`COALESCE(SUM(${projects.budgetTotalCents})::bigint, 0)::int8`,
          n: dsql<number>`COUNT(*)::int`,
        }).from(projects).where(and(eq(projects.firmId, firmId), eq(projects.clientId, ref.id)));
        finalLtv = Number(budget?.total ?? 0);
        finalProjCount = Math.max(finalProjCount, Number(budget?.n ?? 0));
      }

      await tx.insert(referralCredits).values({
        firmId,
        introducingClientId,
        referredClientId: ref.id,
        referredProjectCount: finalProjCount,
        referredLifetimeValueCents: finalLtv,
        computedAt: new Date(),
      }).onConflictDoUpdate({
        target: [referralCredits.firmId, referralCredits.introducingClientId, referralCredits.referredClientId],
        set: {
          referredProjectCount: finalProjCount,
          referredLifetimeValueCents: finalLtv,
          computedAt: new Date(),
        },
      });
      refreshed++;
    }
    return { refreshed };
  });
}

export type TopReferrer = {
  introducingClientId: string;
  introducingClientName: string | null;
  referredCount: number;
  referredLifetimeValueCents: number;
};

export async function topReferringClients(
  firmId: string, limit: number = 10,
): Promise<TopReferrer[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({
      introducingClientId: referralCredits.introducingClientId,
      name: clients.name,
      referredCount: dsql<number>`COUNT(*)::int`,
      ltv: dsql<number>`COALESCE(SUM(${referralCredits.referredLifetimeValueCents})::bigint, 0)::int8`,
    }).from(referralCredits)
      .leftJoin(clients, eq(clients.id, referralCredits.introducingClientId))
      .groupBy(referralCredits.introducingClientId, clients.name)
      .orderBy(desc(dsql`COALESCE(SUM(${referralCredits.referredLifetimeValueCents})::bigint, 0)`))
      .limit(limit);
    return rows.map((r) => ({
      introducingClientId: r.introducingClientId,
      introducingClientName: r.name,
      referredCount: Number(r.referredCount ?? 0),
      referredLifetimeValueCents: Number(r.ltv ?? 0),
    }));
  });
}

export async function getReferralCreditsForClient(
  firmId: string, introducingClientId: string,
): Promise<Array<typeof referralCredits.$inferSelect>> {
  return withFirm(firmId, async (tx) => {
    return tx.select().from(referralCredits)
      .where(and(
        eq(referralCredits.firmId, firmId),
        eq(referralCredits.introducingClientId, introducingClientId),
      ));
  });
}
