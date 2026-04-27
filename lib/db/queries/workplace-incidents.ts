import { and, desc, eq, sql as dsql, isNull, lt } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  workplaceIncidents, incidentAttachments, projects,
  type IncidentSeverity, type IncidentStatus,
} from "@/lib/db/schema";

// Workplace incident queries (slice 3D.2-A). Atomic + auto MOM-required flag.

export type IncidentRow = {
  id: string;
  projectId: string;
  projectName: string | null;
  occurredAt: string;
  reportedAt: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  title: string;
  description: string;
  locationAtSite: string | null;
  injuredPartyName: string | null;
  injuredPartyRole: string | null;
  immediateActionTaken: string | null;
  rootCauseAnalysis: string | null;
  correctiveActions: string | null;
  momForm1aRequired: boolean;
  momForm1aSubmittedAt: string | null;
  momForm1aReference: string | null;
  closedAt: string | null;
};

function map(r: typeof workplaceIncidents.$inferSelect, projectName: string | null = null): IncidentRow {
  return {
    id: r.id, projectId: r.projectId, projectName,
    occurredAt: r.occurredAt.toISOString(),
    reportedAt: r.reportedAt.toISOString(),
    severity: r.severity as IncidentSeverity,
    status: r.status as IncidentStatus,
    title: r.title, description: r.description,
    locationAtSite: r.locationAtSite,
    injuredPartyName: r.injuredPartyName,
    injuredPartyRole: r.injuredPartyRole,
    immediateActionTaken: r.immediateActionTaken,
    rootCauseAnalysis: r.rootCauseAnalysis,
    correctiveActions: r.correctiveActions,
    momForm1aRequired: r.momForm1aRequired,
    momForm1aSubmittedAt: r.momForm1aSubmittedAt?.toISOString() ?? null,
    momForm1aReference: r.momForm1aReference,
    closedAt: r.closedAt?.toISOString() ?? null,
  };
}

export type IncidentFilters = {
  projectId?: string;
  severity?: IncidentSeverity;
  status?: IncidentStatus;
};

export async function listIncidents(firmId: string, filters: IncidentFilters = {}): Promise<IncidentRow[]> {
  return withFirm(firmId, async (tx) => {
    const where = [
      filters.projectId ? eq(workplaceIncidents.projectId, filters.projectId) : undefined,
      filters.severity ? eq(workplaceIncidents.severity, filters.severity) : undefined,
      filters.status ? eq(workplaceIncidents.status, filters.status) : undefined,
    ].filter(Boolean);
    const rows = await tx.select({ i: workplaceIncidents, projectName: projects.name })
      .from(workplaceIncidents)
      .leftJoin(projects, eq(projects.id, workplaceIncidents.projectId))
      .where(where.length ? and(...(where as [])) : undefined)
      .orderBy(desc(workplaceIncidents.occurredAt))
      .limit(200);
    return rows.map((r) => map(r.i, r.projectName));
  });
}

export async function getIncident(firmId: string, id: string): Promise<IncidentRow | null> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({ i: workplaceIncidents, projectName: projects.name })
      .from(workplaceIncidents)
      .leftJoin(projects, eq(projects.id, workplaceIncidents.projectId))
      .where(eq(workplaceIncidents.id, id));
    return r ? map(r.i, r.projectName) : null;
  });
}

export type ReportInput = {
  projectId: string;
  occurredAt?: Date;
  severity: IncidentSeverity;
  title: string;
  description: string;
  locationAtSite?: string | null;
  injuredPartyName?: string | null;
  injuredPartyRole?: string | null;
  injuredPartySubcontractorId?: string | null;
  immediateActionTaken?: string | null;
};

export async function reportIncident(
  firmId: string, input: ReportInput, actorUserId: string | null,
): Promise<{ ok: true; id: string; momRequired: boolean } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const momRequired = input.severity === "reportable" || input.severity === "major";
    const [row] = await tx.insert(workplaceIncidents).values({
      firmId,
      projectId: input.projectId,
      occurredAt: input.occurredAt ?? new Date(),
      reportedAt: new Date(),
      reportedByUserId: actorUserId,
      severity: input.severity,
      status: "reported",
      title: input.title,
      description: input.description,
      locationAtSite: input.locationAtSite ?? null,
      injuredPartyName: input.injuredPartyName ?? null,
      injuredPartyRole: input.injuredPartyRole ?? null,
      injuredPartySubcontractorId: input.injuredPartySubcontractorId ?? null,
      immediateActionTaken: input.immediateActionTaken ?? null,
      momForm1aRequired: momRequired,
    }).returning({ id: workplaceIncidents.id });
    if (!row) return { ok: false as const, error: "insert_failed" };
    return { ok: true as const, id: row.id, momRequired };
  });
}

export async function updateStatus(
  firmId: string, id: string, newStatus: IncidentStatus, actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(workplaceIncidents).where(eq(workplaceIncidents.id, id));
    if (!row) return { ok: false as const, error: "not_found" };
    await tx.update(workplaceIncidents).set({
      status: newStatus, updatedAt: new Date(),
    }).where(eq(workplaceIncidents.id, id));
    void actorUserId;
    return { ok: true as const };
  });
}

export async function markMOMSubmitted(
  firmId: string, id: string, reference: string, actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!reference) return { ok: false as const, error: "reference_required" };
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(workplaceIncidents).where(eq(workplaceIncidents.id, id));
    if (!row) return { ok: false as const, error: "not_found" };
    if (!row.momForm1aRequired) return { ok: false as const, error: "mom_not_required" };
    await tx.update(workplaceIncidents).set({
      momForm1aSubmittedAt: new Date(),
      momForm1aReference: reference,
      status: "mom_submitted",
      updatedAt: new Date(),
    }).where(eq(workplaceIncidents.id, id));
    void actorUserId;
    return { ok: true as const };
  });
}

export async function closeIncident(
  firmId: string, id: string, rca: string, correctiveActions: string,
  actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!rca || rca.trim().length < 3) return { ok: false as const, error: "rca_required" };
  if (!correctiveActions || correctiveActions.trim().length < 3) {
    return { ok: false as const, error: "corrective_actions_required" };
  }
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(workplaceIncidents).where(eq(workplaceIncidents.id, id));
    if (!row) return { ok: false as const, error: "not_found" };
    await tx.update(workplaceIncidents).set({
      status: "closed",
      rootCauseAnalysis: rca,
      correctiveActions,
      closedAt: new Date(),
      closedByUserId: actorUserId,
      updatedAt: new Date(),
    }).where(eq(workplaceIncidents.id, id));
    return { ok: true as const };
  });
}

export async function listOverdueMOM(firmId: string): Promise<IncidentRow[]> {
  return withFirm(firmId, async (tx) => {
    const cutoff = new Date(Date.now() - 7 * 86_400_000);
    const rows = await tx.select({ i: workplaceIncidents, projectName: projects.name })
      .from(workplaceIncidents)
      .leftJoin(projects, eq(projects.id, workplaceIncidents.projectId))
      .where(and(
        eq(workplaceIncidents.momForm1aRequired, true),
        isNull(workplaceIncidents.momForm1aSubmittedAt),
        lt(workplaceIncidents.occurredAt, cutoff),
      ))
      .orderBy(desc(workplaceIncidents.occurredAt));
    return rows.map((r) => map(r.i, r.projectName));
  });
}

export async function attachDocument(
  firmId: string, incidentId: string, documentId: string,
  actorUserId: string | null, caption?: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    // Pre-check via separate SELECT so duplicates don't poison the tx.
    const existing = await tx.select().from(incidentAttachments)
      .where(and(
        eq(incidentAttachments.incidentId, incidentId),
        eq(incidentAttachments.documentId, documentId),
      ));
    if (existing.length > 0) return { ok: false as const, error: "already_attached" };
    await tx.insert(incidentAttachments).values({
      firmId, incidentId, documentId,
      attachedByUserId: actorUserId, caption: caption ?? null,
    });
    return { ok: true as const };
  });
}

export async function listAttachments(firmId: string, incidentId: string) {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select().from(incidentAttachments)
      .where(eq(incidentAttachments.incidentId, incidentId));
    return rows.map((r) => ({
      documentId: r.documentId,
      attachedAt: r.attachedAt.toISOString(),
      attachedByUserId: r.attachedByUserId,
      caption: r.caption,
    }));
  });
}

export async function countByStatus(firmId: string): Promise<Record<string, number>> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({
      status: workplaceIncidents.status,
      n: dsql<number>`count(*)::int`,
    }).from(workplaceIncidents).groupBy(workplaceIncidents.status);
    const out: Record<string, number> = {};
    for (const r of rows) out[r.status as string] = r.n;
    return out;
  });
}
