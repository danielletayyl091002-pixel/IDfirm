import { and, eq, gte, inArray, lte, ne, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  subcontractorProjectAssignments, subcontractors, projects,
} from "@/lib/db/schema";
import type { AssignmentRow } from "./subcontractor-assignments";

function rowOf(
  r: typeof subcontractorProjectAssignments.$inferSelect,
  subName: string | null = null,
  projName: string | null = null,
): AssignmentRow {
  return {
    id: r.id,
    subcontractorId: r.subcontractorId,
    subcontractorName: subName,
    projectId: r.projectId,
    projectName: projName,
    trade: r.trade as AssignmentRow["trade"],
    status: r.status,
    scopeSummary: r.scopeSummary,
    startDate: r.startDate,
    endDate: r.endDate,
    agreedRateCents: r.agreedRateCents,
    agreedUnit: r.agreedUnit,
    rateCardId: r.rateCardId,
    proposedByUserId: r.proposedByUserId,
    approvedByUserId: r.approvedByUserId,
    approvedAt: r.approvedAt?.toISOString() ?? null,
    completedAt: r.completedAt?.toISOString() ?? null,
    cancelledAt: r.cancelledAt?.toISOString() ?? null,
    cancellationReason: r.cancellationReason,
    notes: r.notes,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

/**
 * Schedule conflicts: any other (proposed|engaged) assignment for the same
 * sub whose date range overlaps the given window.
 */
export async function detectScheduleConflicts(
  firmId: string, subId: string, fromDate: string, toDate: string,
  excludeAssignmentId?: string,
): Promise<AssignmentRow[]> {
  return withFirm(firmId, async (tx) => {
    const where = [
      eq(subcontractorProjectAssignments.subcontractorId, subId),
      inArray(subcontractorProjectAssignments.status, ["proposed", "engaged"] as const),
      lte(subcontractorProjectAssignments.startDate, toDate),
      gte(subcontractorProjectAssignments.endDate, fromDate),
    ];
    if (excludeAssignmentId) where.push(ne(subcontractorProjectAssignments.id, excludeAssignmentId));
    const rows = await tx.select({
      a: subcontractorProjectAssignments,
      projName: projects.name,
    }).from(subcontractorProjectAssignments)
      .leftJoin(projects, eq(projects.id, subcontractorProjectAssignments.projectId))
      .where(and(...where));
    return rows.map((r) => rowOf(r.a, null, r.projName));
  });
}

/**
 * Projects that have advanced past the briefing phase but have no active
 * subcontractor assignments. Used for the "today" attention list.
 * If userId provided, restricts to projects owned by that user.
 */
export async function listProjectsRequiringSubs(
  firmId: string, userId?: string,
): Promise<Array<{ projectId: string; projectName: string; currentPhase: string }>> {
  return withFirm(firmId, async (tx) => {
    const executionPhases = [
      "demolition","carpentry","tiling_flooring","plumbing","electrical",
      "painting","finishing","installation",
    ] as const;
    const where = [
      dsql`${projects.currentPhase} = ANY(ARRAY[${dsql.join(executionPhases.map((p) => dsql`${p}`), dsql`, `)}]::project_phase[])`,
      eq(projects.status, "active"),
    ];
    if (userId) where.push(eq(projects.ownerUserId, userId));
    const ps = await tx.select({
      id: projects.id, name: projects.name, phase: projects.currentPhase,
    }).from(projects).where(and(...(where as [])));
    if (ps.length === 0) return [];
    const ids = ps.map((p) => p.id);
    const assigned = await tx.select({
      pid: subcontractorProjectAssignments.projectId,
    }).from(subcontractorProjectAssignments)
      .where(and(
        inArray(subcontractorProjectAssignments.projectId, ids),
        inArray(subcontractorProjectAssignments.status, ["proposed", "engaged"] as const),
      ));
    const assignedSet = new Set(assigned.map((a) => a.pid));
    return ps.filter((p) => !assignedSet.has(p.id))
      .map((p) => ({ projectId: p.id, projectName: p.name, currentPhase: p.phase }));
  });
}

/**
 * Cross-firm double-booking detector — finds (subId, [conflictingAssignmentIds])
 * tuples where a sub has overlapping engaged/proposed assignments.
 */
export async function listDoubleBookingConflicts(
  firmId: string,
): Promise<Array<{ subId: string; subName: string; conflicts: AssignmentRow[] }>> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({
      a: subcontractorProjectAssignments,
      subName: subcontractors.name,
      projName: projects.name,
    }).from(subcontractorProjectAssignments)
      .leftJoin(subcontractors, eq(subcontractors.id, subcontractorProjectAssignments.subcontractorId))
      .leftJoin(projects, eq(projects.id, subcontractorProjectAssignments.projectId))
      .where(and(
        inArray(subcontractorProjectAssignments.status, ["proposed", "engaged"] as const),
        dsql`${subcontractorProjectAssignments.startDate} IS NOT NULL`,
        dsql`${subcontractorProjectAssignments.endDate} IS NOT NULL`,
      ));
    const bySub = new Map<string, Array<{ a: typeof rows[number]["a"]; name: string | null; proj: string | null }>>();
    for (const r of rows) {
      const list = bySub.get(r.a.subcontractorId) ?? [];
      list.push({ a: r.a, name: r.subName, proj: r.projName });
      bySub.set(r.a.subcontractorId, list);
    }
    const out: Array<{ subId: string; subName: string; conflicts: AssignmentRow[] }> = [];
    for (const [subId, list] of bySub.entries()) {
      const conflicting = new Set<string>();
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i]!.a, b = list[j]!.a;
          if (a.startDate! <= b.endDate! && b.startDate! <= a.endDate!) {
            conflicting.add(a.id);
            conflicting.add(b.id);
          }
        }
      }
      if (conflicting.size > 0) {
        const items = list.filter((x) => conflicting.has(x.a.id))
          .map((x) => rowOf(x.a, x.name, x.proj));
        out.push({ subId, subName: list[0]!.name ?? "Subcontractor", conflicts: items });
      }
    }
    return out;
  });
}
