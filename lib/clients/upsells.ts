/**
 * Upsell opportunities — pipeline + lead-conversion bridge.
 * Atomic via withFirm + event-sourced. Valid status transitions enforced.
 */
import { and, asc, desc, eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  upsellOpportunities, leads, events,
  type UpsellStatus,
} from "@/lib/db/schema";

export type UpsellRow = typeof upsellOpportunities.$inferSelect;

const VALID_TRANSITIONS: Record<UpsellStatus, UpsellStatus[]> = {
  identified: ["contacted", "qualified", "lost", "on_hold"],
  contacted: ["qualified", "proposed", "lost", "on_hold"],
  qualified: ["proposed", "won", "lost", "on_hold"],
  proposed: ["won", "lost", "on_hold"],
  on_hold: ["identified", "contacted", "qualified", "proposed", "won", "lost"],
  won: [],
  lost: ["on_hold", "identified"],
};

export function canTransitionUpsell(from: UpsellStatus, to: UpsellStatus): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

export async function listOpportunities(
  firmId: string, opts: { status?: UpsellStatus; assignedTo?: string; clientId?: string } = {},
): Promise<UpsellRow[]> {
  return withFirm(firmId, async (tx) => {
    const where = [
      opts.status ? eq(upsellOpportunities.status, opts.status) : undefined,
      opts.assignedTo ? eq(upsellOpportunities.assignedToUserId, opts.assignedTo) : undefined,
      opts.clientId ? eq(upsellOpportunities.clientId, opts.clientId) : undefined,
    ].filter(Boolean);
    return tx.select().from(upsellOpportunities)
      .where(where.length ? and(...(where as [])) : undefined)
      .orderBy(desc(upsellOpportunities.identifiedAt))
      .limit(200);
  });
}

export async function createOpportunity(
  firmId: string,
  clientId: string,
  source: string,
  title: string,
  opts: { description?: string | null; estimatedValueCents?: number | null; assignedToUserId?: string | null } = {},
  actorUserId: string | null,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!title || title.trim().length === 0) return { ok: false as const, error: "title_required" };
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.insert(upsellOpportunities).values({
      firmId, clientId,
      status: "identified",
      source: source || "manual",
      title,
      description: opts.description ?? null,
      estimatedValueCents: opts.estimatedValueCents ?? null,
      assignedToUserId: opts.assignedToUserId ?? null,
      createdByUserId: actorUserId,
    }).returning({ id: upsellOpportunities.id });
    await tx.insert(events).values({
      firmId, name: "upsell.created",
      subjectType: "client", subjectId: clientId, actorUserId,
      payload: { upsellId: row!.id, title, source: source || "manual" },
    });
    return { ok: true as const, id: row!.id };
  });
}

export async function updateUpsellStatus(
  firmId: string, oppId: string, newStatus: UpsellStatus, userId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(upsellOpportunities).where(eq(upsellOpportunities.id, oppId));
    if (!row) return { ok: false as const, error: "not_found" };
    const fromStatus = row.status as UpsellStatus;
    if (!canTransitionUpsell(fromStatus, newStatus)) {
      return { ok: false as const, error: `invalid_transition:${fromStatus}->${newStatus}` };
    }
    await tx.update(upsellOpportunities).set({
      status: newStatus, updatedAt: new Date(),
    }).where(eq(upsellOpportunities.id, oppId));
    await tx.insert(events).values({
      firmId, name: "upsell.status_changed",
      subjectType: "client", subjectId: row.clientId, actorUserId: userId,
      payload: { upsellId: oppId, from: fromStatus, to: newStatus },
    });
    return { ok: true as const };
  });
}

/**
 * Convert an upsell opportunity to a qualified lead, link it back to the
 * upsell, and move upsell to 'proposed'.
 */
export async function convertToLead(
  firmId: string, oppId: string, userId: string | null,
): Promise<{ ok: true; leadId: string } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(upsellOpportunities).where(eq(upsellOpportunities.id, oppId));
    if (!row) return { ok: false as const, error: "not_found" };

    // Create a qualified lead with minimum valid shape.
    const [lead] = await tx.insert(leads).values({
      firmId,
      source: "referral",
      status: "qualified",
      qualifiedAt: new Date(),
      assignedTo: userId,
      rawInput: {
        from_upsell: true,
        upsellId: oppId,
        upsellTitle: row.title,
        upsellClientId: row.clientId,
      },
      scopeSummary: row.description ?? row.title,
      budgetBandMinCents: row.estimatedValueCents ?? null,
      budgetBandMaxCents: row.estimatedValueCents ?? null,
    }).returning({ id: leads.id });
    if (!lead) return { ok: false as const, error: "lead_insert_failed" };

    await tx.update(upsellOpportunities).set({
      linkedLeadId: lead.id,
      status: "proposed",
      updatedAt: new Date(),
    }).where(eq(upsellOpportunities.id, oppId));

    await tx.insert(events).values({
      firmId, name: "upsell.converted",
      subjectType: "client", subjectId: row.clientId, actorUserId: userId,
      payload: { upsellId: oppId, leadId: lead.id, title: row.title },
    });

    return { ok: true as const, leadId: lead.id };
  });
}

export async function markWon(
  firmId: string, oppId: string, userId: string | null, finalRevenueCents: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!Number.isFinite(finalRevenueCents) || finalRevenueCents < 0) {
    return { ok: false as const, error: "invalid_revenue" };
  }
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(upsellOpportunities).where(eq(upsellOpportunities.id, oppId));
    if (!row) return { ok: false as const, error: "not_found" };
    const fromStatus = row.status as UpsellStatus;
    if (!canTransitionUpsell(fromStatus, "won")) {
      return { ok: false as const, error: `invalid_transition:${fromStatus}->won` };
    }
    await tx.update(upsellOpportunities).set({
      status: "won",
      finalRevenueCents,
      closedAt: new Date(),
      updatedAt: new Date(),
    }).where(eq(upsellOpportunities.id, oppId));
    await tx.insert(events).values({
      firmId, name: "upsell.won",
      subjectType: "client", subjectId: row.clientId, actorUserId: userId,
      payload: { upsellId: oppId, finalRevenueCents },
    });
    return { ok: true as const };
  });
}

export async function markLost(
  firmId: string, oppId: string, userId: string | null, reason: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!reason || reason.trim().length === 0) {
    return { ok: false as const, error: "lost_reason_required" };
  }
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(upsellOpportunities).where(eq(upsellOpportunities.id, oppId));
    if (!row) return { ok: false as const, error: "not_found" };
    const fromStatus = row.status as UpsellStatus;
    if (!canTransitionUpsell(fromStatus, "lost")) {
      return { ok: false as const, error: `invalid_transition:${fromStatus}->lost` };
    }
    await tx.update(upsellOpportunities).set({
      status: "lost",
      lossReason: reason,
      closedAt: new Date(),
      updatedAt: new Date(),
    }).where(eq(upsellOpportunities.id, oppId));
    await tx.insert(events).values({
      firmId, name: "upsell.lost",
      subjectType: "client", subjectId: row.clientId, actorUserId: userId,
      payload: { upsellId: oppId, reason },
    });
    return { ok: true as const };
  });
}

void asc;
