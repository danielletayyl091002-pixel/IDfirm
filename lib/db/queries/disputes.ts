import { and, desc, eq, ilike, isNotNull, isNull, or, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  casetrustDisputes, disputeEvents, projects,
  type DisputeStatus, type DisputeCategory, type UserRole,
} from "@/lib/db/schema";

// Atomic + event-sourced queries for CaseTrust disputes (slice 3D.2-A).
export type DisputeRow = {
  id: string;
  projectId: string;
  projectName: string | null;
  clientId: string;
  category: DisputeCategory;
  status: DisputeStatus;
  title: string;
  description: string;
  raisedAt: string;
  raisedByUserId: string | null;
  raisedByParty: string;
  assignedToUserId: string | null;
  responseDraft: string | null;
  responseSentAt: string | null;
  responseSentByUserId: string | null;
  resolutionSummary: string | null;
  resolvedAt: string | null;
  escalatedAt: string | null;
  escalationReference: string | null;
  closedAt: string | null;
  amountInDisputeCents: number | null;
};

function map(r: typeof casetrustDisputes.$inferSelect, projectName: string | null = null): DisputeRow {
  return {
    id: r.id, projectId: r.projectId, projectName, clientId: r.clientId,
    category: r.category as DisputeCategory, status: r.status as DisputeStatus,
    title: r.title, description: r.description,
    raisedAt: r.raisedAt.toISOString(),
    raisedByUserId: r.raisedByUserId, raisedByParty: r.raisedByParty,
    assignedToUserId: r.assignedToUserId,
    responseDraft: r.responseDraft,
    responseSentAt: r.responseSentAt?.toISOString() ?? null,
    responseSentByUserId: r.responseSentByUserId,
    resolutionSummary: r.resolutionSummary,
    resolvedAt: r.resolvedAt?.toISOString() ?? null,
    escalatedAt: r.escalatedAt?.toISOString() ?? null,
    escalationReference: r.escalationReference,
    closedAt: r.closedAt?.toISOString() ?? null,
    amountInDisputeCents: r.amountInDisputeCents,
  };
}

export type DisputeFilters = {
  status?: DisputeStatus;
  projectId?: string;
  category?: DisputeCategory;
  /** Match disputes whose linked project name contains the search term. */
  projectSearch?: string;
  /** Restrict to disputes that have ever been escalated to CaseTrust. */
  escalated?: boolean;
  /** Role-aware visibility: non-privileged users see only disputes on
   *  projects they own / are assigned to. */
  viewer?: { id: string; role: UserRole };
};

const VALID_TRANSITIONS: Record<DisputeStatus, DisputeStatus[]> = {
  raised: ["under_review", "response_drafted", "escalated_to_casetrust", "closed"],
  under_review: ["response_drafted", "resolved_amicable", "escalated_to_casetrust", "closed"],
  response_drafted: ["under_review", "resolved_amicable", "escalated_to_casetrust", "closed"],
  resolved_amicable: ["closed"],
  escalated_to_casetrust: ["closed", "resolved_amicable"],
  closed: [],
};

export function canTransition(from: DisputeStatus, to: DisputeStatus): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

function viewerProjectFilter(viewer: { id: string; role: UserRole } | undefined) {
  if (!viewer) return undefined;
  const r = viewer.role;
  if (r === "owner" || r === "senior_designer" || r === "admin") return undefined;
  if (r === "site_supervisor") return eq(projects.siteSupervisorUserId, viewer.id);
  if (r === "contractor_external") {
    return dsql`${viewer.id}::uuid = ANY(${projects.projectAccessList})`;
  }
  return or(
    eq(projects.ownerUserId, viewer.id),
    dsql`${viewer.id}::uuid = ANY(${projects.assignedDesignerUserIds})`,
    dsql`${viewer.id}::uuid = ANY(${projects.projectAccessList})`,
  );
}

export async function listDisputes(firmId: string, filters: DisputeFilters = {}): Promise<DisputeRow[]> {
  return withFirm(firmId, async (tx) => {
    const where = [
      filters.status ? eq(casetrustDisputes.status, filters.status) : undefined,
      filters.projectId ? eq(casetrustDisputes.projectId, filters.projectId) : undefined,
      filters.category ? eq(casetrustDisputes.category, filters.category) : undefined,
      filters.projectSearch ? ilike(projects.name, `%${filters.projectSearch}%`) : undefined,
      filters.escalated === true ? isNotNull(casetrustDisputes.escalatedAt) : undefined,
      filters.escalated === false ? isNull(casetrustDisputes.escalatedAt) : undefined,
      viewerProjectFilter(filters.viewer),
    ].filter(Boolean);
    const rows = await tx.select({ d: casetrustDisputes, projectName: projects.name })
      .from(casetrustDisputes)
      .leftJoin(projects, eq(projects.id, casetrustDisputes.projectId))
      .where(where.length ? and(...(where as [])) : undefined)
      .orderBy(desc(casetrustDisputes.raisedAt)).limit(200);
    return rows.map((r) => map(r.d, r.projectName));
  });
}

export async function getDispute(firmId: string, id: string): Promise<DisputeRow | null> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({ d: casetrustDisputes, projectName: projects.name })
      .from(casetrustDisputes)
      .leftJoin(projects, eq(projects.id, casetrustDisputes.projectId))
      .where(eq(casetrustDisputes.id, id));
    return r ? map(r.d, r.projectName) : null;
  });
}

export async function listEvents(firmId: string, disputeId: string) {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select().from(disputeEvents)
      .where(eq(disputeEvents.disputeId, disputeId))
      .orderBy(desc(disputeEvents.occurredAt))
      .limit(200);
    return rows.map((e) => ({
      id: e.id,
      eventType: e.eventType,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      payload: e.payload as Record<string, unknown>,
      actorUserId: e.actorUserId,
      occurredAt: e.occurredAt.toISOString(),
    }));
  });
}

export type RaiseInput = {
  projectId: string;
  clientId: string;
  category: DisputeCategory;
  title: string;
  description: string;
  raisedByParty?: "firm" | "client";
  amountInDisputeCents?: number | null;
};

export async function raiseDispute(
  firmId: string, input: RaiseInput, actorUserId: string | null,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.insert(casetrustDisputes).values({
      firmId,
      projectId: input.projectId,
      clientId: input.clientId,
      category: input.category,
      title: input.title,
      description: input.description,
      status: "raised",
      raisedByUserId: actorUserId,
      raisedByParty: input.raisedByParty ?? "firm",
      amountInDisputeCents: input.amountInDisputeCents ?? null,
    }).returning({ id: casetrustDisputes.id });
    if (!row) return { ok: false as const, error: "insert_failed" };
    await tx.insert(disputeEvents).values({
      firmId, disputeId: row.id, eventType: "dispute.raised",
      toStatus: "raised", actorUserId,
      payload: { category: input.category, title: input.title },
    });
    return { ok: true as const, id: row.id };
  });
}

export async function updateStatus(
  firmId: string, id: string, newStatus: DisputeStatus,
  actorUserId: string | null, payload: Record<string, unknown> = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(casetrustDisputes).where(eq(casetrustDisputes.id, id));
    if (!row) return { ok: false as const, error: "not_found" };
    const fromStatus = row.status as DisputeStatus;
    if (!canTransition(fromStatus, newStatus)) {
      return { ok: false as const, error: `invalid_transition:${fromStatus}->${newStatus}` };
    }
    const patch: Partial<typeof casetrustDisputes.$inferInsert> = {
      status: newStatus, updatedAt: new Date(),
    };
    if (newStatus === "resolved_amicable") patch.resolvedAt = new Date();
    await tx.update(casetrustDisputes).set(patch).where(eq(casetrustDisputes.id, id));
    await tx.insert(disputeEvents).values({
      firmId, disputeId: id, eventType: "dispute.status_changed",
      fromStatus, toStatus: newStatus, actorUserId, payload,
    });
    return { ok: true as const };
  });
}

export async function assignDispute(
  firmId: string, id: string, assigneeId: string | null, actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(casetrustDisputes).where(eq(casetrustDisputes.id, id));
    if (!row) return { ok: false as const, error: "not_found" };
    await tx.update(casetrustDisputes).set({
      assignedToUserId: assigneeId, updatedAt: new Date(),
    }).where(eq(casetrustDisputes.id, id));
    await tx.insert(disputeEvents).values({
      firmId, disputeId: id, eventType: "dispute.assigned",
      actorUserId, payload: { assigneeId },
    });
    return { ok: true as const };
  });
}

export async function draftResponse(
  firmId: string, id: string, draft: string, actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(casetrustDisputes).where(eq(casetrustDisputes.id, id));
    if (!row) return { ok: false as const, error: "not_found" };
    const fromStatus = row.status as DisputeStatus;
    const newStatus: DisputeStatus = "response_drafted";
    if (fromStatus !== "response_drafted" && !canTransition(fromStatus, newStatus)) {
      return { ok: false as const, error: `invalid_transition:${fromStatus}->${newStatus}` };
    }
    await tx.update(casetrustDisputes).set({
      responseDraft: draft, status: newStatus, updatedAt: new Date(),
    }).where(eq(casetrustDisputes.id, id));
    await tx.insert(disputeEvents).values({
      firmId, disputeId: id, eventType: "dispute.response_drafted",
      fromStatus, toStatus: newStatus, actorUserId,
      payload: { length: draft.length },
    });
    return { ok: true as const };
  });
}

export async function sendResponse(
  firmId: string, id: string, actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(casetrustDisputes).where(eq(casetrustDisputes.id, id));
    if (!row) return { ok: false as const, error: "not_found" };
    if (!row.responseDraft) return { ok: false as const, error: "no_draft" };
    await tx.update(casetrustDisputes).set({
      responseSentAt: new Date(),
      responseSentByUserId: actorUserId,
      updatedAt: new Date(),
    }).where(eq(casetrustDisputes.id, id));
    await tx.insert(disputeEvents).values({
      firmId, disputeId: id, eventType: "dispute.response_sent",
      actorUserId, payload: {},
    });
    return { ok: true as const };
  });
}

export async function escalateDispute(
  firmId: string, id: string, escalationReference: string | null,
  actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(casetrustDisputes).where(eq(casetrustDisputes.id, id));
    if (!row) return { ok: false as const, error: "not_found" };
    const fromStatus = row.status as DisputeStatus;
    const newStatus: DisputeStatus = "escalated_to_casetrust";
    if (!canTransition(fromStatus, newStatus)) {
      return { ok: false as const, error: `invalid_transition:${fromStatus}->${newStatus}` };
    }
    await tx.update(casetrustDisputes).set({
      status: newStatus,
      escalatedAt: new Date(),
      escalationReference,
      updatedAt: new Date(),
    }).where(eq(casetrustDisputes.id, id));
    await tx.insert(disputeEvents).values({
      firmId, disputeId: id, eventType: "dispute.escalated",
      fromStatus, toStatus: newStatus, actorUserId,
      payload: { escalationReference },
    });
    return { ok: true as const };
  });
}

export async function closeDispute(
  firmId: string, id: string, resolutionSummary: string,
  actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!resolutionSummary || resolutionSummary.trim().length < 5) {
    return { ok: false as const, error: "resolution_summary_required" };
  }
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(casetrustDisputes).where(eq(casetrustDisputes.id, id));
    if (!row) return { ok: false as const, error: "not_found" };
    const fromStatus = row.status as DisputeStatus;
    const newStatus: DisputeStatus = "closed";
    if (!canTransition(fromStatus, newStatus)) {
      return { ok: false as const, error: `invalid_transition:${fromStatus}->${newStatus}` };
    }
    await tx.update(casetrustDisputes).set({
      status: newStatus, closedAt: new Date(),
      resolutionSummary, updatedAt: new Date(),
    }).where(eq(casetrustDisputes.id, id));
    await tx.insert(disputeEvents).values({
      firmId, disputeId: id, eventType: "dispute.closed",
      fromStatus, toStatus: newStatus, actorUserId,
      payload: { resolutionSummary },
    });
    return { ok: true as const };
  });
}

export async function countByStatus(firmId: string): Promise<Record<string, number>> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({
      status: casetrustDisputes.status, n: dsql<number>`count(*)::int`,
    }).from(casetrustDisputes).groupBy(casetrustDisputes.status);
    return Object.fromEntries(rows.map((r) => [r.status, r.n]));
  });
}
