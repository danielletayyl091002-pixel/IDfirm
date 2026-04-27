import { and, desc, eq, or } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  events,
  subcontractorProjectAssignments,
  subcontractors,
  projects,
  type Trade, type SubcontractorEngagementStatus,
} from "@/lib/db/schema";
import { markBookedFromAssignment } from "./subcontractor-availability";

export type AssignmentRow = {
  id: string;
  subcontractorId: string;
  subcontractorName: string | null;
  projectId: string;
  projectName: string | null;
  trade: Trade;
  status: SubcontractorEngagementStatus;
  scopeSummary: string | null;
  startDate: string | null;
  endDate: string | null;
  agreedRateCents: number | null;
  agreedUnit: string | null;
  rateCardId: string | null;
  proposedByUserId: string | null;
  approvedByUserId: string | null;
  approvedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

function toRow(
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
    trade: r.trade as Trade,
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

export async function listAssignments(
  firmId: string,
  filters: { subcontractorId?: string; projectId?: string; status?: SubcontractorEngagementStatus } = {},
): Promise<AssignmentRow[]> {
  return withFirm(firmId, async (tx) => {
    const where = [
      filters.subcontractorId ? eq(subcontractorProjectAssignments.subcontractorId, filters.subcontractorId) : undefined,
      filters.projectId ? eq(subcontractorProjectAssignments.projectId, filters.projectId) : undefined,
      filters.status ? eq(subcontractorProjectAssignments.status, filters.status) : undefined,
    ].filter(Boolean);
    const rows = await tx.select({
      a: subcontractorProjectAssignments,
      subName: subcontractors.name,
      projName: projects.name,
    }).from(subcontractorProjectAssignments)
      .leftJoin(subcontractors, eq(subcontractors.id, subcontractorProjectAssignments.subcontractorId))
      .leftJoin(projects, eq(projects.id, subcontractorProjectAssignments.projectId))
      .where(where.length ? and(...(where as [])) : undefined)
      .orderBy(desc(subcontractorProjectAssignments.updatedAt))
      .limit(200);
    return rows.map((r) => toRow(r.a, r.subName, r.projName));
  });
}

export type ProposeInput = {
  subcontractorId: string;
  projectId: string;
  trade: Trade;
  scopeSummary?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  agreedRateCents?: number | null;
  agreedUnit?: string | null;
  rateCardId?: string | null;
  notes?: string | null;
};

export async function proposeAssignment(
  firmId: string, input: ProposeInput, actorUserId: string | null,
): Promise<AssignmentRow> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.insert(subcontractorProjectAssignments).values({
      firmId,
      subcontractorId: input.subcontractorId,
      projectId: input.projectId,
      trade: input.trade,
      status: "proposed",
      scopeSummary: input.scopeSummary ?? null,
      startDate: input.startDate ?? null,
      endDate: input.endDate ?? null,
      agreedRateCents: input.agreedRateCents ?? null,
      agreedUnit: input.agreedUnit ?? null,
      rateCardId: input.rateCardId ?? null,
      proposedByUserId: actorUserId,
      notes: input.notes ?? null,
    }).returning();
    await tx.insert(events).values({
      firmId, name: "subcontractor.proposed", subjectType: "subcontractor",
      subjectId: input.subcontractorId, actorUserId,
      payload: { assignmentId: r!.id, projectId: input.projectId, trade: input.trade },
    });
    return toRow(r!);
  });
}

export async function approveAssignment(
  firmId: string, assignmentId: string, actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [a] = await tx.select().from(subcontractorProjectAssignments)
      .where(eq(subcontractorProjectAssignments.id, assignmentId));
    if (!a) return { ok: false as const, error: "not_found" };
    if (a.status !== "proposed") return { ok: false as const, error: `not_proposed:${a.status}` };
    await tx.update(subcontractorProjectAssignments).set({
      status: "engaged",
      approvedByUserId: actorUserId,
      approvedAt: new Date(),
      updatedAt: new Date(),
    }).where(eq(subcontractorProjectAssignments.id, assignmentId));
    await tx.insert(events).values({
      firmId, name: "subcontractor.engaged", subjectType: "subcontractor",
      subjectId: a.subcontractorId, actorUserId, payload: { assignmentId },
    });
    return { ok: true as const };
  }).then(async (res) => {
    if (res.ok) {
      // Outside-tx booking is fine; markBookedFromAssignment is idempotent.
      await markBookedFromAssignment(firmId, assignmentId, actorUserId);
    }
    return res;
  });
}

export async function completeAssignment(
  firmId: string, assignmentId: string, actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [a] = await tx.select().from(subcontractorProjectAssignments)
      .where(eq(subcontractorProjectAssignments.id, assignmentId));
    if (!a) return { ok: false as const, error: "not_found" };
    if (a.status !== "engaged") return { ok: false as const, error: `not_engaged:${a.status}` };
    await tx.update(subcontractorProjectAssignments).set({
      status: "completed", completedAt: new Date(), updatedAt: new Date(),
    }).where(eq(subcontractorProjectAssignments.id, assignmentId));
    await tx.insert(events).values({
      firmId, name: "subcontractor.completed", subjectType: "subcontractor",
      subjectId: a.subcontractorId, actorUserId, payload: { assignmentId },
    });
    return { ok: true as const };
  });
}

export async function cancelAssignment(
  firmId: string, assignmentId: string, reason: string, actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!reason || !reason.trim()) return { ok: false, error: "reason_required" };
  return withFirm(firmId, async (tx) => {
    const [a] = await tx.select().from(subcontractorProjectAssignments)
      .where(eq(subcontractorProjectAssignments.id, assignmentId));
    if (!a) return { ok: false as const, error: "not_found" };
    if (a.status === "completed" || a.status === "cancelled") {
      return { ok: false as const, error: `terminal:${a.status}` };
    }
    await tx.update(subcontractorProjectAssignments).set({
      status: "cancelled",
      cancelledAt: new Date(),
      cancellationReason: reason.slice(0, 2000),
      updatedAt: new Date(),
    }).where(eq(subcontractorProjectAssignments.id, assignmentId));
    await tx.insert(events).values({
      firmId, name: "subcontractor.cancelled", subjectType: "subcontractor",
      subjectId: a.subcontractorId, actorUserId, payload: { assignmentId, reason: reason.slice(0, 500) },
    });
    return { ok: true as const };
  });
}

// Conflict-detection + project-scoped helpers live in `subcontractor-conflicts.ts`
// — re-exported here so callers can import either module.
export {
  detectScheduleConflicts, listProjectsRequiringSubs, listDoubleBookingConflicts,
} from "./subcontractor-conflicts";

void or;
