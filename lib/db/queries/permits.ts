import { and, asc, desc, eq, ilike, inArray, lte, gte, sql as dsql, or } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  permits, permitEvents, permitRequirements,
  projects, quoteLineItems, quotes,
  type PermitStatus, type PermitType,
} from "@/lib/db/schema";
import { detectRequiredPermits, type PermitRequirementRule } from "@/lib/permits/detector";
import { canTransitionTo, PERMIT_BLOCKING_STATUSES } from "@/lib/permits/transitions";

export { attachFormTemplate, updateFormField, listAvailableTemplates } from "./permits-forms";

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

// Detect required permits for a project. Idempotent on (project, permit_type).
export async function detectAndCreatePermits(
  firmId: string,
  projectId: string,
  actorUserId: string | null,
): Promise<{ created: number; alreadyExisting: number; detected: number }> {
  return withFirm(firmId, async (tx) => {
    const [proj] = await tx.select({
      id: projects.id, name: projects.name,
      leadId: projects.leadId,
    }).from(projects).where(eq(projects.id, projectId));
    if (!proj) return { created: 0, alreadyExisting: 0, detected: 0 };

    // property_type lives on leads; for projects without a lead default to null.
    const [lead] = proj.leadId
      ? await tx.execute(dsql`SELECT property_type::text AS pt, scope_summary AS ss FROM leads WHERE id = ${proj.leadId}`) as unknown as { pt: string | null; ss: string | null }[]
      : [];
    const propertyType = lead?.pt ?? null;
    const scopeText = lead?.ss ?? proj.name;

    // Active quote line items help detection.
    const lineItems = await tx.select({ category: quoteLineItems.category, description: quoteLineItems.description })
      .from(quoteLineItems)
      .innerJoin(quotes, eq(quotes.id, quoteLineItems.quoteId))
      .where(eq(quotes.projectId, projectId))
      .limit(200);

    const ruleRows = await tx.select().from(permitRequirements).where(eq(permitRequirements.isActive, true));
    const rules: PermitRequirementRule[] = ruleRows.map((r) => ({
      id: r.id,
      propertyType: r.propertyType,
      permitType: r.permitType as PermitType,
      scopeKeywords: r.scopeKeywords as string[],
      rationale: r.rationale,
      leadTimeDays: r.leadTimeDays,
      isActive: r.isActive,
    }));

    const detected = detectRequiredPermits(propertyType, scopeText, lineItems, rules);

    let created = 0;
    let alreadyExisting = 0;
    for (const d of detected) {
      const [existing] = await tx.select({ id: permits.id }).from(permits)
        .where(and(eq(permits.projectId, projectId), eq(permits.permitType, d.permitType)));
      if (existing) {
        alreadyExisting++;
        continue;
      }
      const [row] = await tx.insert(permits).values({
        firmId, projectId,
        permitType: d.permitType,
        status: "required_not_started",
        rationale: d.rationale,
        leadTimeDays: d.leadTimeDays,
        triggeringScopeItems: d.triggeringScopeItems,
        createdByUserId: actorUserId,
      }).returning({ id: permits.id });
      created++;
      await tx.insert(permitEvents).values({
        firmId, permitId: row!.id, eventType: "detected",
        actorUserId,
        payload: { rationale: d.rationale, triggers: d.triggeringScopeItems },
      });
    }
    return { created, alreadyExisting, detected: detected.length };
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

