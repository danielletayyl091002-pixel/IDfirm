import { and, desc, eq, isNull, lt, ne, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { workplaceIncidents, projects } from "@/lib/db/schema";

/**
 * Workplace incident attention queries — drives the Today view "Safety
 * attention" section and the safety sidebar badge.
 */

export type IncidentAttentionRow = {
  id: string;
  projectId: string;
  projectName: string | null;
  title: string;
  severity: string;
  status: string;
  occurredAt: string;
  momForm1aRequired: boolean;
  momForm1aSubmittedAt: string | null;
};

function map(i: typeof workplaceIncidents.$inferSelect, projectName: string | null): IncidentAttentionRow {
  return {
    id: i.id,
    projectId: i.projectId,
    projectName,
    title: i.title,
    severity: i.severity as string,
    status: i.status as string,
    occurredAt: i.occurredAt.toISOString(),
    momForm1aRequired: i.momForm1aRequired,
    momForm1aSubmittedAt: i.momForm1aSubmittedAt?.toISOString() ?? null,
  };
}

/** Reportable/major incidents requiring MOM Form 1A but not yet submitted. */
export async function listMOMPending(firmId: string): Promise<IncidentAttentionRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({ i: workplaceIncidents, projectName: projects.name })
      .from(workplaceIncidents)
      .leftJoin(projects, eq(projects.id, workplaceIncidents.projectId))
      .where(and(
        eq(workplaceIncidents.momForm1aRequired, true),
        isNull(workplaceIncidents.momForm1aSubmittedAt),
      ))
      .orderBy(desc(workplaceIncidents.occurredAt))
      .limit(20);
    return rows.map((r) => map(r.i, r.projectName));
  });
}

/** Open incidents (not closed) older than `days`. */
export async function listOpenOlderThan(firmId: string, days = 7): Promise<IncidentAttentionRow[]> {
  return withFirm(firmId, async (tx) => {
    const cutoff = new Date(Date.now() - days * 86_400_000);
    const rows = await tx.select({ i: workplaceIncidents, projectName: projects.name })
      .from(workplaceIncidents)
      .leftJoin(projects, eq(projects.id, workplaceIncidents.projectId))
      .where(and(
        lt(workplaceIncidents.occurredAt, cutoff),
        ne(workplaceIncidents.status, "closed"),
      ))
      .orderBy(desc(workplaceIncidents.occurredAt))
      .limit(20);
    return rows.map((r) => map(r.i, r.projectName));
  });
}

/** Combined attention count for the safety sidebar badge. */
export async function countSafetyAttention(firmId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    // postgres.js cannot bind a Date through a dsql template — pass ISO
    // string and cast in SQL.
    const cutoffIso = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const [r] = await tx.select({ n: dsql<number>`count(*)::int` })
      .from(workplaceIncidents)
      .where(
        and(
          ne(workplaceIncidents.status, "closed"),
          // either MOM-pending OR older than 7 days (use OR via dsql for portability)
          dsql`(${workplaceIncidents.momForm1aRequired} = true AND ${workplaceIncidents.momForm1aSubmittedAt} IS NULL)
               OR ${workplaceIncidents.occurredAt} < ${cutoffIso}::timestamptz`,
        ),
      );
    return r?.n ?? 0;
  });
}
