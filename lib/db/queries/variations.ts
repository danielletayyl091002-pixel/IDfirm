import { and, desc, eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  quotes, quoteLineItems, contracts, invoices, events, firms,
} from "@/lib/db/schema";
import { nextNumber } from "./number-sequence";
import { quoteTotals } from "@/lib/finance/gst";

export async function createVariation(firmId: string, parentQuoteId: string, userId: string | null): Promise<{ id: string }> {
  return withFirm(firmId, async (tx) => {
    const [parent] = await tx.select().from(quotes).where(eq(quotes.id, parentQuoteId));
    if (!parent) throw new Error("parent_not_found");
    if (parent.kind !== "original") throw new Error("parent_not_original");

    const [variation] = await tx.insert(quotes).values({
      firmId,
      projectId: parent.projectId,
      status: "draft",
      kind: "variation",
      parentQuoteId,
      createdByUserId: userId,
      version: 1,
      subtotalCents: 0, gstCents: 0, totalCents: 0, marginPctBps: 0,
    }).returning();

    await tx.insert(events).values({
      firmId, name: "variation.created",
      subjectType: "quote", subjectId: variation!.id,
      payload: { parentQuoteId, userId },
    });
    return { id: variation!.id };
  });
}

export async function listVariationsForQuote(firmId: string, parentQuoteId: string) {
  return withFirm(firmId, (tx) =>
    tx.select().from(quotes)
      .where(and(eq(quotes.parentQuoteId, parentQuoteId), eq(quotes.kind, "variation")))
      .orderBy(desc(quotes.createdAt)),
  );
}

/**
 * Accept a variation quote. Called from the portal flow after the token is
 * resolved. Increments contracts.current_value_cents, emits a
 * variation-type invoice, and writes a variation.accepted event. Atomic.
 */
export async function acceptVariation(firmId: string, variationQuoteId: string): Promise<
  | { ok: true; invoiceId: string; contractId: string; newContractValueCents: number }
  | { ok: false; code: "not_found" | "already_accepted" | "invalid_status" | "no_parent_contract" }
> {
  return withFirm(firmId, async (tx) => {
    const [v] = await tx.select().from(quotes).where(eq(quotes.id, variationQuoteId));
    if (!v || v.kind !== "variation" || !v.parentQuoteId) return { ok: false as const, code: "not_found" };
    if (v.status === "accepted") return { ok: false as const, code: "already_accepted" };
    if (v.status !== "sent") return { ok: false as const, code: "invalid_status" };

    // The parent quote's contract is the one we update.
    const [parentContract] = await tx.select().from(contracts).where(eq(contracts.quoteId, v.parentQuoteId));
    if (!parentContract) return { ok: false as const, code: "no_parent_contract" };

    await tx.update(quotes).set({
      status: "accepted", acceptedAt: new Date(), updatedAt: new Date(),
    }).where(eq(quotes.id, variationQuoteId));

    const newValue = parentContract.currentValueCents + v.totalCents;
    const newGst = parentContract.currentGstCents + v.gstCents;
    await tx.update(contracts).set({
      currentValueCents: newValue, currentGstCents: newGst, updatedAt: new Date(),
    }).where(eq(contracts.id, parentContract.id));

    const [firmRow] = await tx.select({ prefix: firms.invoiceNumberPrefix }).from(firms).where(eq(firms.id, firmId));
    const { number: invoiceNumber } = await nextNumber(firmId, "INV", { prefix: firmRow!.prefix });
    const [invoice] = await tx.insert(invoices).values({
      firmId, projectId: v.projectId, type: "variation",
      amountCents: v.totalCents - v.gstCents, gstCents: v.gstCents, totalCents: v.totalCents,
      status: "draft", invoiceNumber,
      variationQuoteId: v.id,
    }).returning();

    await tx.insert(events).values({
      firmId, name: "variation.accepted",
      subjectType: "quote", subjectId: v.id,
      payload: {
        parentQuoteId: v.parentQuoteId, parentContractId: parentContract.id,
        invoiceId: invoice!.id, invoiceNumber, deltaCents: v.totalCents,
        newContractValueCents: newValue,
      },
    });

    return { ok: true as const, invoiceId: invoice!.id, contractId: parentContract.id, newContractValueCents: newValue };
  });
}

/** Copy parent quote's line items into the variation, fresh draft. */
export async function seedVariationFromParent(firmId: string, variationQuoteId: string): Promise<void> {
  return withFirm(firmId, async (tx) => {
    const [v] = await tx.select().from(quotes).where(eq(quotes.id, variationQuoteId));
    if (!v || !v.parentQuoteId) return;
    const parentLines = await tx.select().from(quoteLineItems).where(eq(quoteLineItems.quoteId, v.parentQuoteId));
    if (parentLines.length === 0) return;
    await tx.insert(quoteLineItems).values(parentLines.map((l) => ({
      firmId, quoteId: variationQuoteId,
      position: l.position, category: l.category, description: l.description,
      qty: l.qty, unit: l.unit, unitPriceCents: l.unitPriceCents, totalCents: l.totalCents,
    })));
    const totals = quoteTotals(parentLines.map((l) => ({ qty: l.qty, unitPriceCents: l.unitPriceCents, totalCents: l.totalCents })));
    await tx.update(quotes).set({
      subtotalCents: totals.subtotalCents, gstCents: totals.gstCents, totalCents: totals.totalCents,
    }).where(eq(quotes.id, variationQuoteId));
  });
}
