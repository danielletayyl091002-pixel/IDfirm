import { desc, eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  supplierInvoices, supplierInvoiceLineItems, vendors, purchaseOrders, poLineItems,
  goodsReceivedNotes, grnLineItems, events,
} from "@/lib/db/schema";

export async function listSupplierInvoices(firmId: string) {
  return withFirm(firmId, (tx) =>
    tx.select({
      id: supplierInvoices.id, vendorId: supplierInvoices.vendorId, vendorName: vendors.name,
      poId: supplierInvoices.poId, status: supplierInvoices.status,
      invoiceNumber: supplierInvoices.invoiceNumber, invoiceDate: supplierInvoices.invoiceDate,
      totalCents: supplierInvoices.totalCents, gstCents: supplierInvoices.gstCents,
      matchSource: supplierInvoices.matchSource, matchResult: supplierInvoices.matchResult,
      createdAt: supplierInvoices.createdAt,
    }).from(supplierInvoices)
      .leftJoin(vendors, eq(vendors.id, supplierInvoices.vendorId))
      .orderBy(desc(supplierInvoices.createdAt)),
  );
}

export async function createSupplierInvoice(firmId: string, opts: {
  vendorId: string; poId: string | null;
  invoiceNumber: string; invoiceDate: Date;
  totalCents: number; gstCents: number;
  sourceDocumentId?: string | null;
  lines: { description: string; qty: number; unit: string; unitPriceCents: number; totalCents: number }[];
}): Promise<{ id: string }> {
  return withFirm(firmId, async (tx) => {
    const [si] = await tx.insert(supplierInvoices).values({
      firmId, vendorId: opts.vendorId, poId: opts.poId, status: "received",
      invoiceNumber: opts.invoiceNumber, invoiceDate: opts.invoiceDate,
      totalCents: opts.totalCents, gstCents: opts.gstCents, currency: "SGD",
      sourceDocumentId: opts.sourceDocumentId ?? null,
      matchSource: "manual",
    }).returning();
    if (opts.lines.length > 0) {
      await tx.insert(supplierInvoiceLineItems).values(opts.lines.map((l) => ({
        firmId, supplierInvoiceId: si!.id, description: l.description,
        qty: l.qty, unit: l.unit, unitPriceCents: l.unitPriceCents, totalCents: l.totalCents,
      })));
    }
    await tx.insert(events).values({
      firmId, name: "supplier_invoice.received",
      subjectType: "supplier_invoice", subjectId: si!.id,
      payload: { vendorId: opts.vendorId, poId: opts.poId, totalCents: opts.totalCents },
    });
    return { id: si!.id };
  });
}

export async function getSupplierInvoiceWithMatch(firmId: string, id: string) {
  return withFirm(firmId, async (tx) => {
    const [si] = await tx.select().from(supplierInvoices).where(eq(supplierInvoices.id, id));
    if (!si) return null;
    const siLines = await tx.select().from(supplierInvoiceLineItems).where(eq(supplierInvoiceLineItems.supplierInvoiceId, id));
    const poLines = si.poId ? await tx.select().from(poLineItems).where(eq(poLineItems.poId, si.poId)) : [];
    const grns = si.poId ? await tx.select().from(goodsReceivedNotes).where(eq(goodsReceivedNotes.poId, si.poId)) : [];
    const grnLines = grns.length > 0 ? await tx.select().from(grnLineItems) : [];
    return { si, siLines, poLines, grnLines };
  });
}

export async function setManualMatch(firmId: string, id: string, match: Record<string, unknown>, resultStatus: "matched" | "discrepancy" | "matching"): Promise<{ ok: true }> {
  return withFirm(firmId, async (tx) => {
    await tx.update(supplierInvoices).set({
      matchSource: "manual", matchResult: match, status: resultStatus,
      updatedAt: new Date(),
    }).where(eq(supplierInvoices.id, id));
    await tx.insert(events).values({
      firmId, name: `supplier_invoice.${resultStatus}`, subjectType: "supplier_invoice", subjectId: id,
      payload: match,
    });
    return { ok: true };
  });
}

export async function approveSupplierInvoice(firmId: string, id: string, reason?: string): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [before] = await tx.select().from(supplierInvoices).where(eq(supplierInvoices.id, id));
    if (!before) return { ok: false as const, error: "not_found" };
    if (!["matched", "discrepancy"].includes(before.status)) return { ok: false as const, error: "wrong_status" };
    await tx.update(supplierInvoices).set({ status: "approved", updatedAt: new Date() }).where(eq(supplierInvoices.id, id));
    await tx.insert(events).values({
      firmId, name: "supplier_invoice.approved", subjectType: "supplier_invoice", subjectId: id,
      payload: { reason: reason ?? null, from: before.status },
    });
    return { ok: true as const };
  });
}
