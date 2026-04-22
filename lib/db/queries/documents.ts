import { and, desc, eq, inArray, isNull, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { documents, events, supplierInvoices } from "@/lib/db/schema";
import { getStorage } from "@/lib/storage";
import type { DocumentUploadInput, DocumentRoutingSchema, DocumentExtractedDataInput } from "@/lib/validation/document";
import { z } from "zod";

export type DocumentRouting = z.infer<typeof DocumentRoutingSchema>;

export async function uploadDocument(firmId: string, opts: {
  input: DocumentUploadInput;
  buffer: Buffer;
}): Promise<{ id: string; storagePath: string }> {
  const storage = getStorage();
  const up = await storage.uploadFile(firmId, opts.buffer, opts.input.mimeType, opts.input.originalFilename);

  return withFirm(firmId, async (tx) => {
    const assocCols: Record<string, string | null> = {
      associatedProjectId: null, associatedVendorId: null, associatedClientId: null,
      associatedQuoteId: null, associatedSupplierInvoiceId: null,
    };
    if (opts.input.association.kind !== "none") {
      const key = ({
        project: "associatedProjectId", vendor: "associatedVendorId",
        client: "associatedClientId", quote: "associatedQuoteId",
        supplier_invoice: "associatedSupplierInvoiceId",
      } as const)[opts.input.association.kind];
      assocCols[key] = opts.input.association.id;
    }
    const [row] = await tx.insert(documents).values({
      firmId,
      sourceChannel: opts.input.sourceChannel,
      storagePath: up.storagePath,
      mimeType: opts.input.mimeType,
      sizeBytes: up.sizeBytes,
      sha256: up.sha256,
      originalFilename: opts.input.originalFilename,
      classifierResult: { doc_type: opts.input.docType },
      extractedData: opts.input.notes ? { notes: opts.input.notes } : {},
      extractedDataSource: "manual",
      routingStatus: opts.input.association.kind === "none" ? "pending" : "routed",
      routedTo: opts.input.association.kind === "none"
        ? []
        : [{ kind: opts.input.association.kind, id: opts.input.association.id }],
      ...(assocCols as Record<string, string | null>),
    }).returning();

    // Auto-link supplier_invoice source_document_id when association matches.
    if (opts.input.association.kind === "supplier_invoice" && opts.input.docType === "supplier_invoice_pdf") {
      await tx.update(supplierInvoices)
        .set({ sourceDocumentId: row!.id, updatedAt: new Date() })
        .where(eq(supplierInvoices.id, opts.input.association.id));
    }

    await tx.insert(events).values({
      firmId, name: "document.uploaded",
      subjectType: "document", subjectId: row!.id,
      payload: { docType: opts.input.docType, size: up.sizeBytes, sha256: up.sha256 },
    });
    return { id: row!.id, storagePath: up.storagePath };
  });
}

export async function listDocuments(firmId: string, opts?: {
  sourceChannel?: string;
  routingStatus?: string;
  includeDeleted?: boolean;
}) {
  return withFirm(firmId, (tx) => {
    const filters = [
      opts?.includeDeleted ? undefined : isNull(documents.deletedAt),
      opts?.sourceChannel ? eq(documents.sourceChannel, opts.sourceChannel as never) : undefined,
      opts?.routingStatus ? eq(documents.routingStatus, opts.routingStatus as never) : undefined,
    ].filter(Boolean);
    return tx.select().from(documents)
      .where(filters.length ? and(...(filters as [])) : undefined)
      .orderBy(desc(documents.receivedAt));
  });
}

export async function getDocument(firmId: string, id: string) {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select().from(documents).where(eq(documents.id, id));
    return r ?? null;
  });
}

export async function recordDocumentView(firmId: string, id: string, userId: string | null, ip: string | null) {
  return withFirm(firmId, (tx) =>
    tx.insert(events).values({
      firmId, name: "document.viewed",
      actorUserId: userId, subjectType: "document", subjectId: id,
      payload: { ip },
    }),
  );
}

export async function updateExtractedData(firmId: string, id: string, data: DocumentExtractedDataInput) {
  return withFirm(firmId, async (tx) => {
    await tx.update(documents).set({
      classifierResult: data.classifierResult,
      extractedData: data.extractedData,
      extractedDataSource: "manual",
      updatedAt: new Date(),
    }).where(eq(documents.id, id));
    await tx.insert(events).values({
      firmId, name: "document.extracted_data_updated",
      subjectType: "document", subjectId: id, payload: {},
    });
  });
}

export async function routeDocument(firmId: string, id: string, routing: DocumentRouting) {
  return withFirm(firmId, async (tx) => {
    const clear = {
      associatedProjectId: null, associatedVendorId: null, associatedClientId: null,
      associatedQuoteId: null, associatedSupplierInvoiceId: null,
    };
    if (routing.kind === "clear") {
      await tx.update(documents).set({
        ...clear,
        routingStatus: "pending", routedTo: [], updatedAt: new Date(),
      }).where(eq(documents.id, id));
    } else {
      const colKey = ({
        project: "associatedProjectId", vendor: "associatedVendorId",
        client: "associatedClientId", quote: "associatedQuoteId",
        supplier_invoice: "associatedSupplierInvoiceId",
      } as const)[routing.kind];
      await tx.update(documents).set({
        ...clear, [colKey]: routing.id,
        routingStatus: "routed",
        routedTo: [{ kind: routing.kind, id: routing.id }],
        updatedAt: new Date(),
      } as Record<string, unknown>).where(eq(documents.id, id));
    }
    await tx.insert(events).values({
      firmId, name: "document.routed",
      subjectType: "document", subjectId: id, payload: routing,
    });
  });
}

export async function softDeleteDocument(firmId: string, id: string, userId: string | null) {
  return withFirm(firmId, async (tx) => {
    await tx.update(documents).set({
      deletedAt: new Date(), deletedByUserId: userId, updatedAt: new Date(),
    }).where(eq(documents.id, id));
    await tx.insert(events).values({
      firmId, name: "document.deleted",
      actorUserId: userId, subjectType: "document", subjectId: id, payload: {},
    });
  });
}

/**
 * Bulk soft-delete up to 100 documents in a single tx. One event per row.
 * Rows already soft-deleted (deletedAt != null) are ignored and not
 * counted in the return value.
 */
export async function softDeleteDocumentsBulk(firmId: string, ids: string[], userId: string | null): Promise<number> {
  if (ids.length === 0) return 0;
  return withFirm(firmId, async (tx) => {
    const rows = await tx.update(documents).set({
      deletedAt: new Date(), deletedByUserId: userId, updatedAt: new Date(),
    }).where(and(inArray(documents.id, ids), isNull(documents.deletedAt))).returning({ id: documents.id });
    if (rows.length > 0) {
      await tx.insert(events).values(rows.map((r) => ({
        firmId, name: "document.deleted",
        actorUserId: userId, subjectType: "document" as const, subjectId: r.id, payload: {},
      })));
    }
    return rows.length;
  });
}

/**
 * Bulk route up to 100 documents to the same project. Sets
 * associatedProjectId + routingStatus='routed'; emits one event per row.
 */
export async function bulkRouteDocumentsToProject(firmId: string, ids: string[], projectId: string): Promise<number> {
  if (ids.length === 0) return 0;
  return withFirm(firmId, async (tx) => {
    const rows = await tx.update(documents).set({
      associatedProjectId: projectId,
      associatedVendorId: null,
      associatedClientId: null,
      associatedQuoteId: null,
      associatedSupplierInvoiceId: null,
      routedTo: [{ kind: "project", id: projectId }],
      routingStatus: "routed",
      updatedAt: new Date(),
    }).where(and(inArray(documents.id, ids), isNull(documents.deletedAt))).returning({ id: documents.id });
    if (rows.length > 0) {
      await tx.insert(events).values(rows.map((r) => ({
        firmId, name: "document.routed",
        subjectType: "document" as const, subjectId: r.id,
        payload: { kind: "project", id: projectId, bulk: true },
      })));
    }
    return rows.length;
  });
}

export async function countPendingDocuments(firmId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({ n: dsql<number>`count(*)::int` })
      .from(documents)
      .where(and(isNull(documents.deletedAt), eq(documents.routingStatus, "pending")));
    return r?.n ?? 0;
  });
}
