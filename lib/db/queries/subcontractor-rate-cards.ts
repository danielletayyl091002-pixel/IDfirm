import { and, asc, desc, eq, isNull, lte, gte, or, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { events, subcontractorRateCards, type Trade } from "@/lib/db/schema";

export type RateCardRow = {
  id: string;
  subcontractorId: string;
  trade: Trade;
  unit: string;
  rateCents: number;
  currency: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  supersededById: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

function toRow(r: typeof subcontractorRateCards.$inferSelect): RateCardRow {
  return {
    id: r.id,
    subcontractorId: r.subcontractorId,
    trade: r.trade as Trade,
    unit: r.unit,
    rateCents: r.rateCents,
    currency: r.currency,
    effectiveFrom: r.effectiveFrom,
    effectiveTo: r.effectiveTo,
    supersededById: r.supersededById,
    notes: r.notes,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export async function listRateCards(
  firmId: string, subId: string,
  filters: { trade?: Trade; asOfDate?: string } = {},
): Promise<RateCardRow[]> {
  return withFirm(firmId, async (tx) => {
    const where = [eq(subcontractorRateCards.subcontractorId, subId)];
    if (filters.trade) where.push(eq(subcontractorRateCards.trade, filters.trade));
    if (filters.asOfDate) {
      where.push(lte(subcontractorRateCards.effectiveFrom, filters.asOfDate));
      where.push(or(
        isNull(subcontractorRateCards.effectiveTo),
        gte(subcontractorRateCards.effectiveTo, filters.asOfDate),
      )!);
    }
    const rows = await tx.select().from(subcontractorRateCards)
      .where(and(...where)).orderBy(desc(subcontractorRateCards.effectiveFrom));
    return rows.map(toRow);
  });
}

export async function getCurrentRate(
  firmId: string, subId: string, trade: Trade,
): Promise<RateCardRow | null> {
  return withFirm(firmId, async (tx) => {
    const today = new Date().toISOString().slice(0, 10);
    const [r] = await tx.select().from(subcontractorRateCards)
      .where(and(
        eq(subcontractorRateCards.subcontractorId, subId),
        eq(subcontractorRateCards.trade, trade),
        lte(subcontractorRateCards.effectiveFrom, today),
        or(
          isNull(subcontractorRateCards.effectiveTo),
          gte(subcontractorRateCards.effectiveTo, today),
        )!,
      ))
      .orderBy(desc(subcontractorRateCards.effectiveFrom))
      .limit(1);
    return r ? toRow(r) : null;
  });
}

export type RateCardInput = {
  subcontractorId: string;
  trade: Trade;
  unit: string;
  rateCents: number;
  currency?: string;
  effectiveFrom?: string;
  notes?: string | null;
};

export async function createRateCard(
  firmId: string, input: RateCardInput, actorUserId: string | null,
): Promise<RateCardRow> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.insert(subcontractorRateCards).values({
      firmId,
      subcontractorId: input.subcontractorId,
      trade: input.trade,
      unit: input.unit,
      rateCents: input.rateCents,
      currency: input.currency ?? "SGD",
      effectiveFrom: input.effectiveFrom ?? new Date().toISOString().slice(0, 10),
      notes: input.notes ?? null,
    }).returning();
    await tx.insert(events).values({
      firmId, name: "subcontractor.rate_card_added", subjectType: "subcontractor",
      subjectId: input.subcontractorId, actorUserId, payload: { rateCardId: r!.id, trade: input.trade },
    });
    return toRow(r!);
  });
}

/**
 * Atomic supersede: close the prior current card (effective_to = today)
 * and insert the new one (effective_from = today).
 */
export async function supersedeRateCard(
  firmId: string, oldCardId: string, newCardInput: Omit<RateCardInput, "subcontractorId" | "trade">,
  actorUserId: string | null,
): Promise<{ ok: true; newCardId: string } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const today = new Date().toISOString().slice(0, 10);
    const [old] = await tx.select().from(subcontractorRateCards).where(eq(subcontractorRateCards.id, oldCardId));
    if (!old) return { ok: false as const, error: "old_card_not_found" };
    const [created] = await tx.insert(subcontractorRateCards).values({
      firmId,
      subcontractorId: old.subcontractorId,
      trade: old.trade,
      unit: newCardInput.unit,
      rateCents: newCardInput.rateCents,
      currency: newCardInput.currency ?? old.currency,
      effectiveFrom: today,
      notes: newCardInput.notes ?? null,
    }).returning({ id: subcontractorRateCards.id });
    await tx.update(subcontractorRateCards).set({
      effectiveTo: today, supersededById: created!.id, updatedAt: new Date(),
    }).where(eq(subcontractorRateCards.id, oldCardId));
    await tx.insert(events).values({
      firmId, name: "subcontractor.rate_card_superseded", subjectType: "subcontractor",
      subjectId: old.subcontractorId, actorUserId,
      payload: { oldCardId, newCardId: created!.id },
    });
    return { ok: true as const, newCardId: created!.id };
  });
}

// Suppress unused-imports warning if asc isn't used.
void asc;
