import { and, desc, eq, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  purchaseOrders, poLineItems, vendors, firms, projects,
  quotes, quoteLineItems, goodsReceivedNotes, grnLineItems, events,
} from "@/lib/db/schema";
import { nextNumber } from "./number-sequence";
import { quoteTotals } from "@/lib/finance/gst";

export type PoLineInput = {
  description: string; qty: number; unit: string;
  unitPriceCents: number; totalCents: number;
};

export async function listPurchaseOrders(firmId: string) {
  return withFirm(firmId, (tx) =>
    tx.select({
      id: purchaseOrders.id,
      projectId: purchaseOrders.projectId,
      vendorId: purchaseOrders.vendorId,
      vendorName: vendors.name,
      status: purchaseOrders.status,
      poNumber: purchaseOrders.poNumber,
      totalCents: purchaseOrders.totalCents,
      gstCents: purchaseOrders.gstCents,
      issuedAt: purchaseOrders.issuedAt,
      createdAt: purchaseOrders.createdAt,
    }).from(purchaseOrders)
      .leftJoin(vendors, eq(vendors.id, purchaseOrders.vendorId))
      .orderBy(desc(purchaseOrders.createdAt)),
  );
}

export async function getPurchaseOrderWithLines(firmId: string, id: string) {
  return withFirm(firmId, async (tx) => {
    const [po] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, id));
    if (!po) return null;
    const lines = await tx.select().from(poLineItems).where(eq(poLineItems.poId, id));
    const [vendor] = await tx.select().from(vendors).where(eq(vendors.id, po.vendorId));
    const [project] = await tx.select().from(projects).where(eq(projects.id, po.projectId));
    return { po, lines, vendor: vendor ?? null, project: project ?? null };
  });
}

export async function createPurchaseOrder(firmId: string, opts: {
  projectId: string; vendorId: string; lines: PoLineInput[];
}): Promise<{ id: string; poNumber: string }> {
  return withFirm(firmId, async (tx) => {
    const totals = quoteTotals(opts.lines.map((l) => ({ qty: l.qty, unitPriceCents: l.unitPriceCents, totalCents: l.totalCents })));
    if (totals.lineErrors.length > 0) throw new Error(`line_totals_invalid`);
    const [firm] = await tx.select({ prefix: firms.invoiceNumberPrefix }).from(firms).where(eq(firms.id, firmId));
    const { number: poNumber } = await nextNumber(firmId, "PO", { prefix: firm!.prefix });

    const [po] = await tx.insert(purchaseOrders).values({
      firmId, projectId: opts.projectId, vendorId: opts.vendorId,
      status: "draft", poNumber,
      totalCents: totals.totalCents, gstCents: totals.gstCents, currency: "SGD",
    }).returning();
    await tx.insert(poLineItems).values(opts.lines.map((l) => ({
      firmId, poId: po!.id,
      description: l.description, qty: l.qty, unit: l.unit,
      unitPriceCents: l.unitPriceCents, totalCents: l.totalCents,
    })));
    await tx.insert(events).values({
      firmId, name: "po.created", subjectType: "purchase_order", subjectId: po!.id,
      payload: { poNumber, totalCents: totals.totalCents },
    });
    return { id: po!.id, poNumber };
  });
}

export async function createPoFromQuote(firmId: string, opts: { quoteId: string; vendorId: string; lineIndices: number[] }): Promise<{ id: string; poNumber: string }> {
  return withFirm(firmId, async (tx) => {
    const [q] = await tx.select().from(quotes).where(eq(quotes.id, opts.quoteId));
    if (!q) throw new Error("quote_not_found");
    const qLines = await tx.select().from(quoteLineItems).where(eq(quoteLineItems.quoteId, opts.quoteId));
    const picked = qLines.filter((_, i) => opts.lineIndices.includes(i));
    if (picked.length === 0) throw new Error("no_lines_picked");
    const lines: PoLineInput[] = picked.map((l) => ({
      description: l.description, qty: l.qty, unit: l.unit,
      unitPriceCents: l.unitPriceCents, totalCents: l.totalCents,
    }));
    const totals = quoteTotals(lines.map((l) => ({ qty: l.qty, unitPriceCents: l.unitPriceCents, totalCents: l.totalCents })));
    const [firm] = await tx.select({ prefix: firms.invoiceNumberPrefix }).from(firms).where(eq(firms.id, firmId));
    const { number: poNumber } = await nextNumber(firmId, "PO", { prefix: firm!.prefix });
    const [po] = await tx.insert(purchaseOrders).values({
      firmId, projectId: q.projectId, vendorId: opts.vendorId, status: "draft", poNumber,
      totalCents: totals.totalCents, gstCents: totals.gstCents, currency: "SGD",
    }).returning();
    await tx.insert(poLineItems).values(lines.map((l) => ({
      firmId, poId: po!.id, description: l.description, qty: l.qty, unit: l.unit,
      unitPriceCents: l.unitPriceCents, totalCents: l.totalCents,
    })));
    await tx.insert(events).values({
      firmId, name: "po.created_from_quote",
      subjectType: "purchase_order", subjectId: po!.id,
      payload: { poNumber, quoteId: opts.quoteId },
    });
    return { id: po!.id, poNumber };
  });
}

export async function assertPoDraft(firmId: string, id: string): Promise<{ ok: true } | { ok: false; status: string }> {
  return withFirm(firmId, async (tx) => {
    const [p] = await tx.select({ status: purchaseOrders.status }).from(purchaseOrders).where(eq(purchaseOrders.id, id));
    if (!p) return { ok: false as const, status: "not_found" };
    if (p.status !== "draft") return { ok: false as const, status: p.status };
    return { ok: true as const };
  });
}

export async function transitionPoStatus(firmId: string, id: string, to: "sent" | "acknowledged" | "partial" | "fulfilled" | "cancelled"): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [before] = await tx.select({ status: purchaseOrders.status }).from(purchaseOrders).where(eq(purchaseOrders.id, id));
    if (!before) return { ok: false as const, error: "not_found" };
    const valid: Record<string, string[]> = {
      draft: ["sent", "cancelled"],
      sent: ["acknowledged", "cancelled"],
      acknowledged: ["partial", "fulfilled", "cancelled"],
      partial: ["fulfilled", "cancelled"],
      fulfilled: [], cancelled: [],
    };
    if (!(valid[before.status] ?? []).includes(to)) return { ok: false as const, error: `invalid_transition_${before.status}_to_${to}` };
    const updates: Record<string, unknown> = { status: to, updatedAt: new Date() };
    if (to === "sent") updates.issuedAt = new Date();
    await tx.update(purchaseOrders).set(updates).where(eq(purchaseOrders.id, id));
    await tx.insert(events).values({
      firmId, name: `po.${to}`, subjectType: "purchase_order", subjectId: id,
      payload: { from: before.status, to },
    });
    return { ok: true as const };
  });
}

export async function recomputePoStatusFromGrns(firmId: string, poId: string): Promise<void> {
  return withFirm(firmId, async (tx) => {
    const [po] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, poId));
    if (!po) return;
    if (!["sent", "acknowledged", "partial"].includes(po.status)) return;
    const poLines = await tx.select().from(poLineItems).where(eq(poLineItems.poId, poId));
    const grnAgg = await tx.select({
      poLineId: grnLineItems.poLineId,
      total: dsql<number>`sum(${grnLineItems.qtyReceived})::int`,
    }).from(grnLineItems)
      .innerJoin(goodsReceivedNotes, eq(goodsReceivedNotes.id, grnLineItems.grnId))
      .where(eq(goodsReceivedNotes.poId, poId))
      .groupBy(grnLineItems.poLineId);
    const receivedMap = new Map(grnAgg.map((g) => [g.poLineId, Number(g.total)]));
    const fullyReceived = poLines.every((l) => (receivedMap.get(l.id) ?? 0) >= l.qty);
    const anyReceived = poLines.some((l) => (receivedMap.get(l.id) ?? 0) > 0);
    const nextStatus = fullyReceived ? "fulfilled" : (anyReceived ? "partial" : po.status);
    if (nextStatus !== po.status) {
      await tx.update(purchaseOrders).set({ status: nextStatus, updatedAt: new Date() }).where(eq(purchaseOrders.id, poId));
      await tx.insert(events).values({
        firmId, name: `po.${nextStatus}`, subjectType: "purchase_order", subjectId: poId,
        payload: { from: po.status, to: nextStatus, trigger: "grn_recompute" },
      });
    }
  });
}

export async function createGrn(firmId: string, opts: {
  poId: string;
  lines: { poLineId: string; qtyReceived: number; condition: "ok" | "damaged" | "short" | "over" }[];
  conditionNotes?: string;
  receivedByUserId?: string | null;
}): Promise<{ id: string }> {
  return withFirm(firmId, async (tx) => {
    const [grn] = await tx.insert(goodsReceivedNotes).values({
      firmId, poId: opts.poId,
      receivedByUserId: opts.receivedByUserId ?? null,
      conditionNotes: opts.conditionNotes ?? null,
    }).returning();
    await tx.insert(grnLineItems).values(opts.lines.map((l) => ({
      firmId, grnId: grn!.id,
      poLineId: l.poLineId, qtyReceived: l.qtyReceived, condition: l.condition,
    })));
    await tx.insert(events).values({
      firmId, name: "grn.created", subjectType: "grn", subjectId: grn!.id,
      payload: { poId: opts.poId, lineCount: opts.lines.length },
    });
    return { id: grn!.id };
  });
}

export async function listGrns(firmId: string) {
  return withFirm(firmId, (tx) =>
    tx.select().from(goodsReceivedNotes).orderBy(desc(goodsReceivedNotes.createdAt)),
  );
}

export async function getGrnWithLines(firmId: string, id: string) {
  return withFirm(firmId, async (tx) => {
    const [grn] = await tx.select().from(goodsReceivedNotes).where(eq(goodsReceivedNotes.id, id));
    if (!grn) return null;
    const lines = await tx.select().from(grnLineItems).where(eq(grnLineItems.grnId, id));
    const [po] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, grn.poId));
    return { grn, lines, po };
  });
}

export async function listAcceptedQuotes(firmId: string) {
  return withFirm(firmId, (tx) =>
    tx.select({ id: quotes.id, projectId: quotes.projectId, totalCents: quotes.totalCents })
      .from(quotes).where(and(eq(quotes.firmId, firmId), eq(quotes.status, "accepted"))),
  );
}
