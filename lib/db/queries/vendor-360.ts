import { and, desc, eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  vendors, purchaseOrders, supplierInvoices, documents, events, vendorMetrics,
} from "@/lib/db/schema";

/**
 * Vendor 360° aggregation — orders, invoices, docs tied to this vendor,
 * plus the latest computed metrics row.
 */
export async function getVendorWithRelations(firmId: string, vendorId: string) {
  return withFirm(firmId, async (tx) => {
    const [vendor] = await tx.select().from(vendors).where(eq(vendors.id, vendorId));
    if (!vendor) return null;

    const [metrics] = await tx.select().from(vendorMetrics).where(and(
      eq(vendorMetrics.firmId, firmId), eq(vendorMetrics.vendorId, vendorId),
    ));

    const pos = await tx.select({
      id: purchaseOrders.id, poNumber: purchaseOrders.poNumber,
      status: purchaseOrders.status, totalCents: purchaseOrders.totalCents,
      expectedDeliveryAt: purchaseOrders.expectedDeliveryAt,
      issuedAt: purchaseOrders.issuedAt, createdAt: purchaseOrders.createdAt,
      projectId: purchaseOrders.projectId,
    }).from(purchaseOrders).where(eq(purchaseOrders.vendorId, vendorId))
      .orderBy(desc(purchaseOrders.createdAt));

    const invs = await tx.select({
      id: supplierInvoices.id, invoiceNumber: supplierInvoices.invoiceNumber,
      status: supplierInvoices.status, totalCents: supplierInvoices.totalCents,
      invoiceDate: supplierInvoices.invoiceDate, dueDate: supplierInvoices.dueDate,
      matchSource: supplierInvoices.matchSource, matchConfidence: supplierInvoices.matchConfidence,
    }).from(supplierInvoices).where(eq(supplierInvoices.vendorId, vendorId))
      .orderBy(desc(supplierInvoices.invoiceDate));

    const docs = await tx.select({
      id: documents.id, originalFilename: documents.originalFilename,
      mimeType: documents.mimeType, receivedAt: documents.receivedAt,
      classifierResult: documents.classifierResult,
    }).from(documents).where(eq(documents.associatedVendorId, vendorId))
      .orderBy(desc(documents.receivedAt)).limit(50);

    const relEvents = await tx.select({
      id: events.id, name: events.name, subjectType: events.subjectType,
      subjectId: events.subjectId, occurredAt: events.occurredAt,
    }).from(events).where(and(
      eq(events.subjectType, "vendor"), eq(events.subjectId, vendorId),
    )).orderBy(desc(events.occurredAt)).limit(50);

    return { vendor, metrics, pos, invs, docs, events: relEvents };
  });
}
