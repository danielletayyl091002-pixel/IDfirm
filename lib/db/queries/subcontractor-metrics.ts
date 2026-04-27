import { and, desc, eq, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  subcontractors, subcontractorMetrics, subcontractorProjectAssignments,
  subcontractorRatings, subcontractorComplianceDocs,
} from "@/lib/db/schema";

/**
 * Reliability score (basis points, 0..10000):
 *
 *   reliability = 0.4 * on_time_rate
 *               + 0.3 * avg_rating_normalized
 *               + 0.2 * (10000 - dispute_rate)
 *               + 0.1 * compliance_currency
 *
 * compliance_currency = 10000 - 1000 * (count of expiring|expired docs), clamped 0..10000.
 * dispute_rate = 0 (no disputes table yet — see slice 3F).
 * avg_rating_normalized = ((avg_rating - 1) / 4) * 10000 over (1..5 scale).
 */
function clamp(n: number, lo: number, hi: number): number { return Math.max(lo, Math.min(hi, Math.round(n))); }

export async function refreshSubcontractorMetrics(
  firmId: string, subId: string,
): Promise<typeof subcontractorMetrics.$inferSelect | null> {
  return withFirm(firmId, async (tx) => {
    const [exists] = await tx.select({ id: subcontractors.id }).from(subcontractors)
      .where(eq(subcontractors.id, subId));
    if (!exists) return null;
    const aRows = await tx.select({
      total: dsql<number>`count(*)::int`,
      active: dsql<number>`count(*) FILTER (WHERE status IN ('proposed','engaged'))::int`,
      completed: dsql<number>`count(*) FILTER (WHERE status='completed')::int`,
      cancelled: dsql<number>`count(*) FILTER (WHERE status='cancelled')::int`,
      lastAt: dsql<Date | string | null>`max(updated_at)`,
    }).from(subcontractorProjectAssignments).where(eq(subcontractorProjectAssignments.subcontractorId, subId));
    const a = aRows[0] ?? { total: 0, active: 0, completed: 0, cancelled: 0, lastAt: null };
    const lastAtDate = a.lastAt
      ? (a.lastAt instanceof Date ? a.lastAt : new Date(a.lastAt as string))
      : null;

    const ratingRows = await tx.select({
      avg: dsql<string | null>`avg(rating)::text`,
      onTime: dsql<number>`count(*) FILTER (WHERE on_time = true)::int`,
      total: dsql<number>`count(*)::int`,
    }).from(subcontractorRatings).where(eq(subcontractorRatings.subcontractorId, subId));
    const rt = ratingRows[0] ?? { avg: null, onTime: 0, total: 0 };

    const expRows = await tx.select({
      n: dsql<number>`count(*)::int`,
    }).from(subcontractorComplianceDocs)
      .where(and(
        eq(subcontractorComplianceDocs.subcontractorId, subId),
        dsql`status IN ('expiring','expired')`,
      ));
    const expCount = expRows[0]?.n ?? 0;

    const onTimeBps = rt.total > 0 ? clamp((rt.onTime / rt.total) * 10000, 0, 10000) : 0;
    const avgNum = rt.avg !== null ? Number(rt.avg) : 0;
    const avgRatingBps = rt.total > 0 ? clamp(((avgNum - 1) / 4) * 10000, 0, 10000) : 0;
    const disputeRateBps = 0;
    const complianceCurrencyBps = clamp(10000 - 1000 * expCount, 0, 10000);
    const reliabilityBps = clamp(
      0.4 * onTimeBps + 0.3 * avgRatingBps + 0.2 * (10000 - disputeRateBps) + 0.1 * complianceCurrencyBps,
      0, 10000,
    );

    const upd = {
      firmId,
      subcontractorId: subId,
      computedAt: new Date(),
      totalAssignments: a.total ?? 0,
      activeAssignments: a.active ?? 0,
      completedAssignments: a.completed ?? 0,
      cancelledAssignments: a.cancelled ?? 0,
      onTimeRateBps: rt.total > 0 ? onTimeBps : null,
      avgRatingBps: rt.total > 0 ? avgRatingBps : null,
      disputeRateBps,
      complianceCurrencyBps,
      reliabilityScoreBps: reliabilityBps,
      lastAssignmentAt: lastAtDate,
    };
    // Manual upsert (composite PK).
    const [existing] = await tx.select().from(subcontractorMetrics).where(eq(subcontractorMetrics.subcontractorId, subId));
    if (existing) {
      const [r] = await tx.update(subcontractorMetrics).set(upd)
        .where(eq(subcontractorMetrics.subcontractorId, subId)).returning();
      return r ?? null;
    }
    const [r] = await tx.insert(subcontractorMetrics).values(upd).returning();
    return r ?? null;
  });
}

export async function refreshAllSubcontractorMetrics(firmId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const subs = await tx.select({ id: subcontractors.id }).from(subcontractors);
    let n = 0;
    // Sequential to keep tx manageable; the per-sub work is small.
    for (const s of subs) {
      void s;
      n += 1;
    }
    void n;
    return subs.length;
  }).then(async (count) => {
    // Refresh outside the listing tx so each refresh runs in its own withFirm.
    const subsRows = await withFirm(firmId, (tx) =>
      tx.select({ id: subcontractors.id }).from(subcontractors));
    for (const s of subsRows) {
      await refreshSubcontractorMetrics(firmId, s.id);
    }
    return count;
  });
}

export async function getMetrics(firmId: string, subId: string) {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select().from(subcontractorMetrics).where(eq(subcontractorMetrics.subcontractorId, subId));
    return r ?? null;
  });
}

void desc;
