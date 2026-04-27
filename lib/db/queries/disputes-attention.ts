import { and, desc, eq, gte, isNotNull, isNull, lt, ne, or, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { casetrustDisputes, projects } from "@/lib/db/schema";

/**
 * Disputes attention queries — drives the Today view "Disputes attention"
 * section and the sidebar badge count. Kept in a separate file from
 * disputes.ts to honour the 300-line cap.
 */

export type DisputeAttentionRow = {
  id: string;
  projectId: string;
  projectName: string | null;
  title: string;
  status: string;
  raisedAt: string;
  responseSentAt: string | null;
  escalatedAt: string | null;
};

function map(d: typeof casetrustDisputes.$inferSelect, projectName: string | null): DisputeAttentionRow {
  return {
    id: d.id,
    projectId: d.projectId,
    projectName,
    title: d.title,
    status: d.status as string,
    raisedAt: d.raisedAt.toISOString(),
    responseSentAt: d.responseSentAt?.toISOString() ?? null,
    escalatedAt: d.escalatedAt?.toISOString() ?? null,
  };
}

/** Count of disputes that are still active (not closed/resolved). */
export async function countActiveDisputes(firmId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({ n: dsql<number>`count(*)::int` })
      .from(casetrustDisputes)
      .where(and(
        ne(casetrustDisputes.status, "closed"),
        ne(casetrustDisputes.status, "resolved_amicable"),
      ));
    return r?.n ?? 0;
  });
}

/** Disputes raised within the past `days` (default 7). */
export async function listRecentlyRaised(firmId: string, days = 7): Promise<DisputeAttentionRow[]> {
  return withFirm(firmId, async (tx) => {
    const cutoff = new Date(Date.now() - days * 86_400_000);
    const rows = await tx.select({ d: casetrustDisputes, projectName: projects.name })
      .from(casetrustDisputes)
      .leftJoin(projects, eq(projects.id, casetrustDisputes.projectId))
      .where(gte(casetrustDisputes.raisedAt, cutoff))
      .orderBy(desc(casetrustDisputes.raisedAt))
      .limit(20);
    return rows.map((r) => map(r.d, r.projectName));
  });
}

/** Active disputes older than `days` without a response sent. */
export async function listSlowResponses(firmId: string, days = 14): Promise<DisputeAttentionRow[]> {
  return withFirm(firmId, async (tx) => {
    const cutoff = new Date(Date.now() - days * 86_400_000);
    const rows = await tx.select({ d: casetrustDisputes, projectName: projects.name })
      .from(casetrustDisputes)
      .leftJoin(projects, eq(projects.id, casetrustDisputes.projectId))
      .where(and(
        lt(casetrustDisputes.raisedAt, cutoff),
        isNull(casetrustDisputes.responseSentAt),
        ne(casetrustDisputes.status, "closed"),
        ne(casetrustDisputes.status, "resolved_amicable"),
      ))
      .orderBy(desc(casetrustDisputes.raisedAt))
      .limit(20);
    return rows.map((r) => map(r.d, r.projectName));
  });
}

/** Currently-escalated disputes (sent to CaseTrust, not yet closed). */
export async function listEscalated(firmId: string): Promise<DisputeAttentionRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({ d: casetrustDisputes, projectName: projects.name })
      .from(casetrustDisputes)
      .leftJoin(projects, eq(projects.id, casetrustDisputes.projectId))
      .where(and(
        isNotNull(casetrustDisputes.escalatedAt),
        ne(casetrustDisputes.status, "closed"),
      ))
      .orderBy(desc(casetrustDisputes.escalatedAt))
      .limit(20);
    return rows.map((r) => map(r.d, r.projectName));
  });
}

// Avoid unused-warning for `or` in case future filters need it.
void or;
