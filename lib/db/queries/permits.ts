import { and, asc, desc, eq, ilike, inArray, lte, gte, sql as dsql, or } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  permits, permitEvents,
  projects,
  type PermitStatus, type PermitType,
} from "@/lib/db/schema";
import { canTransitionTo, PERMIT_BLOCKING_STATUSES } from "@/lib/permits/transitions";

export { attachFormTemplate, updateFormField, listAvailableTemplates } from "./permits-forms";
export { detectAndCreatePermits } from "./permits-detect";

// Permits query layer. Mutations go through withFirm + emit permit_events.

export type PermitRow = {
  id: string;
  projectId: string;
  projectName: string | null;
  permitType: PermitType;
  status: PermitStatus;
  rationale: string | null;
  triggeringScopeItems: string[];
  leadTimeDays: number | null;
  formTemplateId: string | null;
  formData: { values: Record<string, string | number | null>; autofilled: Record<string, true> };
  submittedAt: string | null;
  submittedByUserId: string | null;
  submissionReference: string | null;
  decidedAt: string | null;
  expiryDate: string | null;
  decisionNotes: string | null;
  conditions: string | null;
  createdAt: string;
  updatedAt: string;
};

function mapRow(r: typeof permits.$inferSelect, projectName: string | null = null): PermitRow {
  const fd = (r.formData ?? { values: {}, autofilled: {} }) as PermitRow["formData"];
  return {
    id: r.id,
    projectId: r.projectId,
    projectName,
    permitType: r.permitType as PermitType,
    status: r.status as PermitStatus,
    rationale: r.rationale,
    triggeringScopeItems: (r.triggeringScopeItems as string[]) ?? [],
    leadTimeDays: r.leadTimeDays,
    formTemplateId: r.formTemplateId,
    formData: { values: fd.values ?? {}, autofilled: fd.autofilled ?? {} },
    submittedAt: r.submittedAt?.toISOString() ?? null,
    submittedByUserId: r.submittedByUserId,
    submissionReference: r.submissionReference,
    decidedAt: r.decidedAt?.toISOString() ?? null,
    expiryDate: r.expiryDate ?? null,
    decisionNotes: r.decisionNotes,
    conditions: r.conditions,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export type PermitListFilters = {
  status?: PermitStatus;
  permitType?: PermitType;
  expiringWithinDays?: number;
  search?: string;
  projectId?: string;
};

export async function listPermits(firmId: string, filters: PermitListFilters = {}): Promise<PermitRow[]> {
  return withFirm(firmId, async (tx) => {
    const today = new Date().toISOString().slice(0, 10);
    const expWindow = filters.expiringWithinDays
      ? new Date(Date.now() + filters.expiringWithinDays * 86_400_000).toISOString().slice(0, 10)
      : null;

    const where = [
      filters.status ? eq(permits.status, filters.status) : undefined,
      filters.permitType ? eq(permits.permitType, filters.permitType) : undefined,
      filters.projectId ? eq(permits.projectId, filters.projectId) : undefined,
      expWindow
        ? and(gte(permits.expiryDate, today), lte(permits.expiryDate, expWindow))
        : undefined,
      filters.search
        ? or(
            ilike(permits.rationale, `%${filters.search}%`),
            ilike(projects.name, `%${filters.search}%`),
            ilike(permits.submissionReference, `%${filters.search}%`),
          )
        : undefined,
    ].filter(Boolean);

    const rows = await tx.select({ permit: permits, projectName: projects.name })
      .from(permits)
      .leftJoin(projects, eq(projects.id, permits.projectId))
      .where(where.length ? and(...(where as [])) : undefined)
      .orderBy(desc(permits.updatedAt))
      .limit(200);
    return rows.map((r) => mapRow(r.permit, r.projectName));
  });
}

export async function listPermitsForProject(firmId: string, projectId: string): Promise<PermitRow[]> {
  return listPermits(firmId, { projectId });
}

export async function getPermit(firmId: string, permitId: string): Promise<PermitRow | null> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({ permit: permits, projectName: projects.name })
      .from(permits)
      .leftJoin(projects, eq(projects.id, permits.projectId))
      .where(eq(permits.id, permitId));
    return r ? mapRow(r.permit, r.projectName) : null;
  });
}

export async function listPermitEvents(firmId: string, permitId: string) {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select().from(permitEvents)
      .where(eq(permitEvents.permitId, permitId))
      .orderBy(desc(permitEvents.occurredAt))
      .limit(100);
    return rows.map((e) => ({
      id: e.id,
      eventType: e.eventType,
      actorUserId: e.actorUserId,
      payload: e.payload as Record<string, unknown>,
      occurredAt: e.occurredAt.toISOString(),
    }));
  });
}

export async function updatePermitStatus(
  firmId: string,
  permitId: string,
  newStatus: PermitStatus,
  actorUserId: string | null,
  payload: Record<string, unknown> = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(permits).where(eq(permits.id, permitId));
    if (!row) return { ok: false as const, error: "not_found" };
    const gate = canTransitionTo(row.status as PermitStatus, newStatus);
    if (!gate.ok) return { ok: false as const, error: gate.reason };

    const patch: Partial<typeof permits.$inferInsert> = {
      status: newStatus,
      updatedAt: new Date(),
    };
    if (newStatus === "submitted") {
      patch.submittedAt = new Date();
      patch.submittedByUserId = actorUserId ?? null;
      if (typeof payload.submissionReference === "string") {
        patch.submissionReference = payload.submissionReference;
      }
    }
    if (newStatus === "approved" || newStatus === "approved_with_conditions") {
      patch.decidedAt = new Date();
      if (typeof payload.expiryDate === "string") patch.expiryDate = payload.expiryDate;
      if (typeof payload.decisionNotes === "string") patch.decisionNotes = payload.decisionNotes;
      if (typeof payload.conditions === "string") patch.conditions = payload.conditions;
    }
    if (newStatus === "rejected") {
      patch.decidedAt = new Date();
      if (typeof payload.decisionNotes === "string") patch.decisionNotes = payload.decisionNotes;
    }

    await tx.update(permits).set(patch).where(eq(permits.id, permitId));
    await tx.insert(permitEvents).values({
      firmId, permitId, eventType: "status_changed", actorUserId,
      payload: { from: row.status, to: newStatus, ...payload },
    });
    return { ok: true as const };
  });
}

export async function getOverduePermits(firmId: string): Promise<PermitRow[]> {
  // Permits in 'required_not_started' for projects whose target permit_submission
  // has lapsed, OR permits in 'submitted' > 21 days without decision.
  return withFirm(firmId, async (tx) => {
    const cutoff21 = new Date(Date.now() - 21 * 86_400_000).toISOString();
    const rows = await tx.select({ permit: permits, projectName: projects.name })
      .from(permits)
      .leftJoin(projects, eq(projects.id, permits.projectId))
      .where(or(
        eq(permits.status, "rejected"),
        and(eq(permits.status, "submitted"), lte(permits.submittedAt, dsql`${cutoff21}::timestamptz`)),
      ))
      .orderBy(asc(permits.updatedAt))
      .limit(50);
    return rows.map((r) => mapRow(r.permit, r.projectName));
  });
}

export async function getPermitsExpiringWithin(firmId: string, days: number): Promise<PermitRow[]> {
  return listPermits(firmId, { expiringWithinDays: days });
}

export async function getBlockingPermitsForProject(firmId: string, projectId: string): Promise<PermitRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({ permit: permits, projectName: projects.name })
      .from(permits)
      .leftJoin(projects, eq(projects.id, permits.projectId))
      .where(and(
        eq(permits.projectId, projectId),
        inArray(permits.status, PERMIT_BLOCKING_STATUSES),
      ));
    return rows.map((r) => mapRow(r.permit, r.projectName));
  });
}

/** Counts for the sidebar badge: expiring-within-30 + rejected. */
export async function countPermitsNeedingAttention(firmId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const today = new Date().toISOString().slice(0, 10);
    const in30 = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const [r] = await tx.select({ n: dsql<number>`count(*)::int` }).from(permits).where(or(
      eq(permits.status, "rejected"),
      and(gte(permits.expiryDate, today), lte(permits.expiryDate, in30)),
    ));
    return r?.n ?? 0;
  });
}

